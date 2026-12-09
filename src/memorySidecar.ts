/**
 * 任务记忆检索旁路进程的宿主侧客户端(docs/knowledge-memory-design.md §7)。
 *
 * memsearch 是 Python,模型加载要几秒,所以常驻一个子进程,stdio 一行一个
 * JSON。这里只做三件事:拉起/重拉、按 id 配对请求、每次调用带预算。
 *
 * 纪律(红线"agent 不能因 harness 卡死"):
 * - 每个请求都有超时,超时返回 undefined,调用方按"检索暂不可用"处理;
 *   绝不让 Agent 或页面等一个不会回来的应答。
 * - 进程退出后按需重拉。连续失败进入长退避，任务照跑。
 * - 检索是索引不是正本:这里任何失败都不影响 corpus/ 里的 md。
 */

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";

import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { KnowledgeIndexProgress, knowledgeFileStamp } from "./knowledgeIndexProgress.ts";

export interface MemorySidecarOptions {
  /** venv 里的 python(部署包装脚本已带 HF_HOME/OFFLINE/TMPDIR)。 */
  python: string;
  script: string;
  corpusDir: string;
  milvusPath: string;
  provider?: string;
  model?: string;
  env?: NodeJS.ProcessEnv;
  log?: (message: string) => void;
  /** 测试用:替换 spawn。 */
  spawnProcess?: (command: string, args: string[], env: NodeJS.ProcessEnv)
    => ChildProcessWithoutNullStreams;
  budgets?: Partial<MemorySidecarBudgets>;
}

export interface MemorySidecarBudgets {
  healthMs: number;
  ingestMs: number;
  searchMs: number;
  expandMs: number;
  /** 起进程到 ready 的预算:模型加载私有网络实测 2.8s,给 60s 兜冷盘。 */
  bootMs: number;
}

export const DEFAULT_MEMORY_BUDGETS: MemorySidecarBudgets = {
  healthMs: 500, ingestMs: 5_000, searchMs: 3_000, expandMs: 1_000, bootMs: 60_000,
};

export interface MemorySearchHit {
  id: string;
  score: number;
  semantic_score?: number;
  heading?: string;
  start_line?: number;
  end_line?: number;
  snippet?: string;
  file?: string;
  repo?: string;
  judged_by?: "human" | "pipeline" | "agent";
  source?: string;
  scope?: string;
  at?: string;
  task?: string;
  paths?: string[];
  line?: number;
  phase?: string;
}

export type MemorySearchResults = MemorySearchHit[] & { pendingSources?: number };

type Pending = {
  op: string;
  resolve: (value: Record<string, unknown> | undefined) => void;
  timer: NodeJS.Timeout;
};

const QUICK_RESTART_FAILURE_LIMIT = 5;
const RECOVERY_INTERVAL_MS = 10 * 60_000;
const FAILURE_LOG_INTERVAL_MS = 5 * 60_000;
const MAX_FAILURE_LOG_KEYS = 128;
const DIAGNOSTIC_PREFIX = "[memsearch-sidecar] ";
const TRACEBACK_HEADER = /^Traceback(?::| \(most recent call last\):)$/;
const PYTHON_EXCEPTION = /^(?:[\w]+\.)*[\w]*(?:Error|Exception|Interrupt|Exit|Warning)(?::|$)/;
const RPC_ERROR = /\b(?:RPC error|grpc Timeout|grpc RpcError|Unexpected error): \[[^\]]+\], (.+?)(?:, <elapsed:[\d.]+ms>)?$/;

function compactError(error: string): string {
  const text = error.trimStart();
  const [first] = text.split(/\r?\n/, 1);
  const cause = TRACEBACK_HEADER.test(first)
    ? text.split(/\r?\n/).findLast(line => PYTHON_EXCEPTION.test(line.trim())) ?? first
    : first;
  return cause.trim()
    .replace(/^(?:[\w]+\.)+([\w]+:)/, "$1")
    .replace(/^MilvusException:\s+(?=<MilvusException:)/, "")
    .slice(0, 400);
}

export class MemorySidecar {
  private child?: ChildProcessWithoutNullStreams;
  private ready = false;
  private booting?: Promise<boolean>;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private restarts = 0;
  private retryAt = 0;
  private readyAt = 0;
  private wroteIndex = false;
  private readonly failedChildren = new WeakSet<ChildProcessWithoutNullStreams>();
  private readonly terminating = new WeakSet<ChildProcessWithoutNullStreams>();
  private stopped = false;
  private sectionCounts = new Map<string, number>();
  private readonly progress: KnowledgeIndexProgress;
  private hasPersistentIndex = false;
  private readonly loggedFailures = new Map<string, number>();
  private ingestSuccesses = 0;
  private ingestFailures = 0;
  private lastIngestSuccess?: number;
  private lastIngestFailure?: number;
  indexedSections(path: string): number | undefined {
    return this.useIndexProgress() ? this.progress.get(path)?.sections : this.sectionCounts.get(path);
  }

