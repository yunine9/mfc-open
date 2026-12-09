import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { TaskService } from "../src/taskService.ts";
import { queueTaskHostOperation, finishTaskHostOperation, TaskHostLedger, createTaskHostTools } from "../src/taskHostTools.ts";
import { parsePipelineStatus, triggerPipeline } from "../src/pipelineClient.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { GateService } from "../src/gateService.ts";
import { PlatformAdapter } from "../src/platformAdapter.ts";

const sha = "b".repeat(40), old = "a".repeat(40);
const mission = "责任人最新要求：虚拟化执行 queryENE.sh，继续修订代码和 UT";
async function until(check: () => boolean) {
  const end = Date.now() + 4000;
  while (!check() && Date.now() < end) await new Promise(r => setTimeout(r, 10));
  assert.ok(check(), "等待实际异步状态落盘");
}
async function fixture(t: any) {
  const root = mkdtempSync(join(tmpdir(), "early-pipeline-"));
  let payload: any = { runs: [] }, error = false, queries = 0, statusQueries = 0, triggers = 0;
  const bodies: any[] = [];
  let delay: Promise<void> | undefined;
  const server = createServer(async (req, res) => {
    let text = ""; for await (const chunk of req) text += chunk;
    if (req.method === "POST") { triggers++; bodies.push(JSON.parse(text)); }
    else {
      queries++;
      if (req.url?.startsWith("/pipeline/status")) statusQueries++;
    }
    const captured = JSON.stringify(payload), failed = error;
    await delay;
    res.statusCode = failed ? 503 : 200;
    res.setHeader("content-type", "application/json"); res.end(failed ? '{"error":"temporary outage"}' : captured);
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const platformUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  const options = { dataDir: root, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl, pollIntervalMs: 5 } };
  const service: any = new TaskService(options);
  const summary = service.create("等效数方案", { account: "owner" });
  const task = service.tasks.get(summary.id);
  task.cwd = join(summary.workspace, "repo"); mkdirSync(task.cwd, { recursive: true });
  execFileSync("git", ["init", "-q", task.cwd]);
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "build" }));
  task.summary.status = "running"; task.summary.waiting = undefined; service.queue = [];
  task.mission = mission;
  task.summary.delivery = { sha, git_push: { sha, remote: "origin", ref: "refs/heads/work" } };
  t.after(async () => { await service.shutdown(); server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); rmSync(root, { recursive: true, force: true }); });
  return { service, task, options, platformUrl, bodies,
    response: (value: any) => { payload = value; }, outage: (value: boolean) => { error = value; },
    delay: (value?: Promise<void>) => { delay = value; }, queries: () => queries,
    statusQueries: () => statusQueries, triggers: () => triggers };
}

test("真实 Pi 在同一回合触发流水线、读文件、用另一入口核对同一提交", async t => {
  const f = await fixture(t), { task, service } = f;
  f.response({ runs: [{ sha, status: "running", pipeline_id: "run-42" }] });
  const model = new ScriptedModelServer([
    { tool: { name: "task_pipeline", input: { action: "trigger" } } },
    { tool: { name: "read", input: { path: "contract.txt" } } },
    { tool: { name: "task_control", input: { action: "trigger_pipeline", reason: "核对相同提交" } } },
    { text: "已核对运行记录和接口" },
  ], "scripted-v1", { linear: true });
  await model.start(); t.after(() => model.stop());
  const agentDir = join(task.summary.workspace, "agent");
  mkdirSync(agentDir, { recursive: true });
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  writeFileSync(join(task.cwd, "contract.txt"), "CONTRACT-VERSION-42");
  const events = new EventLog(join(agentDir, "events.jsonl"));
  const driver = await CloudSession.create({ taskId: task.summary.id, workspace: task.cwd, agentDir,
    provider: "maeflow", model: "scripted-v1", eventLog: events,
    transcript: new TranscriptStore(join(agentDir, "transcript.jsonl"), "main"),
    gate: new GateService({ workspace: task.cwd, cwd: task.cwd }), humanGate: task.humanGate,
    extraTools: createTaskHostTools(service.taskHostRuntime(task)),
  });
  task.driver = driver;
  assert.equal((await driver.start("在同一工作区验证并核对接口")).status, "turn_finished");
  assert.equal(f.triggers(), 1);
  assert.equal(task.driver, driver);
  assert.equal(task.summary.status, "running");
  assert.deepEqual(service.queue, []);
  assert.equal(task.mission, mission);
  assert.equal(task.pendingMainSteers?.length ?? 0, 0);
  assert.equal(new TaskHostLedger(task.summary).pending(), undefined);
  assert.equal(events.replay().filter(e => e.kind === "session_started").length, 1);
  assert.equal(events.replay().filter(e => e.kind === "tool_finished" && !e.payload.is_error).length, 3);
  assert.match(JSON.stringify(model.requests.at(-1)), /run-42/);
  assert.match(JSON.stringify(model.requests.at(-1)), /CONTRACT-VERSION-42/);
});

