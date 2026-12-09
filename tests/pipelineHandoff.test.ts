import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TaskService } from "../src/taskService.ts";
import { confirmedPipelineRun, historicalPipelineFeedback, projectPipelineRun, projectPushReceipt, recordedPipelineRun } from "../src/pipelineHandoff.ts";

test("重建已观察运行时保留带诊断的状态，不把查询异常和旧提交当作本次结果", () => {
  const field = { sha: "a", pipeline_run_id: "2" };
  for (const [pipeline, expected] of [
    ["failed(逐项质量结果未通过)", "failed"], ["running（等待质量检查）", "running"], ["查询失败，正在重试", undefined],
  ] as const) assert.equal(recordedPipelineRun({ ...field, pipeline }, "a")?.status, expected);
  assert.equal(recordedPipelineRun({ ...field, pipeline: "success" }, "b"), undefined);
});

test("推送结果晚于 MR 关闭返回：保留真实提交收据，不清除关闭原因", () => {
  const summary: any = { delivery: { sha: "old", mr_state: "已关闭", waiting_on: "MR 已关闭，请重新打开", pipeline: "failed" } };
  projectPushReceipt(summary, { sha: "new", ref: "refs/heads/work", remote: "origin" });
  assert.equal(summary.delivery.git_push.sha, "new");
  assert.equal(summary.delivery.waiting_on, "MR 已关闭，请重新打开");
  assert.equal(summary.delivery.pipeline, undefined);
});

test("正式交付查询中断时保留无运行编号的历史验证与人工等待，等平台回答后再裁决", () => {
  const delivery = { sha: "a", git_push: { sha: "a" }, pipeline: "failed", checks: [{ dimension: "UT", status: "failed" }],
    attested: "RED@a", evidence_gap: { sha: "a", human_evidence: "原文本" }, waiting_on: "请补测试日志" };
  const task: any = { summary: { status: "verifying", delivery: structuredClone(delivery) } };
  assert.equal(projectPipelineRun(task, "a", "unavailable"), undefined);
  assert.deepEqual(task.summary.delivery, { ...delivery, pipeline_background: false });
  assert.equal(task.summary.status, "verifying");
  assert.match(task.summary.detail, /重试/);
});

test("新推送同步验证目标并清除旧绿灯；同 SHA 重试保留结果，上次派发修复锚不改", () => {
  const summary: any = { delivery: { sha: "old", pipeline: "success", checks: [{ dimension: "UT", status: "success" }],
    attested: "PASS@old", evidence_gap: { sha: "old" }, mr_url: "mr/1",
    loop: { kind: "ci", round: 2, last_sha: "old", failure: "旧失败" } } };
  const receipt = { sha: "new", ref: "work", remote: "origin" };
  projectPushReceipt(summary, receipt);
  assert.equal(summary.delivery.sha, "new");
  assert.equal(summary.delivery.pipeline, undefined);
  assert.equal(summary.delivery.checks, undefined);
  assert.equal(summary.delivery.attested, undefined);
  assert.equal(summary.delivery.evidence_gap, undefined);
  assert.equal(summary.delivery.mr_url, "mr/1");
  assert.deepEqual(summary.delivery.loop, { kind: "ci", round: 2, last_sha: "old", failure: "旧失败" });
  summary.delivery.pipeline = "success";
  projectPushReceipt(summary, receipt);
  assert.equal(summary.delivery.pipeline, "success");
});

test("推送增量起点随新推送前进，同版本重试及重启恢复不清空", () => {
  let summary: any = { delivery: {} };
  const push = (sha: string) => projectPushReceipt(summary, { sha, ref: "refs/heads/work", remote: "origin" });
  push("first");
  assert.equal(summary.delivery.last_push_base_sha, undefined);
  push("second");
  assert.equal(summary.delivery.last_push_base_sha, "first");
  summary = JSON.parse(JSON.stringify(summary));
  push("second");
  assert.equal(summary.delivery.last_push_base_sha, "first");
  push("third");
  assert.equal(summary.delivery.last_push_base_sha, "second");
});

