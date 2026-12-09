import { test } from "node:test";
import assert from "node:assert/strict";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";
import { applyCompletedTurnCompactionEdit, planCompletedTurnCompaction } from "../src/completedTurnCompaction.ts";
import type { CompletedTurnSpan } from "../src/requirementTurnBoundary.ts";
import { estimateContextSize } from "../src/sessionCompaction.ts";
import { mfcTemp } from "./mfcTmp.ts";

const assistant = {
  role: "assistant" as const, api: "anthropic-messages" as const, provider: "maeflow", model: "scripted-v1",
  timestamp: 1,
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
};
type Assistant = Extract<ReturnType<SessionManager["buildSessionContext"]>["messages"][number], { role: "assistant" }>;
const text = (value: string) => ({ type: "text" as const, text: value });
const thinking = (value: string) => ({ type: "thinking" as const, thinking: value });
const long = "同一段完整说明，有两个独立条件。".repeat(180);

function fixture() {
  const workspace = mfcTemp("mfc-completed-turn-");
  const manager = SessionManager.create(workspace, join(workspace, "sessions"));
  const user = (content: string) => manager.appendMessage({ role: "user", content, timestamp: 1 });
  const reply = (content: Assistant["content"], stopReason: Assistant["stopReason"] = "stop") =>
    manager.appendMessage({ ...assistant, stopReason, content });
  const result = (id: string, name: string, output: string) => manager.appendMessage({ role: "toolResult",
    toolCallId: id, toolName: name, timestamp: 1, isError: false, content: [text(output)] });
  const plan = (spans: readonly CompletedTurnSpan[], budget = Infinity) =>
    planCompletedTurnCompaction(manager.buildSessionProjection().entries, spans, budget, estimateContextSize);
  return { manager, user, reply, result, plan };
}

test("只处理已确认完成的较早回合，原文、决定、工具和每条独有结论都保留", () => {
  const { manager, user, reply, result, plan } = fixture();
  const firstEntryId = user("保留完整需求：B 禁止变更。".repeat(120));
  const call = { type: "toolCall" as const, id: "approval", name: "AskUserQuestion", arguments: { text: "选择基线" } };
  const repeated = reply([text(long), text("尚待落实：测试超时路径。"), call], "toolUse");
  const approved = result("approval", "AskUserQuestion", "责任人明确批准仅修改 A，使用 release/2.0。");
  const steer = user("追加：两个现有消费者都要兼容。");
  const lastEntryId = reply([thinking("已经完成回合的内部推理".repeat(250)), text(long), text("独有发现：旧接口需要保留。")]);
  const newest = { firstEntryId: user("继续下一项。"), lastEntryId: reply([thinking(long), text("最新回合。")]) };
  const current = user("当前需求：先验证新失败。");
  reply([thinking(long), text("当前处理还在继续。")]);
  const old = { firstEntryId, lastEntryId };
  const original = manager.getBranch();

  const plans = plan([old, newest], 1);
  assert.deepEqual(plans, [{ span: old, edits: [
    { entryId: repeated, omitThinking: [], replaceRepeatedText: [0] },
    { entryId: lastEntryId, omitThinking: [0], replaceRepeatedText: [] },
  ] }]);
  const edits = new Map(plans[0].edits.map(edit => [edit.entryId, edit]));
  const projected = manager.buildSessionProjection().entries.map(({ sourceEntry, messages }) => {
    const edit = edits.get(sourceEntry.id);
    return messages.map(message => message.role === "assistant" && edit ? applyCompletedTurnCompactionEdit(message, edit) : message);
  }).flat();
  const interim = projected.find(message => message.role === "assistant"
    && message.content.some(block => block.type === "toolCall"));
  assert.ok(interim?.role === "assistant");
  assert.deepEqual(interim.content.slice(1), [text("尚待落实：测试超时路径。"), call]);
  assert.match(JSON.stringify(interim.content[0]), /后续保留/);
  assert.doesNotMatch(JSON.stringify(projected), /已经完成回合的内部推理/);
  assert.match(JSON.stringify(projected), /独有发现：旧接口需要保留/);
  assert.match(JSON.stringify(projected), /责任人明确批准仅修改 A/);
  assert.ok([firstEntryId, approved, steer, newest.firstEntryId, newest.lastEntryId, current]
    .every(id => !edits.has(id)));
  assert.deepEqual(manager.getBranch(), original, "纯规划和应用都不改 Pi 原始记录");
});

test("未证实完成、缺少跨度端点或工具还未返回时保持完整", () => {
  const { manager, user, reply, plan } = fixture();
  const firstEntryId = user("读取待核实文件");
  reply([{ type: "toolCall", id: "pending", name: "read", arguments: { path: "a.ts" } }], "toolUse");
  const lastEntryId = reply([thinking(long), text("读取尚未结束")]);
  const old = { firstEntryId, lastEntryId };
  const newest = { firstEntryId: user("另一个回合"), lastEntryId: reply([text("完成")]) };

  assert.deepEqual(plan([]), []);
  assert.deepEqual(plan([old]), []);
  assert.deepEqual(plan([old, newest]), [], "未结束工具保护整个旧回合");
  const keep = manager.buildSessionProjection().entries.find(({ sourceEntry }) => sourceEntry.id === lastEntryId);
  assert.ok(keep);
  assert.deepEqual(planCompletedTurnCompaction([keep, ...manager.buildSessionProjection().entries.slice(-2)],
    [old, newest], Infinity, estimateContextSize), []);
});

test("只有一个已交接回合时，等下一段输入到来后才允许折叠", () => {
  const { user, reply, plan } = fixture();
  const firstEntryId = user("用户批准原范围");
  const lastEntryId = reply([thinking(long), text("已交接，验证日志在 refund.log")]);
  const completed = { firstEntryId, lastEntryId };
  assert.deepEqual(plan([completed]), []);
  user("从上次验证日志继续处理");
  assert.deepEqual(plan([completed]), [{ span: completed, edits: [
    { entryId: lastEntryId, omitThinking: [0], replaceRepeatedText: [] },
  ] }]);
});

test("带签名的工具消息、只有思考的回答及不同回合的重复文字都保留", () => {
  const { user, reply, result, plan } = fixture();
  const firstEntryId = user("检查范围");
  reply([text(long), thinking("不可动的工具推理"),
    { type: "toolCall", id: "signed", name: "read", arguments: { path: "a.ts" }, thoughtSignature: "signed" }], "toolUse");
  result("signed", "read", "关键证据");
  reply([thinking(long)]);
  const lastEntryId = reply([text("旧回合独有结论")]);
  const old = { firstEntryId, lastEntryId };
  const newest = { firstEntryId: user("最新回合"), lastEntryId: reply([text(long)]) };
  assert.deepEqual(plan([old, newest]), []);
});