  private useIndexProgress(): string | undefined {
    const { milvusPath, provider, model } = this.options;
    try {
      const store = statSync(milvusPath, { bigint: true });
      if (!store.isFile() || !store.size) return undefined;
      // Bump the format version when embedding or chunk formation changes.
      const identity = [1, store.dev, store.ino, store.birthtimeNs, provider ?? "", model ?? ""].join(":");
      this.progress.useStore(identity);
      this.hasPersistentIndex = true;
      return identity;
    } catch { return undefined; }
  }

  indexedKey(path: string): string | undefined {
    if (this.useIndexProgress()) return this.progress.get(path)?.key ?? "";
    return this.hasPersistentIndex ? "" : undefined;
  }

  retainIndexedSources(paths: Set<string>): void {
    if (this.useIndexProgress()) this.progress.retain(paths);
  }

  flushIndexProgress(): void { this.progress.flush(); }

  get searching(): boolean {
    for (const request of this.pending.values()) if (request.op === "search") return true;
    return false;
  }
  private readonly budgets: MemorySidecarBudgets;

  constructor(private readonly options: MemorySidecarOptions) {
    this.budgets = { ...DEFAULT_MEMORY_BUDGETS, ...(options.budgets ?? {}) };
    this.progress = new KnowledgeIndexProgress(dirname(options.corpusDir), options.log);
  }

  get searchBudgetMs(): number { return this.budgets.searchMs; }

  get available(): boolean {
    return this.ready && !!this.child && !this.stopped;
  }

  recoveryStatus() {
    const available = this.available;
    const restartFailures = this.stableIndex(Date.now()) ? 0 : this.restarts;
    return {
      available,
      stopped: this.stopped,
      restart_failures: restartFailures,
      degraded: !this.stopped && !available && restartFailures >= QUICK_RESTART_FAILURE_LIMIT,
      ...(!this.stopped && !available && this.retryAt > 0
        ? { next_recovery_at: new Date(this.retryAt).toISOString() } : {}),
    };
  }

  private stableIndex(now: number): boolean {
    return this.available && this.wroteIndex && now - this.readyAt >= RECOVERY_INTERVAL_MS;
  }

  private noteIndexWrite(child: ChildProcessWithoutNullStreams, chunks: unknown): void {
    if (this.child === child && this.available && typeof chunks === "number" && chunks > 0) {
      this.wroteIndex = true;
    }
  }

  /** 已完成的宿主请求和 Python 后台入库，自宿主启动累计。 */
  ingestStatus() {
    return {
      ...(this.lastIngestSuccess === undefined ? {} : { last_ingest_success_at: new Date(this.lastIngestSuccess).toISOString() }),
      ...(this.lastIngestFailure === undefined ? {} : { last_ingest_failure_at: new Date(this.lastIngestFailure).toISOString() }),
      ingest_successes: this.ingestSuccesses,
      ingest_failures: this.ingestFailures,
    };
  }

  private recordIngest(ok: boolean): void {
    if (ok) {
      this.ingestSuccesses++;
      this.lastIngestSuccess = Date.now();
    } else {
      this.ingestFailures++;
      this.lastIngestFailure = Date.now();
    }
  }

  private logFailure(key: string, message: string): void {
    const log = this.options.log;
    if (!log) return;
    const now = Date.now();
    const previous = this.loggedFailures.get(key);
    if (previous !== undefined && now - previous < FAILURE_LOG_INTERVAL_MS) return;
    this.loggedFailures.delete(key);
    if (this.loggedFailures.size >= MAX_FAILURE_LOG_KEYS) {
      const oldest = this.loggedFailures.entries().next().value;
      // Keep recent keys so diverse failures cannot reopen a log flood.
      if (!oldest || now - oldest[1] < FAILURE_LOG_INTERVAL_MS) return;
      this.loggedFailures.delete(oldest[0]);
    }
    this.loggedFailures.set(key, now);
    log(message);
  }

  private logIndexError(error: string, path?: string): void {
    const reason = compactError(error);
    const key = path ? reason.replaceAll(path, "<path>") : reason;
    const label = path ? `记忆索引失败 ${path}` : "记忆检索旁路错误";
    this.logFailure(`error:${key}`, `${label}: ${reason}`);
  }

