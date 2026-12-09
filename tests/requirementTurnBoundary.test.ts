import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { CustomEntry } from "@earendil-works/pi-coding-agent";
import { GateService } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";
import { REQUIREMENT_TURN_COMPLETED, type CompletedTurnSpan } from "../src/requirementTurnBoundary.ts";
import { ScriptedModelServer, type Scene } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { mfcTemp } from "./mfcTmp.ts";

async function fixture(script: Scene[]) {
  const root = mfcTemp("mfc-604-turn-boundary-");
  const agentDir = join(root, "agent");
  mkdirSync(agentDir);
  const model = new ScriptedModelServer(script, "scripted-v1", { linear: true });
  await model.start();
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  return { model, open: (requirementWorkflow = true, resumeSession = false) => CloudSession.create({
    taskId: "T-604-turn-boundary", workspace: root, agentDir, provider: "maeflow", model: "scripted-v1",
    requirementWorkflow, resumeSession, humanFacing: true,
    eventLog: new EventLog(join(root, "events.jsonl")),
    transcript: new TranscriptStore(join(root, "transcript.jsonl"), "main"),
    gate: new GateService({ workspace: root }), humanGate: new HumanGate(join(root, "waiting.json")),
  }) };
}

const branch = (driver: CloudSession) => driver["checkpoint"]!.manager.getBranch();
const markers = (driver: CloudSession) => branch(driver)
  .filter((entry): entry is CustomEntry<CompletedTurnSpan> =>
    entry.type === "custom" && entry.customType === REQUIREMENT_TURN_COMPLETED);

test("需求会话自动续跑和未送达插话留在本段，宿主交接才记录原生消息范围", async () => {
  const h = await fixture([{ text: "初步完成" }, { text: "回执已补齐" }, { text: "已处理补充意见" }]);
  const driver = await h.open();
  try {
    assert.equal((await driver.start("实现原需求")).status, "turn_finished");
    assert.equal((await driver.continueWith("请先补齐回执")).status, "turn_finished");
    assert.deepEqual(markers(driver), []);
    await driver.steer("同时处理这条补充意见");
    assert.equal(driver.markRequirementTurnCompleted(), false);
    const late = driver.takeUndeliveredSteers();
    assert.deepEqual(late, ["同时处理这条补充意见"]);
    assert.equal((await driver.continueWith(late.join("\n"))).status, "turn_finished");

    const messages = branch(driver).filter(entry => entry.type === "message" && entry.message.role !== "system");
    assert.equal(driver.markRequirementTurnCompleted(), true);
    assert.equal(driver.markRequirementTurnCompleted(), false, "同一交接最多记录一次");
    assert.deepEqual(markers(driver).map(entry => entry.data), [{
      firstEntryId: messages[0].id, lastEntryId: messages.at(-1)!.id,
    }]);
  } finally { driver.dispose(); await h.model.stop(); }
});

test("人工决定未答复、会话已中止和模型报错均不能记录完成范围", async () => {
  const h = await fixture([{ tool: { name: "AskUserQuestion", input: { questions: [{
    question: "采用哪个策略？", options: ["维持现状", "更新策略"], recommended: "维持现状",
  }] } } }]);
  const waiting = await h.open();
  try {
    assert.equal((await waiting.start("确认策略后才开始工作")).status, "waiting_for_human");
    assert.equal(waiting.markRequirementTurnCompleted(), false);
    await waiting.abort();
    assert.equal(waiting.markRequirementTurnCompleted(), false);
    assert.deepEqual(markers(waiting), []);
  } finally { waiting.dispose(); }

  const failed = await h.open();
  try {
    h.model.failWith("本次请求无可用模型", 2);
    assert.equal((await failed.start("执行验证")).status, "session_ended");
    assert.equal(failed.markRequirementTurnCompleted(), false);
    assert.deepEqual(markers(failed), []);
  } finally { failed.dispose(); await h.model.stop(); }
});

for (const knownStart of [true, false]) test(`重启后沿用已知需求边界，旧记录不补猜（${knownStart ? "已知" : "未知"}起点）`, async () => {
  const h = await fixture([{ text: "等待宿主后续工作" }, { text: "已完成验证交接" }, { text: "已处理下一轮" }]);
  let driver = await h.open(knownStart);
  try {
    assert.equal((await driver.start("原有需求工作")).status, "turn_finished");
    assert.deepEqual(markers(driver), []);
    if (!knownStart) assert.equal(driver.markRequirementTurnCompleted(), false);
    const originalId = branch(driver).find(entry => entry.type === "message" && entry.message.role === "user")!.id;
    driver.dispose(); driver = await h.open(true, true);
    assert.equal((await driver.start("继续未完成工作")).status, "turn_finished");
    assert.deepEqual(markers(driver), []);
    assert.equal(driver.markRequirementTurnCompleted(), knownStart);
    if (knownStart) assert.equal(markers(driver)[0].data?.firstEntryId, originalId);
    else assert.deepEqual(markers(driver), [], "未知起点的旧消息不得补记为已完成");
    const boundary = branch(driver).at(-1)!.id;
    driver.dispose(); driver = await h.open(true, true);
    assert.equal((await driver.start("处理下一轮修复")).status, "turn_finished");
    const history = branch(driver);
    const firstAfterBoundary = history.slice(history.findIndex(entry => entry.id === boundary) + 1)
      .find(entry => entry.type === "message" && entry.message.role === "user");
    assert.equal(driver.markRequirementTurnCompleted(), true);
    assert.equal(markers(driver).length, knownStart ? 2 : 1);
    assert.equal(markers(driver).at(-1)?.data?.firstEntryId, firstAfterBoundary?.id);
  } finally { driver.dispose(); await h.model.stop(); }
});
