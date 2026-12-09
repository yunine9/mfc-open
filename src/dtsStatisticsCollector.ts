import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { durableWriteFileSync } from "./durableWrite.ts";
import { McpGatewayError } from "./issueFlow/errors.ts";
import { DTS_STATISTICS_HANDLER_FIELD, DTS_STATISTICS_PAGE_SIZE, type McpDtsGateway } from "./issueFlow/gateways.ts";
import type { DtsStatisticsStatus, DtsStatisticsTicket } from "./dtsStatisticsTypes.ts";

const DAY_MS = 86_400_000;
const DAILY_FILE = /^\d{4}-\d{2}-\d{2}\.json$/;
const MIN_CALL_INTERVAL_MS = 1_000;
const RETRY_LIMIT = 3;
const MAX_RETRY_WAIT_MS = 60_000;

export interface DtsMemberSnapshot {
  collected_at?: string;
  tickets?: DtsStatisticsTicket[];
  warning?: string;
}

interface DtsSnapshot {
  handler_field: typeof DTS_STATISTICS_HANDLER_FIELD;
  collected_at: string;
  members: Record<string, DtsMemberSnapshot>;
  warning?: string;
}

interface CollectorOptions {
  dataDir: string;
  accounts: () => string[];
  gateway?: Pick<McpDtsGateway, "statisticsCreatedField" | "listStatisticsPage">;
  createdField?: string;
  intervalMs: number;
  retentionDays: number;
  log?: (message: string) => void;
  now?: () => number;
  wait?: (ms: number, signal: AbortSignal) => Promise<unknown>;
}

function warningMessage(error: unknown): string {
  // 网关原始响应可能带有私有网络详情，页面只显示可公开的诊断信息。
  if (error instanceof McpGatewayError) {
    if (error.status === 429) return "DTS 网关限流，重试后仍未完成";
    if (error.status === 401 || error.status === 403) return "DTS 网关认证失败，请检查网关凭据";
    if (/^DTS (查询失败|返回了|字段元数据|问题单列表|单据缺少|分页)/.test(error.message)) return error.message;
  }
  return "DTS 数据未能采集，请检查服务日志";
}

function attributeToLatestMember(members: Record<string, DtsMemberSnapshot>): void {
  // 失败成员可能沿用上一轮数据。若单据已有新归属，以较新的一次采集为准。
  const sources = Object.values(members).sort((a, b) => (a.collected_at ?? "").localeCompare(b.collected_at ?? ""));
  const owners = new Map<string, DtsMemberSnapshot>();
  for (const source of sources) {
    for (const ticket of source.tickets ?? []) owners.set(ticket.ticket.toUpperCase(), source);
  }
  for (const source of sources) {
    if (source.tickets) source.tickets = source.tickets.filter(ticket => owners.get(ticket.ticket.toUpperCase()) === source);
  }
}

export class DtsStatisticsCollector {
  private readonly directory: string;
  private readonly now: () => number;
  private readonly wait: NonNullable<CollectorOptions["wait"]>;
  private readonly stopSignal = new AbortController();
  private nextCallAt = 0;
  private cached: DtsSnapshot | null | undefined;
  private readWarning?: string;
  private runWarning?: string;
  private active?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;
  private scheduled = false;

  constructor(private readonly options: CollectorOptions) {
    this.directory = join(options.dataDir, "dts-statistics");
    this.now = options.now ?? Date.now;
    this.wait = options.wait ?? ((ms, signal) => delay(ms, undefined, { signal }));
  }

  snapshot(): DtsSnapshot | null {
    if (this.cached !== undefined) return this.cached;
    try {
      const latest = this.files().at(-1);
      const snapshot: DtsSnapshot | null = latest ? JSON.parse(readFileSync(join(this.directory, latest), "utf8")) : null;
      if (snapshot && (!Number.isFinite(Date.parse(snapshot.collected_at)) || !snapshot.members)) {
        throw new Error("快照格式无效");
      }
      this.cached = snapshot?.handler_field === DTS_STATISTICS_HANDLER_FIELD ? snapshot : null;
    } catch (error) {
      this.options.log?.(`DTS 快照读取失败: ${String(error)}`);
      this.readWarning = "DTS 快照无法读取，请重新采集";
      this.cached = null;
    }
    return this.cached ?? null;
  }

  status(): DtsStatisticsStatus {
    const snapshot = this.snapshot();
    return {
      available: Boolean(this.options.gateway),
      collecting: Boolean(this.active),
      collected_at: snapshot?.collected_at,
      warning: this.runWarning ?? this.readWarning ?? snapshot?.warning,
    };
  }

  start(): void {
    if (!this.options.gateway || !this.options.intervalMs || this.scheduled) return;
    this.scheduled = true;
    const last = this.snapshot()?.collected_at;
    this.schedule(last ? Math.max(30_000, Date.parse(last) + this.options.intervalMs - this.now()) : 30_000);
  }

  stop(): void {
    this.scheduled = false;
    clearTimeout(this.timer);
    this.stopSignal.abort();
  }

