import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { BashOperations } from "@earendil-works/pi-coding-agent";
import { GateService } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";
import { ScriptedModelServer, type ScriptedModelOptions } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { mfcTemp } from "./mfcTmp.ts";

async function fixture(beforeScene?: ScriptedModelOptions["beforeScene"], bashOperations?: BashOperations) {
  const root = mfcTemp("mfc-workflow-alignment-");
  const agentDir = join(root, "agent");
  mkdirSync(agentDir);
  const server = new ScriptedModelServer(Array.from({ length: 20 }, () => ({ text: "本轮结束" })),
    "scripted-v1", { linear: true, beforeScene });
  await server.start();
  const models = server.modelsJson() as any;
  models.providers.maeflow.models[0] = { id: "scripted-v1", contextWindow: 200_000, maxTokens: 2048 };
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(models));
  const humanGate = new HumanGate(join(root, "waiting.json"));
  const eventLog = new EventLog(join(root, "events.jsonl"));
  const drivers: CloudSession[] = [];
  const open = async (resumeSession: boolean) => {
    const options = {
      taskId: "task-607", workspace: root, agentDir, provider: "maeflow", model: "scripted-v1",
      requirementWorkflow: true, managedRequirementWorkflow: true, resumeSession, eventLog,
      transcript: new TranscriptStore(join(root, "transcript.jsonl"), "main"),
      gate: new GateService({ workspace: root }), humanGate, bashOperations,
    };
    const driver = await CloudSession.create(options);
    drivers.push(driver);
    return driver;
  };
  const state = (current: string) => writeFileSync(join(root, ".mae-flow.json"), JSON.stringify({ current }));
  const close = async () => {
    for (const driver of drivers) driver.dispose();
    await server.stop();
    rmSync(root, { recursive: true, force: true });
  };
  return { root, server, humanGate, eventLog, open, state, close };
}

const mustAlign = /必须先[^。]*mae-flow\.py[^。]*current/;
const currentCommand = 'python3 ".mae-flow-work/bin/mae-flow.py" current';

test("需求验证指引在进入编码、子会话选命令和恢复时送达", async () => {
  const done = 'python3 ".mae-flow-work/bin/mae-flow.py" done';
  const targeted = "mvn -pl order -Dtest=OrderServiceTest test";
  const commands: string[] = [];
  const f = await fixture(({ index }) => {
    if (index === 0) f.server.script[index] = { tool: { name: "bash", input: { command: done } } };
    if (index === 1) f.server.script[index] = { tool: { name: "Task", input: {
      subagent_type: "build-verify-agent", description: "验证订单改动", prompt: "验证 OrderServiceTest。",
    } } };
    if (index === 2) f.server.script[index] = { tool: { name: "bash", input: { command: targeted } } };
  }, {
    exec: async (command, cwd, options) => {
      assert.equal(cwd, f.root);
      commands.push(command);
      if (command === done) {
        f.state("build");
        options.onData(Buffer.from("═══ 当前步骤: build — 自由实现与定稿 ═══\n"));
      } else {
        options.onData(Buffer.from("OrderServiceTest passed\n"));
      }
      return { exitCode: 0 };
    },
  });
  const testGuidance = /按仓库入口只跑受影响的模块或用例/;
  const bashDescription = (request: Record<string, unknown>) =>
    (request.tools as Array<{ name: string; description: string }>).find(tool => tool.name === "bash")?.description ?? "";
  try {
    f.state("implementation");
    mkdirSync(join(f.root, ".mae-flow-work"));
    writeFileSync(join(f.root, ".mae-flow-work", "build-notes.md"), targeted);
    const first = await f.open(false);
    assert.equal((await first.start("完成设计并实现订单校验。")).status, "turn_finished");
    assert.match(bashDescription(f.server.requests[0]), testGuidance);
    assert.doesNotMatch(JSON.stringify(f.server.requests[0].messages), /(?:本地验证|build-notes\.md)/);
    assert.match(JSON.stringify(f.server.requests[1].messages), /build-notes\.md/);
    assert.match(JSON.stringify(f.server.requests[1].messages), testGuidance);
    assert.match(bashDescription(f.server.requests[2]), testGuidance);
    assert.match(JSON.stringify(f.server.requests[3].messages), /OrderServiceTest passed/);
    assert.deepEqual(commands, [done, targeted]);
    first.dispose();

    const resumed = await f.open(true);
    assert.equal((await resumed.startResume("继续当前工作。")).status, "turn_finished");
    assert.match(bashDescription(f.server.requests.at(-1)!), testGuidance);
    const messages = f.server.requests.at(-1)?.messages as unknown[];
    assert.match(JSON.stringify(messages.at(-1)), testGuidance);
    assert.deepEqual(commands, [done, targeted], "恢复只给提示，不自行重跑验证");
  } finally { await f.close(); }
});

