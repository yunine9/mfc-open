import { readICodeSkillName } from "./taskContainerTools.ts";
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, closeSync, constants, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { assertRegularMaterial, atomicWrite, containedWorkSubdir } from "./taskWorkMaterials.ts";
import { createICodeContainerShell, resolveICodeDocker } from "./icodeContainerShell.ts";
import { parse, stringify } from "yaml";
import { resolveICodeModelBinding, type ICodeModelBinding } from "./icodeModelBinding.ts";
import { icodePermissionResponse, installICodeToolGuard, usesICodeContainerFiles } from "./icodePermissions.ts";
import { createICodeContainerFileTool } from "./icodeContainerFiles.ts";
export { resolveICodeModelBinding } from "./icodeModelBinding.ts";
import type { WaitingRecord } from "./humanGate.ts";
import { readNativeSessionState, resolveICodeSessionDir } from "./icodeMutationsAdapter.ts";
import { interruptionReceipt, interventionWireText, type ICodeInterventionAttempt } from "./icodeInterventionDelivery.ts";
import type { QueuedInterventionItem } from "./unifiedIntervention.ts";
import { renderAgentDecision } from "./ownerDecisionContext.ts";
import { clarificationDecisionReminder } from "./requirementDecisionReminder.ts";
import { isFinalCodeReview } from "./reviewDecisionContract.ts";
import { deliveredInterventionIds, validateEvent, type SemanticEvent, type SemanticEventKind } from "./semanticEvents.ts";
import {
  answersOf,
  ensureLoopbackDirect,
  HUMAN_FACING_STYLE,
  validateAskUserQuestionInput,
  type CloudSessionOptions,
  type Outcome,
} from "./sessionDriver.ts";

interface JsonRpcMessage {
  jsonrpc: "2.0";
  id?: number | string | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

interface PiToolLike {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
  promptGuidelines?: string[];
  execute: (
    toolCallId: string,
    params: Record<string, unknown>,
    signal?: AbortSignal,
    onUpdate?: unknown,
    ctx?: unknown,
  ) => Promise<{ content?: Array<{ type?: string; text?: string }>; isError?: boolean } | string>;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

export interface ICodeContainerExecConfig {
  containerName: string;
  user?: string;
  icodeBin?: string;
  mcpHost?: string;
  dockerBin?: string;
}

export interface ICodeSpawnSpec {
  command: string;
  args: string[];
  cwd: string;
  mcpBindHost: string;
  mcpClientHost: string;
  inContainer: boolean;
}

function deferred<T>(): Deferred<T> {
  let resolveFn!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolveFn = r));
  return { promise, resolve: resolveFn };
}

export function detectICodeBinary(): string {
  const candidates = [
    process.env.ICODE_BIN,
    join(homedir(), ".local", "bin", "icode"),
    "/usr/local/bin/icode",
    "/opt/homebrew/bin/icode",
  ].filter((v): v is string => Boolean(v));
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return "icode";
}

/**
 * 解析本机 iCode 当前激活的模型 ID 与版本（供 /launch-options 与启动日志如实展示）。
 * 纯本地读文件，无网络请求，读不到时回退默认值。
 */
export function detectICodeDefaultModel(options?: {
  settingsFiles?: string[];
  env?: NodeJS.ProcessEnv;
  binPath?: string;
}): { provider: string; model: string; version?: string } {
  const env = options?.env ?? process.env;
  const explicit = (env.ICODE_MODEL ?? env.CHRYS_MODEL_PROFILE ?? "").trim();
  let model = explicit;

  if (!model) {
    const settingsFiles = options?.settingsFiles ?? [
      join(homedir(), ".chrys", "settings.yaml"),
      join(homedir(), "Library", "Application Support", "chrys", "settings.yaml"),
      join(homedir(), ".config", "chrys", "settings.yaml"),
    ];
    for (const file of settingsFiles) {
      if (!existsSync(file)) continue;
      try {
        const text = readFileSync(file, "utf8");
        const parsed = parse(text);
        const active = parsed?.active_model_id ?? parsed?.model?.profile?.active;
        if (typeof active === "string" && active.trim()) { model = active.trim(); break; }
        const direct = text.match(/^\s*model\.profile\.active\s*:\s*["']?([^"'\n#]+)["']?/m);
        if (direct?.[1]?.trim()) {
          model = direct[1].trim();
          break;
        }
        const nested = text.match(/profile\s*:\s*\n(?:\s+#.*\n|\s+[a-zA-Z0-9_.-]+\s*:.*\n)*?\s+active\s*:\s*["']?([^"'\n#]+)["']?/m);
        if (nested?.[1]?.trim()) {
          model = nested[1].trim();
          break;
        }
      } catch {
        // ignore unreadable settings file
      }
    }
  }

  let version: string | undefined;
  const bin = options?.binPath ?? detectICodeBinary();
  if (existsSync(bin)) {
    const res = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 5000 });
    if (res.status === 0 && res.stdout.trim()) {
      version = res.stdout.trim().split("\n")[0]?.trim();
    }
  }

  return {
    provider: "icode",
    model: model || "icode-default",
    version,
  };
}

/** 默认由宿主 iCode 保管模型凭据和会话，业务命令仍交给任务容器。 */
export function buildICodeSpawnSpec(options: {
  cwd: string;
  agentProfile: string;
  icodeBin: string;
  containerExec?: ICodeContainerExecConfig;
  env?: NodeJS.ProcessEnv;
}): ICodeSpawnSpec {
  const cwd = resolve(options.cwd);
  const env = options.env ?? process.env;

  if (options.containerExec?.containerName && env.ICODE_RUN_INSIDE_CONTAINER === "1") {
    const containerBin = options.containerExec.icodeBin ?? env.ICODE_CONTAINER_BIN ?? "icode";
    const args = ["exec", "-i"];
    if (options.containerExec.user?.trim()) {
      args.push("--user", options.containerExec.user.trim());
    }
    args.push(
      "-w",
      cwd,
      options.containerExec.containerName,
      containerBin,
      "acp",
      "--agent",
      options.agentProfile,
      "--approval",
      "auto",
      "-C",
      cwd,
    );
    return {
      command: resolveICodeDocker(env, options.containerExec.dockerBin),
      args,
      cwd,
      mcpBindHost: "0.0.0.0",
      mcpClientHost: options.containerExec.mcpHost ?? env.ICODE_CONTAINER_MCP_HOST ?? "host.docker.internal",
      inContainer: true,
    };
  }

  return {
    command: options.icodeBin,
    args: ["acp", "--agent", options.agentProfile, "--approval", "auto", "-C", cwd],
    cwd,
    mcpBindHost: "127.0.0.1",
    mcpClientHost: "127.0.0.1",
    inContainer: false,
  };
}

function canonicalToolName(raw: string, kind: unknown, input: Record<string, unknown>): string {
  if (kind === "execute") return "Bash";
  if (kind === "read") return "Read";
  if (kind === "edit") return "old_string" in input || "oldText" in input ? "Edit" : "Write";
  const lower = raw.toLowerCase();
  if (lower.includes("bash") || lower.includes("shell") || lower === "run_command") return "Bash";
  if (lower === "read" || lower === "read_file") return "Read";
  if (lower === "edit" || lower === "edit_file") return "Edit";
  if (lower === "write" || lower === "write_file") return "Write";
  if (lower.includes("grep") || lower.includes("search")) return "Grep";
  if (lower.includes("glob") || lower.includes("find")) return "Find";
  return raw;
}

function extractTextFromUpdateContent(content: unknown): string {
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const item of content) {
    if (!item || typeof item !== "object") continue;
    const inner = (item as { content?: { text?: string }; text?: string }).content ?? item;
    if (typeof (inner as { text?: string }).text === "string") {
      parts.push((inner as { text: string }).text);
    }
  }
  return parts.join("\n");
}

function isBridgedMcpToolTitle(title: string): boolean {
  return title.includes("maeflow-host") || title.includes("maeflow_host");
}

export function isICodeEngineEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = (env.MFC_AGENT_ENGINE ?? env.MAE_FLOW_AGENT_ENGINE ?? "").trim().toLowerCase();
  return flag === "icode" || flag === "icode-acp";
}

export interface ICodeSkillSummary {
  name: string;
  description: string;
  source?: string;
}