  private logRequestFailure(op: unknown, key: string, message: string): void {
    if (op === "ingest") this.logFailure(`ingest-request:${key}`, message);
    else this.options.log?.(message);
  }

  private logIngestTiming(child: ChildProcessWithoutNullStreams, payload: string, line: string): boolean {
    if (!payload.startsWith("{")) return false;
    let event;
    try { event = JSON.parse(payload); } catch { return false; }
    if (event?.event !== "memory_request" || event.op !== "ingest"
        || typeof event.outcome !== "string") return false;
    const ok = event.outcome === "ok";
    // Foreground requests are counted from replies or transport failure.
    if (event.id === null) {
      this.recordIngest(ok);
      if (ok) this.noteIndexWrite(child, event.chunks);
    }
    if (ok) return false;
    this.logFailure(`ingest-timing:${event.outcome.slice(0, 80)}`, `${DIAGNOSTIC_PREFIX}${line}`);
    return true;
  }

  private readDiagnostics(child: ChildProcessWithoutNullStreams): void {
    const diagnostics = createInterface({ input: child.stderr });
    let traceback: "reported" | "unreported" | undefined;
    diagnostics.on("line", (line) => {
      const text = line.trim();
      if (!text) return;
      if (text.startsWith(DIAGNOSTIC_PREFIX)) {
        traceback = undefined;
        if (this.logIngestTiming(child, text.slice(DIAGNOSTIC_PREFIX.length), text.slice(0, 1024))) return;
      } else {
        // PyMilvus writes the same exception to stderr before returning it in the protocol.
        const rpcError = RPC_ERROR.exec(text.replace(/\x1b\[[\d;]*m/g, ""));
        if (rpcError) {
          this.logIndexError(rpcError[1]);
          traceback = "reported";
          return;
        }
        if (TRACEBACK_HEADER.test(text)) {
          traceback ??= "unreported";
          return;
        }
        if (traceback) {
          if (line !== line.trimStart() || /^(?:During handling of the above exception|The above exception was the direct cause)/.test(text)) return;
          if (PYTHON_EXCEPTION.test(text)) {
            if (traceback === "unreported") this.logIndexError(text);
            return;
          }
          traceback = undefined;
        }
      }
      this.options.log?.(`${DIAGNOSTIC_PREFIX}${text.slice(0, 1024)}`);
    });
  }

  /** 拉起并等 ready。重复调用共用一个 boot;失败返回 false 不抛。 */
  start(): Promise<boolean> {
    if (this.available) return Promise.resolve(true);
    if (this.booting) return this.booting;
    if (this.stopped || Date.now() < this.retryAt
      || (this.child && this.terminating.has(this.child))) return Promise.resolve(false);
    this.booting = this.boot().finally(() => { this.booting = undefined; });
    return this.booting;
  }

  private async boot(): Promise<boolean> {
    const { options } = this;
    const args = [
      options.script, "--corpus", options.corpusDir, "--milvus", options.milvusPath,
      ...(options.provider ? ["--provider", options.provider] : []),
      ...(options.model ? ["--model", options.model] : []),
    ];
    const env = { ...process.env, ...(options.env ?? {}) };
    // Milvus Lite uses local gRPC. Desktop proxy settings must not route that
    // connection outside the machine; preserve all existing bypass entries.
    const noProxy = [...new Set([env.NO_PROXY ?? "", env.no_proxy ?? "", "localhost,127.0.0.1,::1"]
      .flatMap(value => value.split(",")).map(value => value.trim()).filter(Boolean))].join(",");
    env.NO_PROXY = env.no_proxy = noProxy;
    let child: ChildProcessWithoutNullStreams;
    try {
      child = options.spawnProcess
        ? options.spawnProcess(options.python, args, env)
        : spawn(options.python, args, { env, stdio: ["pipe", "pipe", "pipe"], detached: process.platform !== "win32" });
    } catch (error) {
      options.log?.(`记忆检索旁路拉不起来: ${String(error)}`);
      this.recordFailure();
      return false;
    }
    this.child = child;
    this.ready = false;
    const readyPromise = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), this.budgets.bootMs);
      const lines = createInterface({ input: child.stdout });
      lines.on("line", (line) => {
        let message: Record<string, unknown>;
        try {
          message = JSON.parse(line) as Record<string, unknown>;
        } catch {
          return;                         // 非协议行(依赖库偶尔往 stdout 吐)只丢它自己
        }
        if (message.id === 0) {
          if (this.child !== child || this.stopped || this.terminating.has(child)) return;
          if (message.ready === true) {
            clearTimeout(timer);
            this.ready = true;
            this.readyAt = Date.now();
            this.wroteIndex = false;
            resolve(true);
          } else if (message.error) {
            options.log?.(`记忆检索旁路启动失败: ${String(message.error)}`);
            clearTimeout(timer);
            resolve(false);
          }
          return;
        }
        const id = Number(message.id);
        const waiter = this.pending.get(id);
        if (!waiter) return;
        this.pending.delete(id);
        clearTimeout(waiter.timer);
        if (message.ok === true && (waiter.op === "ingest" || waiter.op === "reindex")) {
          this.noteIndexWrite(child, message.chunks);
        }
        waiter.resolve(message);
      });
      this.readDiagnostics(child);
      const fail = (message: string) => {
        if (this.child !== child || this.stopped || this.failedChildren.has(child)) return;
        options.log?.(message);
        clearTimeout(timer);
        this.failChild(child);
        resolve(false);
      };
      child.on("error", (error) => {
        fail(`记忆检索旁路进程错误: ${String(error)}`);
      });
      // When a killed child closes its pipe, write() reports EPIPE asynchronously.
      child.stdin.on("error", (error) => {
        fail(`记忆检索旁路输入管道关闭: ${String(error)}`);
      });
      child.on("exit", (code, signal) => {
        clearTimeout(timer);
        this.onExit(child, code, signal);
        resolve(false);
      });
      child.on("close", (code, signal) => {
        // spawn 失败可能只有 error/close，没有 exit。
        clearTimeout(timer);
        this.onExit(child, code, signal);
        resolve(false);
      });
    });
    const ok = await readyPromise;
    if (!ok) {
      this.failChild(child);
    }
    return ok;
  }

  private recordFailure(): void {
    const now = Date.now();
    // A process can answer health and index several small files before the same
    // large file kills it again. Only sustained uptime with an index write resets the failures.
    this.restarts = this.stableIndex(now) ? 1 : this.restarts + 1;
    this.retryAt = now + (this.restarts >= QUICK_RESTART_FAILURE_LIMIT
      ? RECOVERY_INTERVAL_MS : 100 * 2 ** (this.restarts - 1));
  }

  private signalChild(child: ChildProcessWithoutNullStreams, signal: NodeJS.Signals): void {
    // 独立进程组也包含旧版 Milvus 的子进程，不能只留下退出的 Python。
    if (process.platform !== "win32" && child.pid) {
      try { process.kill(-child.pid, signal); return; } catch { /* 测试或 Windows 使用单进程 */ }
    }
    try { child.kill(signal); } catch { /* 已退出 */ }
  }

  private terminateChild(child: ChildProcessWithoutNullStreams): void {
    if (this.terminating.has(child)) return;
    this.terminating.add(child);
    child.once("exit", () => this.signalChild(child, "SIGKILL"));
    this.signalChild(child, "SIGTERM");
    const timer = setTimeout(() => this.signalChild(child, "SIGKILL"), 1000);
    timer.unref();
    child.once("close", () => clearTimeout(timer));
  }

  private failChild(child: ChildProcessWithoutNullStreams): void {
    if (!this.failedChildren.has(child) && !this.stopped) {
      this.failedChildren.add(child);
      this.recordFailure();
    }
    if (this.child === child) {
      this.ready = false;
      this.finishPending();
      this.terminateChild(child);
    }
  }

  private onExit(
    child: ChildProcessWithoutNullStreams,
    code: number | null,
    signal: NodeJS.Signals | null,
  ): void {
    if (this.child !== child) return;
    this.signalChild(child, "SIGKILL");
    this.failChild(child);
    this.child = undefined;
    this.ready = false;
    this.finishPending();
    if (this.stopped) return;
    this.options.log?.(
      `记忆检索旁路退出(code=${code ?? "-"} signal=${signal ?? "-"}),`
      + (this.restarts < QUICK_RESTART_FAILURE_LIMIT ? `退避后按需重拉(连续失败 ${this.restarts} 次)`
        : `连续失败 ${this.restarts} 次，${RECOVERY_INTERVAL_MS / 60_000} 分钟后按需尝试恢复`));
  }

  private finishPending(): void {
    for (const [id, waiter] of this.pending) {
      clearTimeout(waiter.timer);
      waiter.resolve(undefined);
      this.pending.delete(id);
    }
  }

  private async request(
    payload: { op: string; [key: string]: unknown },
    budgetMs: number,
  ): Promise<Record<string, unknown> | undefined> {
    if (!(await this.start())) return undefined;
    const child = this.child;
    if (!child) return undefined;
    if (this.pending.size >= 128) {
      this.logRequestFailure(payload.op, "queue", `记忆检索队列繁忙，${String(payload.op)} 未入队`);
      return undefined;
    }
    const id = this.nextId++;
    const sentAt = Date.now();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.logRequestFailure(payload.op, "timeout",
          `记忆检索 id=${id} ${String(payload.op)} 超预算 ${budgetMs}ms,按不可用处理`);
        resolve(undefined);
      }, budgetMs);
      this.pending.set(id, { op: payload.op, resolve, timer });
      try {
        child.stdin.write(JSON.stringify({ id, ...payload, sent_at_ms: sentAt, deadline_ms: sentAt + budgetMs }) + "\n");
      } catch (error) {
        this.pending.delete(id);
        clearTimeout(timer);
        this.logRequestFailure(payload.op, "write", `记忆检索写入失败: ${String(error)}`);
        resolve(undefined);
      }
    });
  }

  async health(): Promise<boolean> {
    const reply = await this.request({ op: "health" }, this.budgets.healthMs);
    return reply?.ok === true;
  }

  /** 单条入库;失败只记日志——正本已经在 md 里,索引晚点重建也不丢。 */
  async ingest(path: string, budgetMs = this.budgets.ingestMs): Promise<boolean> {
    const before = knowledgeFileStamp(path);
    if (!await this.start()) return false;
    const store = this.useIndexProgress();
    const stamp = store && before === knowledgeFileStamp(path) ? before : undefined;
    let key: string | undefined;
    if (stamp) {
      try { key = path + ":" + createHash("sha256").update(readFileSync(path)).digest("hex"); }
      catch { /* The sidecar can still read the source. */ }
    }
    const reply = await this.request({ op: "ingest", path }, budgetMs);
    const ok = reply?.ok === true;
    this.recordIngest(ok);
    if (ok && typeof reply.sections === "number") {
      this.sectionCounts.set(path, reply.sections);
      if (stamp && key && stamp === knowledgeFileStamp(path) && store === this.useIndexProgress()) {
        this.progress.remember(path, { stamp, key, sections: reply.sections });
      }
    }
    if (reply?.error) this.logIndexError(String(reply.error), path);
    return ok;
  }

  async reindex(): Promise<number | undefined> {
    const reply = await this.request({ op: "reindex" }, this.budgets.bootMs);
    return reply?.ok === true ? Number(reply.chunks ?? 0) : undefined;
  }

  /** 删除指定来源的全部索引块；只有旁路确认成功才返回 true。 */
  async remove(path: string): Promise<boolean> {
    this.sectionCounts.delete(path);
    if (this.useIndexProgress()) this.progress.forget(path);
    const reply = await this.request({ op: "remove", path }, this.budgets.ingestMs);
    if (reply?.error) this.options.log?.(`知识索引删除失败：${String(reply.error)}`);
    return reply?.ok === true;
  }

  async search(input: {
    query: string; repo: string; pathPrefix?: string; limit?: number;
    sources?: Array<{ id: string; path: string }>;
  }): Promise<MemorySearchResults | undefined> {
    if (!await this.start()) return undefined;
    const store = this.useIndexProgress();
    const sources = input.sources?.map(source => {
      const stamp = store ? this.progress.get(source.path)?.stamp : undefined;
      return stamp ? { ...source, indexed_file: stamp } : source;
    });
    const reply = await this.request({
      op: "search", query: input.query, repo: input.repo,
      ...(sources ? { sources, schedule_missing: false } : {}),
      path_prefix: input.pathPrefix ?? "", limit: Math.min(input.limit ?? 8, 20),
    }, this.budgets.searchMs);
    if (reply?.error) this.options.log?.(`知识检索查询失败：${String(reply.error).slice(0, 400)}`);
    if (!reply || reply.error || !Array.isArray(reply.hits)) return undefined;
    const hits: MemorySearchResults = (reply.hits as MemorySearchHit[]).filter((hit) => typeof hit.id === "string");
    if (typeof reply.pending_sources === "number" && reply.pending_sources > 0) {
      hits.pendingSources = reply.pending_sources;
    }
    return hits;
  }

  async expand(memoryId: string): Promise<string | undefined> {
    const reply = await this.request(
      { op: "expand", memory_id: memoryId }, this.budgets.expandMs);
    return reply?.ok === true && typeof reply.content === "string"
      ? reply.content : undefined;
  }

  stop(): void {
    this.progress.flush();
    this.stopped = true;
    const child = this.child;
    this.child = undefined;
    this.ready = false;
    this.finishPending();
    if (child) {
      try { child.stdin.end(); } catch { /* 已死 */ }
      this.terminateChild(child);
    }
  }
}
