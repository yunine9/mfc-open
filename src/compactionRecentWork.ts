import type { ProjectedSessionEntry } from "@earendil-works/pi-coding-agent";

type Message = ProjectedSessionEntry["messages"][number];
type Row = { messages: Message[] };

/** 从最近的工具结果往回数，只保留能整组放进预算的调用和结果。 */
export function recentToolWork(rows: Row[], budget: number, estimate: (message: Message) => number) {
  let start = rows.length;
  let oversizedExcerpt = "";
  let complete = false;
  while (start > 0) {
    let callIndex = start - 1;
    while (callIndex >= 0 && rows[callIndex].messages[0]?.role === "toolResult") callIndex--;
    if (callIndex < 0 || callIndex === start - 1) break;
    const call = rows[callIndex].messages[0];
    if (call.role !== "assistant" || call.stopReason !== "toolUse") break;
    const results = rows.slice(callIndex + 1, start).map(row => row.messages[0]);
    const calls = call.content.filter(block => block.type === "toolCall");
    const pending = new Map(calls.map(block => [block.id, block.name]));
    if (pending.size !== calls.length || results.length !== calls.length || !results.every(result =>
      result.role === "toolResult" && pending.get(result.toolCallId) === result.toolName && pending.delete(result.toolCallId))) break;
    complete = true;
    const cost = results.reduce((sum, result) => sum + estimate(result), estimate(call));
    if (cost > budget) {
      if (start === rows.length) oversizedExcerpt = recentResultExcerpt(results, budget);
      break;
    }
    budget -= cost;
    start = callIndex;
  }
  return complete ? { start, oversizedExcerpt } : undefined;
}

function recentResultExcerpt(results: Message[], budget: number): string {
  // 限制整段摘录的大小，多工具并发时各分一份。保留错误状态及首尾原文。
  const chars = Math.min(800, Math.floor(budget / 3));
  const lines: string[] = [];
  let left = chars;
  for (const [index, result] of results.entries()) {
    if (result.role !== "toolResult") continue;
    const label = `${result.toolName}（${result.isError ? "失败" : "结果"}）：`;
    const share = Math.floor(left / (results.length - index));
    if (share < label.length + 16) continue;
    const value = result.content.flatMap(block => block.type === "text" ? [block.text] : []).join("\n");
    if (!value) continue;
    const half = Math.floor((share - label.length - 3) / 2);
    const excerpt = value.length <= 2 * half ? value
      : value.slice(0, half).replace(/[\uD800-\uDBFF]$/u, "") + "\n…\n" + value.slice(-half).replace(/^[\uDC00-\uDFFF]/u, "");
    lines.push(label + excerpt);
    left -= label.length + excerpt.length + 1;
  }
  return lines.length ? "最近工具返回的原文摘录：\n" + lines.join("\n") : "";
}