test("同一个提交换分支或仓库会清除旧流水线、触发记录和增量比较起点", () => {
  const initial = { sha: "a", ref: "refs/heads/work", url: "repo-a", remote: "origin" };
  for (const update of [{ ref: "refs/heads/next" }, { url: "repo-b" }]) {
    const summary: any = { delivery: { sha: "a", git_push: initial, last_push_base_sha: "parent",
      pipeline_run_id: "run-old", pipeline_trigger: { sha: "a" }, attested: "PASS@a", pipeline: "success" } };
    projectPushReceipt(summary, { ...initial, remote: "renamed" });
    assert.equal(summary.delivery.pipeline_run_id, "run-old", "同一仓库的远端别名变化仍是同一份推送");
    projectPushReceipt(summary, { ...initial, ...update });
    assert.equal(summary.delivery.pipeline_trigger, undefined);
    assert.equal(summary.delivery.pipeline_run_id, undefined);
    assert.equal(summary.delivery.last_push_base_sha, undefined);
    assert.equal(summary.delivery.attested, undefined);
    assert.equal(summary.delivery.pipeline, undefined);
  }
});

test("同一提交重跑在取得新结果时撤回旧核销记录，旧平台没有运行编号也能继续观察", () => {
  const task: any = { summary: { delivery: { git_push: { sha: "a" }, sha: "a", pipeline: "success",
    pipeline_run_id: "one", attested: "PASS@a", evidence_gap: { sha: "a" } } } };
  projectPipelineRun(task, "a", { status: "success", sha: "a", pipeline_id: "one" }, true);
  assert.equal(task.summary.delivery.attested, "PASS@a");
  projectPipelineRun(task, "a", { status: "success", sha: "a", pipeline_id: "two" }, true);
  assert.equal(task.summary.delivery.pipeline, "success");
  assert.equal(task.summary.delivery.pipeline_run_id, "two");
  assert.equal(task.summary.delivery.attested, undefined);
  assert.equal(task.summary.delivery.evidence_gap, undefined);
  task.summary.delivery.attested = "PASS@a";
  projectPipelineRun(task, "a", undefined, true);
  assert.equal(task.summary.delivery.pipeline, "not_found");
  assert.equal(task.summary.delivery.pipeline_run_id, undefined);
  assert.equal(task.summary.delivery.attested, undefined);
  projectPipelineRun(task, "a", { status: "failed" }, true);
  assert.equal(task.summary.delivery.pipeline, "failed");
  task.summary.delivery.pipeline_trigger = { generation: "initial", sha: "a", ref: "", repo: "", previous_run_id: "two" };
  projectPipelineRun(task, "a", { status: "success", pipeline_id: "two" }, true);
  assert.equal(task.summary.delivery.pipeline, "not_found", "手动重跑后仍可见旧运行时，继续等新运行");
});

test("绿灯后的旧流水线反馈不派会话，混合批次中的检视意见仍接续处理", async t => {
  const service: any = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "promoted-pipeline-")), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  t.after(() => service.shutdown());
  const task = service.create("检视与 CI");
  const state = service.tasks.get(task.id);
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "new", pipeline: "success", git_push: { sha: "new", ref: "work", remote: "origin" } };
  const items: any[] = [{ id: "old-ci", source: "pipeline", source_id: "old:COMPILE", summary: "旧失败" }];
  service.activeKernelFeedback = () => ({ batchId: "batch", current: "feedback_triage", items });

  assert.equal(service.dispatchPromotedFeedback(state), false);
  items.push({ id: "review", source: "workspace", summary: "仍需修改接口" });
  assert.equal(service.dispatchPromotedFeedback(state), true);
  assert.match(state.mission, /仍需修改接口/);
  assert.doesNotMatch(state.mission, /旧失败/);
  assert.equal(state.summary.status, "queued");
  assert.equal(service.dispatchPromotedFeedback(state), false, "同一批已经排队，无须解析提示词去重");
  state.summary.status = "verifying";
  state.mission = "我还要核对接口兼容";
  assert.equal(service.dispatchPromotedFeedback(state), false);
  assert.equal(state.mission, "我还要核对接口兼容");
  state.mission = undefined;
  state.summary.delivery.pipeline = undefined;
  items.pop();
  assert.equal(service.dispatchPromotedFeedback(state), false, "新推送尚未取到结果，先验证，不能继续派旧流水线反馈");
});

test("恢复已绿任务先核销流水线，不能抢先派反馈或重跑交付", async t => {
  const options = { dataDir: mkdtempSync(join(tmpdir(), "green-recover-")), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 };
  const before: any = new TaskService(options);
  const task = before.create("已绿待核销");
  const state = before.tasks.get(task.id);
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "new", pipeline: "success", git_push: { sha: "new", ref: "work", remote: "origin" } };
  before.persist(state);
  await before.shutdown();
  const after: any = new TaskService(options);
  t.after(() => after.shutdown());
  const calls: string[] = [];
  after.dispatchPromotedFeedback = () => { calls.push("dispatch"); return true; };
  after.tryDeliver = async () => calls.push("deliver");
  after.pipelineVerdict = async (_task: unknown, sha: string, status: string) => calls.push(`${sha}:${status}`);
  after.recover();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(calls, ["new:success"]);
});

