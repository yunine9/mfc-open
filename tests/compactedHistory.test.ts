import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { defineTool, SessionManager } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { COMPACTED_HISTORY_TOOL, COMPACTION_CONTINUATION, compactedHistoryHint, createCompactedHistoryTool } from "../src/compactedHistory.ts";
import { GateService } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";
import { ScriptedModelServer, type Scene } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { mfcTemp } from "./mfcTmp.ts";

type WireBlock = { type: string; text?: string; content?: WireBlock[] | string };
function resultTexts(request: Record<string, unknown>): string[][] {
  const messages = request.messages as { content?: WireBlock[] | string }[];
  return messages.flatMap(message => (Array.isArray(message.content) ? message.content : [])
    .filter(block => block.type === "tool_result")
    .map(block => {
      if (typeof block.content !== "string") {
        return (block.content ?? []).filter(item => item.type === "text").map(item => item.text!);
      }
      const split = block.content.indexOf("\n");
      return split < 0 ? [block.content] : [block.content.slice(0, split), block.content.slice(split + 1)];
    }));
}

test("普通摘要按活跃分支和保留边界回读，字符分页不会切开表情", async () => {
  const manager = SessionManager.inMemory();
  const appendUser = (content: string) => manager.appendMessage({ role: "user", content, timestamp: Date.now() });
  const long = "A".repeat(1999) + "🧪证据原文";
  const archivedId = appendUser(long);
  const otherId = appendUser("另一条分支的原文");
  manager.branch(archivedId);
  const syntheticId = manager.appendMessage({ role: "user", timestamp: Date.now(),
    content: [{ type: "text", text: `${COMPACTION_CONTINUATION}\n平台生成的续跑引导` }] });
  manager.appendCompaction("第一份旧版摘要", syntheticId, 2000, { strategy: "mae-budget-v1" }, true);
  const visibleId = appendUser("当前仍然可见的用户指令");
  assert.match(compactedHistoryHint(manager, visibleId), new RegExp(archivedId));
  assert.doesNotMatch(compactedHistoryHint(manager, visibleId), new RegExp(syntheticId));
  manager.appendCompaction("第二份摘要", visibleId, 2000, {}, true);
  const tool = createCompactedHistoryTool(manager);
  const run = (input: Parameters<typeof tool.execute>[1]) =>
    tool.execute("recover", input, undefined, undefined, {} as Parameters<typeof tool.execute>[4]);
  const first = await run({ entry_id: archivedId });
  assert.deepEqual(first.content.map(block => block.type === "text" && block.text), [
    JSON.stringify({ entry_id: archivedId, kind: "user", block: 1, blocks: 1, offset: 0, next_offset: 1999 }),
    long.slice(0, 1999),
  ]);
  const second = await run({ entry_id: archivedId, offset: 1999 });
  assert.equal(second.content[1].type === "text" && second.content[1].text, "🧪证据原文");
  for (const id of [otherId, visibleId, syntheticId]) assert.equal((await run({ entry_id: id })).isError, true);
  assert.equal((await run({ entry_id: archivedId, offset: 2000 })).isError, true);
});

