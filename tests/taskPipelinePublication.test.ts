import { deliveryMrIid } from "../src/mrImportTypes.ts";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test, type TestContext } from "node:test";
import { requestPublishedPipeline, StaleTaskPublicationError } from "../src/taskPipelinePublication.ts";
import { finishTaskHostOperation, recoverHostPushProjection, TaskHostLedger, type TaskHostRuntime } from "../src/taskHostTools.ts";
import { TaskService } from "../src/taskService.ts";
import { verificationIsObservationOnly, verificationOwner } from "../src/taskVerificationControl.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { FakeGitPlatform } from "../src/gitPlatform.ts";
import { PlatformAdapter } from "../src/platformAdapter.ts";
import { PlatformQueryCache } from "../src/platformQueryCache.ts";
import { buildService, deliveryModel, makeSourceRepo, runTask, walkScript, until } from "./delivery.helpers.ts";
import type { TaskSummary } from "../src/taskSummary.ts";
import { publicationScope } from "../src/taskPublicationScope.ts";

const sha = "a".repeat(40);
test("插话只待对账时，当前提交的流水线仍可登记结果", async t => {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-verification-intervention-"));
  const service = new TaskService({ dataDir, modelsJson: {}, provider: "test", model: "test", maxConcurrent: 0 });
  t.after(async () => { await service.shutdown(); rmSync(dataDir, { recursive: true, force: true }); });
  const summary = service.create("验证当前代码", { account: "owner" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.status = "verifying";
  task.summary.delivery = { sha, mr_id: 1 };
  const item = { id: "owner-supplement", text: "继续验证", display: "继续验证", actor: "owner",
    created_at: "2026-12-09T00:00:00.000Z", annotation_ids: [], annotation_versions: [] };
  task.queuedInterventions = [{ ...item, icode_attempt: { session_id: "main-session", token: item.id } }];
  assert.equal(verificationIsObservationOnly(task), false);
  assert.equal(verificationOwner(task, sha)(), true);
  task.queuedInterventions = [item];
  assert.equal(verificationOwner(task, sha)(), false);
});

async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "mfc-publication-"));
  const saved = join(dir, "task.json");
  let summary = { id: "task-1", workspace: dir, repo_url: "repo",
    delivery: { sha, git_push: { sha, ref: "refs/heads/work", remote: "origin" }, mr_id: 1 } } as TaskSummary;
  const http = { posts: 0, gets: 0, dropReply: false, dropRead: false, storageError: false, runId: "",
    observeOnly: false, runSha: sha, runStatus: "success" as "success" | "failed" | "running",
    entered: undefined as (() => void) | undefined, wait: undefined as Promise<void> | undefined };
  const server = createServer(async (req, res) => {
    http.entered?.();
    await http.wait;
    if (req.method === "POST") {
      http.posts++;
      if (http.dropReply) { res.destroy(); return; }
    } else {
      http.gets++;
      if (http.dropRead) { res.destroy(); return; }
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ...(http.observeOnly ? { observe_only: true } : {}),
      runs: http.runId ? [{ status: http.runStatus, sha: http.runSha, pipeline_id: http.runId }] : [] }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    http, platformUrl: `http://127.0.0.1:${addr.port}`, get summary() { return summary; },
    restart: () => { summary = JSON.parse(readFileSync(saved, "utf8")); },
    run: (mode: Parameters<typeof requestPublishedPipeline>[0]["mode"], beforeTrigger?: () => void) => requestPublishedPipeline({
      summary, mode, beforeTrigger, call: { platformUrl: `http://127.0.0.1:${addr.port}`, repo: "repo", sha,
        mr: deliveryMrIid(summary.delivery) },
      assertActive() {}, persist() {
        if (http.storageError) throw new Error("disk full");
        writeFileSync(saved, JSON.stringify(summary));
      },
    }),
  };
}

