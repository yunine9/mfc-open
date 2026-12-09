import assert from "node:assert/strict";
import { test } from "node:test";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { Type } from "typebox";
import { renderCompactionSummaryInput } from "../src/compactionSummaryInput.ts";

const assistant = {
  role: "assistant",
  api: "openai-completions",
  provider: "maeflow",
  model: "provider-model-metadata",
  responseId: "provider-response-metadata",
  rawStopReason: "provider-stop-metadata",
  timestamp: 100,
  durationMs: 42,
  stopReason: "toolUse",
  usage: { input: 20, output: 10, cacheRead: 0, cacheWrite: 0, totalTokens: 30,
    cost: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, total: 2 } },
} as const satisfies Omit<AssistantMessage, "content">;

test("需求摘要输入保留决定、可见发言和工具事实，省略模型内部推理与元数据", () => {
  const arguments_ = { action: "inspect", config: { usage: "业务字段", reasoning: "用户选择依据" } };
  const rendered = renderCompactionSummaryInput({ ...assistant, content: [
    { type: "thinking", thinking: "hidden-chain ".repeat(8000), thinkingSignature: "encrypted-state" },
    { type: "text", text: "已确认用户选择 A，接下来核实构建日志。", textSignature: "transport-signature" },
    { type: "toolCall", id: "call-1", name: "Bash", namespace: "host",
      arguments: arguments_, thoughtSignature: "hidden-tool-signature" },
  ] });
  assert.deepEqual(JSON.parse(rendered!), { role: "assistant", stopReason: "toolUse", content: [
    { type: "text", text: "已确认用户选择 A，接下来核实构建日志。" },
    { type: "toolCall", id: "call-1", name: "Bash", namespace: "host", arguments: arguments_ },
  ] });
  assert.ok(rendered!.length < 350);

  const result = renderCompactionSummaryInput({ role: "toolResult", toolName: "Bash", toolCallId: "call-1", isError: true,
    content: [{ type: "text", text: "失败日志：缺失 Widget" }, { type: "text", text: "完整日志：.mae-flow-work/bash-logs/check.log" }],
    details: { uiPatch: "只用于界面" }, timestamp: 100, durationMs: 42 });
  assert.deepEqual(JSON.parse(result!), { role: "toolResult", toolName: "Bash", toolCallId: "call-1", isError: true,
    content: [{ type: "text", text: "失败日志：缺失 Widget" }, { type: "text", text: "完整日志：.mae-flow-work/bash-logs/check.log" }] });
  assert.deepEqual(JSON.parse(renderCompactionSummaryInput({ role: "user", content: "先修 A，禁止改 B。" })!),
    { role: "user", content: "先修 A，禁止改 B。" });
});

test("摘要保留旧交接、可见提醒和图片引用，跳过无可见内容的推理与命令", () => {
  assert.equal(renderCompactionSummaryInput({ ...assistant,
    content: [{ type: "thinking", thinking: "private" }] }), undefined);
  assert.equal(renderCompactionSummaryInput({ role: "bashExecution", command: "secret", output: "hidden",
    excludeFromContext: true, exitCode: 0, cancelled: false, truncated: false, timestamp: 0 }), undefined);
  assert.deepEqual(JSON.parse(renderCompactionSummaryInput({ role: "compactionSummary", summary: "当前还缺用户决定 A",
    tokensBefore: 18000, timestamp: 0 })!), { role: "compactionSummary", summary: "当前还缺用户决定 A" });
  assert.deepEqual(JSON.parse(renderCompactionSummaryInput({ role: "custom", customType: "current-task",
    content: [{ type: "text", text: "依据记录在 pending-decisions.json" }, { type: "image", mimeType: "image/png", data: "bytes" }],
    display: false, details: { transport: "hidden" }, timestamp: 0 })!),
  { role: "custom", customType: "current-task", content: [{ type: "text", text: "依据记录在 pending-decisions.json" },
    { type: "text", text: "[图片内容见原会话]" }] });
  assert.deepEqual(JSON.parse(renderCompactionSummaryInput({ role: "system", content: "遵从已选范围",
    sections: { "pending-decisions": "等待责任人选择" }, timestamp: 0,
    toolsAdded: [{ name: "read", description: "tool schema metadata", parameters: Type.Object({}) }],
    toolsRemoved: [{ name: "push" }] })!),
  { role: "system", content: "遵从已选范围", sections: { "pending-decisions": "等待责任人选择" },
    toolsAdded: ["read"], toolsRemoved: ["push"] });
});
