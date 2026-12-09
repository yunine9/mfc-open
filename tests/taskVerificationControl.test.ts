import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { writeDeveloperAssistant } from "../src/developerAssistant.ts";
import { TaskService } from "../src/taskService.ts";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mfc-verification-owner-"));
  const service = new TaskService({ dataDir: root, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 }) as any;
  const { id } = service.create("验证交接时的并发请求", { deferQueue: true });
  const task = service.tasks.get(id);
  task.summary.status = "verifying";
  task.summary.delivery = { sha: "A", git_push: { sha: "A", ref: "refs/heads/work", remote: "origin" },
    pipeline: "failed", mr_id: 1, pipeline_run_id: "run-1" };
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  return { service, task, id };
}

function deferred() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

for (const [label, change] of [
  ["换 MR", (t: any) => { t.summary.delivery.mr_id = 2; }],
  ["换交付轮次", (t: any) => { t.summary.delivery_generation = "next"; }],
  ["换分支", (t: any) => { t.summary.delivery.git_push.ref = "refs/heads/next"; }],
  ["换仓库", (t: any) => { t.summary.repo_url = "next.git"; }],
  ["换流水线", (t: any) => { t.summary.delivery.pipeline_run_id = "run-2"; }],
  ["同一运行的结果已更新", (t: any) => { t.summary.delivery.pipeline = "running"; }],
  ["UT 的逐项结果已更新", (t: any) => { t.summary.delivery.checks = [{ dimension: "UT", status: "success" }]; }],
  ["Agent 已接到新工作", (t: any) => { t.mission = "继续补充交付说明"; }],
  ["新要求已到", (t: any) => { t.pendingMainSteers = ["先调整需求"]; }],
  ["已暂停", (t: any) => { t.summary.status = "paused"; }],
] as const) {
  test(`等待 MR 门禁时${label}，迟到的红灯不能关闭任务或启动修复`, async t => {
    const { service, task } = fixture(t);
    const query = deferred();
    const calls: string[] = [];
    service.fetchGates = async () => { await query.wait; return { mrState: "merged", sourceSha: "A", gates: [] }; };
    service.settleMergeState = async () => calls.push("merge");
    service.dispatchCiRepair = async () => calls.push("repair");
    const red = service.handlePipelineRed(task, "A", "旧错误", task.controlEpoch);
    change(task);
    query.release(); await red;
    assert.deepEqual(calls, []);
  });
}

test("两个相同红灯同时到达，只写一次内核并派一次修复", async t => {
  const { service, task } = fixture(t);
  const kernel = deferred();
  let writes = 0, repairs = 0;
  service.recordPipelineEvidence = async () => { writes++; await kernel.wait; return { verdict: "RED" }; };
  service.fetchGates = async () => undefined;
  service.dispatchCiRepair = async () => { repairs++; };
  const red = () => service.pipelineVerdict(task, "A", "failed", "旧错误", undefined, task.controlEpoch);
  const requests = [red(), red()];
  assert.equal(writes, 1);
  kernel.release(); await Promise.all(requests);
  assert.equal(writes, 1);
  assert.equal(repairs, 1);
});

test("暂停等待正在执行的内核命令退出，迟到 PASS 不得把任务改成等待合入", async t => {
  const { service, task, id } = fixture(t);
  task.summary.delivery.pipeline = "success";
  const kernel = deferred();
  service.recordPipelineEvidence = async () => { await kernel.wait; return { verdict: "PASS" }; };
  const verify = service.pipelineVerdict(task, "A", "success", "", undefined, task.controlEpoch);
  const pause = service.pause(id, "责任人");
  assert.equal(task.summary.status, "pausing");
  kernel.release(); await Promise.all([verify, pause]);
  assert.equal(task.summary.status, "paused");
  assert.notEqual(task.summary.delivery.mr_state, "等待合入");
});

for (const end of ["merged", "closed"] as const) {
  test(`接手期间远端 ${end} 重复到达，保留工作区与接手状态`, async t => {
    const { service, task } = fixture(t);
    task.summary.status = "paused";
    task.summary.detail = "正在接手处理修改";
    writeDeveloperAssistant(task.summary.workspace, { state: "ready", messages: [] });
    const epoch = task.controlEpoch;
    let stops = 0;
    service.stopMrExecution = async () => { stops++; return []; };
    const settle = () => service.settleMergeState(task, end, end === "merged" ? "merge-sha" : undefined);
    await Promise.all([settle(), settle()]);
    assert.equal(stops, 0);
    assert.equal(task.controlEpoch, epoch);
    assert.equal(task.summary.status, "paused");
    assert.equal(task.summary.detail, "正在接手处理修改");
    assert.equal(task.summary.delivery.takeover_remote_end, end);
    assert.equal(task.summary.delivery.git_push.sha, "A");
  });
}

test("停止旧执行者期间用户已接手，迟到合入只登记远端事实", async t => {
  const { service, task } = fixture(t);
  const stop = deferred();
  service.stopMrExecution = async () => { await stop.wait; return []; };
  const closing = service.settleMergeState(task, "merged", "remote-head");
  writeDeveloperAssistant(task.summary.workspace, { state: "acquiring", messages: [] });
  task.summary.status = "pausing";
  stop.release(); await closing;
  assert.equal(task.summary.status, "pausing");
  assert.equal(task.summary.delivery.takeover_remote_end, "merged");
  assert.equal(task.summary.delivery.merged_sha, "remote-head");
});

