import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { GateService } from "../src/gateService.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { TaskService } from "../src/taskService.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { mfcTemp } from "./mfcTmp.ts";

const clarification = "需求澄清(逐题拍板)";
const reminder = "当前步骤已发出的决定卡均已答复";
const question = (text: string) => ({ questions: [{ question: text }] });

async function until<T>(read: () => T | undefined): Promise<T> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const found = read();
    if (found) return found;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error("等待测试会话状态超时");
}

test("澄清步骤最后一张卡答复时，同一会话只收到一次收尾提示", async t => {
  const root = mfcTemp("mfc-requirement-decisions-");
  const model = new ScriptedModelServer([
    { tool: { name: "AskUserQuestion", input: question("要兼容哪种旧数据？") } },
    { tool: { name: "AskUserQuestion", input: question("回退行为是什么？") } },
    { text: "已收到答复。" },
  ], "scripted-v1", { linear: true });
  await model.start();
  const service = new TaskService({ dataDir: root, provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson(), maxConcurrent: 0 });
  t.after(async () => {
    await service.shutdown();
    await model.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const summary = service.create("修改旧数据兼容逻辑", { account: "owner" });
  const internals = service as any;
  const task = internals.tasks.get(summary.id);
  task.cwd = summary.workspace;
  task.summary.status = "running";
  const agentDir = join(task.cwd, "agent");
  mkdirSync(agentDir);
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "grill" }));
  const second = task.humanGate.createWaiting({
    taskId: summary.id, step: clarification, callId: "scripted-1", questionInput: question("回退行为是什么？"),
  });
  const eventLog = new EventLog(join(task.cwd, "events.jsonl"));
  const driver = await CloudSession.create({
    taskId: summary.id, workspace: task.cwd, agentDir, provider: "maeflow", model: "scripted-v1",
    requirementWorkflow: true, managedRequirementWorkflow: true, currentStep: () => clarification,
    gate: new GateService({ workspace: task.cwd }), humanGate: task.humanGate, eventLog,
    transcript: new TranscriptStore(join(task.cwd, "transcript.jsonl"), "main"),
  });
  task.driver = driver;
  await internals.settle(task, driver.start("继续澄清需求。"));
  const first = service.get(summary.id)?.waiting;
  assert.ok(first);
  assert.equal(first.call_id, "scripted-0");
  const answer = (record: typeof second, decision: string) => ({
    actor: "owner", waiting_id: record.waiting_id, state_version: record.state_version, decision,
  });
  await service.decide(summary.id, answer(first, "兼容 v1。"));
  await until(() => service.get(summary.id)?.waiting?.call_id === second.call_id ? true : undefined);
  assert.doesNotMatch(JSON.stringify(model.requests[1]), new RegExp(reminder));

  const lastAnswer = answer(second, "回退到原值。");
  await service.decide(summary.id, lastAnswer);
  await service.decide(summary.id, lastAnswer);
  const finalRequest = JSON.stringify(await until(() => model.requests[2]));
  assert.match(finalRequest, /回退到原值/);
  assert.equal(finalRequest.match(new RegExp(reminder, "g"))?.length, 1);
  assert.equal(eventLog.replay().filter(event => event.kind === "human_decision").length, 2);
  assert.doesNotMatch(JSON.stringify(task.humanGate.all()), new RegExp(reminder));
});