for (const change of ["重复请求", "更换 MR", "取消工具"] as const) {
  test(`直接触发时${change}，不另起会话或重复触发`, async t => {
    const f = await fixture(t), { task, service } = f;
    task.summary.delivery.mr_id = 1;
    f.response({ runs: [{ sha, status: "running", pipeline_id: "one" }] });
    let respond!: () => void;
    f.delay(new Promise<void>(resolve => { respond = resolve; }));
    const tool = createTaskHostTools(service.taskHostRuntime(task)).find(item => item.name === "task_pipeline")!;
    const call = (id: string, signal?: AbortSignal) => (tool.execute as any)(id, { action: "trigger" }, signal);
    const controller = new AbortController();
    const first = call("one", controller.signal);
    await until(() => f.triggers() === 1);
    const duplicate = call("one");
    if (change === "更换 MR") task.summary.delivery.mr_id = 2;
    if (change === "取消工具") controller.abort();
    respond();
    const results = await Promise.all([first, duplicate]);
    assert.equal(f.triggers(), 1);
    assert.equal(task.summary.status, "running");
    assert.deepEqual(service.queue, []);
    assert.equal(task.mission, mission);
    assert.ok(results.every(result => result.isError === (change !== "重复请求")));
    if (change === "重复请求") assert.deepEqual(JSON.parse(results[0].content[0].text), JSON.parse(results[1].content[0].text));
    else assert.equal(task.summary.delivery.pipeline_run_id, undefined, "过期工具结果不得进入当前现场");
    if (change === "取消工具") {
      const restored = await call("after-cancel");
      assert.equal(restored.isError, false);
      assert.equal(JSON.parse(restored.content[0].text).run.pipeline_id, "one");
      assert.equal(f.triggers(), 1, "无法判断前一次请求是否成功时，先查远端");
    }
  });
}

for (const action of ["status", "trigger"] as const) {
  for (const change of ["同编号终态", "同编号检查更新", "同编号迟到 503", "无编号平台"] as const) {
    test(`工具 ${action} 在途时${change}，保留后到的实际结果`, async t => {
      const f = await fixture(t), { task, service } = f;
      service.options.delivery.pollIntervalMs = 30_000;
      const identity = change === "无编号平台" ? {} : { pipeline_id: "A" };
      const initial = { sha, ...identity, status: change === "同编号检查更新" ? "success" : "running",
        checks: [{ dimension: "UT", status: "success" }] };
      const latest = { sha, ...identity, status: change === "同编号检查更新" ? "success" : "failed",
        checks: [{ dimension: "UT", status: "failed" }] };
      await service.acceptPipelineRun(task, sha, initial, task.controlEpoch, "observe");
      f.response({ runs: [initial] });
      f.outage(change === "同编号迟到 503");
      let release!: () => void;
      f.delay(new Promise(resolve => { release = resolve; }));
      const tool = createTaskHostTools(service.taskHostRuntime(task)).find(item => item.name === "task_pipeline")!;
      const reading = (tool.execute as any)("sync", { action });
      await until(() => (action === "trigger" ? f.triggers() : f.statusQueries()) === 1);
      await service.acceptPipelineRun(task, sha, latest, task.controlEpoch, "observe");
      f.response({ runs: [latest] }); f.outage(false);
      release();
      const result = await reading;
      assert.equal(result.isError, false);
      const body = JSON.parse(result.content[0].text);
      const seen = action === "trigger" ? body.run : body;
      assert.equal(seen.status, latest.status);
      assert.deepEqual(seen.checks, latest.checks);
      assert.deepEqual(task.summary.delivery.checks, latest.checks);
      assert.equal(task.summary.delivery.pipeline, latest.status);
      assert.equal(f.triggers(), action === "trigger" ? 1 : 0);
      assert.equal(f.statusQueries(), Number(action === "status") + Number(change === "无编号平台"));
    });
  }
}

