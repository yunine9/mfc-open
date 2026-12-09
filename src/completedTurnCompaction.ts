import type { ProjectedSessionEntry } from "@earendil-works/pi-coding-agent";
import type { CompletedTurnSpan } from "./requirementTurnBoundary.ts";

type Message = ProjectedSessionEntry["messages"][number];
type Assistant = Extract<Message, { role: "assistant" }>;
const REPEATED_TEXT = "[本轮较早的一段说明与后续保留的原文一致。]";

export interface CompletedTurnCompactionEdit {
  entryId: string;
  omitThinking: number[];
  replaceRepeatedText: number[];
}

export interface CompletedTurnCompactionPlan {
  span: CompletedTurnSpan;
  edits: CompletedTurnCompactionEdit[];
}

function editable(message: Assistant): boolean {
  if (message.deferred || !["stop", "toolUse"].includes(message.stopReason) || !Array.isArray(message.content)) return false;
  const hasToolCall = message.content.some(block => block.type === "toolCall");
  return !message.content.some(block =>
    (block.type === "text" && block.textSignature !== undefined)
    || (block.type === "toolCall" && (block.thoughtSignature !== undefined || block.namespace !== undefined))
    || (hasToolCall && block.type === "thinking" && block.thinkingSignature !== undefined));
}

export function applyCompletedTurnCompactionEdit(message: Assistant, edit: CompletedTurnCompactionEdit): Assistant {
  if (!editable(message) || !Array.isArray(edit.omitThinking) || !Array.isArray(edit.replaceRepeatedText)) return message;
  const omitted = new Set(edit.omitThinking);
  const repeated = new Set(edit.replaceRepeatedText);
  if (!omitted.size && !repeated.size) return message;
  if ((omitted.size && message.content.some(block => block.type === "toolCall"))
      || [...omitted].some(index => !Number.isInteger(index) || message.content[index]?.type !== "thinking")
      || [...repeated].some(index => !Number.isInteger(index) || message.content[index]?.type !== "text")) return message;
  const content = message.content.flatMap((block, index): Assistant["content"] => {
    if (omitted.has(index)) return [];
    if (repeated.has(index)) return [{ type: "text", text: REPEATED_TEXT }];
    return [block];
  });
  return content.some(block => block.type === "text" && block.text.trim()) ? { ...message, content } : message;
}

function toolCallsSettled(entries: readonly ProjectedSessionEntry[]): boolean {
  const pending = new Set<string>();
  for (const { messages } of entries) for (const message of messages) {
    if (message.role === "assistant" && Array.isArray(message.content)) {
      for (const block of message.content) if (block.type === "toolCall") {
        if (pending.has(block.id)) return false;
        pending.add(block.id);
      }
    } else if (message.role === "toolResult" && !pending.delete(message.toolCallId)) return false;
  }
  return pending.size === 0;
}

function completedRanges(entries: readonly ProjectedSessionEntry[], spans: readonly CompletedTurnSpan[]) {
  const positions = new Map(entries.map(({ sourceEntry }, index) => [sourceEntry.id, index]));
  const ranges = spans.flatMap(span => {
    const first = positions.get(span.firstEntryId);
    const last = positions.get(span.lastEntryId);
    if (first === undefined || last === undefined || first >= last) return [];
    const start = entries[first];
    const end = entries[last];
    const final = end.messages[0];
    if (start.sourceEntry.type !== "message" || start.messages[0]?.role !== "user"
        || end.sourceEntry.type !== "message" || final?.role !== "assistant" || final.stopReason !== "stop") return [];
    return [{ span, first, last }];
  }).sort((left, right) => left.first - right.first);
  return ranges.some(({ first }, index) => index > 0 && first <= ranges[index - 1].last) ? [] : ranges;
}

function turnEdits(entries: readonly ProjectedSessionEntry[], estimateTokens: (value: unknown) => number) {
  const edits: CompletedTurnCompactionEdit[] = [];
  let saved = 0;
  const laterText = new Set<string>();
  const replacementTokens = estimateTokens({ type: "text", text: REPEATED_TEXT });
  for (let index = entries.length - 1; index >= 0; index--) {
    const { sourceEntry, messages } = entries[index];
    const [message] = messages;
    if (message?.role !== "assistant" || sourceEntry.type !== "message" || sourceEntry.message !== message
        || !Array.isArray(message.content) || !["stop", "toolUse"].includes(message.stopReason)) continue;
    const edit: CompletedTurnCompactionEdit = { entryId: sourceEntry.id, omitThinking: [], replaceRepeatedText: [] };
    if (editable(message)) {
      const hasToolCall = message.content.some(block => block.type === "toolCall");
      for (const [blockIndex, block] of message.content.entries()) {
        if (block.type === "thinking" && !hasToolCall) edit.omitThinking.push(blockIndex);
        if (block.type === "text" && laterText.has(block.text) && estimateTokens(block) > replacementTokens) {
          edit.replaceRepeatedText.push(blockIndex);
        }
      }
    }
    const projected = applyCompletedTurnCompactionEdit(message, edit);
    const difference = projected === message ? 0 : estimateTokens(message.content) - estimateTokens(projected.content);
    if (difference > 0) {
      edits.push(edit);
      saved += difference;
    }
    // 只有仍在上下文里的后续原文可以替代较早的复述。
    for (const [blockIndex, block] of message.content.entries()) {
      if (block.type === "text" && (difference <= 0 || !edit.replaceRepeatedText.includes(blockIndex))) laterText.add(block.text);
    }
  }
  return { edits: edits.reverse(), saved };
}

/** 只整理经宿主确认结束的旧回合，原文和用户决定仍由 Pi 保存。 */
export function planCompletedTurnCompaction(
  entries: readonly ProjectedSessionEntry[],
  completedTurns: readonly CompletedTurnSpan[],
  tokensToFree: number,
  estimateTokens: (value: unknown) => number,
): CompletedTurnCompactionPlan[] {
  if (tokensToFree <= 0 || !completedTurns.length) return [];
  const currentInput = entries.findLastIndex(({ sourceEntry, messages }) =>
    sourceEntry.type === "message" && messages[0]?.role === "user");
  const plans: CompletedTurnCompactionPlan[] = [];
  for (const { span, first, last } of completedRanges(entries, completedTurns)) {
    // 交接后的新输入进入会话之前，最新回合仍保留原样。
    if (last >= currentInput) break;
    const turn = entries.slice(first, last + 1);
    if (!toolCallsSettled(turn)) continue;
    const { edits, saved } = turnEdits(turn, estimateTokens);
    if (!edits.length) continue;
    plans.push({ span, edits });
    tokensToFree -= saved;
    if (tokensToFree <= 0) break;
  }
  return plans;
}