test("失败任务重启后恢复未答澄清卡，答复后重建会话只收到一次收尾提示", async t => {
  const root = mfcTemp("mfc-requirement-decision-rebuild-");
  const repo = join(root, "source-repo");
  execFileSync("git", ["init", "-q", "-b", "master", repo]);
  execFileSync("git", ["-C", repo, "-c", "user.name=fixture", "-c", "user.email=fixture@example.com",
    "commit", "-qm", "initial", "--allow-empty"]);
  let workspace = "";
  const firstModel = new ScriptedModelServer([
    { tool: { name: "AskUserQuestion", input: question("要保留旧版本支持吗？") } },
  ], "scripted-v1", { linear: true, beforeScene: () => {
    const cwd = join(workspace, basename(repo));
    const path = join(cwd, ".mae-flow.json");
    const state = JSON.parse(readFileSync(path, "utf8"));
    writeFileSync(path, JSON.stringify({ ...state, current: "grill" }));
    writeFileSync(join(cwd, ".mae-flow-work", "panel-pulse.js"),
      `window.MAE_FLOW_PULSE = ${JSON.stringify({ phase: "澄清需求", step: "grill", step_title: clarification })};\n`);
  } });
  const resumedModel = new ScriptedModelServer([
    { tool: { name: "AskUserQuestion", input: question("要保留旧版本支持吗？") } },
    { text: "已收到答复。" },
  ], "scripted-v1", { linear: true });
  const services: TaskService[] = [];
  t.after(async () => {
    await Promise.all(services.map(service => service.shutdown()));
    await Promise.all([firstModel.stop(), resumedModel.stop()]);
    rmSync(root, { recursive: true, force: true });
  });
  const serviceFor = async (model: ScriptedModelServer) => {
    await model.start();
    const service = new TaskService({
      dataDir: root, provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson(),
      host: { repoPath: repo, kernelRoot: fileURLToPath(new URL("../kernel", import.meta.url)) },
    });
    services.push(service);
    return service;
  };
  const first = await serviceFor(firstModel);
  const summary = first.create("修改旧数据兼容逻辑", { account: "owner", lane: "完整开发", ticket: "REQ-607" });
  workspace = summary.workspace;
  const card = await until(() => first.get(summary.id)?.waiting);
  assert.equal(card.step, clarification);
  await first.shutdown();
  const taskPath = join(workspace, "task.json");
  const saved = JSON.parse(readFileSync(taskPath, "utf8"));
  saved.summary.status = "failed";
  delete saved.summary.waiting;
  writeFileSync(taskPath, JSON.stringify(saved));
  const resumed = await serviceFor(resumedModel);
  resumed.recover();
  assert.equal(resumed.get(summary.id)?.status, "waiting_for_human");
  assert.equal(resumed.get(summary.id)?.waiting?.waiting_id, card.waiting_id);
  await resumed.decide(summary.id, {
    actor: "owner", waiting_id: card.waiting_id, state_version: card.state_version, decision: "保留旧版本支持。",
  });
  const request = JSON.stringify(await until(() => resumedModel.requests[0]));
  assert.match(request, /保留旧版本支持/);
  assert.equal(request.match(new RegExp(reminder, "g"))?.length, 1);
  const replay = JSON.stringify(await until(() => resumedModel.requests[1]));
  assert.equal(replay.match(new RegExp(reminder, "g"))?.length, 1,
    "重放同一工具调用只还原原答复，不再追加提示");
});

test("失败时保留当前待答卡，取消后仍可查看历史且任务保持停止", async t => {
  const root = mfcTemp("mfc-failed-card-");
  const service = new TaskService({ dataDir: root, provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0 });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("确认交付范围", { account: "owner" });
  const internals = service as any;
  const task = internals.tasks.get(summary.id);
  const card = task.humanGate.createWaiting({ taskId: summary.id, step: clarification,
    callId: "scope", questionInput: question("是否保留旧入口？") });
  task.summary.waiting = card;
  task.summary.status = "failed";
  internals.persist(task);
  assert.equal(service.get(summary.id)?.status, "waiting_for_human");
  assert.equal(service.get(summary.id)?.waiting?.waiting_id, card.waiting_id);
  await service.cancel(summary.id, "owner");
  assert.ok(service.conversation(summary.id).items.some(item => item.kind === "card" && item.waiting_id === card.waiting_id));
  await assert.rejects(service.decide(summary.id, { actor: "owner", waiting_id: card.waiting_id,
    state_version: card.state_version, decision: "保留" }));
  assert.equal(service.get(summary.id)?.status, "canceled");
});