test("重新登记流水线结果与正常查询使用同一份当前提交记录", async t => {
  let response: unknown;
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.method!);
    res.setHeader("Content-Type", "application/json");
    res.end(typeof response === "string" ? response : JSON.stringify(response));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const dataDir = mkdtempSync(join(tmpdir(), "pipeline-current-result-"));
  const service: any = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: `http://127.0.0.1:${address.port}` } });
  t.after(async () => {
    await service.shutdown();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    rmSync(dataDir, { recursive: true, force: true });
  });
  const task = service.tasks.get(service.create("重新登记当前流水线").id);
  let verdict: string | undefined;
  let failureLog = "";
  let polls = 0;
  service.pipelineVerdict = async (_task: unknown, _sha: string, status: string, log: string) => { verdict = status; failureLog = log; };
  service.pollPipeline = async () => { polls++; };
  const currentFailure = { status: "failed", sha: "current", pipeline_id: "run-2" };
  for (const [body, expected] of [
    [currentFailure, "failed"],
    [{ runs: [currentFailure, { status: "success", sha: "old" }] }, "failed"],
    [{ runs: [currentFailure, { status: "running", sha: "current" }] }, "running"],
    [{ runs: [currentFailure, { status: "success", sha: "current", is_valid: false }] }, "not_found"],
    [{ runs: [] }, "not_found"],
  ] as const) {
    task.summary.delivery = { sha: "current", pipeline: "success" };
    verdict = undefined;
    polls = 0;
    response = body;
    await service.retryPipelineEvidence(task, "current", task.controlEpoch, Date.now() + 5_000, () => true);
    assert.equal(task.summary.delivery.pipeline, expected);
    assert.equal(task.summary.delivery.pipeline_run_id, expected === "failed" ? "run-2" : undefined);
    assert.equal(verdict, expected === "failed" ? "failed" : undefined);
    assert.equal(polls, expected === "failed" ? 0 : 1);
  }
  task.summary.delivery = { sha: "current", pipeline: "success",
    pipeline_trigger: { generation: "initial", sha: "current", ref: "", repo: "", previous_run_id: "run-2" } };
  response = currentFailure;
  verdict = undefined;
  await service.retryPipelineEvidence(task, "current", task.controlEpoch, Date.now() + 5000, () => true);
  assert.equal(verdict, undefined);
  assert.equal(task.summary.delivery.pipeline, "not_found");
  task.summary.delivery = { sha: "current", pipeline: "success",
    pipeline_trigger: { generation: "initial", sha: "current", ref: "", repo: "", previous_run_id: "run-2" } };
  response = { observe_only: true, runs: [{ ...currentFailure, log: "UT: Expected accountId at example.test.ts:8" }] };
  await service.retryPipelineEvidence(task, "current", task.controlEpoch, Date.now() + 5000, () => true);
  assert.equal(verdict, "failed");
  assert.match(failureLog, /Expected accountId at example\.test\.ts:8/);
  assert.equal(task.summary.delivery.pipeline_trigger?.previous_run_id, undefined);
  let retries = 0;
  service.schedulePipelineEvidenceRetry = () => { retries++; };
  for (const invalid of ["{", {}, { runs: [null] }]) {
    task.summary.delivery = { sha: "current", pipeline: "success", attested: "INCOMPLETE@current" };
    verdict = undefined;
    polls = 0;
    response = invalid;
    await service.retryPipelineEvidence(task, "current", task.controlEpoch, Date.now() + 5_000, () => true);
    assert.equal(verdict, undefined, "平台没有给出可核实的运行记录，不能登记旧绿灯");
    assert.equal(task.summary.delivery.attested, "INCOMPLETE@current");
    assert.equal(polls, 0);
  }
  assert.equal(retries, 3);
  assert.deepEqual(requests, Array(10).fill("GET"));
});

