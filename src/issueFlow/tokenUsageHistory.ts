import { closeSync, existsSync, openSync, readFileSync, readdirSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import { estimateContextText } from "../compactionSummaryChunks.ts";
import { modelTokenUsageSample } from "../tokenUsage.ts";
import { addIssueTokenCounts, type IssueTokenCounts, type IssueTokenEstimate, type IssueTokenUsageState } from "./tokenUsage.ts";

// 历史现场可能很大；一份文件超限时只估算可读部分，并明确标记不完整。
const MAX_HISTORY_BYTES = 32 * 1024 * 1024;
const MIN_CALIBRATION_SAMPLES = 5;
const MAX_CALIBRATION_MAPE = 0.35;

interface Rows { rows: Record<string, any>[]; partial: boolean }
function readRows(path: string, limit?: number): Rows {
  if (!existsSync(path)) return { rows: [], partial: false };
  try {
    const size = statSync(path).size;
    const bytes = Math.min(size, limit ?? size, MAX_HISTORY_BYTES);
    const buffer = Buffer.alloc(bytes);
    const fd = openSync(path, "r");
    let read: number;
    try { read = readSync(fd, buffer, 0, bytes, 0); } finally { closeSync(fd); }
    const raw = buffer.subarray(0, read).toString("utf8");
    const lines = raw.split("\n");
    let partial = read < Math.min(size, limit ?? size);
    if (partial && !raw.endsWith("\n")) lines.pop();
    const rows: Record<string, any>[] = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line);
        if (row && typeof row === "object" && !Array.isArray(row)) rows.push(row);
        else partial = true;
      } catch { partial = true; }
    }
    return { rows, partial };
  } catch { return { rows: [], partial: true }; }
}

function before(value: unknown, cutoff: number): boolean {
  const time = typeof value === "number" ? value : Date.parse(String(value ?? ""));
  return Number.isFinite(time) && time < cutoff;
}

export interface NativeTokenHistory {
  counts?: IssueTokenCounts;
  sessions: string[] | "unknown";
  calls: number;
  models: string[];
  partial: boolean;
}