for (const writer of ["deliveryActive", "hostActionActive", "branchWriteActive", "transportActive", "prepushActive"] as const) {
  test(`接管前等待 ${writer} 退出，旧操作失败也能安全交接`, async t => {
    const { service, task, id } = fixture(t);
    const operation = deferred();
    task[writer] = operation.wait.then(() => { throw new Error("执行权已交回"); });
    const pause = service.pause(id, "责任人");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(task.summary.status, "pausing");
    operation.release(); await pause;
    assert.equal(task.summary.status, "paused");
    task[writer] = undefined;
  });
}

test("已关闭的 MR 随后合入，未交付的修改保留，迟到的关闭通知不能撤回合入事实", async t => {
  const { service, task } = fixture(t);
  task.summary.status = "await_merge";
  task.summary.delivery.takeover_remote_end = "closed";
  service.mergeWorkspaceHoldReason = async () => "有未提交的改动";
  await service.settleMergeState(task, "merged", "actual-merge");
  assert.equal(task.summary.status, "verifying");
  assert.equal(task.summary.delivery.takeover_remote_end, "merged");
  assert.equal(task.summary.delivery.merged_sha, "actual-merge");
  const stalled = task.summary.delivery.stalled;
  assert.match(stalled, /未提交/);
  await service.settleMergeState(task, "closed");
  assert.equal(task.summary.delivery.takeover_remote_end, "merged");
  assert.equal(task.summary.delivery.stalled, stalled);
});

test("接手期间平台先报告合入、稍后才给版本，监听补齐版本并保留现场", async t => {
  const { service, task } = fixture(t);
  task.summary.status = "paused";
  writeDeveloperAssistant(task.summary.workspace, { state: "ready", messages: [] });
  service.options.delivery = { pollIntervalMs: 2 };
  let queries = 0;
  service.fetchGates = async () => ({ mrState: "merged", gates: [], sourceSha: ++queries === 1 ? undefined : "actual-merge" });
  const keepAlive = setInterval(() => {}, 500);
  try { await service.watchMerge(task, task.controlEpoch); } finally { clearInterval(keepAlive); }
  assert.equal(queries, 2);
  assert.equal(task.summary.status, "paused");
  assert.equal(task.summary.delivery.merged_sha, "actual-merge");
});

test("登记流水线期间同一次运行被刷新，内核结论写入最新的任务记录", async t => {
  const { service, task } = fixture(t);
  task.cwd = join(task.summary.workspace, "repo");
  mkdirSync(task.cwd);
  execFileSync("git", ["init", "-q", task.cwd]);
  const kernel = join(task.summary.workspace, "test-kernel");
  mkdirSync(join(kernel, "scripts"), { recursive: true });
  writeFileSync(join(kernel, "scripts", "mae-flow.py"), 'print(\'{"verdict":"PASS","sha":"A"}\')\n');
  service.options.host = { kernelRoot: kernel };
  task.summary.delivery.pipeline = "success";
  const recording = service.recordPipelineEvidence(task, "A", "success");
  const previous = task.summary.delivery;
  task.summary.delivery = { ...previous, mr_participants: { status: "updated" } };
  assert.equal((await recording).verdict, "PASS");
  assert.equal(task.summary.delivery.attested, "PASS@A");
  assert.equal(previous.attested, undefined);
});

test("检查保留的会话时出现同一提交的新运行，迟到的旧绿灯只能沿用新运行", async t => {
  const { service, task } = fixture(t);
  const inspecting = deferred();
  service.mergeWorkspaceHoldReason = async () => { await inspecting.wait; return undefined; };
  service.pollPipeline = async () => {};
  task.retainedSession = { epoch: task.controlEpoch, driver: { dispose() {} } };
  service.atHostDeliveryWait = () => true;
  const handoff = service.taskHostRuntime(task).acceptPipeline("A", { sha: "A", status: "success", pipeline_id: "run-1" });
  task.summary.delivery = { ...task.summary.delivery, pipeline_run_id: "run-2", pipeline: "running" };
  inspecting.release(); await handoff;
  assert.equal(task.summary.delivery.pipeline, "running");
  assert.equal(task.summary.delivery.pipeline_run_id, "run-2");
  assert.equal(task.summary.status, "verifying");
});

for (const numbered of [true, false]) test(`等待交付接管期间原运行的检查被修正，编号存在=${numbered}`, async t => {
  const { service, task } = fixture(t);
  const inspecting = deferred();
  const accepted: unknown[] = [];
  service.mergeWorkspaceHoldReason = async () => { await inspecting.wait; return undefined; };
  service.pollPipeline = async () => {};
  service.pipelineVerdict = async (_task: unknown, _sha: string, _status: string, _log: string, checks: unknown) => accepted.push(checks);
  service.atHostDeliveryWait = () => true;
  task.retainedSession = { epoch: task.controlEpoch, driver: { dispose() {} } };
  const id = numbered ? "run-1" : undefined;
  const previous = [{ dimension: "UT", status: "success" }];
  Object.assign(task.summary.delivery, { pipeline: "success", pipeline_run_id: id, checks: structuredClone(previous) });
  const handoff = service.taskHostRuntime(task).acceptPipeline("A", { sha: "A", status: "success", pipeline_id: id, checks: previous });
  task.summary.delivery.checks[0].status = "failed";
  inspecting.release();
  await handoff;
  assert.deepEqual(task.summary.delivery.checks, [{ dimension: "UT", status: "failed" }]);
  assert.deepEqual(accepted, numbered ? [task.summary.delivery.checks] : [], "无法确认运行编号时继续查询，旧绿灯不能推进交付");
});