test("服务重启时仅有待送消息的交付仍交回 Agent", async t => {
  const f = await fixture(t), { service, task } = f;
  task.mission = undefined;
  task.pendingMainSteers = ["请核对兼容分支", "已同步至 origin/work"];
  task.summary.delivery.loop = { kind: "conflict", state: "repairing", round: 1, last_sha: sha };
  task.summary.status = "queued";
  task.summary.delivery.mr_id = 7;
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  service.persist(task, true);
  await service.shutdown();
  const restored: any = new TaskService(f.options);
  t.after(() => restored.shutdown());
  restored.recover();
  const live = restored.tasks.get(task.summary.id);
  assert.equal(live.summary.status, "queued");
  assert.deepEqual(restored.queue, [task.summary.id]);
  assert.deepEqual(live.pendingMainSteers, ["请核对兼容分支", "已同步至 origin/work"]);
  assert.equal(live.mission, undefined);
  assert.equal(live.summary.delivery.loop.state, "repairing");
  assert.equal(f.triggers(), 0);
});

test("显式空查询不接受顶层 running；旧单 run 响应仍兼容", () => {
  assert.deepEqual(parsePipelineStatus({ status: "running", runs: [] }), { status: "not_found", runs: [] });
  assert.equal(parsePipelineStatus({ status: "running" }).runs.length, 1);
});