test("#692 只观察模式人工重跑复用同一提交的唯一运行，重启兼容已记录的旧编号", async t => {
  const f = await fixture(t);
  f.http.observeOnly = true;
  f.http.runId = "automatic";
  f.summary.delivery!.pipeline = "人工重跑,待重新验证";
  f.summary.delivery!.pipeline_run_id = "automatic";
  f.http.dropReply = true;
  await assert.rejects(f.run("rerun"));
  f.restart();
  assert.equal(f.summary.delivery!.pipeline_trigger?.previous_run_id, "automatic");
  f.http.runSha = "b".repeat(40);
  assert.equal(await f.run("observe"), undefined, "仅观察也要严格按已推送 SHA 匹配");
  assert.equal(f.summary.delivery!.pipeline_trigger?.previous_run_id, undefined, "空查询也确认了适配层只观察");
  f.restart();
  assert.equal(f.summary.delivery!.pipeline_trigger?.observe_only, true);
  assert.equal(f.summary.delivery!.pipeline_trigger?.previous_run_id, undefined, "清除旧编号必须持久化");
  f.http.observeOnly = false; // Older status adapters may omit the mode.
  f.http.runSha = sha;
  for (const status of ["success", "failed", "running"] as const) {
    f.http.runStatus = status;
    const run = await f.run("observe");
    assert.equal(run?.status, status, "只查询已有运行时同 SHA 的结果都可以使用");
    assert.equal(run?.pipeline_id, "automatic");
    assert.equal(f.summary.delivery!.pipeline_trigger?.previous_run_id, undefined);
  }
  assert.equal(f.http.posts, 1, "中断恢复只查询，不重放触发请求");
  f.summary.delivery!.pipeline = "人工重跑,待重新验证";
  f.summary.delivery!.pipeline_run_id = "automatic";
  f.http.dropReply = false;
  assert.equal((await f.run("rerun"))?.pipeline_id, "automatic");
  f.restart();
  assert.equal(f.summary.delivery!.pipeline_trigger?.previous_run_id, undefined);
});

