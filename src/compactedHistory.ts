import { defineTool, type SessionManager } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { REQUIREMENT_TURN_COMPLETED, type CompletedTurnSpan } from "./requirementTurnBoundary.ts";
import { estimateContextText } from "./compactionSummaryChunks.ts";

type Entry = ReturnType<SessionManager["getBranch"]>[number];
type Kind = "user" | "decision" | "assistant" | "tool";
type Source = { id: string; kind: Kind; tool?: string; blocks: string[] };
type Match = { entry_id: string; kind: Kind; tool?: string; block: number; offset: number; excerpt: string };

export const COMPACTED_HISTORY_TOOL = "ReadCompactedHistory";
export const COMPACTION_CONTINUATION = "请依据交接摘要继续尚未完成的当前任务。已经执行的操作不要重做；需要核实时读取对应文件或日志。";
const PAGE_SIZE = 6;
const TEXT_LIMIT = 2000;

function sources(branch: Entry[], end: number): Source[] {
  // 恢复引导是宿主生成的，不把它当成用户又交办了一次。
  const continuations = new Set(branch.flatMap((entry, index) => {
    if (entry.type !== "compaction") return [];
    const details = entry.details as { strategy?: unknown; continuationEntryId?: unknown } | undefined;
    if (details?.continuationEntryId !== undefined) {
      return details.continuationEntryId === entry.firstKeptEntryId ? [entry.firstKeptEntryId] : [];
    }
    // 旧会话未标来源。只识别紧贴原生摘要、内容有固定开头的宿主引导。
    const previous = branch[index - 1];
    if (details?.strategy !== "mae-budget-v1" || entry.parentId !== entry.firstKeptEntryId
      || previous?.id !== entry.firstKeptEntryId || previous.type !== "message"
      || previous.message?.role !== "user" || !Array.isArray(previous.message.content)) return [];
    const first = previous.message.content[0];
    return first?.type === "text" && typeof first.text === "string" && first.text.startsWith(COMPACTION_CONTINUATION + "\n")
      ? [previous.id] : [];
  }));
  return branch.slice(0, end).flatMap((entry): Source[] => {
    if (entry.type !== "message" || continuations.has(entry.id)) return [];
    const message = entry.message;
    if (!message) return [];
    if (message.role === "bashExecution" && !message.excludeFromContext && typeof message.output === "string" && message.output) {
      return [{ id: entry.id, kind: "tool", tool: "Bash", blocks: [message.output] }];
    }
    if (message.role !== "user" && message.role !== "assistant" && message.role !== "toolResult") return [];
    if (message.role === "assistant" && ["error", "aborted"].includes(message.stopReason)) return [];
    const content = message.content;
    const blocks = typeof content === "string" ? [content] : Array.isArray(content)
      ? content.flatMap(block => block?.type === "text" && typeof block.text === "string" ? [block.text] : []) : [];
    if (!blocks.some(Boolean)) return [];
    if (message.role !== "toolResult") return [{ id: entry.id, kind: message.role, blocks }];
    const decision = !message.isError && message.toolName === "AskUserQuestion";
    // 不把回读结果再次收为一条新证据，原来的编号继续可查。
    if (message.toolName === COMPACTED_HISTORY_TOOL) return [];
    return [{ id: entry.id, kind: decision ? "decision" : "tool", tool: message.toolName, blocks }];
  });
}

/** 仅用 Pi 当前分支里的原始文本，工具没有路径、其他会话或内部字段参数。 */
function compactedSources(manager: SessionManager): Source[] {
  const branch = manager.getBranch();
  const index = branch.findLastIndex(entry => entry.type === "compaction");
  const compaction = branch[index];
  if (compaction?.type !== "compaction") return [];
  const end = branch.findIndex(entry => entry.id === compaction.firstKeptEntryId);
  return end >= 0 && end <= index ? sources(branch, end) : [];
}

/** 编号指向原始文本。近期交接给出可直接回读的首尾，旧交接只占一行。 */
function archivedTurnIndex(branch: Entry[], end: number, archived: Source[]): string {
  const byId = new Map(archived.map(source => [source.id, source]));
  const recent: string[] = [];
  let count = 0;
  for (let i = 0; i < end; i++) {
    const entry = branch[i];
    if (entry.type !== "custom" || entry.customType !== REQUIREMENT_TURN_COMPLETED) continue;
    const span = entry.data as Partial<CompletedTurnSpan> | undefined;
    const user = span?.firstEntryId && byId.get(span.firstEntryId);
    const answer = span?.lastEntryId && byId.get(span.lastEntryId);
    if (!user || user.kind !== "user" || !answer || answer.kind !== "assistant") continue;
    // 最多三行，每行只取第一段原话的开头；整理几百轮后索引仍然有界。
    const title = user.blocks[0].slice(0, 60).replace(/[\uD800-\uDBFF]$/u, "").replace(/\s+/gu, " ");
    recent.push(`用户 ${user.id}「${title}${user.blocks[0].length > 60 ? "…" : ""}」；答复 ${answer.id}`);
    if (recent.length > 3) recent.shift();
    count++;
  }
  if (!count) return "";
  const older = count > recent.length ? `\n更早的 ${count - recent.length} 轮可按关键词检索。` : "";
  return "\n已归档的交接（原文编号）：\n" + recent.join("\n") + older;
}

