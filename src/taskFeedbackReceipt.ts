import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { KernelFeedbackItem, KernelFeedbackResultItem } from "./kernelDelivery.ts";

export const FEEDBACK_RESULT_STATUSES = ["fixed", "explained", "needs_human", "not_applicable"] as const;
const MAX_RECEIPT_BYTES = 512 * 1024;
const MAX_TEXT_LENGTH = 4000;

export interface ActiveFeedbackReceipt {
  batchId: string;
  path: string;
  items: KernelFeedbackItem[];
  ignoredIds?: ReadonlySet<string>;
}

export function feedbackReceiptInstructions(active: ActiveFeedbackReceipt): string {
  return [
    "每处理完一条反馈，用 task_feedback_result 登记该条结果。用以下完整 ID 填 feedback_id，说明实际处理情况；可用 task_context 的 feedback 视图核对当前批次。",
    '写法示例：{"feedback_id":"<原始 ID>","status":"explained","summary":"<实际处理说明>"}。如有核对位置或依据，可填写 evidence。',
    "如果工具返回错误，按返回的原因修正并重试。此前已提交的有效条目会保留。旧提示中要求手写回执文件的步骤改用这个工具。",
    JSON.stringify(active.items.map(({ id, summary }) => ({ id, summary })), null, 2),
  ].join("\n");
}

function receiptFile(path: string) {
  const directory = lstatSync(dirname(path), { throwIfNoEntry: false });
  if (!directory) return undefined;
  if (!directory.isDirectory()) throw new Error("回执目录不是普通目录");
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (file && !file.isFile()) throw new Error("回执不是普通文件");
  return file;
}

function resultEntry(value: unknown, expected: ReadonlySet<string>, label: string): KernelFeedbackResultItem {
  const row = value as Partial<KernelFeedbackResultItem> | null;
  const id = row?.id;
  if (typeof id !== "string" || !id.trim()) throw new Error(`${label}缺少反馈 ID`);
  if (!expected.has(id)) throw new Error(`反馈 ID ${JSON.stringify(id)} 不属于当前批次，请使用完整原始 ID`);
  const { status, summary, evidence } = row!;
  if (!status || !FEEDBACK_RESULT_STATUSES.includes(status)) {
    throw new Error(`反馈 ${id} 的 status 必须是 ${FEEDBACK_RESULT_STATUSES.join("、")} 之一`);
  }
  if (typeof summary !== "string" || !summary.trim()) throw new Error(`反馈 ${id} 的 summary 缺少处理说明`);
  if (evidence !== undefined && typeof evidence !== "string") throw new Error(`反馈 ${id} 的 evidence 必须是文字`);
  // Preserve readable results from older agents that used the full text field.
  return { id, status, summary: summary.trim().slice(0, MAX_TEXT_LENGTH),
    evidence: evidence?.trim().slice(0, MAX_TEXT_LENGTH) || undefined };
}

export function readTaskFeedbackReceipt(active: ActiveFeedbackReceipt): {
  results: KernelFeedbackResultItem[];
  problems: string[];
  missing: boolean;
} {
  const stat = receiptFile(active.path);
  if (!stat?.size) return { missing: true, results: [], problems: [] };
  const invalid = (problem: string) => ({ missing: false, results: [], problems: [problem] });
  if (stat.size > MAX_RECEIPT_BYTES) return invalid("回执超过 512 KiB，请逐条登记简短的处理说明");
  const text = readFileSync(active.path, "utf8").trim();
  if (!text) return { missing: true, results: [], problems: [] };
  let raw: { batch_id?: unknown; results?: unknown } | null;
  try { raw = JSON.parse(text); }
  catch { return invalid("旧回执无法读取，文件不是完整的 JSON"); }
  const problems: string[] = [];
  if (raw?.batch_id === undefined) problems.push(`旧回执缺少 batch_id，期望 ${active.batchId}`);
  else if (raw.batch_id !== active.batchId) problems.push(`旧回执 batch_id 不匹配，当前批次为 ${active.batchId}`);
  if (!Array.isArray(raw?.results)) problems.push("旧回执的 results 缺失或不是数组");
  // Legacy schema markers are purely descriptive. Only the batch and entries carry meaning.
  if (problems.length || !Array.isArray(raw?.results)) return { missing: false, results: [], problems };

  const expected = new Set(active.items.map(({ id }) => id));
  const results = new Map<string, KernelFeedbackResultItem>();
  const seen = new Set<string>();
  for (const [index, row] of raw.results.entries()) {
    if (active.ignoredIds?.has(row?.id)) continue;
    if (expected.has(row?.id)) {
      if (seen.has(row.id)) {
        results.delete(row.id);
        problems.push(`反馈 ID ${row.id} 重复，请重新登记该条的唯一结果`);
        continue;
      }
      seen.add(row.id);
    }
    try {
      const result = resultEntry(row, expected, `旧回执第 ${index + 1} 条`);
      results.set(result.id, result);
    } catch (error) {
      problems.push((error as Error).message);
    }
  }
  return { missing: false, results: [...results.values()], problems };
}

export function missingFeedbackResults(active: ActiveFeedbackReceipt, results: KernelFeedbackResultItem[]): string[] {
  const recorded = new Set(results.map(({ id }) => id));
  return active.items.map(({ id }) => id).filter(id => !recorded.has(id));
}

export function writeTaskFeedbackResult(active: ActiveFeedbackReceipt, input: {
  feedback_id: string; status: string; summary: string; evidence?: string;
}): string {
  const result = resultEntry({ ...input, id: input.feedback_id }, new Set(active.items.map(({ id }) => id)), "本次提交");
  const previous = readTaskFeedbackReceipt(active);
  const results = [...previous.results.filter(({ id }) => id !== result.id), result];
  // Keep the old marker for deployments that may still read these files after a rollback.
  const text = JSON.stringify({ schema: "mae-flow-feedback-results/1", batch_id: active.batchId, results });
  if (Buffer.byteLength(text) > MAX_RECEIPT_BYTES) throw new Error("回执合计超过 512 KiB，请缩短处理说明和依据后重试");
  mkdirSync(dirname(active.path), { recursive: true, mode: 0o700 });
  const temporary = `${active.path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, text, { mode: 0o600, flag: "wx" });
    renameSync(temporary, active.path);
  } finally {
    rmSync(temporary, { force: true });
  }
  const missing = missingFeedbackResults(active, results);
  return [`已登记 ${result.id}，本批已有 ${results.length}/${active.items.length} 条结果。`,
    ...(previous.problems.length ? [`已保留旧回执中可确认的条目。${previous.problems.join("；")}。`] : []),
    ...(missing.length ? [`请继续登记 ${missing.join("、")}。`] : [])].join(" ");
}