test("证据重试的慢响应落后于同提交的新运行时，不覆盖新结果或继续重试", async t => {
  let reply!: (body: string) => void;
  let onRequest!: () => void;
  const server = createServer((_req, res) => {
    reply = body => res.end(body);
    onRequest();
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const dataDir = mkdtempSync(join(tmpdir(), "pipeline-evidence-late-run-"));
  const service: any = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: `http://127.0.0.1:${address.port}` } });
  t.after(async () => {
    await service.shutdown();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    rmSync(dataDir, { recursive: true, force: true });
  });
  const task = service.tasks.get(service.create("更新同一提交的运行记录").id);
  const calls: string[] = [];
  service.pipelineVerdict = async () => { calls.push("verdict"); };
  service.schedulePipelineEvidenceRetry = () => { calls.push("retry"); };
  for (const response of ['{"sha":"a","status":"success","pipeline_id":"one"}', "{"]) {
    task.summary.delivery = { sha: "a", pipeline_run_id: "one", pipeline: "success" };
    const received = new Promise<void>(resolve => { onRequest = resolve; });
    const reading = service.retryPipelineEvidence(task, "a", task.controlEpoch, Date.now() + 5000, () => true);
    await received;
    task.summary.delivery = { sha: "a", pipeline_run_id: "two", pipeline: "running" };
    reply(response);
    await reading;
    assert.deepEqual(task.summary.delivery, { sha: "a", pipeline_run_id: "two", pipeline: "running" });
  }
  assert.deepEqual(calls, []);
});

test("已绿核销重试在平台响应体卡住时仍按截止时间挂起，保留同 SHA 证据", async t => {
  const requests: string[] = [];
  let disconnected = false;
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    res.on("close", () => { disconnected = true; });
    res.writeHead(200, { "content-type": "application/json" });
    res.write('{"runs":[');
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const dataDir = mkdtempSync(join(tmpdir(), "pipeline-evidence-timeout-"));
  const service: any = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: `http://127.0.0.1:${address.port}`, pollIntervalMs: 50, pollTimeoutMs: 300 } });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await service.shutdown();
    rmSync(dataDir, { recursive: true, force: true });
  });
  const task = service.create("已绿核销重试超时");
  const state = service.tasks.get(task.id);
  const checks = [{ dimension: "UT", status: "success" }];
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "current", pipeline: "success", checks };
  let verdicts = 0;
  service.pipelineVerdict = async () => { verdicts++; };
  service.schedulePipelineEvidenceRetry(state, "current", state.controlEpoch, false);
  const watchdog = Date.now() + 2000;
  while ((!state.summary.delivery.stalled || !disconnected) && Date.now() < watchdog) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(requests.length, 1);
  assert.match(requests[0], /^GET \/pipeline\/status\?/);
  assert.equal(state.summary.status, "verifying");
  assert.equal(state.summary.delivery.stall_class, "evidence_missing");
  assert.equal(state.summary.delivery.pipeline, "success");
  assert.deepEqual(state.summary.delivery.checks, checks);
  assert.equal(disconnected, true);
  assert.equal(verdicts, 0);
});

test("刷新已绿证据后，内核登记只使用剩余核销预算", async t => {
  const server = createServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ runs: [{ sha: "current", status: "success", checks: [{ dimension: "UT", status: "pending" }] }] }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const dataDir = mkdtempSync(join(tmpdir(), "pipeline-record-timeout-"));
  const logs: string[] = [];
  const service: any = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0, log: (line: string) => logs.push(line),
    delivery: { platformUrl: `http://127.0.0.1:${address.port}`, pollIntervalMs: 50, pollTimeoutMs: 1200 } });
  const task = service.create("内核核销重试超时");
  const pidPath = join(task.workspace, "record.pid");
  let childExited = false;
  t.after(async () => {
    if (!childExited && existsSync(pidPath)) {
      try { process.kill(Number(readFileSync(pidPath, "utf8")), "SIGKILL"); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
    }
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await service.shutdown();
    rmSync(dataDir, { recursive: true, force: true });
  });
  const state = service.tasks.get(task.id);
  state.cwd = task.workspace;
  execFileSync("git", ["-C", state.cwd, "init", "--quiet"]);
  const python = join(dataDir, "blocked-pipeline-record");
  writeFileSync(python, "#!/bin/sh\nprintf '%s' \"$$\" > record.pid\nexec sleep 10\n", { mode: 0o700 });
  service.options.host = { kernelRoot: dataDir, python };
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "current", pipeline: "success", attested: "INCOMPLETE@current" };
  service.schedulePipelineEvidenceRetry(state, "current", state.controlEpoch, false);
  const watchdog = Date.now() + 3500;
  while (!state.summary.delivery.stalled && Date.now() < watchdog) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.ok(existsSync(pidPath), logs.join("\n"));
  const pid = Number(readFileSync(pidPath, "utf8"));
  assert.ok(pid > 0);
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
  childExited = true;
  assert.equal(state.summary.status, "verifying");
  assert.equal(state.summary.delivery.stall_class, "evidence_missing");
  assert.equal(state.summary.delivery.attested, "INCOMPLETE@current");
  assert.deepEqual(state.summary.delivery.checks, [{ dimension: "UT", status: "pending" }]);
});