test("恢复时尚未读到当前步骤面板，阶段推进前保留提示", async () => {
  const f = await fixture(({ index, request }) => {
    if (index === 0) f.server.script[index] = mustAlign.test(JSON.stringify(request))
      ? { tool: { name: "bash", input: { command: currentCommand } } }
      : { tool: { name: "write", input: { path: "implementation.ts", content: "export const implementation = true;" } } };
    if (index === 1) f.server.script[index] = { tool: { name: "read", input: { path: "chain-plan.md" } } };
    // 这里只打印步骤名。直到读到步骤指引或进入下一步，仍需提示。
    if (index === 3) f.state("open");
  });
  try {
    f.state("grill");
    mkdirSync(join(f.root, ".mae-flow-work", "bin"), { recursive: true });
    writeFileSync(join(f.root, ".mae-flow-work", "bin", "mae-flow.py"),
      'import json\nprint(json.load(open(".mae-flow.json"))["current"])\n');
    writeFileSync(join(f.root, "chain-plan.md"), "接着实现接口。");
    const card = f.humanGate.createWaiting({ taskId: "task-607", callId: "question-1",
      step: "需求澄清(逐题拍板)", questionInput: { question: "沿用已有协议吗？" } });
    f.humanGate.resolve(card.waiting_id, { stateVersion: card.state_version, decision: "沿用" });
    const driver = await f.open(true);
    assert.equal((await driver.startResume("按任务书接续。")).status, "turn_finished");
    assert.equal(f.eventLog.replay().find(e => e.kind === "session_started")?.payload.context_restored, false);
    assert.deepEqual(f.eventLog.replay().find(e => e.kind === "tool_requested")?.payload.input,
      { command: currentCommand }, "降级后的模型首个动作核对流程，而不是按任务书直接进入实现");
    for (const request of f.server.requests.slice(0, 3)) {
      assert.match(JSON.stringify(request), mustAlign);
      assert.match(JSON.stringify(request), /grill/);
    }
    driver.dispose();
    const reopened = await f.open(true);
    assert.equal((await reopened.startResume("继续当前步骤")).status, "turn_finished");
    assert.equal(f.eventLog.replay().filter(e => e.kind === "session_started").at(-1)?.payload.context_restored, true);
    assert.match(JSON.stringify(f.server.requests.at(-1)), mustAlign, "再次重启时仍不能忘记未完成的步骤");
    assert.equal((await reopened.continueWith("继续下一步")).status, "turn_finished");
    assert.doesNotMatch(JSON.stringify(f.server.requests.at(-1)), mustAlign);
    assert.equal(JSON.parse(readFileSync(join(f.root, ".mae-flow.json"), "utf8")).current, "open");
  } finally { await f.close(); }
});

test("恢复时 current 已返回本步面板，同一步骤继续和重启后都不再反复催查", async () => {
  const f = await fixture(({ index }) => {
    if (index === 0) f.server.script[index] = { tool: { name: "bash", input: { command: currentCommand + " | head -3" } } };
  });
  try {
    f.state("build");
    mkdirSync(join(f.root, ".mae-flow-work", "bin"), { recursive: true });
    writeFileSync(join(f.root, ".mae-flow-work", "bin", "mae-flow.py"), 'print("═══ 当前步骤: build — 自由实现与定稿 ═══")\n');
    const driver = await f.open(true);
    await driver.startResume("继续工作");
    assert.match(JSON.stringify(f.server.requests[0]), mustAlign);
    assert.doesNotMatch(JSON.stringify(f.server.requests[1]), mustAlign);
    driver.dispose();
    const reopened = await f.open(true);
    await reopened.startResume("接着做本步下一项");
    assert.doesNotMatch(JSON.stringify(f.server.requests.at(-1)), mustAlign);
    assert.equal(f.eventLog.replay().filter(e => e.kind === "tool_requested").length, 1);
  } finally { await f.close(); }
});

for (const invalidState of [undefined, "{broken", '{"current":42}']) {
  test(`缺失或不可读的内核状态不会阻断会话恢复（${invalidState ?? "缺失"}）`, async () => {
    const f = await fixture();
    try {
      if (invalidState) writeFileSync(join(f.root, ".mae-flow.json"), invalidState);
      const driver = await f.open(true);
      assert.equal((await driver.startResume("按已有材料恢复")).status, "turn_finished");
      assert.equal(f.server.requests.length, 1);
      assert.doesNotMatch(JSON.stringify(f.server.requests[0]), mustAlign);
    } finally { await f.close(); }
  });
}

test("正常恢复原会话上下文时不增加内核调用", async () => {
  const f = await fixture();
  try {
    f.state("grill");
    const first = await f.open(false);
    await first.start("继续已有澄清");
    first.dispose();
    const restored = await f.open(true);
    assert.equal((await restored.startResume("继续当前步骤")).status, "turn_finished");
    assert.equal(f.eventLog.replay().filter(e => e.kind === "session_started").at(-1)?.payload.context_restored, true);
    assert.equal(f.server.requests.length, 2);
    assert.doesNotMatch(JSON.stringify(f.server.requests.at(-1)), mustAlign);
  } finally { await f.close(); }
});