test("#692 真实 Git 和内核：自动流水线绿灯后停机，人工重跑和旧任务重启复用同一运行", async t => {
  const root = mkdtempSync(join(tmpdir(), "mfc-observe-only-692-"));
  const source = makeSourceRepo(), platform = new FakeGitPlatform();
  platform.initBare(source, join(root, "git"));
  const data = join(root, "tasks");
  const model = deliveryModel(walkScript(true, platform.barePath), data);
  await platform.start();
  await model.start();
  let service: TaskService | undefined;
  let posts = 0, gets = 0;
  const config = join(root, "adapter.json"), cli = join(root, "pipeline.mjs");
  writeFileSync(cli, [
    "const url = new URL('/pipeline/status', process.argv[2]);",
    "url.searchParams.set('sha', process.argv[3]);",
    "url.searchParams.set('repo', process.argv[4]);",
    "const body = await (await fetch(url)).json();",
    "console.log(JSON.stringify({ runs: body.runs.map(run => ({ ...run, pipeline_id: String(run.id) })) }));",
  ].join("\n"));
  writeFileSync(config, JSON.stringify({ token: "fixture", mr_create: { command: [process.execPath, "-v"] },
    pipeline_trigger: { observe_only: true },
    pipeline_status: { contract: true, command: [process.execPath, cli, platform.baseUrl, "{sha}", "{repo}"] } }));
  const adapter = new PlatformAdapter(config, () => {});
  // 这个用例核对交付恢复。缩短查询缓存，让模拟流水线结束早于 10 秒验证预算。
  Object.assign(adapter, { queries: new PlatformQueryCache(0) });
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url!, platform.baseUrl);
      let body = "";
      for await (const chunk of req) body += chunk;
      if (url.pathname === "/pipeline/trigger" || url.pathname === "/pipeline/status") {
        if (req.method === "POST") posts++; else gets++;
        const result = await adapter.handle(req.method!, url.pathname, url.searchParams, body ? JSON.parse(body) : {}, req.headers);
        res.writeHead(result.status, { "content-type": "application/json" }).end(JSON.stringify(result.payload));
        return;
      }
      const remote = await fetch(url, { method: req.method,
        ...(body ? { body, headers: { "content-type": "application/json" } } : {}) });
      if (req.method === "POST" && url.pathname === "/mr" && remote.ok && !platform.pipelines.length) {
        const mr = platform.mergeRequests[0];
        assert.equal(platform.branchSha(mr.source_branch), mr.sha);
        platform.pipelines.push({ id: 692, sha: mr.sha, repo: mr.repo, status: "running" });
      }
      res.writeHead(remote.status, { "content-type": "application/json" }).end(await remote.text());
    } catch (error) {
      res.writeHead(500).end(String(error));
    }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await service?.shutdown();
    await model.stop();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await platform.stop();
    rmSync(root, { recursive: true, force: true });
    rmSync(source, { recursive: true, force: true });
  });
  service = buildService(platform, data, model.modelsJson(), { pollIntervalMs: 60, pollTimeoutMs: 10_000 });
  const api = service as any, address = server.address();
  assert.ok(address && typeof address !== "string");
  api.options.delivery.platformUrl = `http://127.0.0.1:${address.port}`;
  const task = service.create("观察自动流水线 REQ9", { ticket: "REQ9" });
  await until(() => service?.get(task.id)?.delivery?.pipeline_run_id === "692", "自动流水线开始");
  const commit = platform.pipelines[0].sha;
  platform.finishPipeline(commit, "success");
  await until(() => service?.get(task.id)?.status === "await_merge", "自动运行首次核销");
  const internal = api.tasks.get(task.id);
  await internal.deliveryActive;
  const initialPostCount = posts;
  const mainSessions = () => new EventLog(api.eventLogPath(task.id)).replay()
    .filter(event => event.kind === "session_started" && event.sessionId === "main").length;
  const initialMainSessions = mainSessions();
  assert.ok(initialMainSessions > 0, "已通过正常 Agent 交付入口推送");
  internal.summary.status = "verifying";
  internal.summary.delivery.stalled = "模拟代码和流水线正常，但交付受其他事项阻断";
  service.retry(task.id);
  await until(() => service?.get(task.id)?.status === "await_merge", "人工重跑后复用绿灯", 8_000);
  assert.equal(posts, initialPostCount + 1, "仅调用一次适配层，适配层只读已有运行");
  assert.equal(internal.summary.delivery.pipeline_trigger?.previous_run_id, undefined);
  assert.equal(internal.summary.delivery.pipeline_run_id, "692");
  assert.match(internal.summary.delivery.attested, /^PASS@/);

  await internal.deliveryActive;
  internal.summary.status = "verifying";
  internal.summary.delivery.pipeline = "not_found";
  internal.summary.delivery.attested = undefined;
  internal.summary.delivery.pipeline_run_id = undefined;
  internal.summary.delivery.pipeline_trigger = { ...publicationScope(internal.summary), previous_run_id: "692" };
  api.persist(internal, true);
  await service.shutdown();
  const beforeRecovery = { posts, gets };
  service = new TaskService(api.options);
  service.recover();
  await until(() => service?.get(task.id)?.status === "await_merge", "重启后解除旧的编号限制", 8_000);
  assert.equal(posts, beforeRecovery.posts, "已请求过的运行在重启后只查询");
  assert.ok(gets > beforeRecovery.gets);
  const final = service.get(task.id)!.delivery!;
  assert.equal(final.git_push?.sha, commit);
  assert.equal(final.pipeline_run_id, "692");
  assert.equal(final.pipeline_trigger?.previous_run_id, undefined);
  assert.match(final.attested!, /^PASS@/);
  assert.equal(platform.pipelines.length, 1);
  assert.equal(platform.mergeRequests.length, 1);
  assert.equal(mainSessions(), initialMainSessions, "恢复同一运行由宿主完成，主 Agent 无需参与");
});

test("触发请求已送达但响应丢失：重启和并行交付只查询，人工重试只发送一次", async t => {
  const f = await fixture(t);
  f.http.dropReply = true;
  await assert.rejects(f.run("start"));
  assert.equal(f.http.posts, 1);
  f.restart();
  await Promise.all([f.run("ensure"), f.run("start")]);
  assert.equal(f.http.posts, 1);
  assert.equal(f.http.gets, 2);
  f.summary.delivery!.pipeline = "人工重跑,待重新验证";
  await assert.rejects(f.run("rerun"));
  assert.equal(f.http.posts, 2);
  f.restart();
  await f.run("rerun");
  assert.equal(f.http.posts, 2);
});