test("CodeHub 自动触发配置按真实状态查询，空结果不伪造运行、不执行触发命令", async t => {
  const dir = mkdtempSync(join(tmpdir(), "observe-only-adapter-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = JSON.parse(readFileSync("deploy/adapter-config/adapter.codehub.json", "utf8"));
  delete config.token_file; delete config.token;
  const path = join(dir, "adapter.json"); writeFileSync(path, JSON.stringify(config));
  const adapter: any = new PlatformAdapter(path, () => {});
  let calls = 0;
  adapter.run = async (spec: any, values: any) => {
    assert.notEqual(spec, adapter.config.pipeline_trigger);
    assert.equal(values.sha, sha); assert.equal(values.mr, "3384"); calls++;
    return '[]';
  };
  const result = await adapter.handle("POST", "/pipeline/trigger", new URLSearchParams(), { sha, repo: "repo", mr: "3384" }, {});
  assert.equal(result.status, 201); assert.deepEqual(result.payload, { runs: [], observe_only: true }); assert.equal(calls, 1);
});

for (const ciLoop of [false, true]) test(`提前验证续接原目标和未送达插话，不受历史 CI 环影响（${ciLoop}）`, async t => {
  const f = await fixture(t), { task, service } = f;
  if (ciLoop) task.summary.delivery.loop = { kind: "ci", state: "repairing", last_sha: old, round: 1, failure: "旧告警" };
  task.driver = { isIdle: true, dispose() {}, takeUndeliveredSteers: () => ["不能直接返回 false"] };
  const host = service.taskHostRuntime(task);
  await queueTaskHostOperation(host, "early-check", { action: "trigger_pipeline", reason: "提前验证，然后继续编码" });
  await finishTaskHostOperation(host);
  assert.equal(task.summary.status, "queued"); assert.ok(service.queue.includes(task.summary.id));
  assert.equal(task.mission, mission); assert.equal(task.pendingMainSteers.length, 2);
  assert.equal(task.pendingMainSteers[0], "不能直接返回 false");
  assert.match(task.pendingMainSteers[1], /尚未发现有效流水线/);
  assert.equal(task.summary.delivery.pipeline, "not_found"); assert.equal(task.summary.delivery.git_push.sha, sha);
  assert.equal(JSON.parse(readFileSync(join(task.cwd, ".mae-flow.json"), "utf8")).current, "build");
  assert.equal(task.summary.delivery.mr_url, undefined);
  assert.equal(new TaskHostLedger(task.summary).read().operations.at(-1)?.state, "succeeded");
  const before = f.queries(); await until(() => f.queries() > before);
  assert.equal(f.triggers(), 1);
  assert.equal(await finishTaskHostOperation(service.taskHostRuntime(task)), false, "下一回合不反复交接已完成操作");
});

for (const path of ["Agent 工具", "宿主恢复"] as const) test(`${path} 及后续监听遇到 503 时保留原红灯、运行和人工补证，恢复后才更新`, async t => {
  const f = await fixture(t), { task, service } = f;
  service.options.delivery.pollIntervalMs = 65;
  const known = { pipeline: "failed(测试错误待补充)", pipeline_run_id: "old-run", attested: `RED@${sha}`,
    checks: [{ dimension: "UT", status: "failed" }], evidence_gap: { sha, state: "partial",
      available_dimensions: [], missing_dimensions: ["UT"], reasons: [], attempts: 1, human_evidence: "人工补充原文" } };
  Object.assign(task.summary.delivery, structuredClone(known));
  f.outage(true);
  const host = service.taskHostRuntime(task);
  if (path === "Agent 工具") {
    const tool = createTaskHostTools(host).find(item => item.name === "task_pipeline")!;
    const result = await (tool.execute as any)("network", { action: "trigger" });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /503/);
    assert.equal(task.summary.status, "running");
  } else {
    await queueTaskHostOperation(host, "network", { action: "trigger_pipeline", reason: "继续核对本次运行" });
    await finishTaskHostOperation(host);
    assert.equal(task.summary.status, "queued");
  }
  // 同时验证首次工具返回以及后续后台查询失败都保留了原证据。
  await until(() => f.statusQueries() >= 2);
  for (const [key, value] of Object.entries(known)) assert.deepEqual(task.summary.delivery[key], value, key);
  f.response({ runs: [{ sha, status: "success", pipeline_id: "next-run" }] });
  f.outage(false);
  await until(() => task.summary.delivery.pipeline_run_id === "next-run");
  assert.equal(task.summary.delivery.pipeline, "success");
  assert.equal(task.summary.delivery.evidence_gap, undefined);
  assert.equal(task.mission, mission);
  assert.equal(f.triggers(), 1);
});

test("提前查询失败继续原目标并重试观察，不重复触发；出现真实运行后更新状态", async t => {
  const f = await fixture(t), { task, service } = f;
  f.outage(true);
  const host = service.taskHostRuntime(task);
  await queueTaskHostOperation(host, "early-check", { action: "trigger_pipeline", reason: "提前检查" });
  await finishTaskHostOperation(host);
  assert.equal(task.summary.status, "queued"); assert.match(task.mission, /queryENE.sh/);
  assert.equal(task.mission, mission);
  assert.match(task.pendingMainSteers.at(-1), /执行 done/);
  assert.equal(task.summary.delivery.pipeline, "查询失败，正在重试");
  f.outage(false); f.response({ runs: [{ sha, status: "running" }] });
  await until(() => task.summary.delivery.pipeline === "running");
  assert.equal(f.triggers(), 1);
});

for (const status of ["not_found", "running", "success", "failed"]) test(`build 提前验证 ${status} 后继续步骤，工具查询也说明 done 不等待流水线`, async t => {
  const f = await fixture(t), { task, service } = f;
  f.response({ runs: status === "not_found" ? [] : [{ sha, status }] });
  const host = service.taskHostRuntime(task);
  const tool = createTaskHostTools(host).find(tool => tool.name === "task_pipeline")!;
  const result = await (tool.execute as any)("query-before-done", { action: "status" });
  const reply = JSON.parse(result.content[0].text);
  assert.equal(reply.status, status);
  assert.match(reply.message, /流水线通过不是 build done 的前提/);
  assert.equal(task.summary.status, "running", "只读查询不结束工作或推进内核");
  await queueTaskHostOperation(host, "early-check", { action: "trigger_pipeline", reason: "提前验证" });
  await finishTaskHostOperation(host);
  assert.equal(task.summary.status, "queued");
  assert.match(task.mission, /queryENE.sh/);
  assert.equal(task.mission, mission);
  assert.match(task.pendingMainSteers.at(-1), /执行 done/);
  assert.doesNotMatch(task.mission, /等待本次验证结果/);
  assert.equal(task.summary.delivery.pipeline, status);
  assert.equal(task.summary.delivery.mr_url, undefined);
  assert.equal(JSON.parse(readFileSync(join(task.cwd, ".mae-flow.json"), "utf8")).current, "build");
  assert.equal(f.triggers(), 1);
});

test("提前监听跨会话换代持续，红绿灯不打断编码；切换 SHA 后拒收迟到结果", async t => {
  const f = await fixture(t), { task, service } = f;
  const verdicts: unknown[] = []; service.pipelineVerdict = async (...args: any[]) => verdicts.push(args);
  await service.acceptPipelineRun(task, sha, undefined, task.controlEpoch, "tool");
  task.controlEpoch++; task.summary.status = "running";
  f.response({ runs: [{ sha, status: "failed", log: "当前提交失败" }] });
  await until(() => task.summary.delivery.pipeline === "failed");
  assert.equal(task.summary.status, "running"); assert.equal(task.mission, mission); assert.deepEqual(verdicts, []);
  f.response({ runs: [{ sha, status: "success" }] });
  await until(() => task.summary.delivery.pipeline === "success");
  let resolve!: () => void; f.delay(new Promise<void>(r => { resolve = r; }));
  f.response({ runs: [{ sha, status: "failed" }] });
  const before = f.queries(); await until(() => f.queries() > before);
  const newer = "c".repeat(40); task.summary.delivery = { sha: newer, git_push: { sha: newer, remote: "origin", ref: "refs/heads/work" } };
  resolve(); f.delay(); await new Promise(r => setTimeout(r, 30));
  assert.equal(task.summary.delivery.pipeline, undefined); assert.deepEqual(verdicts, []);
});

test("正式验证复用同一提交观察结果，只有交付接管后才裁决", async t => {
  const f = await fixture(t), { task, service } = f;
  const verdicts: any[] = []; service.pipelineVerdict = async (_task: any, sha: string, status: string) => verdicts.push({ sha, status });
  await service.acceptPipelineRun(task, sha, undefined, task.controlEpoch, "tool");
  task.mission = undefined; task.summary.status = "verifying"; task.summary.delivery.mr_url = "http://platform/mr/1";
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  f.response({ runs: [{ sha, status: "success" }] });
  await until(() => task.summary.delivery.pipeline === "success");
  assert.deepEqual(verdicts, [], "内核阶段变化本身不授权旁路跳过正式交付");
  void service.pollPipeline(task, task.controlEpoch); // 正式交付入口核对后接管同一监听槽。
  await until(() => verdicts.length === 1);
  assert.deepEqual(verdicts, [{ sha, status: "success" }]); assert.equal(f.triggers(), 0);
});

test("交付等待点推送后无 MR，宿主接续创建而不轮询裸分支", async t => {
  const f = await fixture(t), { task, service } = f;
  task.mission = undefined;
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  let deliveries = 0;
  service.tryDeliver = async () => { deliveries++; };
  assert.equal(service.taskHostRuntime(task).watchPush(), true);
  await until(() => deliveries === 1);
  assert.equal(task.summary.status, "verifying");
  assert.equal(f.queries(), 0);
  assert.equal(f.triggers(), 0);
  await service.pollPipeline(task, task.controlEpoch);
  assert.equal(deliveries, 2, "旧的正式轮询入口也应转到同一交付入口");
  assert.equal(f.queries(), 0);
});

test("没有 MR 的提前验证不能接管正式交付", async t => {
  const f = await fixture(t), { task, service } = f;
  task.mission = undefined;
  task.summary.status = "running";
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  assert.equal(service.pipelineCanTakeOver(task), false);
  const handedOff = await service.acceptPipelineRun(task, sha,
    { sha, status: "running" }, task.controlEpoch, "tool");
  assert.equal(handedOff, false);
  assert.equal(task.summary.status, "running");
  assert.equal(task.summary.delivery.pipeline_background, true);
  assert.equal(f.statusQueries(), 0);
});

test("仅保存 MR 编号的旧任务也能正式验证", async t => {
  const f = await fixture(t), { task, service } = f;
  task.mission = undefined;
  task.summary.delivery.mr_id = 3384;
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  assert.equal(service.pipelineCanTakeOver(task), true);
  task.summary.delivery.loop = { kind: "ci", state: "repairing", last_sha: old, round: 1 };
  task.mission = `当前目标是处理本轮流水线失败(1)。分支上提交 ${old} 的权威流水线结果是 failed。[本轮流水线修复目标结束]`;
  assert.equal(service.pipelineCanTakeOver(task), false, "旧修复提示不能代替 Agent 结束本轮");
});

for (const observed of [undefined, "not_found", "查询失败，正在重试", "success"] as const) {
  test(`交付等待点重启，${observed ?? "尚无 MR"} 的已推送任务接回正式交付`, async t => {
    const f = await fixture(t), { task, service } = f;
    task.mission = undefined;
    task.summary.status = "verifying";
    if (observed) Object.assign(task.summary.delivery, { mr_id: 1, pipeline_background: true });
    task.summary.delivery.pipeline = observed ?? "not_found";
    writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
    service.persist(task);
    await service.shutdown();
    const restored: any = new TaskService(f.options);
    t.after(() => restored.shutdown());
    let deliveries = 0;
    restored.tryDeliver = async () => { deliveries++; };
    restored.recover();
    await until(() => deliveries === 1);
    assert.equal(f.queries(), 0);
    assert.equal(restored.tasks.get(task.summary.id).summary.delivery.git_push.sha, sha);
  });
}

test("旧任务还没推送却留下 not_found，恢复时仍先走交付入口", async t => {
  const f = await fixture(t), { task, service } = f;
  task.mission = undefined;
  task.summary.status = "verifying";
  task.summary.delivery.pipeline = "not_found";
  task.summary.delivery.git_push = undefined;
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  service.persist(task);
  await service.shutdown();
  const restored: any = new TaskService(f.options);
  t.after(() => restored.shutdown());
  let deliveries = 0;
  restored.tryDeliver = async () => { deliveries++; };
  restored.recover();
  await until(() => deliveries === 1);
  assert.equal(f.queries(), 0);
  assert.equal(f.triggers(), 0);
});

for (const outage of [false, true]) test(`MR 已建但流水线始终不可得，按现有期限停下（查询故障：${outage}）`, async t => {
  const f = await fixture(t), { task, service } = f;
  task.mission = undefined;
  task.summary.status = "verifying";
  task.summary.delivery.mr_url = "http://platform/mr/1";
  task.summary.delivery.verify_deadline = new Date(Date.now() - 1000).toISOString();
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  f.outage(outage);
  await service.pollPipeline(task, task.controlEpoch);
  assert.match(task.summary.delivery.stalled, outage ? /持续查询失败/ : /收据缺失.*仍未找到.*有效流水线/);
  assert.equal(task.summary.delivery.stall_class, "infrastructure");
  assert.equal(f.queries(), 1);
  assert.equal(f.triggers(), 0);
  service.persist(task);
  await service.shutdown();
  const restored: any = new TaskService(f.options);
  t.after(() => restored.shutdown());
  restored.recover();
  await new Promise(r => setTimeout(r, 30));
  assert.equal(f.statusQueries(), 1, "已停摆不能因服务重启再次开始无限轮询");
});

test("首次查不到流水线时落盘等待期限，真实运行出现后继续沿用同一期限", async t => {
  const f = await fixture(t), { task, service } = f;
  task.mission = undefined;
  task.summary.status = "verifying";
  task.summary.delivery.mr_url = "http://platform/mr/1";
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  const polling = service.pollPipeline(task, task.controlEpoch);
  await until(() => Boolean(task.summary.delivery.verify_deadline));
  const saved = JSON.parse(readFileSync(join(task.summary.workspace, "task.json"), "utf8"));
  assert.equal(saved.summary.delivery.verify_deadline, task.summary.delivery.verify_deadline);
  f.response({ runs: [{ sha, status: "running" }] });
  await until(() => task.summary.delivery.pipeline === "running");
  assert.equal(task.summary.delivery.verify_deadline, saved.summary.delivery.verify_deadline);
  task.summary.status = "completed";
  await polling;
  assert.equal(task.summary.delivery.stalled, undefined);
});

test("新提交的流水线持续运行时到期受阻，保留当前阶段及推送版本", async t => {
  const f = await fixture(t), { task, service } = f;
  task.mission = undefined;
  task.summary.status = "verifying";
  Object.assign(task.summary.delivery, { mr_id: 1, pipeline: "running",
    verify_deadline: new Date(Date.now() + 150).toISOString() });
  f.response({ runs: [{ sha, status: "running", checks: [
    { dimension: "UT", stage: "单元测试", status: "running" },
  ] }] });
  await service.pollPipeline(task, task.controlEpoch, { immediately: true });
  assert.equal(task.summary.status, "verifying");
  assert.equal(task.summary.delivery.git_push.sha, sha);
  assert.match(task.summary.delivery.stalled, /流水线运行中.*单元测试.*等待超时/);
  assert.equal(f.triggers(), 0);
});

for (const state of ["verifying", "paused", "waiting_for_human"] as const) test(`重启恢复提前验证现场：${state} 保留收据和目标`, async t => {
  const f = await fixture(t), { task, service } = f;
  task.summary.status = state; task.summary.delivery.pipeline = "running";
  task.pendingMainSteers = ["最新补充"];
  service.persist(task); await service.shutdown();
  const recovered: any = new TaskService(f.options); t.after(() => recovered.shutdown());
  recovered.recover();
  const live = recovered.tasks.get(task.summary.id);
  assert.equal(live.summary.status, state === "verifying" ? "queued" : state);
  assert.equal(recovered.queue.filter((id: string) => id === task.summary.id).length, state === "verifying" ? 1 : 0);
  assert.match(live.mission, /queryENE.sh/); assert.deepEqual(live.pendingMainSteers, ["最新补充"]);
  assert.equal(live.summary.delivery.git_push.sha, sha);
  await until(() => live.summary.delivery.pipeline === "not_found"); assert.equal(f.triggers(), 0);
});

test("触发请求带 MR，自动触发查询可以按 MR 找到真实运行", async t => {
  const f = await fixture(t); await triggerPipeline({ platformUrl: f.platformUrl, sha, mr: "3384" });
  assert.equal(f.bodies[0].mr, "3384");
});

test("Agent 完成 CI 修复后，重启只续观察，不再唤醒编码", async t => {
  const f = await fixture(t), { task, service } = f;
  task.summary.delivery.mr_url = "http://platform/mr/1";
  task.mission = undefined;
  task.summary.delivery.loop = { kind: "ci", state: "repairing", last_sha: old, round: 1 };
  await service.acceptPipelineRun(task, sha, { sha, status: "running" }, task.controlEpoch);
  assert.equal(task.mission, undefined); assert.equal(task.summary.delivery.pipeline_background, false);
  service.persist(task); await service.shutdown();
  const recovered: any = new TaskService(f.options); t.after(() => recovered.shutdown());
  recovered.recover();
  const live = recovered.tasks.get(task.summary.id);
  assert.equal(live.summary.status, "verifying"); assert.deepEqual(recovered.queue, []);
  await until(() => live.summary.delivery.pipeline === "not_found"); assert.equal(f.triggers(), 0);
});

test("提前验证返回途中有新插话，不能按旧 CI 判断丢掉续接", async t => {
  const f = await fixture(t), { task, service } = f;
  task.mission = "当前目标是处理本轮流水线失败(1)。分支上提交 " + old + " 的权威流水线结果是 failed。[本轮流水线修复目标结束]";
  task.summary.delivery.loop = { kind: "ci", state: "repairing", last_sha: old, round: 1 };
  let resolve!: () => void; f.delay(new Promise<void>(r => { resolve = r; }));
  const host = service.taskHostRuntime(task);
  await queueTaskHostOperation(host, "early-check", { action: "trigger_pipeline", reason: "验证修复" });
  const finishing = finishTaskHostOperation(host);
  await until(() => f.triggers() === 1);
  task.pendingMainSteers = [mission];
  resolve(); f.delay(); await finishing;
  assert.equal(task.summary.status, "queued"); assert.equal(task.pendingMainSteers.length, 2); assert.equal(task.pendingMainSteers[0], mission);
  assert.match(task.pendingMainSteers[1], /已查询提交/);
  assert.match(task.mission, /当前目标是处理本轮流水线失败/);
  assert.equal(task.summary.delivery.loop.state, "repairing");
  assert.equal(task.summary.delivery.pipeline_background, true);
});

for (const change of ["同一轮更换 MR", "开启新一轮交付"] as const) {
  test(`工具在途时${change}，只把版本变化交回仍在工作的原会话`, async t => {
    const f = await fixture(t), { task, service } = f;
    task.summary.delivery.mr_id = 1;
    let respond!: () => void;
    f.delay(new Promise<void>(resolve => { respond = resolve; }));
    const host = service.taskHostRuntime(task);
    await queueTaskHostOperation(host, "early-check", { action: "trigger_pipeline", reason: "查看当前提交" });
    const checking = finishTaskHostOperation(host);
    await until(() => f.triggers() === 1);
    task.summary.delivery.mr_id = 2;
    if (change === "开启新一轮交付") task.summary.delivery_generation = "next";
    respond(); await checking;
    assert.equal(new TaskHostLedger(task.summary).read().operations.at(-1)?.state, "failed");
    assert.equal(f.triggers(), 1);
    assert.equal(task.summary.delivery.pipeline, undefined);
    assert.deepEqual(service.queue, change === "同一轮更换 MR" ? [task.summary.id] : []);
    assert.equal(task.mission, mission);
    if (change === "同一轮更换 MR") assert.match(task.pendingMainSteers.at(-1), /MR 已变化/);
  });
}

test("同 SHA 重跑时不回退旧绿灯，畸形 runs 不能被顶层 success 背书", async () => {
  const { observedPipelineRun } = await import("../src/pipelineHandoff.ts");
  assert.equal(observedPipelineRun(sha, { status: "running", runs: [
    { sha, status: "success" }, { status: "running" },
  ] })?.status, "running");
  assert.equal(observedPipelineRun(sha, { status: "success", runs: [
    { sha, status: "success" }, { sha, status: "success", is_valid: false },
  ] }), undefined);
  assert.throws(() => parsePipelineStatus({ status: "success", runs: {} }), /必须是数组/);
});

test("升级前已完成的推送不能替 Agent 结束修复；查询故障后仍可观察同一提交", async t => {
  const f = await fixture(t), { task, service } = f;
  f.outage(true);
  task.summary.delivery.mr_url = "http://platform/mr/1";
  task.summary.delivery.loop = { kind: "ci", state: "repairing", last_sha: old, round: 1 };
  task.mission = "当前目标是处理本轮流水线失败(1)。分支上提交 " + old + " 的权威流水线结果是 failed。[本轮流水线修复目标结束]";
  new TaskHostLedger(task.summary).update({ id: "pushed", input: { action: "push", reason: "发布修复" },
    state: "succeeded", sha, push_receipt: task.summary.delivery.git_push, at: new Date().toISOString() });
  const host = service.taskHostRuntime(task);
  assert.equal(await finishTaskHostOperation(host), false, "已经完成的工具操作不能重新执行");
  host.watchPush();
  await until(() => f.statusQueries() > 0);
  assert.equal(task.summary.status, "running"); assert.equal(task.summary.delivery.loop.state, "repairing");
  assert.match(task.mission, /本轮流水线修复目标结束/);
  assert.equal(new TaskHostLedger(task.summary).read().operations.at(-1)?.state, "succeeded");
  f.outage(false); f.response({ runs: [{ sha, status: "running" }] });
  await until(() => task.summary.delivery.pipeline === "running"); assert.equal(f.triggers(), 0);
});

test("重放已完成工具时返回当前运行，保留原操作历史", async t => {
  const f = await fixture(t), { task, service } = f;
  task.summary.delivery.mr_id = 7;
  const tool = createTaskHostTools(service.taskHostRuntime(task)).find(item => item.name === "task_pipeline")!;
  const call = () => (tool.execute as any)("original", { action: "trigger" });
  f.response({ runs: [{ sha, status: "success", pipeline_id: "first" }] });
  assert.equal(JSON.parse((await call()).content[0].text).run.pipeline_id, "first");
  Object.assign(task.summary.delivery, { pipeline: "failed", pipeline_run_id: "next" });
  // 平台副本还未刷新。当前版本的另一次运行已经明确失败。
  const replayed = await call();
  assert.equal(replayed.isError, false);
  assert.deepEqual(JSON.parse(replayed.content[0].text).run, { sha, status: "failed", pipeline_id: "next" });
  assert.equal(new TaskHostLedger(task.summary).read().operations[0].pipeline_receipt?.pipeline_id, "first");
  assert.equal(f.triggers(), 1);
});

test("新服务已恢复同一请求，旧服务迟到的响应不能改写完成记录", async t => {
  const f = await fixture(t), { task, service } = f;
  task.summary.delivery.mr_id = 7;
  f.response({ runs: [{ sha, status: "running", pipeline_id: "current" }] });
  let release!: () => void;
  f.delay(new Promise<void>(resolve => { release = resolve; }));
  const tool = createTaskHostTools(service.taskHostRuntime(task)).find(item => item.name === "task_pipeline")!;
  const original = (tool.execute as any)("interrupted", { action: "trigger" });
  await until(() => f.triggers() === 1);
  await service.shutdown();
  f.delay();
  const restored: any = new TaskService(f.options);
  t.after(() => restored.shutdown());
  restored.recover();
  const live = restored.tasks.get(task.summary.id);
  const ledger = new TaskHostLedger(live.summary);
  await finishTaskHostOperation(restored.taskHostRuntime(live));
  const recovered = ledger.read().operations.find(op => op.id === "interrupted");
  release();
  assert.equal((await original).isError, true);
  assert.equal(recovered?.state, "succeeded", recovered?.result);
  assert.deepEqual(ledger.read().operations.find(op => op.id === "interrupted"), recovered);
  assert.equal(f.triggers(), 1);
});