export function compactedHistoryHint(manager: SessionManager, firstKeptEntryId?: string, excerptBudget = 0): string {
  const branch = manager.getBranch();
  const end = firstKeptEntryId === undefined ? branch.length
    : branch.findIndex(entry => entry.id === firstKeptEntryId);
  const archived = end < 0 ? [] : sources(branch, end);
  if (!archived.length) return "";
  const user = archived.findLast(entry => entry.kind === "user");
  const decision = archived.findLast(entry => entry.kind === "decision");
  const references = [
    user && `最近折叠的用户消息编号 ${user.id}`,
    decision && `最近折叠的用户答复编号 ${decision.id}`,
  ].filter(Boolean).join("；");
  const hint = `需要核对压缩前的指令、答复、待办或工具证据时，用 ${COMPACTED_HISTORY_TOOL} 按编号或关键词读取原文，无需重跑命令。以当前用户要求为准。`
    + (references ? ` ${references}。` : "") + archivedTurnIndex(branch, end, archived);
  if (!excerptBudget) return hint;

  const assistant = archived.filter(entry => entry.kind === "assistant").slice(-2).reverse();
  const tool = archived.findLast(entry => entry.kind === "tool");
  const recent = [
    ...(decision ? [{ source: decision, label: "用户答复" }] : []),
    ...(user ? [{ source: user, label: "用户消息" }] : []),
    ...assistant.map(source => ({ source, label: "助手记录" })),
    ...(tool ? [{ source: tool, label: `${tool.tool} 工具结果` }] : []),
  ];
  const excerpts: string[] = [];
  for (const { source, label } of recent) {
    const reference = `${label} ${source.id}`;
    // 整条短记录才直接带回，避免截断一句约束改变原意。长记录留编号供回读。
    const text = source.blocks.join("\n");
    const full = `${reference}（原文）：\n${text}`;
    const entry = full.length <= excerptBudget * 3 && estimateContextText(full) < excerptBudget
      ? full : `${reference}（按编号回读原文）`;
    const cost = estimateContextText(entry) + 1;
    if (cost <= excerptBudget) {
      excerpts.push(entry);
      excerptBudget -= cost;
    }
  }
  return [`部分历史曾触及摘要输出上限，只保留已经完整生成的摘要。以当前请求和后续原文为准。重复可能产生影响的操作前，先核对原文里的决定和已完成记录。\n${hint}`,
    ...excerpts].join("\n\n");
}

function isLowSurrogate(text: string, index: number): boolean {
  const unit = text.charCodeAt(index), previous = text.charCodeAt(index - 1);
  return unit >= 0xdc00 && unit <= 0xdfff && previous >= 0xd800 && previous <= 0xdbff;
}

export function createCompactedHistoryTool(manager: SessionManager) {
  return defineTool({
    name: COMPACTED_HISTORY_TOOL,
    label: "回读已压缩的会话",
    description: "按需核对本会话被摘要替代的原始文本。用 query 查找，或用 entry_id 分段读取；不会重跑工具。",
    parameters: Type.Object({
      entry_id: Type.Optional(Type.String({ maxLength: 64 })),
      query: Type.Optional(Type.String({ maxLength: 200 })),
      kind: Type.Optional(Type.Union([Type.Literal("user"), Type.Literal("decision"), Type.Literal("assistant"), Type.Literal("tool")])),
      block: Type.Optional(Type.Integer({ minimum: 1, description: "从 1 开始的文本块编号" })),
      offset: Type.Optional(Type.Integer({ minimum: 0, description: "从 0 开始；续读用上次返回的 next_offset" })),
    }),
    execute: async (_call, input, signal) => {
      signal?.throwIfAborted();
      const archived = compactedSources(manager);
      const offset = input.offset ?? 0;
      if (input.entry_id !== undefined) {
        const source = archived.find(item => item.id === input.entry_id);
        const block = input.block ?? 1;
        const raw = source?.blocks[block - 1];
        if (!source || raw === undefined || offset > raw.length || isLowSurrogate(raw, offset)) {
          return { content: [{ type: "text", text: "没有对应的已压缩文本，请使用检索返回的编号和续读位置。" }],
            details: {}, isError: true };
        }
        let end = Math.min(raw.length, offset + TEXT_LIMIT);
        if (isLowSurrogate(raw, end)) end--;
        return { content: [
          { type: "text", text: JSON.stringify({ entry_id: source.id, kind: source.kind, tool: source.tool,
            block, blocks: source.blocks.length, offset, next_offset: end < raw.length ? end : null }) },
          { type: "text", text: raw.slice(offset, end) },
        ], details: {} };
      }
      const matches: Match[] = [];
      let skipped = 0;
      for (const source of archived.reverse()) {
        if (input.kind && source.kind !== input.kind) continue;
        const block = source.blocks.findIndex(text => !input.query || text.includes(input.query));
        if (block < 0 || skipped++ < offset) continue;
        const raw = source.blocks[block];
        let start = Math.max(0, input.query ? raw.indexOf(input.query) - 40 : 0);
        if (isLowSurrogate(raw, start)) start--;
        const end = start + 256;
        matches.push({ entry_id: source.id, kind: source.kind, tool: source.tool,
          block: block + 1, offset: start, excerpt: raw.slice(start, isLowSurrogate(raw, end) ? end - 1 : end) });
        if (matches.length > PAGE_SIZE) break;
      }
      return { content: [{ type: "text", text: JSON.stringify({
        matches: matches.slice(0, PAGE_SIZE), next_offset: matches.length > PAGE_SIZE ? offset + PAGE_SIZE : null,
      }) }], details: {} };
    },
  });
}