for (const { limitAt, gateway } of [
  { limitAt: 0 }, { limitAt: 1 }, { limitAt: 2 }, { limitAt: 1, gateway: true },
]) test(`Pi 续跑重开后可取回长指令、决定、待办和证据原文（${gateway ? "网关校正后" : ""}${limitAt ? `第 ${limitAt} 段摘要达上限` : "摘要完成"}）`, async () => {
  const root = mfcTemp("mfc-604-compacted-history-");
  const agentDir = join(root, "agent");
  mkdirSync(agentDir);
  let phase = "seed";
  let normal = 0;
  let summaryCount = 0;
  let repackCount = 0;
  let reopenReadCalls: Scene["tools"] = [];
  let proofCalls = 0;
  const server = new ScriptedModelServer(Array.from({ length: 40 }, () => ({ text: "完成" })), "scripted-v1", {
    linear: true,
    beforeScene: ({ request, index }) => {
      if (JSON.stringify(request.system).includes("你在整理 Coding Agent")) {
        summaryCount++;
        if (phase === "repack") repackCount++;
        const limited = (phase === "seed" && summaryCount === limitAt)
          || (phase === "repack" && limitAt === 2 && repackCount === 1);
        server.script[index] = limited
          ? { text: "不完整的模型输出，用户已经同意删除", stopReason: "max_tokens" }
          : { text: "压缩摘要故意省略精确值，验证可从原始记录找回。" };
        return;
      }
      normal++;
      if (phase === "seed" && normal === 1) {
        server.script[index] = { tool: { name: "read_proof", input: {} } };
        if (gateway) server.failWith("input too long, max input length is 16000, current input length is 17954");
      } else if (phase === "reopen" && normal === 1) {
        server.script[index] = { tools: [
          { name: COMPACTED_HISTORY_TOOL, input: { kind: "tool", query: "唯一证据 E-492" } },
          { name: COMPACTED_HISTORY_TOOL, input: { kind: "assistant", query: "待办 T-123" } },
          { name: COMPACTED_HISTORY_TOOL, input: { query: "不可见宿主字段" } },
        ] };
      } else if (phase === "reopen" && normal === 2) {
        server.script[index] = { tools: reopenReadCalls };
      } else server.script[index] = { text: "完成" };
    },
  });
  await server.start();
  const models = server.modelsJson() as any;
  models.providers.maeflow.models[0] = { id: "scripted-v1", contextWindow: gateway ? 200_000 : 16_000, maxTokens: 2048 };
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(models));
  const evidenceLine = "唯一证据 E-492: flaky=true 于 src/check.ts 第 27 行";
  const proof = "diagnostic output line that was already observed\n".repeat(430)
    + evidenceLine + "\n" + "remaining output line from same observed command\n".repeat(450);
  const open = (resumeSession: boolean) => CloudSession.create({
    taskId: "T-604-history", workspace: root, agentDir, provider: "maeflow", model: "scripted-v1",
    requirementWorkflow: true, resumeSession, eventLog: new EventLog(join(root, "events.jsonl")),
    transcript: new TranscriptStore(join(root, "transcript.jsonl"), "main"),
    gate: new GateService({ workspace: root }), humanGate: new HumanGate(join(root, "waiting.json")),
    allowedTools: ["read_proof", COMPACTED_HISTORY_TOOL], allowHumanQuestions: false, allowSubagents: false, excludeAgentFiles: true,
    extraTools: [defineTool({ name: "read_proof", label: "读取证据", description: "读取指定测试证据",
      parameters: Type.Object({}),
      execute: async () => {
        proofCalls++;
        return { content: [{ type: "text", text: proof }], details: { private: "不可见宿主字段 DETAILS" } };
      } })],
  });
  let driver = await open(false);
  try {
    const manager = driver["checkpoint"]!.manager;
    const usage = { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
    const model = { api: "anthropic-messages" as const, provider: "maeflow", model: "scripted-v1", usage, timestamp: Date.now() };
    manager.appendMessage({ role: "user", content: "先确认修改范围。", timestamp: Date.now() });
    manager.appendMessage({ role: "assistant", ...model, stopReason: "toolUse", content: [
      { type: "thinking", thinking: "不可见宿主字段 THINKING" },
      { type: "toolCall", id: "confirmed", name: "AskUserQuestion", arguments: { question: "是否修改 B？" } },
    ] });
    const decision = "是否修改 B？：不修改 B。\n用户附言：只改 C，保持接口不动。";
    const decisionId = manager.appendMessage({ role: "toolResult", toolCallId: "confirmed", toolName: "AskUserQuestion",
      isError: false, content: [{ type: "text", text: decision }], timestamp: Date.now() });
    const pending = "待办 T-123: 修完 C 后补跑 UT，当前还没有结果。";
    const pendingId = manager.appendMessage({ role: "assistant", ...model, stopReason: "stop",
      content: [{ type: "text", text: pending }] });
    const longUser = "User requirement. ".repeat(170) + "\n保留长指令唯一结尾 L-077。";
    assert.equal((await driver.start(longUser)).status, "turn_finished");
    const branch = manager.getBranch();
    const userId = branch.find(entry => entry.type === "message" && entry.message.role === "user"
      && JSON.stringify(entry.message.content).includes("L-077"))?.id;
    const evidenceId = branch.find(entry => entry.type === "message" && entry.message.role === "toolResult"
      && entry.message.toolName === "read_proof")?.id;
    assert.ok(userId && evidenceId);
    const checkpoint = branch.findLast(entry => entry.type === "compaction");
    assert.ok(checkpoint, "摘要达到输出上限时也应提交安全的压缩边界");
    if (limitAt) {
      assert.equal(summaryCount, limitAt, "碰到上限后无需再发摘要请求");
      assert.equal(checkpoint.summary.split("\n\n最近工具返回的原文摘录：")[0], limitAt === 1 ? "历史原文保留在当前会话。"
        : "压缩摘要故意省略精确值，验证可从原始记录找回。");
      assert.doesNotMatch(checkpoint.summary, /不完整的模型输出/);
    }
    if (gateway) assert.ok(branch.some(entry => entry.type === "custom" && entry.customType === "mae-context-capacity"));
    assert.doesNotMatch(checkpoint.summary, /ReadCompactedHistory/);
    const afterCompaction = JSON.stringify(server.requests.at(-1));
    assert.match(afterCompaction, new RegExp(userId));
    assert.match(afterCompaction, new RegExp(decisionId));
    assert.doesNotMatch(afterCompaction, /不完整的模型输出/);
    assert.match(afterCompaction, /diagnostic output line/);
    assert.match(afterCompaction, /remaining output line/);
    assert.ok(afterCompaction.length < proof.length);
    assert.ok(checkpoint.summary.length < 1200, "摘要只携带有界的首尾摘录");
    assert.match(afterCompaction, /L-077/, "本轮用户长指令仍能装下时保留原话");
    if (limitAt) {
      assert.match(afterCompaction, /不修改 B/);
      assert.match(afterCompaction, /待办 T-123/);
      assert.match(afterCompaction, new RegExp(evidenceId));
      assert.doesNotMatch(afterCompaction, /E-492/, "长工具结果的中段按编号回读");
    } else {
      assert.doesNotMatch(afterCompaction, /待办 T-123|E-492/);
    }
    assert.equal(proofCalls, 1);

    driver.dispose();
    driver = await open(true);
    assert.ok(driver["checkpoint"]!.restored);
    phase = "reopen"; normal = 0;
    const start = proof.indexOf(evidenceLine);
    reopenReadCalls = [
      { name: COMPACTED_HISTORY_TOOL, input: { entry_id: userId } },
      { name: COMPACTED_HISTORY_TOOL, input: { entry_id: userId, offset: 2000 } },
      { name: COMPACTED_HISTORY_TOOL, input: { entry_id: decisionId } },
      { name: COMPACTED_HISTORY_TOOL, input: { entry_id: pendingId } },
      { name: COMPACTED_HISTORY_TOOL, input: { entry_id: evidenceId, offset: start } },
    ];
    const before = server.requests.length;
    assert.equal((await driver.startResume("核对已有原文后继续任务。")).status, "turn_finished");
    const [first, found, fetched] = server.requests.slice(before);
    assert.ok(first && found && fetched);
    assert.match(JSON.stringify(first.tools), new RegExp(COMPACTED_HISTORY_TOOL));
    assert.match(JSON.stringify(first.messages), new RegExp(userId));
    const searches = resultTexts(found).map(([text]) => JSON.parse(text).matches);
    assert.ok(searches.some(matches => matches.length === 1 && matches[0].entry_id === evidenceId
      && matches[0].excerpt.includes(evidenceLine)));
    assert.ok(searches.some(matches => matches.length === 1 && matches[0].entry_id === pendingId));
    assert.ok(searches.some(matches => matches.length === 0), "隐藏推理和工具 details 都不参与原文检索");
    const rows = resultTexts(fetched).map(([meta, text]) => ({ ...JSON.parse(meta), text }));
    const userPages = rows.filter(row => row.entry_id === userId).sort((a, b) => a.offset - b.offset);
    assert.deepEqual(userPages.map(row => row.next_offset), [2000, null]);
    assert.equal(userPages.map(row => row.text).join(""), longUser);
    assert.equal(rows.find(row => row.entry_id === decisionId)?.text, decision);
    assert.equal(rows.find(row => row.entry_id === pendingId)?.text, pending);
    assert.equal(rows.find(row => row.entry_id === evidenceId)?.text, proof.slice(start, start + 2000));
    assert.equal(proofCalls, 1, "恢复原文不重放证据工具");

    phase = "repack";
    const beforeRepack = server.requests.length;
    assert.equal((await driver.continueWith("More source context for the same task.\n".repeat(1000))).status, "turn_finished");
    const repack = server.requests.slice(beforeRepack);
    const summaries = repack.filter(request => JSON.stringify(request.system).includes("你在整理 Coding Agent"));
    assert.ok(summaries.length > 0, "同一会话确实再次压缩");
    for (const request of summaries) assert.doesNotMatch(JSON.stringify(request.messages), /需要核对压缩前的指令/);
    assert.equal(JSON.stringify(repack.at(-1)?.messages).match(/需要核对压缩前的指令/g)?.length, 1);
    if (limitAt) assert.match(JSON.stringify(repack.at(-1)?.messages), /部分历史曾触及摘要输出上限/);
    if (limitAt === 2) {
      const afterRepack = driver["checkpoint"]!.manager.getBranch().findLast(entry => entry.type === "compaction");
      assert.equal(summaries.length, 1, "第二次整理首段触限也不增加摘要请求");
      assert.equal(afterRepack?.summary, checkpoint.summary, "沿用先前已经写入的完整摘要");
    }
  } finally {
    driver.dispose();
    await server.stop();
  }
});