/** Pi 留存的是普通模型回复；摘要和图片识别不一定在这些文件里。 */
export function recoverNativeTokenHistory(root: string, startedAt: string): NativeTokenHistory {
  const sessionsRoot = join(root, "pi-agent", "sessions");
  const cutoff = Date.parse(startedAt);
  let counts: IssueTokenCounts | undefined;
  let calls = 0;
  let partial = false;
  let unknown = false;
  const sessions = new Set<string>();
  const models = new Set<string>();
  if (!Number.isFinite(cutoff) || !existsSync(sessionsRoot)) return { sessions: [], calls, models: [], partial: false };
  try {
    for (const dir of readdirSync(sessionsRoot, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const folder = join(sessionsRoot, dir.name);
      let session: string | undefined;
      try {
        const identity = JSON.parse(readFileSync(join(folder, "current.json"), "utf8")).identity;
        if (typeof identity?.session === "string") session = identity.session;
      } catch { /* 老版会话可能没有索引，不能据此猜测归属 */ }
      let found = false;
      for (const file of readdirSync(folder, { withFileTypes: true })) {
        if (!file.isFile() || !file.name.endsWith(".jsonl")) continue;
        const data = readRows(join(folder, file.name));
        partial ||= data.partial;
        const seen = new Set<string>();
        for (const row of data.rows) {
          if (row.type !== "message" || row.message?.role !== "assistant") continue;
          const rowTime = Date.parse(String(row.timestamp ?? ""));
          const timestamp = Number.isFinite(rowTime) ? rowTime
            : typeof row.message.timestamp === "number" ? row.message.timestamp : Number.NaN;
          if (!Number.isFinite(timestamp)) { partial = true; continue; }
          if (!before(timestamp, cutoff)) continue;
          const key = String(row.id ?? "");
          if (key && seen.has(key)) continue;
          if (key) seen.add(key);
          const sample = modelTokenUsageSample(row.message, session ?? "unknown", String(row.timestamp ?? startedAt));
          if (!sample) { partial = true; continue; }
          if (sample.missing_input || sample.missing_output) partial = true;
          counts = addIssueTokenCounts(counts, sample);
          calls += 1;
          found = true;
          if (row.message.provider && row.message.model) models.add(`${row.message.provider}/${row.message.model}`);
          else partial = true;
        }
      }
      if (found && session) sessions.add(session);
      else if (found) unknown = true;
    }
  } catch { partial = true; }
  return { ...(counts ? { counts } : {}), sessions: unknown ? "unknown" : [...sessions], calls,
    models: [...models], partial };
}

interface Feature {
  input: number;
  output: number;
  calls: number;
  models: Set<string>;
  partial: boolean;
  context: number;
  pending: boolean;
  blocked: boolean;
}

function feature(map: Map<string, Feature>, key: string): Feature {
  let value = map.get(key);
  if (!value) {
    value = { input: 0, output: 0, calls: 0, models: new Set(), partial: false,
      context: 0, pending: false, blocked: false };
    map.set(key, value);
  }
  return value;
}

function textSize(value: unknown): number {
  if (typeof value === "string") return estimateContextText(value);
  try { return estimateContextText(JSON.stringify(value ?? "")); } catch { return 0; }
}

function collectEventFeatures(path: string, cutoff: number, map: Map<string, Feature>): boolean {
  const data = readRows(path);
  for (const row of data.rows) {
    if (!before(row.ts, cutoff)) continue;
    const session = String(row.sessionId ?? "");
    if (!session) continue;
    const item = feature(map, session);
    const payload = row.payload ?? {};
    switch (row.kind) {
      case "user_message":
        item.context += textSize(payload.text);
        item.pending = false;
        break;
      case "agent_spawned": {
        const child = String(payload.child_session_id ?? "");
        if (child) feature(map, child).context += textSize(payload.prompt);
        break;
      }
      case "model_usage": {
        if (payload.purpose === "compaction") {
          // 摘要正文不在事件中，后续上下文无法重建。
          item.partial = true;
          item.blocked = true;
          item.pending = false;
          break;
        }
        if (item.blocked) break;
        item.calls += 1;
        item.input += item.context;
        item.pending = true;
        if (typeof payload.reasoning_tokens === "number" && payload.reasoning_tokens >= 0) {
          item.output += payload.reasoning_tokens;
        } else item.partial = true;
        if (payload.provider && payload.model) item.models.add(`${payload.provider}/${payload.model}`);
        else item.partial = true;
        break;
      }
      case "assistant_message": {
        const amount = textSize(payload.text);
        item.context += amount;
        if (item.pending && !item.blocked) item.output += amount;
        else item.partial = true;
        break;
      }
      case "tool_requested": {
        const amount = textSize({ name: payload.name, input: payload.input });
        item.context += amount;
        if (item.pending && !item.blocked) item.output += amount;
        else item.partial = true;
        if (String(payload.name ?? "").toLowerCase().includes("inspect_image")) item.partial = true;
        break;
      }
      case "tool_finished":
        item.context += textSize(payload.result);
        item.pending = false;
        break;
      case "agent_finished":
        item.context += textSize(payload.final_text);
        item.pending = false;
        break;
    }
  }
  return data.partial;
}

function transcriptFallback(root: string, bytes: number | undefined): Feature | undefined {
  if (bytes === undefined) return undefined;
  const data = readRows(join(root, "transcript.jsonl"), bytes);
  const result: Feature = { input: 0, output: 0, calls: 0, models: new Set(), partial: true,
    context: 0, pending: false, blocked: false };
  let previousAssistant = false;
  for (const row of data.rows) {
    const role = String(row.message?.role ?? row.type ?? "");
    const amount = textSize(row.message?.content);
    if (role === "assistant") {
      if (!previousAssistant) { result.calls += 1; result.input += result.context; }
      result.output += amount;
      previousAssistant = true;
    } else if (role === "user") previousAssistant = false;
    else continue;
    result.context += amount;
  }
  return result.calls ? result : undefined;
}

export interface TokenHistoryEvidence {
  native: NativeTokenHistory;
  features: Map<string, Feature>;
  transcript?: Feature;
  partial: boolean;
}

export function inspectTokenHistory(root: string, state: IssueTokenUsageState): TokenHistoryEvidence {
  const cutoff = Date.parse(state.started_at);
  const features = new Map<string, Feature>();
  let partial = !Number.isFinite(cutoff);
  if (!partial) {
    for (const path of [join(root, "events.jsonl"), join(root, "warmup", "events.jsonl"), join(root, "codecheck", "events.jsonl")]) {
      partial = collectEventFeatures(path, cutoff, features) || partial;
    }
  }
  const native = recoverNativeTokenHistory(root, state.started_at);
  const needsTranscript = !native.counts && ![...features.values()].some(item => item.calls);
  return { native, features,
    transcript: needsTranscript ? transcriptFallback(root, state.transcript_bytes) : undefined, partial };
}

export interface TokenCalibrationSample { model: string; input: number; output: number; actual: IssueTokenCounts }
export interface TokenCalibration { inputRatio: number; outputRatio: number; samples: number; mape: number }

export function historyCalibrationSample(evidence: TokenHistoryEvidence): TokenCalibrationSample | undefined {
  const { native, features } = evidence;
  const rows = [...features.values()].filter((item) => item.calls);
  if (!native.counts || native.partial || evidence.partial || native.sessions === "unknown"
      || rows.some((item) => item.partial || item.blocked) || !rows.length) return;
  if ([...features.entries()].some(([id, item]) => (item.context > 0 && !item.calls)
      || (item.calls > 0 && !native.sessions.includes(id)))) return;
  const calls = rows.reduce((sum, item) => sum + item.calls, 0);
  const input = rows.reduce((sum, item) => sum + item.input, 0);
  const output = rows.reduce((sum, item) => sum + item.output, 0);
  const models = new Set(rows.flatMap((item) => [...item.models]));
  if (calls !== native.calls || models.size !== 1 || native.models.length !== 1
      || !models.has(native.models[0]) || input <= 0 || output <= 0
      || native.counts.input_tokens <= 0 || native.counts.output_tokens <= 0) return;
  return { model: native.models[0], input, output, actual: native.counts };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** 留一法评估误差；样本不足或误差太大时不把估算当成可比较值。 */
export function calibrateTokenHistory(samples: TokenCalibrationSample[]): Map<string, TokenCalibration> {
  const grouped = new Map<string, TokenCalibrationSample[]>();
  for (const sample of samples) {
    const rows = grouped.get(sample.model) ?? [];
    rows.push(sample);
    grouped.set(sample.model, rows);
  }
  const result = new Map<string, TokenCalibration>();
  for (const [model, rows] of grouped) {
    if (rows.length < MIN_CALIBRATION_SAMPLES) continue;
    const inputRatios = rows.map((row) => row.actual.input_tokens / row.input);
    const outputRatios = rows.map((row) => row.actual.output_tokens / row.output);
    const errors = rows.map((row, index) => {
      const input = median(inputRatios.filter((_, i) => i !== index)) * row.input;
      const output = median(outputRatios.filter((_, i) => i !== index)) * row.output;
      return (Math.abs(input - row.actual.input_tokens) / row.actual.input_tokens
        + Math.abs(output - row.actual.output_tokens) / row.actual.output_tokens) / 2;
    });
    const mape = errors.reduce((sum, value) => sum + value, 0) / errors.length;
    if (!Number.isFinite(mape) || mape > MAX_CALIBRATION_MAPE) continue;
    result.set(model, { inputRatio: median(inputRatios), outputRatio: median(outputRatios),
      samples: rows.length, mape: Math.round(mape * 1000) / 1000 });
  }
  return result;
}

export function estimateTokenHistory(evidence: TokenHistoryEvidence, calibrations: Map<string, TokenCalibration>,
  covered: string[] | "unknown" = evidence.native.sessions): IssueTokenEstimate | undefined {
  if (covered === "unknown") return;
  const rows = [...evidence.features.entries()].filter(([id, item]) => item.calls && !covered.includes(id));
  // 没有模型调用事件时，对主会话的转写做粗略估算；不与已恢复的实报重叠。
  if (!rows.length && !evidence.native.counts && !covered.length && evidence.transcript) {
    rows.push(["main", evidence.transcript]);
  }
  if (!rows.length) return;
  let input = 0, output = 0;
  let partial = evidence.partial || [...evidence.features.entries()]
    .some(([id, item]) => !covered.includes(id) && !item.calls && item.context > 0);
  let calibrated = true;
  let sampleCount = Number.POSITIVE_INFINITY;
  let mape = 0;
  for (const [, item] of rows) {
    const model = item.models.size === 1 ? [...item.models][0] : "";
    const calibration = calibrations.get(model);
    calibrated &&= Boolean(calibration);
    partial ||= item.partial || item.blocked;
    input += item.input * (calibration?.inputRatio ?? 1);
    output += item.output * (calibration?.outputRatio ?? 1);
    if (calibration) { sampleCount = Math.min(sampleCount, calibration.samples); mape = Math.max(mape, calibration.mape); }
  }
  const counts = { input_tokens: Math.max(0, Math.round(input)), output_tokens: Math.max(0, Math.round(output)) };
  if (!counts.input_tokens && !counts.output_tokens) return;
  return { counts, comparable: calibrated && !partial, partial: partial || !calibrated,
    method: calibrated ? "按留存样本校准的历史估算" : "按会话记录粗略估算，未校准",
    ...(calibrated ? { calibration: { samples: sampleCount, mape } } : {}) };
}