test("核销重试截止会落盘，重启遇到过期预算或已经挂起时不再核销", async t => {
  const dataDir = mkdtempSync(join(tmpdir(), "pipeline-evidence-restart-"));
  const options = { dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: "http://127.0.0.1:1", pollIntervalMs: 5000, pollTimeoutMs: 100 } };
  const before: any = new TaskService(options);
  const services = [before];
  t.after(async () => {
    await Promise.all(services.map(service => service.shutdown()));
    rmSync(dataDir, { recursive: true, force: true });
  });
  const task = before.create("重启接续核销期限");
  const state = before.tasks.get(task.id);
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "current", pipeline: "success", waiting_on: "等待流水线证据核销：UT 结果未齐" };
  before.schedulePipelineEvidenceRetry(state, "current", state.controlEpoch, false);
  const saved = JSON.parse(readFileSync(join(task.workspace, "task.json"), "utf8"));
  assert.ok(Number.isFinite(Date.parse(saved.summary.delivery.verify_deadline)));
  await before.shutdown();
  await new Promise(resolve => setTimeout(resolve, 150));

  for (let restart = 0; restart < 2; restart++) {
    const recovered: any = new TaskService(options);
    services.push(recovered);
    let verdicts = 0;
    recovered.pipelineVerdict = async () => { verdicts++; };
    recovered.recover();
    const delivery = recovered.tasks.get(task.id).summary.delivery;
    assert.equal(verdicts, 0);
    assert.equal(delivery.pipeline, "success");
    assert.equal(delivery.stall_class, "evidence_missing");
    assert.match(delivery.stalled, /UT 结果未齐/);
    assert.equal(delivery.verify_deadline, undefined);
    await recovered.shutdown();
  }
});

test("旧核销重试尚在排队时，新 SHA 和新会话代次仍能接手", async t => {
  const dataDir = mkdtempSync(join(tmpdir(), "pipeline-evidence-ownership-"));
  const service: any = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: "http://127.0.0.1:1", pollIntervalMs: 50 } });
  t.after(async () => {
    await service.shutdown();
    rmSync(dataDir, { recursive: true, force: true });
  });
  const task = service.create("新提交接手续核销");
  const state = service.tasks.get(task.id);
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "old", pipeline: "success" };
  const queried: Array<[string, number]> = [];
  service.retryPipelineEvidence = async (_task: unknown, sha: string, epoch: number) => queried.push([sha, epoch]);

  service.schedulePipelineEvidenceRetry(state, "old", state.controlEpoch, false);
  projectPushReceipt(state.summary, { sha: "new", ref: "work", remote: "origin" });
  state.summary.delivery.pipeline = "success";
  service.schedulePipelineEvidenceRetry(state, "new", state.controlEpoch, false);
  state.controlEpoch++;
  service.schedulePipelineEvidenceRetry(state, "new", state.controlEpoch, false);

  const watchdog = Date.now() + 1000;
  while (!queried.length && Date.now() < watchdog) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(queried, [["new", state.controlEpoch]]);
});

test("新 SHA 首次失败正常派发修复并更新 last_sha，同 SHA 再失败刹车，迟到旧结果不影响新版本", async t => {
  const service: any = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "ci-anchor-")), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  t.after(() => service.shutdown());
  const task = service.create("CI 修复");
  const state = service.tasks.get(task.id);
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "old", pipeline: "failed",
    loop: { kind: "ci", round: 1, last_sha: "old", state: "repairing", failure: "旧失败" } };
  projectPushReceipt(state.summary, { sha: "new", ref: "work", remote: "origin" });
  state.summary.delivery.pipeline = "failed";
  state.summary.delivery.checks = [{ dimension: "COMPILE", status: "failed", details: [
    { message: "构建失败=1 [超限]", rule: "quality_metric", severity: "error" },
    { message: "DT=2 [超限]", rule: "quality_metric", severity: "error" },
    { message: "cannot find symbol Widget", file: "src/main.ts", line: 10 },
  ] }];
  service.mirrorPipelineArtifacts = async () => [];
  const opened: string[] = [];
  service.openFeedbackBatch = (_task: unknown, _source: string, items: Array<{ source_id: string }>) => opened.push(items[0].source_id);
  await service.dispatchCiRepair(state, "new", "Compile error at main.ts:10", 20, state.controlEpoch);
  assert.equal(state.summary.delivery.loop.last_sha, "new");
  assert.equal(state.summary.delivery.loop.round, 2);
  assert.match(opened[0], /^new:/);
  assert.equal(state.summary.delivery.loop.state, "repairing");
  assert.match(state.mission, /DT=2 \[超限\]/);
  assert.match(state.mission, /报告生成成功、测试执行通过、覆盖率达标是三件事/);
  assert.match(state.mission, /未知含义保留原名与数值/);
  await service.dispatchCiRepair(state, "new", "same failure", 20, state.controlEpoch);
  assert.equal(state.summary.delivery.loop.state, "repairing");
  assert.equal(state.summary.delivery.loop.round, 3);
  assert.match(state.mission, /先检查 git status/);
  projectPushReceipt(state.summary, { sha: "newer", ref: "work", remote: "origin" });
  const before = JSON.stringify(state.summary.delivery);
  await service.dispatchCiRepair(state, "new", "late failure", 20, state.controlEpoch);
  await service.pipelineVerdict(state, "new", "success", "late success", undefined, state.controlEpoch);
  assert.equal(JSON.stringify(state.summary.delivery), before);
});

