import type { ModelTokenUsageSample } from "../tokenUsage.ts";

export interface IssueTokenCounts {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
}

export interface IssueTokenEstimate {
  counts: IssueTokenCounts;
  comparable: boolean;
  method: string;
  /** 历史记录不足时只表示已估算部分，不代表完整会话。 */
  partial: boolean;
  calibration?: { samples: number; mape: number };
}

export interface IssueTokenUsageState {
  schema: 1;
  started_at: string;
  /** 新会话没有采集前的历史；老会话单独恢复，不与新记录重复。 */
  history_status: "none" | "pending" | "estimated" | "partial" | "unavailable";
  transcript_bytes?: number;
  recorded?: IssueTokenCounts;
  recovered?: IssueTokenCounts;
  recovered_sessions?: string[] | "unknown";
  estimate?: IssueTokenEstimate;
  updated_at?: string;
  missing_reports?: number;
  missing_input?: true;
  missing_output?: true;
  recent: Array<{ at: string; input_tokens: number; output_tokens: number }>;
}

export interface IssueTokenUsage {
  actual?: IssueTokenCounts & { total_tokens: number };
  estimated?: IssueTokenCounts & { total_tokens: number; comparable: boolean; partial: boolean; method: string;
    calibration?: { samples: number; mape: number } };
  total?: { input_tokens: number; output_tokens: number; total_tokens: number };
  history_status: IssueTokenUsageState["history_status"];
  missing_reports?: number;
  missing_input?: true;
  missing_output?: true;
  input_tokens_per_minute: number;
  output_tokens_per_minute: number;
  updated_at?: string;
}

export function newIssueTokenUsage(at: string, history: "none" | "pending" | "unavailable", transcriptBytes?: number): IssueTokenUsageState {
  return { schema: 1, started_at: at, history_status: history,
    ...(transcriptBytes !== undefined ? { transcript_bytes: transcriptBytes } : {}), recent: [] };
}

function validCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function validIssueTokenCounts(value: unknown): value is IssueTokenCounts {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return validCount(row.input_tokens) && validCount(row.output_tokens)
    && (row.cache_read_tokens === undefined || validCount(row.cache_read_tokens))
    && (row.cache_write_tokens === undefined || validCount(row.cache_write_tokens));
}

export function addIssueTokenCounts(a: IssueTokenCounts | undefined, b: IssueTokenCounts | undefined): IssueTokenCounts | undefined {
  const copy = (value: IssueTokenCounts): IssueTokenCounts => ({
    input_tokens: value.input_tokens, output_tokens: value.output_tokens,
    ...(value.cache_read_tokens !== undefined ? { cache_read_tokens: value.cache_read_tokens } : {}),
    ...(value.cache_write_tokens !== undefined ? { cache_write_tokens: value.cache_write_tokens } : {}),
  });
  if (!a) return b ? copy(b) : undefined;
  if (!b) return copy(a);
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    ...(a.cache_read_tokens !== undefined || b.cache_read_tokens !== undefined
      ? { cache_read_tokens: (a.cache_read_tokens ?? 0) + (b.cache_read_tokens ?? 0) } : {}),
    ...(a.cache_write_tokens !== undefined || b.cache_write_tokens !== undefined
      ? { cache_write_tokens: (a.cache_write_tokens ?? 0) + (b.cache_write_tokens ?? 0) } : {}),
  };
}

export function recordIssueTokenUsage(state: IssueTokenUsageState, sample: ModelTokenUsageSample): IssueTokenUsageState {
  const at = Date.parse(sample.at);
  if (!Number.isFinite(at) || !validIssueTokenCounts(sample)) return state;
  const counts: IssueTokenCounts = { input_tokens: sample.input_tokens, output_tokens: sample.output_tokens,
    ...(sample.cache_read_tokens !== undefined ? { cache_read_tokens: sample.cache_read_tokens } : {}),
    ...(sample.cache_write_tokens !== undefined ? { cache_write_tokens: sample.cache_write_tokens } : {}) };
  if (!counts.input_tokens && !counts.output_tokens && !counts.cache_read_tokens && !counts.cache_write_tokens) return state;
  const recent = Array.isArray(state.recent) ? state.recent.filter((row) => row && typeof row.at === "string"
    && validCount(row.input_tokens) && validCount(row.output_tokens)
    && Date.parse(row.at) > at - 60_000 && Date.parse(row.at) <= at + 1_000) : [];
  return { ...state, recorded: addIssueTokenCounts(validIssueTokenCounts(state.recorded) ? state.recorded : undefined, counts), updated_at: sample.at,
    ...(sample.missing_input || sample.missing_output ? { missing_reports: (state.missing_reports ?? 0) + 1 } : {}),
    ...(sample.missing_input ? { missing_input: true as const } : {}),
    ...(sample.missing_output ? { missing_output: true as const } : {}),
    recent: [...recent,
      { at: sample.at, input_tokens: counts.input_tokens, output_tokens: counts.output_tokens }] };
}

export function issueTokenUsageSnapshot(state: IssueTokenUsageState | undefined, now = Date.now()): IssueTokenUsage | undefined {
  if (!state || state.schema !== 1) return undefined;
  const actual = addIssueTokenCounts(validIssueTokenCounts(state.recovered) ? state.recovered : undefined,
    validIssueTokenCounts(state.recorded) ? state.recorded : undefined);
  const estimate = state.estimate && validIssueTokenCounts(state.estimate.counts) ? state.estimate : undefined;
  if (!actual && !estimate && !state.missing_reports && state.history_status !== "pending") return undefined;
  const combined = addIssueTokenCounts(actual, estimate?.counts);
  const recent = Array.isArray(state.recent) ? state.recent.filter((row) => {
    if (!row || typeof row.at !== "string" || !validCount(row.input_tokens) || !validCount(row.output_tokens)) return false;
    const at = Date.parse(row.at);
    return Number.isFinite(at) && at > now - 60_000 && at <= now + 1_000;
  }) : [];
  return {
    ...(actual ? { actual: { ...actual, total_tokens: actual.input_tokens + actual.output_tokens } } : {}),
    ...(estimate ? { estimated: { ...estimate.counts,
      total_tokens: estimate.counts.input_tokens + estimate.counts.output_tokens,
      comparable: estimate.comparable, partial: estimate.partial, method: estimate.method,
      ...(estimate.calibration ? { calibration: estimate.calibration } : {}) } } : {}),
    ...(combined ? { total: { input_tokens: combined.input_tokens, output_tokens: combined.output_tokens,
      total_tokens: combined.input_tokens + combined.output_tokens } } : {}),
    history_status: state.history_status,
    ...(state.missing_reports ? { missing_reports: state.missing_reports } : {}),
    ...(state.missing_input ? { missing_input: true as const } : {}),
    ...(state.missing_output ? { missing_output: true as const } : {}),
    input_tokens_per_minute: recent.reduce((sum, row) => sum + row.input_tokens, 0),
    output_tokens_per_minute: recent.reduce((sum, row) => sum + row.output_tokens, 0),
    ...(state.updated_at ? { updated_at: state.updated_at } : {}),
  };
}