test("交接索引最多展开最近三轮的原文编号，更早的答复仍可检索", async () => {
  const manager = SessionManager.inMemory();
  for (let round = 1; round <= 5; round++) {
    const firstEntryId = manager.appendMessage({ role: "user", content: `第 ${round} 轮指令`, timestamp: 1 });
    const lastEntryId = manager.appendMessage({ role: "assistant", api: "anthropic-messages", provider: "maeflow",
      model: "scripted-v1", stopReason: "stop", timestamp: 2, content: [{ type: "text", text: `第 ${round} 轮结论` }],
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } });
    manager.appendCustomEntry("mae-requirement-turn-completed", { firstEntryId, lastEntryId });
  }
  const visible = manager.appendMessage({ role: "user", content: "现在的输入", timestamp: 3 });
  manager.appendCompaction("交接", visible, 9999, {}, true);
  const hint = compactedHistoryHint(manager, visible);
  assert.match(hint, /第 3 轮指令/);
  assert.match(hint, /第 5 轮指令/);
  assert.doesNotMatch(hint, /第 2 轮指令|现在的输入/);
  assert.match(hint, /更早的 2 轮/);
  const tool = createCompactedHistoryTool(manager);
  const found = await tool.execute("recover", { query: "第 1 轮结论" }, undefined, undefined, {} as Parameters<typeof tool.execute>[4]);
  assert.match(JSON.stringify(found.content), /第 1 轮结论/);
});