test("流水线触发和恢复查询只采信指定 SHA，拒绝过期结果及空查询", () => {
  assert.equal(confirmedPipelineRun("new", { status: "failed", runs: [
    { sha: "new", status: "running" }, { sha: "old", status: "failed" },
  ] }).status, "running");
  for (const result of [ { status: "failed", sha: "old" }, { status: "success", sha: "new", is_valid: false }, { status: "running", runs: [] } ] as const) {
    assert.throws(() => confirmedPipelineRun("new", result as any), /有效流水线/);
  }
});

for (const status of ["running", "success", "failed"] as const) test(`宿主接收新 SHA ${status}：Agent 结束本轮后按已发布提交验证`, async () => {
  const service: any = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "pipeline-handoff-")), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const task = service.create("验证新修复", { account: "owner" });
  const state = service.tasks.get(task.id);
  state.mission = undefined;
  state.summary.status = "running";
  state.summary.delivery = { sha: "old", pipeline: "failed", checks: [{ dimension: "COMPILE", status: "failed" }],
    loop: { kind: "ci", round: 1, state: "repairing", last_sha: "old", failure: "旧失败原文" },
    git_push: { sha: "new", ref: "refs/heads/work", remote: "origin" } };
  const routed: unknown[] = [];
  service.ensureMergeWatch = () => {};
  service.pollPipeline = async (_task: unknown, epoch: number) => { routed.push(["poll", epoch]); };
  service.pipelineVerdict = async (_task: unknown, sha: string, status: string, log: string) => { routed.push([sha, status, log]); };
  await service.acceptPipelineRun(state, "new", { status, log: "新运行记录" }, state.controlEpoch);
  assert.equal(state.mission, undefined);
  assert.equal(state.summary.delivery.sha, "new");
  assert.equal(state.summary.delivery.pipeline, status);
  assert.equal(state.summary.delivery.checks, undefined, "不能把旧检查结果挂到新 SHA");
  assert.equal(state.summary.delivery.loop.last_sha, "old");
  assert.equal(state.summary.delivery.loop.failure, "旧失败原文");
  assert.equal(state.summary.delivery.loop.state, "verifying");
  assert.deepEqual(routed, status === "running" ? [["poll", state.controlEpoch]] : [["new", status, "新运行记录"]]);
  assert.equal(JSON.parse(readFileSync(join(task.workspace, "task.json"), "utf8")).mission, undefined);
  assert.equal(historicalPipelineFeedback(state.summary, { source: "pipeline", observed_sha: "old" }), true);
  assert.equal(historicalPipelineFeedback(state.summary, { source: "pipeline", observed_sha: "new" }), false);
  assert.equal(historicalPipelineFeedback(state.summary, { source: "workspace", observed_sha: "old" }), false);
});

test("同 SHA 会话换代后新轮询接棒，旧轮询退出不能清掉新标记", async t => {
  let queries = 0;
  const server = createServer((_req, res) => { queries++; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ runs: [{ sha: "new", status: "running" }] })); });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const service: any = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "pipeline-epoch-")), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: `http://127.0.0.1:${(server.address() as any).port}`, pollIntervalMs: 5 } });
  const task = service.create("验证", { account: "owner" });
  const state = service.tasks.get(task.id);
  state.summary.status = "verifying"; state.summary.delivery = {
    sha: "new", mr_url: "http://platform/mr/1", pipeline: "running",
  };
  const oldPoll = service.pollPipeline(state, state.controlEpoch);
  state.controlEpoch++;
  const newPoll = service.pollPipeline(state, state.controlEpoch);
  await oldPoll;
  assert.equal(state.pipelinePoll.epoch, state.controlEpoch);
  const deadline = Date.now() + 2000;
  while (!queries && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(queries > 0);
  state.summary.status = "completed";
  await newPoll;
  assert.equal(state.pipelinePoll, undefined);
});