function parseSkillFrontmatter(skillMdPath: string, fallbackName: string): { name: string; description: string } {
  try {
    const raw = readFileSync(skillMdPath, "utf8").slice(0, 4096);
    const fm = raw.match(/^---\s*\n([\s\S]*?)\n---/);
    const block = fm?.[1] ?? "";
    const nameMatch = block.match(/^\s*name\s*:\s*["']?([^"'\n#]+?)["']?\s*$/m);
    const descMatch = block.match(/^\s*description\s*:\s*["']?([^\n]+?)["']?\s*$/m);
    const name = (nameMatch?.[1] ?? fallbackName).trim() || fallbackName;
    const description = (descMatch?.[1] ?? "").replace(/^["']|["']$/g, "").trim();
    return { name, description };
  } catch {
    return { name: fallbackName, description: "" };
  }
}

export function scanICodeSkillDir(dir: string, sourceLabel: string): ICodeSkillSummary[] {
  if (!dir || !existsSync(dir)) return [];
  const results: ICodeSkillSummary[] = [];
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const skillMd = join(dir, entry.name, "SKILL.md");
      if (!existsSync(skillMd)) continue;
      const { name, description } = parseSkillFrontmatter(skillMd, entry.name);
      results.push({ name, description, source: sourceLabel });
    }
  } catch {
    // fail-open
  }
  return results;
}

/**
 * 将平台侧团队 Skill 目录无侵入软链到 iCode 原生自动发现目录（~/.chrys/skills），
 * 避免污染任务仓库 git 状态；已有同名真实用户 Skill 时绝不覆盖。
 */
const RUNTIME_ENV = [
  "PATH", "LANG", "LC_ALL", "LC_CTYPE", "TERM", "TMPDIR", "USER", "LOGNAME", "SystemRoot", "COMSPEC",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "no_proxy", "SSL_CERT_FILE",
  "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE",
] as const;

function sessionEnvironment(home: string, overrides?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...Object.fromEntries(RUNTIME_ENV.map(key => [key, process.env[key]])), ...overrides, HOME: home };
}

function populateSessionSkills(home: string, options: CloudSessionOptions): void {
  const links = new Map<string, string>();
  const addSkill = (source: string) => {
    const name = readICodeSkillName(source);
    if (name) links.set(name, resolve(source));
  };
  for (const root of [join(homedir(), ".chrys", "skills"), options.hostSkillsDir]) {
    if (!root || !existsSync(root)) continue;
    for (const entry of readdirSync(root)) {
      addSkill(join(root, entry));
    }
  }
  for (const entry of options.repositorySkillPaths ?? []) {
    const source = entry.endsWith("/SKILL.md") ? dirname(entry) : entry;
    addSkill(source);
  }
  const directory = containedWorkSubdir(home, [".chrys", "skills"], 0o700);
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) rmSync(join(directory, entry.name));
  }
  for (const [name, source] of links) {
    if (!lstatSync(join(directory, name), { throwIfNoEntry: false })) symlinkSync(source, join(directory, name), "dir");
  }
}

export interface ICodeSessionTestHooks {
  spawnCommandOverride?: { command: string; args: string[] };
}

/**
 * Drop-in CloudSession implementation powered by real iCode 0.38+ ACP.
 *
 * 保壳换芯完整实现：
 * - 对外与 Pi 版 CloudSession 保持 100% 同契约（覆盖主会话 + 全部专项只读/总结/检视子会话）；
 * - 临时 HTTP MCP 桥自带每会话随机 Bearer 鉴权密钥，零改动透传 extraTools + AskUserQuestion；
 * - 支持 Docker 容器 `--user <uid:gid>` 同 UID 执行，容器内零凭据、零属主冲突；
 * - 完整支持行内批注（annotation_ids / annotation_revisions）、afterFileMutation、流式输出与安全 abort。
 */
export class ICodeCloudSession {
  private readonly options: CloudSessionOptions;
  private readonly sessionId: string;
  private readonly icodeBin: string;
  private readonly sessionIdFile: string;
  private readonly extraTools = new Map<string, PiToolLike>();
  private readonly mcpSecret = randomBytes(16).toString("hex");
  private readonly testHooks?: ICodeSessionTestHooks;

  private proc!: ChildProcessWithoutNullStreams;
  private mcpServer: Server | null = null;
  private mcpUrl = "";
  private acpSessionId = "";
  private resumedExisting = false;
  private nextRpcId = 1;
  private stdoutBuffer = "";
  private readonly pendingRpc = new Map<number | string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private readonly pausedSubAgents = new Map<string, "retry" | "abort">();
  private readonly shellToken = randomBytes(24).toString("hex");
  private containerShell?: ReturnType<typeof createICodeContainerShell>;
  private inContainer = false;

  private processClosed?: Promise<void>;
  private readonly connectionAbort = new AbortController();
  private turnInFlight = false;
  private pendingTurn?: Promise<Outcome>;
  private waitingSignal = deferred<Outcome>();
  private waitingRecord?: WaitingRecord;
  private readonly decisionResolvers = new Map<string, Array<(text: string) => void>>();
  private readonly hostRaised = new Set<string>();
  private readonly queuedSteers: Array<{ text: string; extra: Record<string, unknown> }> = [];
  private promptSteers: typeof this.queuedSteers = [];
  private readonly seenAcpTools = new Map<string, { name: string; input: Record<string, unknown>; finished: boolean }>();
  private readonly pendingKernel = new Set<Promise<void>>();
  private readonly kernelFailures: string[] = [];

  private currentAssistantChunks = "";
  private lastAssistantText = "";
  private turnActivity = 0;
  private turnReceivedStreamUsage = false;
  private firstPromptSent = false;
  private aborted = false;
  private disposed = false;

  get isIdle(): boolean {
    return !this.turnInFlight && !this.waitingRecord;
  }

  private readonly roleRoot: string;
  private readonly icodeHome: string;
  private readonly role: string;
  private readonly handshakeTimeoutMs: number;
  private readonly controlTimeoutMs: number;
  private readonly injections = new Map<string, (consumed: boolean) => void>();
  private currentModelId?: string;
  private bindingSessionId?: string;
  private readonly binding?: Extract<ICodeModelBinding, { compatible: true }>;

  private constructor(options: CloudSessionOptions, testHooks?: ICodeSessionTestHooks, binding?: ICodeModelBinding) {
    this.options = options;
    this.testHooks = testHooks;
    this.sessionId = options.sessionId ?? "main";
    this.icodeBin = options.icodeBin ?? detectICodeBinary();
    this.binding = binding?.compatible ? binding : undefined;
    const role = this.role = options.sessionRole ?? options.sessionId?.split(":")[0] ?? "main";
    const agentRoot = options.icodeAgentDir ?? options.agentDir;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(role)) throw new Error("会话角色名称无效");
    this.roleRoot = role === "main" ? agentRoot : join(agentRoot, "roles", role);
    this.icodeHome = join(this.roleRoot, "icode-home");
    this.sessionIdFile = join(this.roleRoot, "icode-session-id.txt");
    const deadline = options.handshakeTimeoutMs;
    this.handshakeTimeoutMs = deadline && Number.isFinite(deadline) && deadline > 0 ? deadline : 30_000;
    const control = options.controlTimeoutMs;
    this.controlTimeoutMs = control && Number.isFinite(control) && control > 0 ? control : 3_000;

