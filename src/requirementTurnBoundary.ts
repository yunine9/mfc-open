import type { SessionManager } from "@earendil-works/pi-coding-agent";

const REQUIREMENT_TURN_STARTED = "mae-requirement-turn-started";
export const REQUIREMENT_TURN_COMPLETED = "mae-requirement-turn-completed";

export interface CompletedTurnSpan {
  firstEntryId: string;
  lastEntryId: string;
}

/** 新需求会话从首条消息前开始记，重启沿用原检查点。 */
export function beginRequirementTurnHistory(manager: SessionManager): boolean {
  if (manager.getBranch().some(entry => entry.type === "message"
      || (entry.type === "custom" && entry.customType === REQUIREMENT_TURN_STARTED))) return false;
  manager.appendCustomEntry(REQUIREMENT_TURN_STARTED, {});
  return true;
}

/** 只在宿主已接受本段工作时调用。用原生记录证明没有未完成的工具调用。 */
export function completeRequirementTurnHistory(manager: SessionManager): boolean {
  const leaf = manager.getLeafEntry();
  if (leaf?.type === "custom" && leaf.customType === REQUIREMENT_TURN_COMPLETED) return false;
  const branch = manager.getBranch();
  const anchor = branch.findLastIndex(entry => entry.type === "custom"
    && (entry.customType === REQUIREMENT_TURN_STARTED || entry.customType === REQUIREMENT_TURN_COMPLETED));
  const entries = branch.slice(anchor + 1);
  const first = entries.find(entry => entry.type === "message" && entry.message.role !== "system");
  const last = entries.findLast(entry => entry.type === "message" && entry.message.role !== "system");
  if (first?.type !== "message" || first.message.role !== "user"
      || last?.type !== "message" || last.message.role !== "assistant"
      || last.message.stopReason !== "stop") return false;
  const pending = new Set<string>();
  for (const entry of entries) {
    if (entry.type !== "message") continue;
    const { message } = entry;
    if (message.role === "assistant") {
      for (const block of message.content) {
        if (block.type !== "toolCall") continue;
        if (pending.has(block.id)) return false;
        pending.add(block.id);
      }
    } else if (message.role === "toolResult" && !pending.delete(message.toolCallId)) return false;
  }
  if (pending.size) return false;
  if (anchor < 0) {
    // 旧会话只从这次已确认的交接开始记，之前的内容不推断范围。
    manager.appendCustomEntry(REQUIREMENT_TURN_STARTED, {});
    return false;
  }
  manager.appendCustomEntry(REQUIREMENT_TURN_COMPLETED, {
    firstEntryId: first.id, lastEntryId: last.id,
  } satisfies CompletedTurnSpan);
  return true;
}