for (const update of ["新编号", "同编号终态", "同编号检查", "无编号检查"] as const) {
  for (const oldResponse of [200, 502]) test(`同一提交流水线有${update}，监听器丢弃迟到的 HTTP ${oldResponse} 后复核`, async t => {
    let release!: () => void;
    let begin!: () => void;
    const pending = new Promise<void>(resolve => { begin = resolve; });
    const oldId = update === "无编号检查" ? {} : { pipeline_id: "one" };
    const newId = update === "新编号" ? { pipeline_id: "two" } : oldId;
    const checks = [{ dimension: "UT" as const, status: "success" as const }];
    const updated = [{ dimension: "UT" as const, status: "failed" as const }];
    const initialStatus = update.endsWith("检查") ? "success" : "running";
    const concurrentStatus = update === "新编号" ? "running" : "success";
    let requests = 0;
    const server = createServer((_req, res) => {
      if (++requests === 1) {
        release = () => res.writeHead(oldResponse).end(JSON.stringify({ status: "success", sha: "a", ...oldId, checks }));
        begin();
      } else {
        res.end(JSON.stringify({ status: "success", sha: "a", ...newId, checks: updated }));
      }
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const dataDir = mkdtempSync(join(tmpdir(), "pipeline-watch-late-run-"));
    const service: any = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
      delivery: { platformUrl: `http://127.0.0.1:${address.port}`, pollIntervalMs: 5, pollTimeoutMs: 1500 } });
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await service.shutdown();
      rmSync(dataDir, { recursive: true, force: true });
    });
    const task = service.tasks.get(service.create("同提交新运行").id);
    task.summary.status = "verifying";
    task.summary.delivery = { sha: "a", mr_id: 1, git_push: { sha: "a", ref: "work", remote: "origin" },
      // 已过期的任务恢复时仍能查询一次；旧跑次的 502 不应耗尽新跑次的最后一次查询。
      ...(oldResponse === 502 ? { verify_deadline: new Date(0).toISOString() } : {}),
      pipeline: initialStatus, pipeline_run_id: oldId.pipeline_id, checks };
    const verdicts: unknown[] = [];
    const saved: string[] = [];
    service.pipelineVerdict = async (_task: unknown, _sha: string, _status: string, _log: string, checks: unknown) => { verdicts.push(checks); };
    service.persist = () => { saved.push(task.summary.delivery.pipeline); };
    const watching = service.pollPipeline(task, task.controlEpoch, { immediately: true });
    await pending;
    projectPipelineRun(task, "a", { status: concurrentStatus, ...newId, checks: updated }, true);
    release();
    await watching;
    assert.equal(requests, 2);
    assert.deepEqual(verdicts, [updated], "正式交付只能用重新查到的检查结果裁决");
    assert.deepEqual(saved.filter(status => status !== "running" && status !== "success"), []);
  });
}

test("新验证接棒后，旧流水线批次不再生成回执补交任务；历史原文不改写", async () => {
  const { writeFileSync } = await import("node:fs");
  const service: any = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "pipeline-history-")), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const summary = service.create("处理补充要求");
  const state = service.tasks.get(summary.id);
  state.cwd = summary.workspace;
  service.options.host = { continuousReview: true };
  state.summary.delivery = { sha: "new", pipeline: "running", git_push: { sha: "new", ref: "work", remote: "origin" } };
  const file = join(summary.workspace, ".mae-flow.json");
  const original = JSON.stringify({ delivery_loop: { active_batch_id: "old-batch", batches: [{ batch_id: "old-batch", base_sha: "old", items: [{ id: "pipeline:old:COMPILE", source: "pipeline", source_id: "old:COMPILE", summary: "旧告警" }] }] } });
  writeFileSync(file, original);
  assert.equal(service.activeFeedbackResult(state), undefined);
  assert.equal(service.recordActiveFeedbackResult(state), undefined);
  assert.equal(readFileSync(file, "utf8"), original);
});