    const allowed = options.allowedTools ? new Set(options.allowedTools) : null;
    for (const raw of options.extraTools ?? []) {
      const tool = raw as PiToolLike;
      if (!tool || typeof tool.name !== "string" || typeof tool.execute !== "function") continue;
      if (allowed && !allowed.has(tool.name)) continue;
      this.extraTools.set(tool.name, tool);
    }
    const containerFiles = createICodeContainerFileTool(options, this.connectionAbort.signal);
    if (containerFiles) this.extraTools.set(containerFiles.name, containerFiles);
  }

  static async create(options: CloudSessionOptions, testHooks?: ICodeSessionTestHooks, binding?: ICodeModelBinding): Promise<ICodeCloudSession> {
    ensureLoopbackDirect();
    const resolved = binding ?? (testHooks || options.icodeBin ? undefined : resolveICodeModelBinding(options));
    if (resolved && !resolved.compatible && !options.icodeBin) throw new Error(resolved.reason);
    const driver = new ICodeCloudSession(options, testHooks, resolved);
    try {
      options.onCreating?.({ cancel: () => driver.dispose() });
      driver.assertConnecting();
      const spawnSpec = driver.resolveSpawnSpec();
      driver.prepareHome();
      await driver.startMcpBridge(spawnSpec.mcpBindHost, spawnSpec.mcpClientHost);
      driver.assertConnecting();
      if (!spawnSpec.inContainer) installICodeToolGuard(driver.icodeHome, new URL("/permission", driver.mcpUrl).href, driver.shellToken);
      await driver.connectAcp(spawnSpec);
      driver.assertConnecting();
    } catch (error) {
      driver.dispose();
      await driver.processClosed;
      throw error;
    }
    options.transcript.mainSessionId = driver.sessionId;
    return driver;
  }

  private assertConnecting(): void {
    if (this.disposed) throw new Error("iCode 会话连接已取消");
  }

  private prepareHome(): void {
    const root = this.options.icodeAgentDir ?? this.options.agentDir;
    mkdirSync(root, { recursive: true, mode: 0o700 });
    if (!lstatSync(root).isDirectory()) throw new Error("会话运行目录必须是真实目录");
    const chrys = containedWorkSubdir(root,
      [...(this.role === "main" ? [] : ["roles", this.role]), "icode-home", ".chrys"], 0o700);
    const pyapp = process.platform === "darwin" ? join("Library", "Application Support", "pyapp") : join(".local", "share", "pyapp");
    const cache = join(homedir(), pyapp), link = join(this.icodeHome, pyapp);
    if (existsSync(cache) && !lstatSync(link, { throwIfNoEntry: false })) {
      containedWorkSubdir(this.icodeHome, dirname(pyapp).split(sep), 0o700);
      symlinkSync(cache, link, "dir");
    }
    populateSessionSkills(this.icodeHome, this.options);
    if (this.binding) {
      const models = containedWorkSubdir(chrys, ["models"], 0o700);
      const file = `${this.binding.profileId}.yaml`;
      for (const name of readdirSync(models)) if (name !== file && /\.ya?ml$/i.test(name)) rmSync(join(models, name));
      atomicWrite(join(models, file), this.binding.profileYaml, 0o600);
      atomicWrite(join(chrys, "settings.yaml"), stringify({
        active_model_id: this.binding.profileId, model: { profile: { active: this.binding.profileId } },
        workdir: { config_enabled: false, hooks_enabled: false, skills_enabled: false },
      }), 0o600);
    }
  }

  private resolveSpawnSpec(): ICodeSpawnSpec {
    const isReadOnlyAux =
      this.options.allowHumanQuestions === false &&
      Boolean(this.options.allowedTools) &&
      !this.options.allowedTools!.some((t) => /^(?:bash|write|edit)$/i.test(t));
    const defaultProfile = isReadOnlyAux ? "Explore" : (process.env.ICODE_AGENT_PROFILE ?? "Code");
    return buildICodeSpawnSpec({
      cwd: this.options.workspace,
      agentProfile: defaultProfile,
      icodeBin: this.icodeBin,
      containerExec: this.options.containerExec,
      // 凭据和会话文件留在宿主私有目录，任务容器只接收业务命令。
      env: { ...process.env, ICODE_RUN_INSIDE_CONTAINER: undefined },
    });
  }

  finalReply(): string {
    return this.lastAssistantText;
  }

  markRequirementTurnCompleted(): boolean {
    return !this.aborted && this.isIdle && this.queuedSteers.length === 0 && !this.options.interventions?.list().some(item => !item.icode_attempt);
  }

  // ---- Lifecycle ----

  async start(userMessage: string): Promise<Outcome> {
    if (this.resumedExisting) return this.startResume(userMessage);
    this.emit("session_started", this.sessionId, { resume: false });
    return this.runTurn(userMessage);
  }

  async startResume(userMessage: string): Promise<Outcome> {
    this.emit("session_started", this.sessionId, { resume: true });
    return this.runTurn(userMessage);
  }

  async continueWith(text: string): Promise<Outcome> {
    return this.runTurn(text);
  }

  injectDecision(record: WaitingRecord): string | undefined {
    const reminder = this.decisionReminder(record, true);
    this.emit("human_decision", this.sessionId, {
      waiting_id: record.waiting_id,
      state_version: record.state_version,
      decision: record.decision,
      notes: record.notes,
    });
    const finished = this.emit("tool_finished", this.sessionId, {
      call_id: record.call_id,
      name: "AskUserQuestion",
      input: record.question,
      is_error: false,
      result: renderAgentDecision(record, { tsFlow: this.options.tsRequirementFlow }),
      answers: answersOf(record, record),
      ...(reminder ? { clarification_reminder: true } : {}),
    });
    this.trackKernelHook(this.options.hostHooks?.postTool?.(finished));
    return reminder;
  }

  async steer(text: string, extra: Record<string, unknown> = {}): Promise<void> {
    if (!this.canAcceptInterventions()) return;
    const accepted = () => this.emit("user_message", this.sessionId, { text, via: "interrupt", ...extra });
    if (this.turnInFlight && this.acpSessionId) {
      await this.inject(interventionWireText(text, randomUUID()), consumed => {
        if (consumed) accepted();
        else this.queuedSteers.push({ text, extra });
      });
    } else {
      this.queuedSteers.push({ text, extra });
    }
  }

  private promptInterventions: readonly QueuedInterventionItem[] = [];

  isSendingIntervention(id: string): boolean {
    const attempt = this.options.interventions?.list().find(item => item.id === id)?.icode_attempt;
    return (this.turnInFlight && attempt?.session_id === this.acpSessionId && !!attempt)
      || this.promptInterventions.some(item => item.id === id);
  }

  private saveAttempts(items: readonly QueuedInterventionItem[], attempts: ReadonlyMap<string, ICodeInterventionAttempt | undefined>): void {
    if (this.options.interventions?.saveAttempts) this.options.interventions.saveAttempts(attempts);
    else for (const item of items) item.icode_attempt = attempts.get(item.id);
  }

  async sendQueuedIntervention(id: string): Promise<boolean> {
    const item = this.options.interventions?.list().find(entry => entry.id === id);
    if (!item || item.icode_attempt || !this.canAcceptInterventions() || !this.turnInFlight
      || !this.acpSessionId || this.waitingRecord || this.isSendingIntervention(id)) return false;
    const attempt = { session_id: this.acpSessionId, token: randomUUID() };
    this.saveAttempts([item], new Map([[id, attempt]]));
    return this.inject(interventionWireText(item.text, attempt.token), consumed => {
      const current = this.options.interventions?.list().find(entry => entry.id === id);
      if (current?.icode_attempt?.token !== attempt.token) return;
      if (consumed) this.consumeInterventions([current]);
      else this.saveAttempts([current], new Map([[id, undefined]]));
    });
  }

  private async inject(text: string, accept: (consumed: boolean) => void): Promise<boolean> {
    const receipt = deferred<boolean>();
    this.injections.set(text, consumed => {
      try {
        const current = this.canAcceptInterventions();
        if (current) accept(consumed);
        receipt.resolve(consumed && current);
      } catch (error) {
        receipt.resolve(false);
        this.options.log?.(`任务 ${this.options.taskId} 未能保存 iCode 插话回执：${String(error)}`);
      }
    });
    // iCode 0.38 的 RPC 成功只表示接收请求，真正的消费结果走独立通知。
    void this.sendRpc("_session/inject", { sessionId: this.acpSessionId, text }, this.controlTimeoutMs)
      .catch(error => {
        if (/^iCode ACP .*No active turn to inject into/.test(String((error as Error).message))) {
          this.finishInjection(text, false);
        }
        this.options.log?.(`任务 ${this.options.taskId} 正在等待 iCode 确认插话：${String(error)}`);
      });
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([receipt.promise, new Promise<false>(resolve => {
        deadline = setTimeout(() => resolve(false), this.controlTimeoutMs).unref();
      })]);
    } finally { clearTimeout(deadline); }
  }

  private finishInjection(text: string, consumed: boolean): void {
    const accept = this.injections.get(text);
    this.injections.delete(text);
    accept?.(consumed);
  }

  private canAcceptInterventions(): boolean {
    return !this.aborted && !this.disposed && (this.options.interventions?.isCurrent?.() ?? true);
  }

  private consumeInterventions(items: readonly QueuedInterventionItem[]): boolean {
    if (!items.length || !this.canAcceptInterventions()) return false;
    const queued = new Set(this.options.interventions?.list().map(item => item.id));
    items = items.filter(item => queued.has(item.id));
    if (!items.length) return false;
    const delivered = deliveredInterventionIds(this.options.eventLog.replay());
    for (const item of items) if (!delivered.has(item.id)) this.emit("user_message", this.sessionId, interruptionReceipt(item));
    this.options.interventions?.consume(items.map(item => item.id));
    return true;
  }

  private acceptPromptInterventions(): void {
    if (this.turnInFlight && this.canAcceptInterventions()) {
      for (const { text, extra } of this.promptSteers) this.noteUserMessage(text, extra);
      this.consumeInterventions(this.promptInterventions);
    }
    this.promptSteers = [];
    this.promptInterventions = [];
  }

  /** 直接调用 iCode ACP `skills/list` 获取当前会话已加载的 Skill 列表（供输入框 `/` 命令补全）。 */
  async listSkills(): Promise<ICodeSkillSummary[]> {
    if (!this.acpSessionId || this.disposed) return [];
    try {
      const raw = (await this.sendRpc("_skills/list", { sessionId: this.acpSessionId }, this.controlTimeoutMs)) as {
        skillDetails?: Array<{ name?: string; description?: string; source?: string }>;
      } | null;
      const details = Array.isArray(raw?.skillDetails) ? raw.skillDetails : [];
      return details
        .filter((item) => typeof item?.name === "string" && item.name.trim())
        .map((item) => ({
          name: item.name!.trim(),
          description: typeof item.description === "string" ? item.description.trim() : "",
          source: typeof item.source === "string" ? item.source : "session",
        }));
    } catch {
      return [];
    }
  }

  noteUserMessage(text: string, extra: Record<string, unknown>): void {
    this.emit("user_message", this.sessionId, { text, via: "interrupt", ...extra });
  }

  notePushFileList(payload: Record<string, unknown>): void {
    this.emit("push_file_list", "main", payload);
  }

  noteCodecheckProgress(text: string): void {
    this.emit("codecheck_progress", "codecheck", { text });
  }

  pendingSteers(): string[] {
    return this.queuedSteers.map(item => item.text);
  }

  takeUndeliveredSteers(): string[] {
    return this.queuedSteers.splice(0).map(item => item.text);
  }

  private attachDecisionWaiter(callId: string): Promise<string> {
    return new Promise<string>((resolve) => {
      const list = this.decisionResolvers.get(callId) ?? [];
      list.push(resolve);
      this.decisionResolvers.set(callId, list);
    });
  }

  private resolveDecisionWaiters(callId: string, answerText: string): void {
    const waiters = this.decisionResolvers.get(callId) ?? [];
    this.decisionResolvers.delete(callId);
    for (const resolve of waiters) resolve(answerText);
  }

  awaitHostDecision(record: WaitingRecord): Promise<string> {
    if (record.status === "resolved") return Promise.resolve(renderAgentDecision(record, { tsFlow: this.options.tsRequirementFlow }));
    if (record.status === "superseded") {
      return Promise.resolve("这张卡已因用户接管代码现场而失效,按最新现场继续。");
    }
    this.hostRaised.add(record.call_id);
    this.waitingRecord = record;
    const decision = this.attachDecisionWaiter(record.call_id);
    this.waitingSignal.resolve({ status: "waiting_for_human", waiting: { ...record } });
    return decision;
  }

  async resumeWithDecision(record: WaitingRecord, parkedReplay?: string): Promise<Outcome> {
    const waiting = this.waitingRecord;
    if (!waiting) throw new Error("没有等待中的人工节点,无决定可回注");
    const waiters = this.decisionResolvers.get(waiting.call_id);
    if (!waiters?.length) throw new Error(`没有挂起的决定通道: ${waiting.call_id}`);

    this.emit("human_decision", this.sessionId, {
      waiting_id: record.waiting_id,
      state_version: record.state_version,
      decision: record.decision,
      notes: record.notes,
    });

    const reminder = this.hostRaised.has(waiting.call_id) ? undefined : this.decisionReminder(record);
    const answerText = [renderAgentDecision(record, { tsFlow: this.options.tsRequirementFlow }), parkedReplay, reminder].filter(Boolean).join("\n\n");
    if (this.hostRaised.has(waiting.call_id)) {
      this.hostRaised.delete(waiting.call_id);
    } else {
      const finished = this.emit("tool_finished", this.sessionId, {
        call_id: waiting.call_id,
        name: "AskUserQuestion",
        input: waiting.question,
        is_error: false,
        result: answerText,
        answers: answersOf(record, waiting),
        ...(reminder ? { clarification_reminder: true } : {}),
      });
      this.trackKernelHook(this.options.hostHooks?.postTool?.(finished));
    }

    this.waitingRecord = undefined;
    this.waitingSignal = deferred<Outcome>();
    this.resolveDecisionWaiters(waiting.call_id, answerText);

    const outcome = await Promise.race([this.pendingTurn!, this.waitingSignal.promise]);
    return this.settle(outcome);
  }

  private decisionReminder(record: WaitingRecord, replaying = false): string | undefined {
    if (!this.options.managedRequirementWorkflow || this.options.tsRequirementFlow) return;
    const reminder = clarificationDecisionReminder(
      this.options.workspace,
      this.options.humanGate,
      record,
      (step) => this.options.currentStep?.(step) ?? "",
    );
    if (!reminder || !replaying) return reminder;
    try {
      if (
        !this.options.eventLog
          .replay()
          .some(
            (event) =>
              event.kind === "tool_finished" &&
              event.sessionId === this.sessionId &&
              event.payload.call_id === record.call_id &&
              event.payload.clarification_reminder === true,
          )
      ) {
        return reminder;
      }
    } catch {
      // fail-open
    }
  }

  async abort(): Promise<void> {
    this.aborted = true;
    for (const callId of [...this.decisionResolvers.keys()]) {
      this.resolveDecisionWaiters(callId, "[mae-flow-cloud] 会话已由宿主中止，人工待办仍保留");
    }
    this.waitingRecord = undefined;
    if (this.acpSessionId && this.proc && !this.proc.killed) {
      try {
        this.sendNotification("session/cancel", { sessionId: this.acpSessionId });
      } catch {
        // ignore broken pipe
      }
    }
    if (this.pendingTurn) {
      await Promise.race([
        this.pendingTurn.catch(() => undefined),
        new Promise<void>((r) => setTimeout(r, 2000).unref()),
      ]);
    }
    try { await this.flushKernel(); }
    finally { this.dispose(); await this.processClosed; }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.connectionAbort.abort();
    this.injections.clear();
    for (const request of this.pendingRpc.values()) request.reject(new Error("iCode 会话已关闭"));
    this.pendingRpc.clear();
    for (const callId of [...this.decisionResolvers.keys()]) {
      this.resolveDecisionWaiters(callId, "[mae-flow-cloud] 会话已关闭");
    }
    this.decisionResolvers.clear();
    const proc = this.proc;
    if (proc) {
      proc.stdin.end();
      const signal = (name: NodeJS.Signals) => {
        if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null) return;
        try {
          if (process.platform === "win32") proc.kill(name);
          else process.kill(-proc.pid, name);
        } catch { /* 进程已退出。 */ }
      };
      if (!this.acpSessionId) signal("SIGKILL");
      else {
        signal("SIGTERM");
        const timer = setTimeout(() => signal("SIGKILL"), 500).unref();
        proc.once("exit", () => clearTimeout(timer));
      }
    }
    if (this.mcpServer) {
      try {
        this.mcpServer.close();
        this.mcpServer.closeAllConnections();
      } catch {
        // ignore
      }
      this.mcpServer = null;
    }
    if (this.containerShell) rmSync(this.containerShell.directory, { recursive: true, force: true });
  }

  // ---- Turn Execution ----

  private composePrompt(userMessage: string): string {
    const queued = this.promptSteers;
    const parts: string[] = [];

    if (!this.firstPromptSent && !this.resumedExisting) {
      const systemBits: string[] = [];
      const slim = this.options.tsRequirementFlow === true
        && Boolean(this.options.requirementWorkflow || this.options.managedRequirementWorkflow);
      if (this.options.humanFacing) {
        systemBits.push(slim ? "全程使用简体中文直接清晰沟通，不暴露内部术语。" : HUMAN_FACING_STYLE);
      }
      if (this.options.additionalSystemInstructions?.length && !slim) {
        systemBits.push(...this.options.additionalSystemInstructions);
      }
      // 上下文压缩与记忆管理全权交给 iCode 原生能力，不再由 Cloud 构造或注入 compactAnchor。

      if (this.options.allowHumanQuestions === false) {
        systemBits.push("后台专项会话：禁止向用户提问，自主完成并直接输出结论。");
      }
      if (this.options.allowSubagents === false) {
        systemBits.push("禁止派生子 Agent，直接完成任务。");
      }
      if (this.options.allowedTools?.length) {
        systemBits.push(`仅使用指定工具（${this.options.allowedTools.join("、")}），不修改无关代码。`);
      }

      const toolHints: string[] = [];
      if (this.options.allowHumanQuestions !== false) {
        toolHints.push("- 需责任人确认或拍板时调用 `AskUserQuestion`。");
      }
      if (!slim) {
        for (const tool of this.extraTools.values()) {
          if (tool.promptGuidelines?.length) {
            toolHints.push(`- 工具 \`${tool.name}\`: ${tool.promptGuidelines.join(" ")}`);
          }
        }
      }
      if (toolHints.length) {
        systemBits.push(toolHints.join("\n"));
      }
      if (systemBits.length) {
        const hostBlock = `<maeflow_host_instructions>\n${systemBits.join("\n")}\n</maeflow_host_instructions>`;
        // 若用户消息以 iCode 原生 `/<skill>` 或 `／<skill>` 开头，必须保持它在 prompt 首位，
        // 让 iCode 的 `^[/\uff0f]([A-Za-z][A-Za-z0-9_-]*)(?:[ \t]|$)` 正则原生命中并触发 load_skill。
        if (/^\s*[/\uff0f][A-Za-z][A-Za-z0-9_-]*(?:[ \t]|$)/.test(userMessage)) {
          parts.push(userMessage.trimStart());
          parts.push(hostBlock);
        } else {
          parts.push(hostBlock);
          parts.push(userMessage);
        }
      } else {
        parts.push(userMessage);
      }
    } else {
      parts.push(userMessage);
    }

    if (!this.firstPromptSent && usesICodeContainerFiles(this.options)) {
      const advice = this.extraTools.has("workspace_file") ? "使用 workspace_file 读取和编辑仓库文件。" : "";
      const analysis = this.extraTools.has("analysis_source") ? "使用 analysis_source 查看候选仓。" : "";
      parts.push([advice, analysis].filter(Boolean).join(" "));
    }

    if (queued.length) {
      parts.push(`【补充插话指令】\n${queued.map(({ text }) => `- ${text}`).join("\n")}`);
    }
    this.firstPromptSent = true;
    return parts.join("\n\n");
  }

  private nativeTurnBeforePrompt?: number;
  private activeNativeTurn?: number;
  private promptRequestScope?: string;

  private readNativeTurnCounter(): number | undefined {
    const state = this.acpSessionId ? readNativeSessionState(this.acpSessionId, this.roleRoot) : undefined;
    const counter = state?.turn_counter ?? state?.chrys_mutations?.turns?.at(-1)?.turn_id;
    return Number.isSafeInteger(counter) && counter >= 0 ? counter : undefined;
  }

  get currentNativeTurnRef(): { session_id: string; turn_id: number } | undefined {
    if (!this.turnInFlight || !this.acpSessionId) return undefined;
    if (this.activeNativeTurn !== undefined) return { session_id: this.acpSessionId, turn_id: this.activeNativeTurn };
    if (this.nativeTurnBeforePrompt === undefined) return undefined;
    const observed = this.readNativeTurnCounter();
    if (observed !== undefined && observed > this.nativeTurnBeforePrompt) {
      return { session_id: this.acpSessionId, turn_id: observed };
    }
  }

  private async runTurn(userMessage: string): Promise<Outcome> {
    this.nativeTurnBeforePrompt = this.readNativeTurnCounter() ?? (!this.firstPromptSent && !this.resumedExisting ? 0 : undefined);
    this.activeNativeTurn = undefined;
    this.promptRequestScope = randomUUID();
    this.turnInFlight = true;
    this.turnActivity = 0;
    this.turnReceivedStreamUsage = false;
    this.currentAssistantChunks = "";
    this.seenAcpTools.clear();
    this.pausedSubAgents.clear();
    this.waitingSignal = deferred<Outcome>();
    if (userMessage) this.emit("user_message", this.sessionId, { text: userMessage });
    this.promptSteers = this.queuedSteers.splice(0);

    this.promptInterventions = this.acpSessionId
      ? (this.options.interventions?.list() ?? []).filter(item => !item.icode_attempt) : [];
    const attempts = new Map(this.promptInterventions.map(item => [item.id, {
      session_id: this.acpSessionId!, token: randomUUID(), kind: "prompt" as const,
    }]));
    if (attempts.size) {
      try { this.saveAttempts(this.promptInterventions, attempts); }
      catch (error) {
        this.queuedSteers.unshift(...this.promptSteers);
        this.promptSteers = [];
        this.promptInterventions = [];
        this.turnInFlight = false;
        throw error;
      }
    }
    const inputs = this.promptInterventions.map(item => interventionWireText(item.text, attempts.get(item.id)!.token));
    const finalPrompt = [this.composePrompt(userMessage), ...inputs].filter(Boolean).join("\n\n");

    this.pendingTurn = this.sendRpc("session/prompt", {
      sessionId: this.acpSessionId,
      messageId: this.promptRequestScope,
      prompt: [{ type: "text", text: finalPrompt }],
    })
      .then(async (rawResult): Promise<Outcome> => {
        const res = (rawResult ?? {}) as {
          stopReason?: string;
          usage?: { inputTokens?: number; outputTokens?: number; cachedReadTokens?: number };
        };
        // 若本回合已通过 _chrys/usage_update 逐笔上报用量，不再重复叠加回合汇总 usage，避免双算。
        if (res.usage && !this.turnReceivedStreamUsage) this.reportUsage(res.usage);

        const reply = this.currentAssistantChunks.trim();
        if (reply) {
          this.lastAssistantText = reply;
          this.turnActivity += 1;
          this.emit("assistant_message", this.sessionId, { text: reply });
        }
        const kernelFailure = await this.flushKernel();
        if (kernelFailure) {
          return { status: "session_ended", reason: "failed", detail: `内核登记失败: ${kernelFailure}` };
        }
        if (res.stopReason === "cancelled" || this.aborted) {
          return { status: "session_ended", reason: "cancelled", detail: "会话已中止" };
        }
        if (res.stopReason) this.acceptPromptInterventions();
        const reason = this.turnActivity > 0 ? "end_turn" : "empty_turn";
        this.emit("turn_finished", this.sessionId, { reason });
        return { status: "turn_finished", reason };
      })
      .catch((error): Outcome => ({
        status: "session_ended",
        reason: this.aborted ? "cancelled" : "failed",
        detail: error instanceof Error ? error.message : String(error),
      }))
      .finally(() => {
        this.promptInterventions = [];
        this.promptSteers = [];
        this.turnInFlight = false;
      });

    const outcome = await Promise.race([this.pendingTurn, this.waitingSignal.promise]);
    if (outcome.status === "turn_finished" && !this.aborted && !this.disposed && this.queuedSteers.length > 0) {
      return this.runTurn("");
    }
    return this.settle(outcome);
  }

  private settle(outcome: Outcome): Outcome {
    if (outcome.status === "session_ended") {
      this.emit("session_ended", this.sessionId, {
        reason: outcome.reason ?? "failed",
        detail: outcome.detail ?? "",
      });
    }
    return outcome;
  }

  // ---- ACP Process & Protocol ----

  private async connectAcp(spec: ICodeSpawnSpec): Promise<void> {
    const cmd = this.testHooks?.spawnCommandOverride?.command ?? spec.command;
    const args = this.testHooks?.spawnCommandOverride?.args ?? spec.args;

    this.inContainer = spec.inContainer;
    this.assertConnecting();
    const env = sessionEnvironment(this.icodeHome, this.options.icodeEnv);
    const container = this.options.containerExec;
    if (!spec.inContainer && (container || this.options.bashOperations || this.options.failClosedShell || this.options.guardNativeRead)) {
      this.containerShell = createICodeContainerShell({
        workspace: realpathSync(spec.cwd),
        ...(this.options.bashOperations && !this.options.guardNativeRead
          ? { bridge: { url: new URL("/shell", this.mcpUrl).href } }
          : container && !this.options.guardNativeRead
            ? { docker: { bin: resolveICodeDocker(env, container.dockerBin), name: container.containerName, user: container.user?.trim() } } : {}),
      });
      // iCode uses the shell basename as the model's tool name. "bash" is valid there.
      env.SHELL = join(this.containerShell.directory, "bash");
      env.PATH = this.containerShell.directory + delimiter + (env.PATH ?? "/usr/bin:/bin");
      if (this.options.bashOperations) env.MFC_ICODE_SHELL_TOKEN = this.shellToken;
    }
    this.proc = spawn(cmd, args, {
      cwd: spec.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
      env,
    });

    this.processClosed = new Promise(resolve => this.proc.once("close", () => resolve()));
    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (chunk: string) => this.handleStdout(chunk));
    this.proc.stderr.setEncoding("utf8");
    this.proc.stderr.on("data", (chunk: string) => {
      const text = chunk.trim();
      if (text) this.options.log?.(`[icode-acp:${this.options.taskId}] ${text.slice(0, 240)}`);
    });
    const rejectPending = (error: Error) => {
      for (const [, waiter] of this.pendingRpc) {
        waiter.reject(error);
      }
      this.pendingRpc.clear();
    };
    this.proc.on("exit", code => rejectPending(new Error(`iCode ACP 进程退出 (code=${code ?? "unknown"})`)));
    this.proc.on("error", rejectPending);
    this.proc.stdin.on("error", rejectPending);

    await this.sendRpc("initialize", {
      protocolVersion: 1,
      clientCapabilities: { _meta: { chrys: { subAgentPause: true } } },
      clientInfo: { name: "mae-flow-cloud", version: "1.0.0" },
    }, this.handshakeTimeoutMs);
    this.assertConnecting();

    const mcpServers = this.mcpUrl
      ? [
          {
            type: "http",
            name: "maeflow-host",
            url: this.mcpUrl,
            headers: [{ name: "Authorization", value: `Bearer ${this.mcpSecret}` }],
          },
        ]
      : [];

    const savedId =
      this.options.resumeSession && assertRegularMaterial(this.sessionIdFile)
        ? readFileSync(this.sessionIdFile, "utf8").trim()
        : "";

    if (!savedId && this.options.resumeSession && this.options.preserveMainSession) {
      throw new Error("原 iCode 会话编号缺失，请核对任务工作目录或会话备份");
    }
    if (savedId) {
      let loaded: { models?: { currentModelId?: string } } | undefined;
      let missing = false;
      try {
        loaded = await this.sendRpc("session/load", { sessionId: savedId, cwd: spec.cwd, mcpServers },
          this.handshakeTimeoutMs) as typeof loaded;
      } catch (error) {
        this.assertConnecting();
        missing = error instanceof Error && error.message.replace(/^iCode ACP -?\d+: /, "") === `Session not found: ${savedId}`;
        if (missing && this.options.preserveMainSession) {
          throw new Error("无法载入原 iCode 会话，已保留原会话编号");
        }
        if (!missing || resolveICodeSessionDir(savedId, this.roleRoot)) {
          throw new Error(`原 iCode 会话暂时无法载入，已保留原会话，可重试：${String(error)}`);
        }
      }
      if (!missing) {
        this.assertConnecting();
        await this.bindSessionModel(savedId, loaded?.models?.currentModelId);
        this.acpSessionId = savedId;
        this.resumedExisting = true;
        this.options.log?.(`任务 ${this.options.taskId} 已通过 iCode ACP 冷恢复会话 ${savedId}`);
        return;
      }
      this.options.log?.(`原 iCode 会话 ${savedId} 已不存在，正在新建会话`);
    }

    const created = (await this.sendRpc("session/new", { cwd: spec.cwd, mcpServers }, this.handshakeTimeoutMs)) as {
      sessionId?: string;
      models?: { currentModelId?: string };
    };
    if (!created.sessionId) throw new Error("iCode 未返回会话编号");
    this.assertConnecting();
    await this.bindSessionModel(created.sessionId, created.models?.currentModelId);
    this.acpSessionId = created.sessionId;
    atomicWrite(this.sessionIdFile, `${this.acpSessionId}\n`, 0o600);
    try {
      const history = join(this.roleRoot, "icode-session-history.jsonl");
      assertRegularMaterial(history);
      const fd = openSync(history, constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
      try {
        appendFileSync(fd, JSON.stringify({ sessionId: this.acpSessionId, createdAt: new Date().toISOString(), cwd: spec.cwd }) + "\n");
      } finally { closeSync(fd); }
    } catch {
      // Best-effort history tracking for multi-session native diff views.
    }
    this.options.log?.(
      `任务 ${this.options.taskId} 已启动 iCode ACP 会话 ${this.acpSessionId} ` +
        `(mode=${spec.inContainer ? `docker:${this.options.containerExec?.containerName}` : "local"}, ` +
        `model=${created.models?.currentModelId ?? "default"})`,
    );
  }

  private async bindSessionModel(sessionId: string, current?: string): Promise<void> {
    const profile = this.binding?.profileId;
    if (!profile || current === profile) return;
    this.currentModelId = undefined;
    this.bindingSessionId = sessionId;
    const result = await this.sendRpc("session/set_model", { sessionId, modelId: profile },
      this.handshakeTimeoutMs) as { currentModelId?: string; models?: { currentModelId?: string } } | undefined;
    this.assertConnecting();
    if ((result?.models?.currentModelId ?? result?.currentModelId ?? this.currentModelId) !== profile) {
      throw new Error("iCode 未确认切换到任务所选模型");
    }
  }

  private sendRpc(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<unknown> {
    if (this.disposed) return Promise.reject(new Error("iCode 会话已关闭"));
    const id = this.nextRpcId++;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return new Promise((resolvePromise, rejectPromise) => {
      this.pendingRpc.set(id, { resolve: resolvePromise, reject: rejectPromise });
      if (timeoutMs) timer = setTimeout(() => rejectPromise(new Error(`iCode 未响应 ${method}`)), timeoutMs).unref();
      this.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    }).finally(() => {
      clearTimeout(timer);
      this.pendingRpc.delete(id);
    });
  }

  private async settlePausedSubAgent(params: Record<string, unknown>): Promise<void> {
    const invocationId = params.invocationId ?? params.invocation_id;
    const sessionId = params.sessionId ?? this.acpSessionId;
    if (typeof invocationId !== "string" || !invocationId || !sessionId || this.disposed) return;
    const key = JSON.stringify([sessionId, invocationId]);
    const previous = this.pausedSubAgents.get(key);
    if (previous === "abort") return;
    const act = async (action: "retry" | "abort") => {
      this.pausedSubAgents.set(key, action);
      const input = { sessionId, invocationId };
      try { await this.sendRpc(`_sub_agent/${action}`, input, 2000); }
      catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith("iCode ACP -32601:")) throw error;
        await this.sendRpc(`sub_agent/${action}`, input, 2000);
      }
    };
    if (!previous) {
      try { await act("retry"); return; }
      catch { if (this.pausedSubAgents.get(key) !== "retry" || this.disposed) return; }
    }
    try { await act("abort"); }
    catch (error) {
      if (!this.turnInFlight || this.disposed) return;
      this.options.log?.(`任务 ${this.options.taskId} 的子代理无法恢复或结束：${String(error)}`);
      this.proc.kill("SIGKILL");
    }
  }

  private sendNotification(method: string, params?: Record<string, unknown>): void {
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  }

  private sendResponse(id: number | string, result: unknown): void {
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
  }

  private handleStdout(chunk: string): void {
    this.stdoutBuffer += chunk;
    let idx = this.stdoutBuffer.indexOf("\n");
    while (idx !== -1) {
      const line = this.stdoutBuffer.slice(0, idx).trim();
      this.stdoutBuffer = this.stdoutBuffer.slice(idx + 1);
      if (line) {
        try {
          const msg = JSON.parse(line) as JsonRpcMessage;
          void this.dispatchAcpMessage(msg).catch(error => this.options.log?.(String(error)));
        } catch {
          // ignore non-JSON stdout lines
        }
      }
      idx = this.stdoutBuffer.indexOf("\n");
    }
  }

  private async dispatchAcpMessage(msg: JsonRpcMessage): Promise<void> {
    if (msg.method === "_chrys/user_inject_result" || msg.method === "chrys/user_inject_result") {
      const { sessionId, text, consumed } = msg.params ?? {};
      if (sessionId === this.acpSessionId && typeof text === "string" && typeof consumed === "boolean") {
        this.finishInjection(text, consumed);
      }
      return;
    }
    if (msg.method === "_chrys/turn_started" || msg.method === "chrys/turn_started") {
      const turn = msg.params?.turnNumber;
      if (this.turnInFlight && msg.params?.sessionId === this.acpSessionId
        && (!msg.params?.userMessageId || msg.params.userMessageId === this.promptRequestScope)
        && typeof turn === "number" && Number.isSafeInteger(turn) && turn > 0) this.activeNativeTurn = turn;
    }
    if (msg.method === "_chrys/runtime_update" || msg.method === "chrys/runtime_update") {
      const runtime = msg.params?.runtime as { modelProfileId?: string } | undefined;
      if (msg.params?.sessionId === this.bindingSessionId) this.currentModelId = runtime?.modelProfileId;
    }
    if (msg.id !== undefined && msg.id !== null && !msg.method) {
      const waiter = this.pendingRpc.get(msg.id);
      if (waiter) {
        this.pendingRpc.delete(msg.id);
        if (msg.error) {
          const data = msg.error.data as { details?: string } | undefined;
          waiter.reject(new Error(`iCode ACP ${msg.error.code}: ${typeof data?.details === "string" ? data.details : msg.error.message}`));
        }
        else waiter.resolve(msg.result);
      }
      return;
    }

    if (msg.id !== undefined && msg.id !== null && msg.method) {
      if (msg.method === "session/request_permission") {
        this.sendResponse(msg.id, icodePermissionResponse(msg.params, this.options, this.roleRoot, this.inContainer, this.disposed));
        return;
      }
      if (msg.method === "_chrys/request_input" || msg.method === "chrys/request_input") {
        if (msg.params?.sessionId === this.acpSessionId) this.acceptPromptInterventions();
        if (this.options.allowHumanQuestions === false) {
          this.sendResponse(msg.id, {
            answers: { notice: "本专项会话不允许向用户提问，请基于现有证据直接自主收口。" },
          });
          return;
        }
        const rawQuestions = Array.isArray(msg.params?.questions)
          ? (msg.params!.questions as Array<{ question?: string; options?: Array<{ label?: string } | string> }>)
          : [];
        const normalized = rawQuestions.map((q) => {
          const opts = Array.isArray(q.options)
            ? q.options.map((o) => (typeof o === "string" ? o : String(o?.label ?? ""))).filter(Boolean)
            : undefined;
          return {
            question: String(q.question ?? "请确认"),
            ...(opts && opts.length >= 2 ? { options: opts, recommended: opts[0] } : {}),
          };
        });
        const answerText = await this.handleHumanQuestion(this.protocolCallId("acp", msg.params?.id ?? msg.id, msg.params?.id !== undefined), {
          ...(msg.params?.purpose ? { purpose: msg.params.purpose } : {}),
          questions: normalized.length
            ? normalized
            : [{ question: "请确认是否继续？", options: ["继续", "暂停"], recommended: "继续" }],
        });
        const answers: Record<string, string> = {};
        for (const q of normalized) answers[q.question] = answerText;
        this.sendResponse(msg.id, { answers });
        return;
      }
      this.sendResponse(msg.id, {});
      return;
    }

    if (msg.method === "chrys/sub_agent_paused" || msg.method === "_chrys/sub_agent_paused") {
      await this.settlePausedSubAgent(msg.params ?? {});
      return;
    }

    if (msg.method === "session/update") {
      if (msg.params?.sessionId !== this.acpSessionId) return;
      const update = (msg.params?.update ?? {}) as Record<string, unknown>;
      const kind = String(update.sessionUpdate ?? "");
      if (["agent_message_chunk", "agent_thought_chunk", "tool_call"].includes(kind)) this.acceptPromptInterventions();

      if (kind === "agent_message_chunk") {
        const text = (update.content as { text?: string } | undefined)?.text ?? "";
        if (text) this.currentAssistantChunks += text;
        return;
      }

      if (kind === "tool_call" || kind === "tool_call_update") {
        const callId = String(update.toolCallId ?? "");
        const title = String(update.title ?? "tool");
        if (!callId || isBridgedMcpToolTitle(title)) return;
        const rawStatus = String(update.status ?? "in_progress");
        const rawInput = update.rawInput && typeof update.rawInput === "object"
          ? update.rawInput as Record<string, unknown> : undefined;
        const input = rawInput ?? { title };
        const name = canonicalToolName(title, update.kind, input);
        const prev = this.seenAcpTools.get(callId);

        if (!prev) {
          this.turnActivity += 1;
          this.seenAcpTools.set(callId, { name, input, finished: false });
          this.emit("tool_requested", this.sessionId, { call_id: callId, name, input });
        }
        if (prev && rawInput) prev.input = rawInput;

        if ((rawStatus === "completed" || rawStatus === "failed") && !this.seenAcpTools.get(callId)?.finished) {
          const entry = this.seenAcpTools.get(callId)!;
          entry.finished = true;
          const result = extractTextFromUpdateContent(update.content) || String(update.rawOutput ?? "");

          const path = entry.input.path ?? entry.input.file_path ?? entry.input.filePath;
          if (
            rawStatus === "completed" &&
            !this.inContainer &&
            this.options.afterFileMutation &&
            (entry.name === "Write" || entry.name === "Edit") &&
            typeof path === "string"
          ) {
            const abs = resolve(this.options.workspace, path);
            const repair = Promise.resolve().then(() => this.options.afterFileMutation!(abs));
            this.trackKernelHook(repair);
            await repair.catch(() => undefined);
          }

          const finished = this.emit("tool_finished", this.sessionId, {
            call_id: callId,
            name: entry.name,
            input: entry.input,
            is_error: rawStatus === "failed",
            result: result.slice(0, 8000),
          });
          this.trackKernelHook(this.options.hostHooks?.postTool?.(finished));
        }
      }
      return;
    }

    if (msg.method === "_chrys/usage_update" || msg.method === "chrys/usage_update") {
      this.turnReceivedStreamUsage = true;
      const u = (msg.params ?? {}) as Record<string, number>;
      this.reportUsage({
        inputTokens: u.inputTokens ?? u.input_tokens,
        outputTokens: u.outputTokens ?? u.output_tokens,
        cachedReadTokens: u.cachedReadTokens ?? u.cached_read_tokens,
      });
    }
  }

  // ---- Ephemeral Authenticated HTTP MCP Bridge ----

  private async startMcpBridge(bindHost: string, clientHost: string): Promise<void> {
    const toolDefs = [...this.extraTools.values()].map((t) => ({
      name: t.name,
      description: t.description ?? t.name,
      inputSchema: t.parameters ?? { type: "object", properties: {} },
    }));

    if (this.options.allowHumanQuestions !== false) {
      toolDefs.push({
        name: "AskUserQuestion",
        description: "向需求责任人提出结构化决策卡并等待选择。需要用户拍板时调用本工具，不要自行假设答案。",
        inputSchema: {
          type: "object",
          properties: {
            context: { type: "string", description: "用户可见的简短决策背景（事实与影响）" },
            purpose: { type: "string", enum: ["confirmation", "clarification"] },
            annotation_ids: { type: "array", items: { type: "string" } },
            annotation_revisions: { type: "object" },
            questions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  question: { type: "string" },
                  options: { type: "array", items: { type: "string" } },
                  recommended: { type: "string" },
                },
                required: ["question"],
              },
            },
          },
          required: ["questions"],
        },
      });
    }

    this.mcpServer = createServer(async (req, res) => {
      if (req.method !== "POST") {
        res.writeHead(405);
        res.end();
        return;
      }
      // 每会话一次性 Bearer 鉴权，确保宿主机端口绝不被其他进程误调用
      const shellRequest = req.url === "/shell";
      const permissionRequest = req.url === "/permission";
      if (req.headers.authorization !== `Bearer ${shellRequest || permissionRequest ? this.shellToken : this.mcpSecret}`) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }

      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      if (permissionRequest) {
        try {
          const request = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const decision = icodePermissionResponse({ ...request, options: [{ kind: "allow_once", optionId: "allow" }] },
            this.options, this.roleRoot, false, this.disposed);
          res.writeHead(decision.outcome.optionId === "allow" ? 200 : 403);
        } catch { res.writeHead(400); }
        res.end();
        return;
      }
      if (shellRequest && this.options.bashOperations && !this.inContainer && !this.options.guardNativeRead) {
        const controller = new AbortController();
        res.on("close", () => {
          if (!res.writableEnded) controller.abort();
        });
        try {
          const { cwd, command } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (typeof cwd !== "string" || typeof command !== "string") throw new Error("缺少任务目录或命令");
          const workspace = realpathSync(this.options.workspace);
          const child = relative(workspace, realpathSync(cwd));
          if (isAbsolute(child) || child === ".." || child.startsWith(".." + sep)) throw new Error("命令目录不在任务工作区内");
          res.writeHead(200, { "content-type": "application/octet-stream", trailer: "x-exit-code" });
          const { exitCode } = await this.options.bashOperations.exec(command, resolve(this.options.workspace, child), {
            onData: data => { if (!res.destroyed) res.write(data); },
            signal: controller.signal,
          });
          if (!res.destroyed) res.addTrailers({ "x-exit-code": String(exitCode ?? 1) });
        } catch (error) {
          if (!res.headersSent) res.writeHead(400);
          if (!res.destroyed) res.write(`${String(error)}\n`);
        } finally {
          res.end();
        }
        return;
      }
      let rpc: JsonRpcMessage;
      try {
        rpc = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as JsonRpcMessage;
      } catch {
        res.writeHead(400);
        res.end();
        return;
      }

      if (rpc.method === "notifications/initialized" || rpc.id === undefined || rpc.id === null) {
        res.writeHead(202);
        res.end();
        return;
      }

      const reply = (result: unknown) => {
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result }));
      };

      if (rpc.method === "initialize") {
        reply({
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "maeflow-host", version: "1.0.0" },
        });
        return;
      }

      if (rpc.method === "tools/list") {
        reply({ tools: toolDefs });
        return;
      }

      if (rpc.method === "tools/call") {
        this.acceptPromptInterventions();
        const name = String(rpc.params?.name ?? "");
        const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
        const callId = this.protocolCallId("mcp", rpc.params?.id ?? rpc.id, rpc.params?.id !== undefined);

        if (name === "AskUserQuestion") {
          const acceptsSse = String(req.headers.accept ?? "").includes("text/event-stream");
          let keepalive: ReturnType<typeof setInterval> | undefined;
          let closed = false;
          req.on("close", () => {
            closed = true;
            if (keepalive) clearInterval(keepalive);
          });
          if (acceptsSse) {
            res.writeHead(200, {
              "content-type": "text/event-stream; charset=utf-8",
              "cache-control": "no-cache, no-transform",
              connection: "keep-alive",
            });
            res.write(": waiting-for-human\n\n");
            keepalive = setInterval(() => {
              if (!closed && !res.writableEnded) res.write(": keepalive\n\n");
            }, 10_000);
            keepalive.unref();
          }
          const text = await this.handleHumanQuestion(callId, args);
          if (keepalive) clearInterval(keepalive);
          if (closed || res.writableEnded) return;
          const payload = { content: [{ type: "text", text }], isError: false };
          if (acceptsSse) {
            res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: payload })}\n\n`);
            res.end();
          } else {
            reply(payload);
          }
          return;
        }

        const tool = this.extraTools.get(name);
        if (!tool) {
          reply({ content: [{ type: "text", text: `未知宿主工具: ${name}` }], isError: true });
          return;
        }

        this.turnActivity += 1;
        this.emit("tool_requested", this.sessionId, { call_id: callId, name, input: args });
        try {
          const out = await tool.execute(callId, args);
          const text =
            typeof out === "string"
              ? out
              : (out?.content ?? [])
                  .filter((b) => typeof b?.text === "string")
                  .map((b) => b.text!)
                  .join("\n");
          const isError = typeof out === "object" && Boolean(out?.isError);
          const finished = this.emit("tool_finished", this.sessionId, {
            call_id: callId,
            name,
            input: args,
            is_error: isError,
            result: text,
          });
          this.trackKernelHook(this.options.hostHooks?.postTool?.(finished));
          reply({ content: [{ type: "text", text: text || "ok" }], isError });
        } catch (err) {
          const errText = err instanceof Error ? err.message : String(err);
          const finished = this.emit("tool_finished", this.sessionId, {
            call_id: callId,
            name,
            input: args,
            is_error: true,
            result: errText,
          });
          this.trackKernelHook(this.options.hostHooks?.postTool?.(finished));
          reply({ content: [{ type: "text", text: errText }], isError: true });
        }
        return;
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: rpc.id,
          error: { code: -32601, message: `Unknown method: ${rpc.method}` },
        }),
      );
    });

    this.mcpServer.requestTimeout = 0;
    this.mcpServer.headersTimeout = 0;
    const signal = this.connectionAbort.signal;
    const server = this.mcpServer;
    await new Promise<void>((resolveListen, rejectListen) => {
      const stopped = () => rejectListen(new Error("iCode 会话连接已取消"));
      signal.addEventListener("abort", stopped, { once: true });
      const finish = () => signal.removeEventListener("abort", stopped);
      server.once("error", error => { finish(); rejectListen(error); });
      server.listen({ port: 0, host: bindHost, signal }, () => { finish(); resolveListen(); });
    });
    this.assertConnecting();
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    this.mcpUrl = `http://${clientHost}:${port}/mcp`;
  }

  private protocolCallId(bridge: "acp" | "mcp", id: unknown, nativeToolId = true): string {
    if (typeof id !== "string" && typeof id !== "number") return `${bridge}-${randomUUID()}`;
    const scope = nativeToolId ? this.acpSessionId : `${this.acpSessionId}:${this.promptRequestScope}`;
    return `${bridge}:${scope}:${id}`;
  }

  private async handleHumanQuestion(callId: string, params: Record<string, unknown>): Promise<string> {
    this.emit("tool_requested", this.sessionId, { call_id: callId, name: "AskUserQuestion", input: params });
    const invalid = validateAskUserQuestionInput(params);
    if (invalid) {
      const text = `问题卡结构不完整，未向用户发送：${invalid}。请修正后重试。`;
      const finished = this.emit("tool_finished", this.sessionId, {
        call_id: callId,
        name: "AskUserQuestion",
        input: params,
        is_error: true,
        result: text,
      });
      this.trackKernelHook(this.options.hostHooks?.postTool?.(finished));
      return text;
    }

    const humanize = this.options.humanizeQuestionText ?? ((s: string) => s);
    const questions = (params.questions as Array<{ question: string; options?: string[]; recommended?: string }>).map(
      (q) => ({
        ...q,
        question: humanize(q.question),
        ...(q.options ? { options: q.options.map(humanize) } : {}),
        ...(q.recommended !== undefined ? { recommended: humanize(q.recommended) } : {}),
      }),
    );

    const explicitContext =
      typeof params.context === "string" && params.context.trim() ? humanize(params.context.trim()) : undefined;
    const lastSaid = this.lastAssistantText ? humanize(this.lastAssistantText) : undefined;
    const previous = this.options.humanGate.get(`${this.options.taskId}:${callId}`);
    const revisions =
      (params.annotation_revisions as Record<string, number> | undefined) ??
      (Array.isArray(params.annotation_ids)
        ? Object.fromEntries((params.annotation_ids as string[]).map((id) => [id, 0]))
        : undefined);

    const prepared =
      previous?.question ??
      (this.options.prepareHumanQuestion ?? ((x) => x))({
        questions,
        ...(params.purpose ? { purpose: params.purpose } : {}),
        ...(revisions ? { annotation_ids: Object.keys(revisions), annotation_revisions: revisions } : {}),
      });

    let blocked: string | undefined;
    if (!previous || (previous.status === "waiting" && previous.question.purpose !== "clarification")) {
      try {
        blocked = await this.options.beforeHumanQuestion?.(
          {
            ...params,
            ...(prepared.purpose ? { purpose: prepared.purpose } : {}),
            ...(prepared.annotation_revisions
              ? { annotation_ids: prepared.annotation_ids, annotation_revisions: prepared.annotation_revisions }
              : {}),
          },
          callId,
        );
      } catch (error) {
        if (prepared.annotation_ids || isFinalCodeReview({ step: this.options.currentStep?.(), question: params })) {
          blocked = `检视问题暂未发送：${String(error)}`;
        }
      }
    }

    if (blocked) {
      const finished = this.emit("tool_finished", this.sessionId, {
        call_id: callId,
        name: "AskUserQuestion",
        input: params,
        is_error: true,
        result: blocked,
      });
      this.trackKernelHook(this.options.hostHooks?.postTool?.(finished));
      return blocked;
    }

    const step = this.options.currentStep?.() ?? "";
    if (previous?.status === "resolved") return renderAgentDecision(previous, { tsFlow: this.options.tsRequirementFlow });
    if (this.waitingRecord?.status === "waiting" && this.waitingRecord.call_id === callId) {
      return this.attachDecisionWaiter(callId);
    }

    // 若前一张卡是同会话里被传输超时遗弃的另一问题，先干净作废旧卡，保证同一时刻只有一张活跃待办卡
    if (this.waitingRecord && this.waitingRecord.status === "waiting" && !this.hostRaised.has(this.waitingRecord.call_id)) {
      try {
        this.options.humanGate.supersede(this.waitingRecord.waiting_id, {
          stateVersion: this.waitingRecord.state_version,
          notes: "同会话发起了新的提问卡",
        });
      } catch {
        // fail-open
      }
      this.resolveDecisionWaiters(this.waitingRecord.call_id, "前一张等待卡已被新的提问取代。");
      this.waitingRecord = undefined;
    }

    const record = this.options.humanGate.createWaiting({
      taskId: this.options.taskId,
      step,
      callId,
      questionInput: prepared,
      context: explicitContext ?? lastSaid,
      preface: explicitContext && lastSaid && lastSaid !== explicitContext ? lastSaid : undefined,
    });

    if (record.status === "resolved") return renderAgentDecision(record, { tsFlow: this.options.tsRequirementFlow });
    if (record.status === "superseded") return "这张卡已因用户接管代码现场而失效,按最新现场继续。";

    this.waitingRecord = record;
    const answerPromise = this.attachDecisionWaiter(callId);
    this.waitingSignal.resolve({ status: "waiting_for_human", waiting: { ...record } });
    return answerPromise;
  }

  // ---- Event, Usage & Kernel Post-Tool Helpers ----

  private emit(kind: SemanticEventKind, sessionId: string, payload: Record<string, unknown>): SemanticEvent {
    const event: SemanticEvent = {
      eventId: this.options.eventLog.lastEventId() + 1,
      taskId: this.options.taskId,
      sessionId,
      ts: new Date().toISOString(),
      kind,
      payload,
    };
    const error = validateEvent(event);
    if (error) throw new Error(error);
    this.options.eventLog.append(event);
    this.options.transcript.record(event);
    return event;
  }

  private reportUsage(usage: { inputTokens?: number; outputTokens?: number; cachedReadTokens?: number }): void {
    const input = Number(usage.inputTokens ?? 0);
    const output = Number(usage.outputTokens ?? 0);
    if (!Number.isFinite(input) && !Number.isFinite(output)) return;
    try {
      this.options.onTokenUsage?.({
        input_tokens: Math.max(0, Math.floor(input)),
        output_tokens: Math.max(0, Math.floor(output)),
        ...(usage.cachedReadTokens ? { cache_read_tokens: Math.floor(usage.cachedReadTokens) } : {}),
        at: new Date().toISOString(),
        session_id: this.sessionId,
      });
    } catch {
      // fail-open
    }
  }

  private trackKernelHook(work: Promise<unknown> | undefined): void {
    if (!work) return;
    let tracked!: Promise<void>;
    tracked = work
      .then((feedback) => {
        if (typeof feedback === "string" && feedback.trim()) {
          void this.steer(feedback.trim(), { via: "kernel" }).catch(() => undefined);
        }
      })
      .catch((err) => {
        this.kernelFailures.push(String(err));
      })
      .finally(() => this.pendingKernel.delete(tracked));
    this.pendingKernel.add(tracked);
  }

  private async flushKernel(): Promise<string> {
    while (this.pendingKernel.size) {
      await Promise.all([...this.pendingKernel]);
    }
    try {
      await this.options.hostHooks?.flush?.();
    } catch (err) {
      this.kernelFailures.push(String(err));
    }
    return this.kernelFailures.splice(0).join("；");
  }
}