  refresh(): Promise<void> | undefined {
    if (this.active) return this.active;
    if (!this.options.gateway || this.stopSignal.signal.aborted) return undefined;
    clearTimeout(this.timer);
    this.runWarning = undefined;
    this.active = this.collect(this.options.gateway).catch(error => {
      if (this.stopSignal.signal.aborted) return;
      this.options.log?.(`DTS 快照采集失败: ${String(error)}`);
      this.runWarning = "DTS 快照采集未完成，请检查服务日志";
    }).finally(() => {
      this.active = undefined;
      if (this.scheduled) this.schedule(this.options.intervalMs);
    });
    return this.active;
  }

  private schedule(ms: number): void {
    this.timer = setTimeout(() => { void this.refresh(); }, ms);
    this.timer.unref();
  }

  private files(): string[] {
    try { return readdirSync(this.directory).filter(file => DAILY_FILE.test(file)).sort(); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  private async query<T>(call: () => Promise<T>): Promise<T> {
    const signal = this.stopSignal.signal;
    for (let attempt = 0; ; attempt++) {
      const remaining = this.nextCallAt - this.now();
      if (remaining > 0) await this.wait(remaining, signal);
      signal.throwIfAborted();
      try {
        return await call();
      } catch (error) {
        const limited = error instanceof McpGatewayError && error.status === 429;
        if (!limited) throw error;
        const backoff = Math.min(MAX_RETRY_WAIT_MS, Math.max(2_000 * 2 ** attempt, error.retryAfterMs ?? 0));
        this.nextCallAt = this.now() + backoff;
        if (attempt >= RETRY_LIMIT) throw error;
      } finally {
        this.nextCallAt = Math.max(this.nextCallAt, this.now() + MIN_CALL_INTERVAL_MS);
      }
    }
  }

  private async memberTickets(gateway: NonNullable<CollectorOptions["gateway"]>, account: string, field: string) {
    const tickets = new Map<string, DtsStatisticsTicket>();
    for (let page = 1; ; page++) {
      const result = await this.query(() => gateway.listStatisticsPage(account, page, field));
      const before = tickets.size;
      for (const ticket of result.tickets) tickets.set(ticket.ticket.toUpperCase(), ticket);
      if (result.tickets.length && tickets.size === before) throw new McpGatewayError("DTS 分页重复返回了同一批问题单");
      if (result.total !== undefined ? tickets.size >= result.total : result.tickets.length < DTS_STATISTICS_PAGE_SIZE) break;
      if (!result.tickets.length) throw new McpGatewayError("DTS 分页提前结束，未返回全部问题单");
    }
    return [...tickets.values()];
  }

  private async collect(gateway: NonNullable<CollectorOptions["gateway"]>): Promise<void> {
    const previous = this.snapshot();
    const members: DtsSnapshot["members"] = Object.create(null);
    const earliest = this.now() - this.options.retentionDays * DAY_MS;
    const accounts = [...new Set(this.options.accounts())].sort();
    let field = this.options.createdField;
    let warning: string | undefined;
    if (accounts.length && !field) {
      try { field = await this.query(() => gateway.statisticsCreatedField()); }
      catch (error) {
        warning = warningMessage(error);
        this.options.log?.(`DTS 创建时间字段识别失败: ${warning}`);
      }
    }
    for (const account of accounts) {
      this.stopSignal.signal.throwIfAborted();
      if (field) {
        try {
          const tickets = await this.memberTickets(gateway, account, field);
          members[account] = { tickets, collected_at: new Date(this.now()).toISOString() };
          continue;
        } catch (error) {
          members[account] = { warning: warningMessage(error) };
          this.options.log?.(`DTS 账号 ${account} 采集失败: ${members[account].warning}`);
        }
      }
      const retained = previous && Object.hasOwn(previous.members, account) ? previous.members[account] : undefined;
      const stale = retained?.collected_at && Date.parse(retained.collected_at) >= earliest;
      members[account] = {
        ...(stale ? retained : undefined),
        warning: members[account]?.warning ?? warning,
      };
    }
    this.stopSignal.signal.throwIfAborted();
    attributeToLatestMember(members);
    const collected_at = new Date(this.now()).toISOString();
    const snapshot: DtsSnapshot = { handler_field: DTS_STATISTICS_HANDLER_FIELD, collected_at, members, warning };
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    durableWriteFileSync(join(this.directory, `${collected_at.slice(0, 10)}.json`), JSON.stringify(snapshot), { mode: 0o600 });
    this.cached = snapshot;
    this.readWarning = undefined;
    const cutoff = new Date(Date.parse(collected_at.slice(0, 10)) - (this.options.retentionDays - 1) * DAY_MS).toISOString().slice(0, 10);
    for (const name of this.files()) {
      if (name.slice(0, 10) < cutoff) {
        try { rmSync(join(this.directory, name)); }
        catch (error) { this.options.log?.(`DTS 历史快照清理失败: ${String(error)}`); }
      }
    }
  }
}