for (const status of ["success", "failed"] as const) test(`HEAD 已前进时旧 ${status} 只重验，不派旧代码修复`, async t => {
  const service: any = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "stale-verdict-")), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  t.after(() => service.shutdown());
  const task = service.create("旧结果不重复派修");
  const state = service.tasks.get(task.id);
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "old", pipeline: status, git_push: { sha: "old", ref: "work", remote: "origin" } };
  service.recordPipelineEvidence = async () => ({ verdict: "STALE", reason: "HEAD 已变" });
  service.syncFeedbackStoreFromKernel = () => {};
  const retries: boolean[] = [];
  service.schedulePipelineEvidenceRetry = (_task: unknown, _sha: string, _epoch: number, stale: boolean) => retries.push(stale);
  service.handlePipelineRed = async () => assert.fail("不应派发修复旧 SHA");
  await service.pipelineVerdict(state, "old", status, "旧编译错误", undefined, state.controlEpoch);
  assert.deepEqual(retries, [true]);
  assert.equal(state.summary.status, "verifying");
});

for (const status of ["success", "failed"] as const) test(`登记 ${status} 期间新推送接棒，迟到返回不派发修复或推进新版本`, async t => {
  const service: any = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "late-attestation-")), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  t.after(() => service.shutdown());
  const task = service.create("核销期间新推送");
  const state = service.tasks.get(task.id);
  state.summary.status = "verifying";
  state.summary.delivery = { sha: "old", pipeline: status };
  service.recordPipelineEvidence = async () => {
    await Promise.resolve();
    projectPushReceipt(state.summary, { sha: "new", ref: "work", remote: "origin" });
    return { verdict: status === "success" ? "PASS" : "RED" };
  };
  service.syncFeedbackStoreFromKernel = () => assert.fail("不能核销旧提交");
  service.handlePipelineRed = async () => assert.fail("不能派发修复旧提交");
  await service.pipelineVerdict(state, "old", status, "旧结果", undefined, state.controlEpoch);
  assert.equal(state.summary.delivery.sha, "new");
  assert.equal(state.summary.status, "verifying");
  assert.equal(state.summary.delivery.pipeline, undefined);
});

for (const dirty of [false, true]) test(`交付 SHA 不变且工作区${dirty ? "有" : "无"}改动：按预算续跑而非推断放弃`, async t => {
  const {writeFileSync} = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "ci-unfinished-"));
  const service: any = new TaskService({dataDir:dir,provider:"test",model:"test",modelsJson:{},maxConcurrent:0});
  t.after(() => service.shutdown());
  const summary = service.create("补 UT 未完成");
  const state = service.tasks.get(summary.id);
  state.cwd = summary.workspace;
  if(dirty) writeFileSync(join(state.cwd,"UnfinishedTest.java"), "class UnfinishedTest {}\n");
  state.summary.status = "verifying";
  state.summary.delivery = {sha:"same",loop:{kind:"ci",last_sha:"same",state:"verifying",round:1,max:2}};
  state.lastReply = "现在继续补测试";
  service.mirrorPipelineArtifacts = async () => [];
  service.openFeedbackBatch = () => {};
  await service.dispatchCiRepair(state,"same","UT coverage 68.25% expected 75%",2,state.controlEpoch);
  assert.equal(state.summary.status,"queued");
  assert.equal(state.summary.delivery.loop.state,"repairing");
  assert.match(state.mission,/未推送提交/);
  assert.match(state.mission,/AskUserQuestion/);
  if(dirty) assert.equal(readFileSync(join(state.cwd,"UnfinishedTest.java"),"utf8"),"class UnfinishedTest {}\n");
  await service.dispatchCiRepair(state,"same","UT coverage 68.25% expected 75%",2,state.controlEpoch);
  assert.equal(state.summary.delivery.loop.state,"exhausted", "既有预算仍能终止反复空转");
});


test("同一运行修正逐项质量结果后，原总体 PASS 不能继续用于新结果", async () => {
  const { pipelineObservation } = await import("../src/pipelineHandoff.ts");
  const previous = { pipeline: "success", pipeline_run_id: "one", attested: "PASS@A",
    checks: [{ dimension: "UT", status: "success" }] } as const;
  const current = { ...previous, checks: [...previous.checks] };
  const changed = pipelineObservation(current, { status: "success", pipeline_id: "one",
    checks: [{ dimension: "UT", status: "failed" }] });
  assert.equal({ ...current, ...changed }.attested, undefined);
  const unchanged = pipelineObservation(current, { status: "success", pipeline_id: "one",
    checks: [{ dimension: "UT", status: "success", job: "补全了名称" }] });
  assert.equal({ ...current, ...unchanged }.attested, "PASS@A");
});