test("正式交付接续已推送的 MR：后台空结果按需启动一次，已运行或旧等待只观察", async t => {
  const root = mkdtempSync(join(tmpdir(), "mfc-published-delivery-"));
  const platform = new FakeGitPlatform();
  const source = makeSourceRepo();
  platform.initBare(source, join(root, "git"));
  platform.nextPipelineStatus = "running";
  await platform.start();
  let service: TaskService | undefined;
  t.after(async () => {
    await service?.shutdown();
    await platform.stop();
    rmSync(root, { recursive: true, force: true });
    rmSync(source, { recursive: true, force: true });
  });
  const result = await runTask(platform, true, { pollIntervalMs: 100_000 }, join(root, "tasks"));
  service = result.service;
  const api = service as any;
  const task = api.tasks.get(result.task.id);
  await task.deliveryActive;
  const original = structuredClone(task.summary.delivery);
  const [remoteRun] = platform.pipelines;
  assert.ok(remoteRun);
  const calls = (path: string) => platform.seenIdentity.filter(row => row.path === path).length;
  const cases = [
    { status: "not_found", background: true, remote: false, alreadyRequested: false, posts: 1 },
    { status: "查询失败，正在重试", background: true, remote: false, alreadyRequested: false, posts: 1 },
    { status: "not_found", background: true, remote: true, alreadyRequested: false, posts: 0 },
    { status: "not_found", background: true, remote: false, alreadyRequested: true, posts: 0 },
    { status: "not_found", background: undefined, remote: false, alreadyRequested: false, posts: 0 },
    { status: "running", background: true, remote: true, alreadyRequested: false, posts: 0 },
  ];
  for (const { status, background, remote, alreadyRequested, posts } of cases) {
    task.pipelinePoll = undefined;
    platform.pipelines.splice(0, platform.pipelines.length, ...(remote ? [remoteRun] : []));
    task.summary.delivery = { ...structuredClone(original), pipeline: status, pipeline_background: background,
      pipeline_run_id: undefined, pipeline_trigger: alreadyRequested ? original.pipeline_trigger : undefined };
    const before = { mrs: calls("/mr"), posts: calls("/pipeline/trigger"), gets: calls("/pipeline/status") };
    await Promise.all([api.tryDeliver(task, task.controlEpoch), api.tryDeliver(task, task.controlEpoch)]);
    await api.tryDeliver(task, task.controlEpoch);
    assert.equal(calls("/mr"), before.mrs, "已有 MR 不重复创建");
    assert.equal(calls("/pipeline/trigger") - before.posts, posts, JSON.stringify({ status, background, remote, alreadyRequested }));
    assert.equal(task.summary.delivery.pipeline_background, false);
    if (posts || (remote && status === "not_found")) {
      assert.ok(calls("/pipeline/status") > before.gets, "先向平台查询当前 MR");
      assert.equal(task.summary.delivery.pipeline, "running");
    }
  }
  const verdicts: Array<{ commit: string; status: string; log: string }> = [];
  api.pipelineVerdict = async (_task: unknown, commit: string, status: string, log: string) => {
    verdicts.push({ commit, status, log });
  };
  const failed = { ...remoteRun, status: "failed" as const, log: "当前版本 B 的编译报错" };
  const posts = calls("/pipeline/trigger");
  for (const remoteFailure of [true, false]) {
    task.pipelinePoll = undefined;
    task.summary.delivery = { ...structuredClone(original), pipeline: "failed", pipeline_background: true,
      loop: { kind: "ci", last_sha: "a".repeat(40), failure: "上一版本 A 的 UT 报错" } };
    platform.pipelines.splice(0, platform.pipelines.length, ...(remoteFailure ? [failed] : []));
    await api.tryDeliver(task, task.controlEpoch);
    await until(() => remoteFailure ? verdicts.length > 0 : task.summary.delivery.pipeline === "not_found", "本次失败运行查询完成");
    assert.deepEqual(verdicts, [{ commit: failed.sha, status: "failed", log: failed.log }]);
    assert.equal(calls("/pipeline/trigger"), posts, "已观察到的运行暂时消失时继续查询");
  }
});

