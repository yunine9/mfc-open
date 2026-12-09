import type { ProjectedSessionEntry } from "@earendil-works/pi-coding-agent";
import { isWorkspaceReadReference } from "./readCompaction.ts";

type Message = ProjectedSessionEntry["messages"][number];
type Assistant = Extract<Message, { role: "assistant" }>;
type ToolCall = Extract<Assistant["content"][number], { type: "toolCall" }>;
type ToolResult = Extract<Message, { role: "toolResult" }>;

interface ReadEvidence {
  args: string;
  raw: string;
  reference?: string;
}

interface ToolBatch {
  entryIds: string[];
  calls: Map<string, ToolCall>;
  reads: ReadEvidence[];
  originalCalls: boolean;
  removable: boolean;
}

function isLineNumber(value: unknown): boolean {
  return value === undefined || (typeof value === "number" && Number.isSafeInteger(value) && value > 0);
}

function readText(message: ToolResult): string | undefined {
  if (message.toolName !== "read" || message.isError || message.nestedCalls
      || !Array.isArray(message.content) || message.content.length !== 1) return;
  const [block] = message.content;
  if (block?.type !== "text" || block.textSignature !== undefined || typeof block.text !== "string"
      || block.text.startsWith("Read image file [") || /^\[Line \d+ is /.test(block.text)) return;
  // Native Read only attaches truncation details. In particular, a restored
  // host receipt is useful history but is not a fresh native tool result.
  const details = message.details;
  if (details !== undefined && (!details || typeof details !== "object" || Array.isArray(details)
      || Object.keys(details).some(key => key !== "truncation"))) return;
  return block.text;
}

function readEvidence(call: ToolCall, message: ToolResult, original: Message): ReadEvidence | undefined {
  if (call.name !== "read" || call.namespace !== undefined || call.thoughtSignature !== undefined
      || original.role !== "toolResult" || original.toolCallId !== message.toolCallId
      || !call.arguments || typeof call.arguments !== "object" || Array.isArray(call.arguments)) return;
  const { path, offset, limit } = call.arguments;
  if (typeof path !== "string" || !path || !isLineNumber(offset) || !isLineNumber(limit)
      || Object.keys(call.arguments).some(key => !["path", "offset", "limit"].includes(key))) return;
  const raw = readText(original);
  const projected = readText(message);
  if (raw === undefined || projected === undefined) return;
  const reference = original === message ? undefined : projected;
  if (reference !== undefined && !isWorkspaceReadReference(reference)) return;
  return { args: JSON.stringify([path, offset, limit]), raw, reference };
}

function completedToolBatches(entries: readonly ProjectedSessionEntry[]): ToolBatch[] {
  const completed: ToolBatch[] = [];
  let batch: ToolBatch | undefined;
  for (const { sourceEntry, messages } of entries) {
    if (!messages.length) continue;
    const [message] = messages;
    if (sourceEntry.type !== "message" || messages.length !== 1) {
      batch = undefined;
      continue;
    }
    if (message.role === "assistant") {
      batch = undefined;
      if (!Array.isArray(message.content)) continue;
      const calls = message.content.filter(block => block.type === "toolCall");
      const pending = new Map(calls.map(call => [call.id, call]));
      if (calls.length && pending.size === calls.length && message.stopReason === "toolUse") {
        const originalCalls = sourceEntry.message === message;
        batch = { entryIds: [sourceEntry.id], calls: pending, reads: [], originalCalls,
          removable: originalCalls && calls.length === message.content.length };
      }
      continue;
    }
    if (!batch || message.role !== "toolResult") {
      batch = undefined;
      continue;
    }
    const call = batch.calls.get(message.toolCallId);
    if (!call) {
      batch = undefined;
      continue;
    }
    batch.calls.delete(message.toolCallId);
    batch.entryIds.push(sourceEntry.id);
    const evidence = batch.originalCalls ? readEvidence(call, message, sourceEntry.message) : undefined;
    if (evidence) batch.reads.push(evidence);
    else batch.removable = false;
    if (!batch.calls.size) {
      completed.push(batch);
      batch = undefined;
    }
  }
  return completed;
}

/** 只规划整个已结束批次的删除。较晚保留的读取必须包含同一份可见证据。 */
export function duplicateReadBatchEntries(
  entries: readonly ProjectedSessionEntry[],
): string[][] {
  const batches = completedToolBatches(entries);
  const retained = new Map<string, Map<string, { full: boolean; references: Set<string> }>>();
  const duplicates: string[][] = [];
  for (let index = batches.length - 1; index >= 0; index--) {
    const batch = batches[index];
    const covered = index < batches.length - 1 && batch.removable && batch.reads.every(read => {
      const later = retained.get(read.args)?.get(read.raw);
      return later?.full || (read.reference !== undefined && later?.references.has(read.reference));
    });
    if (covered) {
      duplicates.push(batch.entryIds);
      continue;
    }
    // 已选删除的批次不能给更早的读取作证，同一批的读取也不能互相作证。
    for (const read of batch.reads) {
      let byText = retained.get(read.args);
      if (!byText) retained.set(read.args, byText = new Map());
      let evidence = byText.get(read.raw);
      if (!evidence) byText.set(read.raw, evidence = { full: false, references: new Set() });
      if (read.reference === undefined) evidence.full = true;
      else evidence.references.add(read.reference);
    }
  }
  // 只剩逐字重复的结果时一次移除，后续请求无需继续传输这些副本。
  return duplicates.reverse();
}
