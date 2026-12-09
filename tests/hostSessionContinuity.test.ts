import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { continueRetainedSession } from "../src/hostSessionContinuity.ts";
import { TaskService } from "../src/taskService.ts";
import { TaskHostLedger, createTaskHostTools } from "../src/taskHostTools.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { GateService } from "../src/gateService.ts";
import { REQUIREMENT_TURN_COMPLETED } from "../src/requirementTurnBoundary.ts";
import { projectPushReceipt } from "../src/pipelineHandoff.ts";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mfc-host-continuity-"));
  const service: any = new TaskService({ dataDir: root, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const summary = service.create("原需求，不需要每次重新阅读", { account: "owner" });
  const task = service.tasks.get(summary.id);
  task.summary.status = "running"; task.summary.waiting = undefined; task.cwd = summary.workspace;
  service.queue = [];
  let disposed = 0, stopped = 0;
  const messages: string[] = [];
  const driver: any = { isIdle: true, dispose: () => { disposed++; }, abort: async () => {},
    takeUndeliveredSteers: () => [], noteUserMessage: () => {}, continueWith: async (text: string) => { messages.push(text); return { status: "turn_finished" }; } };
  task.driver = driver;
  const container = { stop: async () => { stopped++; } };
  task.container = container;
  const runtime = service.taskHostRuntime.bind(service);
  service.taskHostRuntime = (...args: any[]) => ({ ...runtime(...args),
    pullRepository: async () => ({ path: "/reference", head: "abc123" }), syncBranch: async () => "已合并目标分支",
    verify: async () => ({ status: "passed" }),
    allowPush: async () => true, preparePush: async () => {},
    recordPublishedPush: () => {}, watchPush: () => {},
    push: async () => { assert.equal(task.driver, undefined); assert.equal(task.container, container);
      return { sha: "new-head", remote: "origin", ref: "refs/heads/work" }; },
  });
  const enqueue = (action: string, id = action) => new TaskHostLedger(task.summary).update({
    id, input: { action, reason: "按用户要求继续", repo: "repo" } as any,
    state: "queued", at: new Date().toISOString(), branch: "work", target_branch: "main", sha: "new-head",
  });
  const resume = async () => {
    service.settle = async (_: any, turn: Promise<unknown>) => { await turn; };
    task.summary.status = "running";
    await continueRetainedSession(task, task.controlEpoch, {
      launch: () => service.launch(task, task.controlEpoch), persist: () => service.persist(task),
      settle: turn => service.settle(task, turn, task.controlEpoch),
    });
  };
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  return { root, service, task, driver, container, enqueue, resume, messages, runtime,
    disposed: () => disposed, stopped: () => stopped };
}

for (const action of ["pull_repo", "sync_branch", "push", "retry_verification"]) {
  test(`${action} 返回后复用同一会话，普通操作保留容器`, async t => {
    const f = fixture(t), epoch = f.task.controlEpoch;
    const bound = f.service.taskHostRuntime(f.task, epoch);
    f.enqueue(action);
    assert.equal(await f.service.finishHostAction(f.task), true);
    assert.equal(f.task.summary.status, "queued");
    assert.equal(f.task.retainedSession.driver, f.driver);
    assert.equal(f.disposed(), 0); assert.equal(f.task.controlEpoch, epoch);
    assert.equal(f.stopped(), 0);
    assert.doesNotThrow(() => bound.assertActive(), "下一轮的已绑定工具仍有执行权");
    await f.resume();
    assert.equal(f.task.driver, f.driver);
    assert.equal(f.task.retainedSession, undefined);
    assert.match(f.messages[0], /宿主操作.*succeeded/);
    assert.doesNotMatch(f.messages[0], /原需求|原 Pi 会话上下文已恢复|执行 current/);
  });
}

test("推送后交付由宿主接管时不再唤醒 Agent", async t => {
  const f = fixture(t), runtime = f.service.taskHostRuntime;
  let handoffs = 0;
  f.service.taskHostRuntime = (...args: any[]) => ({ ...runtime(...args),
    watchPush: () => { handoffs++; return true; },
  });
  f.enqueue("push");
  assert.equal(await f.service.finishHostAction(f.task), true);
  assert.equal(handoffs, 1);
  assert.equal(new TaskHostLedger(f.task.summary).read().operations.at(-1)?.state, "succeeded");
  assert.equal(f.service.queue.includes(f.task.summary.id), false);
  assert.equal(f.messages.length, 0);
});

test("旧推送确认卡的任务发布后仍保留责任人追加的工作", async t => {
  const f = fixture(t);
  f.task.mission = "用户要求调整推送，请整理后重新发起：\n先修复兼容性\n发布后再补迁移测试";
  f.enqueue("push");
  await f.service.finishHostAction(f.task);
  assert.match(f.task.mission, /发布后再补迁移测试/);
  assert.match(f.task.pendingMainSteers.at(-1), /已发布到远端/);
  assert.equal(f.task.mission, "先修复兼容性\n发布后再补迁移测试");
  assert.doesNotMatch(f.task.mission, /请整理后重新发起/);
  assert.equal(new TaskHostLedger(f.task.summary).read().operations[0].state, "succeeded");
});

test("需求提交交给宿主后保留边界，重启修复继续同一历史；提前验证不关闭本段", async t => {
  const f = fixture(t);
  f.task.container = undefined;
  const model = new ScriptedModelServer([{ text: "实现已提交" }, { text: "已提交修复" }], "scripted-v1", { linear: true });
  await model.start(); t.after(() => model.stop());
  const agentDir = join(f.root, "agent"); mkdirSync(agentDir);
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  const open = (resumeSession = false) => CloudSession.create({
    taskId: f.task.summary.id, workspace: f.task.cwd, agentDir, requirementWorkflow: true, resumeSession,
    provider: "maeflow", model: "scripted-v1", eventLog: new EventLog(join(f.root, "events.jsonl")),
    transcript: new TranscriptStore(join(f.root, "transcript.jsonl"), "main"),
    gate: new GateService({ workspace: f.task.cwd }), humanGate: f.task.humanGate,
  });
  const markers = (driver: CloudSession) => driver["checkpoint"]!.manager.getBranch()
    .filter(entry => entry.type === "custom" && entry.customType === REQUIREMENT_TURN_COMPLETED);
  f.task.cwd = join(f.task.summary.workspace, "repo");
  mkdirSync(f.task.cwd);
  const git = (...args: string[]) => execFileSync("git", ["-C", f.task.cwd,
    "-c", "user.name=Test", "-c", "user.email=test@example.test", ...args], { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "work");
  git("commit", "--allow-empty", "-qm", "first");
  const firstSha = git("rev-parse", "HEAD");
  const receipt = (sha: string) => ({ sha, remote: "origin", ref: "refs/heads/work" });
  const position = (current: string) => writeFileSync(join(f.task.cwd, ".mae-flow.json"), JSON.stringify({ current }));
  f.service.options.delivery = { platformUrl: model.baseUrl };
  f.service.tryDeliver = async () => {};
  f.service.ensureMergeWatch = () => {};
  f.service.pollPipeline = async () => {};
  const baseRuntime = f.service.taskHostRuntime;
  f.service.taskHostRuntime = (task: any, epoch: number) => ({ ...baseRuntime(task, epoch),
    watchPush: f.runtime(task, epoch).watchPush, push: async () => receipt(firstSha),
  });
  const first = await open();
  f.task.driver = first;
  assert.equal((await first.start("完成首轮需求开发")).status, "turn_finished");
  position("external_verify"); f.enqueue("push");
  assert.equal(await f.service.finishHostAction(f.task), true);
  assert.equal(f.task.summary.status, "verifying");
  assert.equal(f.task.retainedSession, undefined);
  assert.equal(markers(first).length, 1);

  const repair = await open(true);
  f.task.driver = repair; f.task.summary.status = "running";
  assert.equal((await repair.start("根据流水线证据修复原代码")).status, "turn_finished");
  assert.equal(markers(repair).length, 1);
  const host = f.runtime(f.task, f.task.controlEpoch);
  await host.release("push");
  f.task.summary.delivery.mr_id = 1;
  git("commit", "--allow-empty", "-qm", "repair");
  const repairSha = git("rev-parse", "HEAD");
  projectPushReceipt(f.task.summary, receipt(repairSha));
  position("build");
  assert.equal(await host.acceptPipeline(repairSha, { status: "running", sha: repairSha }), false);
  assert.equal(markers(repair).length, 1);
  f.task.mission = `当前目标是处理本轮流水线失败(修复)。\n分支上提交 ${firstSha} 的权威流水线结果是 failed。\n[本轮流水线修复目标结束]`;
  f.task.summary.delivery.loop = { round: 1, kind: "ci", state: "repairing", last_sha: firstSha };
  await host.acceptPipeline(firstSha, { status: "running", sha: firstSha });
  assert.equal(f.task.summary.delivery.sha, repairSha);
  assert.equal(await host.acceptPipeline(repairSha, { status: "running", sha: repairSha }), false);
  position("external_verify");
  assert.equal(await host.acceptPipeline(repairSha, { status: "running", sha: repairSha }), false);
  assert.equal(f.task.summary.delivery.loop.state, "repairing");
  f.task.mission = undefined; // Agent 已结束本轮，进入统一交付入口。
  assert.equal(markers(repair).length, 1);
  assert.equal(await host.acceptPipeline(repairSha, { status: "running", sha: repairSha }), true);
  assert.equal(markers(repair).length, 2);
});

test("目标登记不销毁会话或容器；明确重启才销毁", async t => {
  const f = fixture(t), epoch = f.task.controlEpoch;
  const host = f.service.taskHostRuntime(f.task);
  await host.release("set_target");
  host.resume("已登记目标：改为新目标", "改为新目标");
  await f.resume();
  assert.match(f.messages[0], /改为新目标/);
  assert.equal(f.task.container, f.container); assert.equal(f.stopped(), 0);
  f.enqueue("restart_session");
  await f.service.finishHostAction(f.task);
  assert.equal(f.disposed(), 1); assert.equal(f.stopped(), 1);
  assert.equal(f.task.retainedSession, undefined);
  assert.ok(f.task.controlEpoch > epoch);
});

test("旧会话的恢复路径操作完成兼容返回后保留容器和模型上下文", async t => {
  const f = fixture(t);
  const host = f.service.taskHostRuntime(f.task);
  await host.release("restore_delivery_paths");
  host.resume("文件选择机制已取消，无需恢复路径");
  await f.resume();
  assert.equal(f.task.container, f.container);
  assert.equal(f.task.driver, f.driver);
  assert.equal(f.stopped(), 0);
  assert.equal(f.disposed(), 0);
});

test("宿主操作失败仍把失败原文带回同一会话", async t => {
  const f = fixture(t), runtime = f.service.taskHostRuntime;
  f.service.taskHostRuntime = (...args: any[]) => ({ ...runtime(...args), pullRepository: async () => { throw new Error("远端 502"); } });
  f.enqueue("pull_repo"); await f.service.finishHostAction(f.task); await f.resume();
  assert.equal(f.disposed(), 0); assert.match(f.messages[0], /failed.*\n远端 502/);
});

test("操作期间插话先保存，完成后一次交回；并发调用不重复执行", async t => {
  const f = fixture(t), runtime = f.service.taskHostRuntime;
  let release!: () => void, began!: () => void, calls = 0;
  const started = new Promise<void>(r => { began = r; });
  const blocked = new Promise<void>(r => { release = r; });
  f.service.taskHostRuntime = (...args: any[]) => ({ ...runtime(...args), pullRepository: async () => { calls++; began(); await blocked; return { path: "/reference", head: "abc123" }; } });
  f.enqueue("pull_repo"); const pending = f.service.finishHostAction(f.task); await started;
  const duplicate = f.service.finishHostAction(f.task);
  await f.service.interrupt(f.task.summary.id, "请保留协议兼容", "owner");
  assert.equal(f.messages.length, 0); release(); await Promise.all([pending, duplicate]);
  await f.resume(); assert.equal(calls, 1);
  assert.equal(f.messages[0].match(/请保留协议兼容/g)?.length, 1);
});

for (const action of ["pause", "cancel"]) test(`操作期间${action}不唤醒旧会话`, async t => {
  const f = fixture(t), runtime = f.service.taskHostRuntime;
  let release!: () => void, began!: () => void;
  const started = new Promise<void>(r => { began = r; });
  const blocked = new Promise<void>(r => { release = r; });
  f.service.taskHostRuntime = (...args: any[]) => ({ ...runtime(...args), pullRepository: async () => { began(); await blocked; return { path: "/reference", head: "abc123" }; } });
  f.enqueue("pull_repo"); const pending = f.service.finishHostAction(f.task); await started;
  const changed = await f.service[action](f.task.summary.id, "owner");
  if (action === "pause") assert.equal(changed.status, "pausing", "在途操作尚未退出");
  release(); await pending;
  await new Promise<void>(resolve => setImmediate(resolve)); // 让后台资源清理写入最终状态。
  assert.equal(f.task.summary.status, action === "pause" ? "paused" : "canceled");
  assert.equal(f.task.retainedSession, undefined); assert.equal(f.disposed(), 1);
  assert.equal(f.messages.length, 0);
  assert.equal(new TaskHostLedger(f.task.summary).read().operations.at(-1)?.state, "succeeded");
});

test("未结束的模型/工具调用不能交出工作区", async t => {
  const f = fixture(t); f.driver.isIdle = false;
  await assert.rejects(f.service.taskHostRuntime(f.task).release("push"), /未完成的调用/);
  assert.equal(f.task.driver, f.driver); assert.equal(f.stopped(), 0);
});

test("停止在途验证已撤销旧执行权时，不复用旧工具绑定", async t => {
  const f = fixture(t), epoch = f.task.controlEpoch;
  f.task.prepushActive = Promise.resolve();
  f.service.stopPrePush = async () => { f.task.prepushActive = undefined; };
  f.enqueue("stop_verification");
  await f.service.finishHostAction(f.task);
  assert.equal(f.task.summary.status, "queued");
  assert.equal(f.task.retainedSession, undefined);
  assert.equal(f.disposed(), 1);
  assert.ok(f.task.controlEpoch > epoch);
});

test("宿主操作尚未完成时，即使已排队且有空槽也不启动会话", async t => {
  const f = fixture(t);
  const host = f.service.taskHostRuntime(f.task);
  await host.release("pull_repo");
  host.resume("关联仓结果待落盘");
  f.task.hostActionActive = Promise.resolve(true);
  f.service.options.maxConcurrent = 1;
  await f.service.pump();
  assert.equal(f.task.summary.status, "queued");
  assert.equal(f.messages.length, 0);
  assert.equal(f.task.driver, undefined);
  f.task.hostActionActive = undefined;
  f.service.options.maxConcurrent = 0;
});

test("真实 Pi 在同一回合连续读取两个拉仓结果，不排队或重建会话", async t => {
  const f = fixture(t);
  f.task.container = undefined; f.task.driver = undefined;
  const model = new ScriptedModelServer([
    { tool: { name: "read", input: { path: "evidence.txt" } } },
    { tool: { name: "task_control", input: { action: "pull_repo", reason: "读取接口", repo: "repo" } } },
    { tool: { name: "task_control", input: { action: "pull_repo", reason: "补充参考", repo: "repo" } } },
    { text: "已沿用此前证据完成" },
  ], "scripted-v1", { linear: true });
  await model.start(); t.after(() => model.stop());
  const agentDir = join(f.root, "agent"); mkdirSync(agentDir);
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  writeFileSync(join(f.task.cwd, "evidence.txt"), "UNIQUE-EVIDENCE-395");
  const events = new EventLog(join(f.root, "events.jsonl"));
  f.task.summary.repo_url = join(f.root, "repo.git");
  const driver = await CloudSession.create({ taskId: f.task.summary.id, workspace: f.task.cwd, agentDir,
    provider: "maeflow", model: "scripted-v1", eventLog: events,
    transcript: new TranscriptStore(join(f.root, "transcript.jsonl"), "main"),
    gate: new GateService({ workspace: f.task.cwd, cwd: f.task.cwd }), humanGate: f.task.humanGate,
    extraTools: createTaskHostTools(f.service.taskHostRuntime(f.task)),
  });
  f.task.driver = driver;
  assert.equal((await driver.start("读取证据文件，并拉取关联仓。")).status, "turn_finished");
  const ledger = new TaskHostLedger(f.task.summary);
  assert.equal(ledger.pending(), undefined);
  assert.equal(ledger.read().operations.filter(op => op.state === "succeeded").length, 2);
  assert.equal(f.task.driver, driver);
  assert.equal(f.task.retainedSession, undefined);
  const recorded = events.replay();
  assert.equal(recorded.filter(e => e.kind === "session_started").length, 1);
  assert.equal(recorded.filter(e => e.kind === "tool_finished" && e.payload.name === "task_control" && !e.payload.is_error).length, 2);
  assert.match(JSON.stringify(model.requests.at(-1)), /UNIQUE-EVIDENCE-395/);
  assert.match(JSON.stringify(model.requests.at(-1)), /abc123/);
  assert.doesNotMatch(JSON.stringify(model.requests.at(-1)), /原 Pi 会话上下文已恢复/);
});

test("Pi 重启以保存的用户消息核对插话，不在新一轮重复发送", async t => {
  const f = fixture(t);
  const model = new ScriptedModelServer([{ text: "收到补充" }, { text: "继续处理" }], "scripted-v1", { linear: true });
  await model.start();
  t.after(() => model.stop());
  const agentDir = join(f.root, "pi-agent");
  mkdirSync(agentDir);
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  const events = new EventLog(join(f.root, "pi-interventions.jsonl"));
  const transcript = new TranscriptStore(join(f.root, "pi-interventions-transcript.jsonl"), "main");
  const item = { id: "supplement-9", text: "PI-CHECKPOINT-FIXTURE", display: "补充要求", annotation_ids: [],
    annotation_versions: [], created_at: new Date().toISOString(), actor: "owner" };
  let current = false;
  let remaining = [item];
  const confirmed: string[] = [];
  const options = {
    taskId: f.task.summary.id, sessionId: "main", workspace: f.task.cwd, agentDir,
    agentEngine: "pi" as const, provider: "maeflow", model: "scripted-v1", eventLog: events, transcript,
    gate: new GateService({ workspace: f.task.cwd }), humanGate: f.task.humanGate,
    interventions: {
      list: () => remaining,
      isCurrent: () => current,
      consume(ids: string[]) { confirmed.push(...ids); remaining = remaining.filter(row => !ids.includes(row.id)); },
    },
  };
  const original = await CloudSession.create(options);
  try {
    assert.equal((await original.start("先读取用户要求")).status, "turn_finished");
    assert.deepEqual(confirmed, []);
    assert.match(JSON.stringify(model.requests[0]), /PI-CHECKPOINT-FIXTURE/);
  } finally { await original.abort(); }
  current = true;
  const resumed = await CloudSession.create({ ...options, resumeSession: true });
  t.after(() => resumed.abort());
  assert.equal((await resumed.startResume("继续任务")).status, "turn_finished");
  assert.deepEqual(confirmed, [item.id]);
  assert.deepEqual(remaining, []);
  assert.equal(events.replay().filter(event => event.payload.intervention_id === item.id).length, 1);
  assert.equal(JSON.stringify(model.requests.at(-1)).split(item.text).length - 1, 1);
});