test("已记录触发但尚未发请求时中断，恢复只查询，人工重试可以启动一次", async t => {
  const f = await fixture(t);
  await assert.rejects(f.run("start", () => { throw new Error("模拟进程中断"); }), /模拟进程中断/);
  assert.equal(f.http.posts, 0);
  f.restart();
  assert.equal(await f.run("ensure"), undefined);
  assert.equal(f.http.gets, 1);
  assert.equal(f.http.posts, 0);
  f.summary.delivery!.pipeline = "人工重跑,待重新验证";
  await f.run("rerun");
  assert.equal(f.http.posts, 1);
});

test("同时查看空流水线只触发一次，提前验证归属首个 MR，换 MR 或换轮可重新触发", async t => {
  const f = await fixture(t);
  delete f.summary.delivery!.mr_id;
  await Promise.all([f.run("ensure"), f.run("ensure")]);
  assert.equal(f.http.posts, 1);
  f.summary.delivery!.mr_id = 1;
  await f.run("ensure");
  f.restart();
  assert.equal(f.summary.delivery!.pipeline_trigger?.mr, "1");
  assert.equal(f.http.posts, 1);
  f.summary.delivery!.mr_id = 2;
  await f.run("ensure");
  assert.equal(f.http.posts, 2);
  f.summary.delivery_generation = "new-delivery";
  await f.run("ensure");
  assert.equal(f.http.posts, 3);
});

test("触发意图未落盘时不发远端请求，重试仍可正常发起", async t => {
  const f = await fixture(t);
  f.http.storageError = true;
  await assert.rejects(f.run("start"), /disk full/);
  assert.equal(f.summary.delivery!.pipeline_trigger, undefined);
  assert.equal(f.http.posts, 0);
  f.http.storageError = false;
  await f.run("start");
  assert.equal(f.http.posts, 1);
});

test("同一提交切换 MR 后，迟到的网络失败和成功均不得记到新 MR", async t => {
  for (const dropReply of [true, false]) {
    const f = await fixture(t);
    let release!: () => void;
    const entered = new Promise<void>(resolve => { f.http.entered = resolve; });
    f.http.wait = new Promise<void>(resolve => { release = resolve; });
    f.http.dropReply = dropReply;
    const done = assert.rejects(f.run("start"), StaleTaskPublicationError);
    await entered;
    f.summary.delivery!.mr_id = 2;
    release();
    await done;
    f.http.dropReply = false;
    await f.run("ensure");
    assert.equal(f.http.posts, 2);
    assert.equal(f.summary.delivery!.pipeline_trigger?.mr, "2");
  }
});

test("同一发布的运行在请求期间改变，GET 和 POST 的旧成功、空记录和网络失败均不得覆盖或重复触发", async t => {
  for (const mode of ["ensure", "observe", "start"] as const) {
    for (const oldReply of ["success", "empty", "error"]) {
      const f = await fixture(t);
      Object.assign(f.summary.delivery!, { pipeline: "success", pipeline_run_id: "one" });
      f.http.runId = oldReply === "success" ? "one" : "";
      f.http.dropRead = f.http.dropReply = oldReply === "error";
      let release!: () => void;
      const entered = new Promise<void>(resolve => { f.http.entered = resolve; });
      f.http.wait = new Promise(resolve => { release = resolve; });
      const result = f.run(mode);
      await entered;
      Object.assign(f.summary.delivery!, { pipeline: "running", pipeline_run_id: "two", checks: [{ dimension: "UT", status: "pending" }] });
      release();
      assert.deepEqual(await result, { sha, status: "running", pipeline_id: "two", checks: f.summary.delivery!.checks });
      assert.equal(f.http.posts, mode === "start" ? 1 : 0);
    }
  }
});

test("恢复显式触发命令时，旧回执只用于核对，后台观察后恢复原会话", async t => {
  for (const platformReply of ["one", "two", "", "error"]) {
    const f = await fixture(t);
    f.http.runId = platformReply;
    f.http.dropRead = platformReply === "error";
    f.summary.workspace = join(f.summary.workspace, "task");
    Object.assign(f.summary.delivery!, { pipeline: "running", pipeline_run_id: "two" });
    const ledger = new TaskHostLedger(f.summary);
    ledger.update({ id: "pipeline", input: { action: "trigger_pipeline", reason: "提前验证" },
      state: "running", at: "2026-01-01", sha, pipeline_receipt: { sha, status: "success", pipeline_id: "one" } });
    let resumes = 0;
    const accepted: unknown[] = [];
    const host = { summary: f.summary, platformUrl: f.platformUrl, assertActive() {}, async release() {}, persist() {},
      async acceptPipeline(_sha: string, run: unknown) { accepted.push(run); return false; }, resume() { resumes++; },
    } as unknown as TaskHostRuntime;
    assert.equal(await finishTaskHostOperation(host), true);
    const run = ledger.read().operations[0].pipeline_receipt;
    assert.equal(run?.pipeline_id, "two");
    assert.equal(run?.status, platformReply === "two" ? "success" : "running");
    assert.deepEqual(accepted, [run]);
    assert.equal(resumes, 1);
    assert.equal(f.http.posts, 0);
    assert.equal(f.http.gets, 1);
  }
});

test("交回后重启不会用旧 Git 收据恢复 A；新 B 已推送但尚未写入任务时可以恢复", async t => {
  const root = mkdtempSync(join(tmpdir(), "mfc-return-recover-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const summary = { id: "t", workspace: join(root, "task"), status: "running", repo_url: "repo",
    delivery: { source_branch: "work", mr_id: 1, last_push_base_sha: sha } } as TaskSummary;
  const ledger = new TaskHostLedger(summary);
  const receipt = { sha, ref: "refs/heads/work", remote: "origin", url: "repo" };
  const old = { id: "first", state: "succeeded" as const, at: "2026-01-01",
    input: { action: "push" as const, reason: "首次推送" }, sha, push_receipt: receipt };
  ledger.update(old);
  assert.equal(recoverHostPushProjection(summary), false);
  ledger.update({ ...old, state: "running" });
  assert.equal(recoverHostPushProjection(summary), false, "交回前中断的 A 也已成为历史");
  assert.equal(summary.delivery?.git_push, undefined);
  const host = { summary, release() { assert.fail("旧操作不能抢占已交回的工作区"); } } as unknown as TaskHostRuntime;
  assert.equal(await finishTaskHostOperation(host), false, "重放已中断操作也不会抢回执行权");
  assert.equal(ledger.pending(), undefined);
  const next = "b".repeat(40);
  ledger.update({ ...old, state: "running", sha: next, push_receipt: { ...receipt, sha: next } });
  assert.equal(recoverHostPushProjection(summary), true);
  assert.equal(summary.delivery?.sha, next);
  assert.equal(recoverHostPushProjection(summary), false);
  ledger.update({ ...old, state: "running" });
  assert.equal(recoverHostPushProjection(summary), false, "已发布 B 时，迟到的 A 收据不能倒写交付记录");
  assert.equal(await finishTaskHostOperation(host), false);
  assert.equal(summary.delivery?.sha, next);
});

test("同 SHA 人工重跑的响应丢失，重启观察只接受新流水线编号", async t => {
  const f = await fixture(t);
  f.summary.delivery!.pipeline = "人工重跑,待重新验证";
  f.summary.delivery!.pipeline_run_id = "old";
  f.http.dropReply = true;
  await assert.rejects(f.run("rerun"));
  f.restart();
  f.http.runId = "old";
  assert.equal(await f.run("ensure"), undefined);
  f.http.runId = "new";
  assert.equal((await f.run("ensure"))?.pipeline_id, "new");
  assert.equal(f.http.posts, 1);
});

for (const status of ["paused", "canceled", "await_merge"] as const) {
  test(`已发出的推送在 ${status} 后收到响应，只记历史收据`, async t => {
    const root = mkdtempSync(join(tmpdir(), "mfc-late-host-push-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const summary = { id: "t", workspace: join(root, "task"), status: "running",
      delivery: { mr_id: 1 } } as TaskSummary;
    const ledger = new TaskHostLedger(summary);
    ledger.update({ id: "push", state: "queued", at: "2026-01-01", sha, branch: "work",
      input: { action: "push", reason: "推送" } });
    const receipt = { sha, ref: "refs/heads/work", remote: "origin" };
    let release!: () => void, sent!: () => void;
    const reply = new Promise<void>(resolve => { release = resolve; });
    const entered = new Promise<void>(resolve => { sent = resolve; });
    const host = { summary, assertActive() { if (summary.status !== "running") throw new Error("已交接"); },
      async release() {}, async allowPush() { return true; },
      async push() { sent(); await reply; return receipt; },
      recordPublishedPush() { assert.fail("旧操作不能写内核"); },
      persist() { assert.fail("旧操作不能更新当前任务"); },
    } as unknown as TaskHostRuntime;
    const done = finishTaskHostOperation(host);
    await entered;
    summary.status = status;
    release(); await done;
    const op = ledger.read().operations[0];
    assert.equal(op.state, "succeeded");
    assert.deepEqual(op.push_receipt, receipt);
    assert.equal(summary.delivery?.git_push, undefined);
    assert.equal(recoverHostPushProjection(summary), false);
  });
}

test("MR 停止执行时等待已经开始的 Git 传输和基准分支同步，旧命令退出即可继续核对", async t => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-mr-stop-git-"));
  const service = new TaskService({ dataDir: dir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 }) as any;
  t.after(async () => { await service.shutdown(); rmSync(dir, { recursive: true, force: true }); });
  const { id } = service.create("合入时 Git 仍在执行", { deferQueue: true });
  const task = service.tasks.get(id);
  let failTransport!: (reason: Error) => void, failSync!: (reason: Error) => void;
  task.transportActive = new Promise((_resolve, reject) => { failTransport = reject; });
  service.branchSync = () => ({ syncBeforePush: () => new Promise((_resolve, reject) => { failSync = reject; }) });
  const sync = assert.rejects(service.syncTargetBeforePush(task, "main", task.controlEpoch), /已交接/);
  let stopped = false;
  const ended = service.stopMrExecution(task).then((failures: string[]) => { stopped = true; return failures; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopped, false);
  failTransport(new Error("已交接"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopped, false);
  failSync(new Error("已交接"));
  assert.deepEqual(await ended, []);
  await sync;
  task.transportActive = undefined;
});

test("正式交付的 Git 推送已发出后暂停，真实远端 SHA 可查且不会触发 MR 或流水线", async t => {
  const root = mkdtempSync(join(tmpdir(), "mfc-paused-delivery-push-"));
  const platform = new FakeGitPlatform();
  platform.initBare(makeSourceRepo(), join(root, "git"));
  await platform.start();
  const data = join(root, "tasks");
  const model = deliveryModel(walkScript(), data);
  await model.start();
  const service = buildService(platform, data, model.modelsJson()) as any;
  t.after(async () => { await service.shutdown(); await model.stop(); await platform.stop(); rmSync(root, { recursive: true, force: true }); });
  const realPush = service.pushFromHost.bind(service);
  let paused!: Promise<unknown>;
  service.pushFromHost = async (task: any, branch: string, expected: string) => {
    const receipt = await realPush(task, branch, expected);
    paused = service.pause(task.summary.id, "责任人");
    return receipt;
  };
  const { id } = service.create("交付 REQ9: 推送发生后暂停");
  const events = new EventLog(service.eventLogPath(id));
  await until(() => events.replay().some(event => event.kind === "git_push_receipt"), "暂停前发出的推送收据落入历史");
  await paused;
  const receipt = events.replay().find(event => event.kind === "git_push_receipt")!.payload;
  assert.equal(platform.branchSha(String(receipt.ref).slice("refs/heads/".length)), receipt.sha);
  assert.equal(service.get(id).status, "paused");
  assert.equal(service.get(id).delivery?.git_push, undefined);
  assert.equal(platform.mergeRequests.length, 0);
  assert.equal(platform.seenIdentity.some(row => row.path === "/pipeline/trigger"), false);
});


test("旧任务只有 CodeHub 链接，补回项目编号或全局编号时沿用已触发的流水线", async t => {
  const f = await fixture(t);
  delete f.summary.delivery!.mr_id;
  f.summary.delivery!.mr_url = "https://codehub.example/group/repo/-/merge_requests/3384?tab=changes";
  await f.run("start");
  assert.equal(f.summary.delivery!.pipeline_trigger?.mr, "3384");
  for (const id of [3384, 993384]) {
    f.summary.delivery!.mr_id = id;
    await f.run("ensure");
  }
  assert.equal(f.http.posts, 1);
});
