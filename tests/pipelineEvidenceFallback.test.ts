import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeGitPlatform } from "../src/gitPlatform.ts";
import { FakeLubanServer, Notifier } from "../src/notifier.ts";
import { TaskService } from "../src/taskService.ts";
import { createTaskHostTools } from "../src/taskHostTools.ts";
import type { PipelineCheck } from "../src/pipelineContract.ts";
import { publicationScope } from "../src/taskPublicationScope.ts";
import { scopePipelineArtifacts } from "../src/pipelineArtifactScope.ts";
import {
  listArtifactsAsync,
  PIPELINE_EVIDENCE_GAP_ARTIFACT,
  readArtifactAsync,
} from "../src/artifacts.ts";
import { JEST_LOG, issue28Artifacts } from "./pipelineSamples.ts";

async function until(
  probe: () => boolean,
  what: string,
  timeoutMs = 3_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!probe()) {
    if (Date.now() > deadline) throw new Error(`等待超时: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function prepareFailedTask(
  service: any,
  checks: PipelineCheck[],
  account = "demo-owner",
): { task: any; sha: string } {
  const created = service.create("修复流水线证据缺口", { account });
  service.options.host = LEGACY_TEST_HOST;
  const task = service.tasks.get(created.id);
  const cwd = mkdtempSync(join(tmpdir(), "mfc-evidence-repo-"));
  execFileSync("git", ["init", "--quiet", "-b", "master", cwd]);
  execFileSync("git", ["-C", cwd, "config", "user.email", "test@example.com"]);
  execFileSync("git", ["-C", cwd, "config", "user.name", "Test"]);
  writeFileSync(join(cwd, "README.md"), "baseline\n");
  execFileSync("git", ["-C", cwd, "add", "README.md"]);
  execFileSync("git", ["-C", cwd, "commit", "--quiet", "-m", "baseline"]);
  const sha = execFileSync("git", ["-C", cwd, "rev-parse", "HEAD"],
    { encoding: "utf-8" }).trim();
  task.cwd = cwd;
  task.summary.status = "verifying";
  task.summary.delivery = {
    sha,
    pipeline: "failed",
    checks,
    mr_url: "https://codehub.example/mr/1",
  };
  service.persist(task);
  return { task, sha };
}

const LEGACY_TEST_HOST = {
  kernelRoot: join(process.cwd(), "kernel"),
  python: "python3",
  continuousReview: false,
};

async function heldArtifactServer(t: TestContext) {
  const requests: string[] = [];
  let send: ((files: Array<{ name: string; text: string }>) => void) | undefined;
  let disconnected = false;
  const server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    response.on("close", () => { disconnected = true; });
    response.writeHead(200, { "content-type": "application/json" });
    response.write('{"files":[');
    send = files => response.end(`${files.map(file => JSON.stringify(file)).join(",")}]}`);
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  return { url: `http://127.0.0.1:${address.port}`, requests, disconnected: () => disconnected,
    respond(files: Array<{ name: string; text: string }>) { assert.ok(send); send(files); },
  };
}

function agentArtifactReader(service: any, task: any) {
  const tool = createTaskHostTools(service.taskHostRuntime(task)).find(tool => tool.name === "task_pipeline")!;
  return () => (tool.execute as any)("read-original-log", { action: "artifacts" });
}

test("Agent 按需读取当前运行的原始文件，并行读取只下载一次", async t => {
  const platform = await heldArtifactServer(t);
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-agent-artifacts-"));
  const service: any = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.url } });
  const { task, sha } = prepareFailedTask(service, [{ dimension: "UT", status: "failed", details: [
    { message: "AssertionError: values differ", file: "tests/check.cc", line: 1 },
  ] }]);
  t.after(async () => { await service.shutdown(); rmSync(task.cwd, { recursive: true, force: true }); rmSync(dataDir, { recursive: true, force: true }); });
  task.summary.delivery.pipeline_run_id = "99";
  await service.dispatchCiRepair(task, sha, "", 1, task.controlEpoch);
  assert.equal(platform.requests.length, 0);
  const previous = structuredClone(task.summary.delivery);
  const mission = task.mission;
  const read = agentArtifactReader(service, task);
  const pending = Promise.all([read(), read()]);
  await until(() => platform.requests.length === 1, "收到原始材料查询");
  platform.respond([{ name: "pipeline_log_summary.json", text: JSON.stringify({ pipeline_id: 99, observed_sha: sha }) },
    { name: "custom-tool.txt", text: "vendor-specific original diagnostic" }]);
  const replies = await pending;
  for (const reply of replies) {
    assert.equal(reply.isError, false);
    const result = JSON.parse(reply.content[0].text);
    assert.equal(result.sha, sha);
    assert.equal(result.run_id, "99");
    assert.deepEqual(result.files, ["pipeline_log_summary.json", "custom-tool.txt"]);
    assert.equal(readFileSync(join(result.directory, result.files[1]), "utf8"), "vendor-specific original diagnostic");
    assert.doesNotMatch(reply.content[0].text, /vendor-specific original diagnostic/);
  }
  assert.equal(platform.requests.length, 1);
  assert.match(platform.requests[0], /^GET \/pipeline\/artifacts\?/);
  assert.deepEqual(task.summary.delivery, previous);
  assert.equal(task.mission, mission);
});

for (const change of ["repo", "ref", "sha", "mr", "generation", "run", "session"] as const) {
  test(`原始日志返回前任务切换 ${change} 时丢弃文件`, async t => {
    const platform = await heldArtifactServer(t);
    const dataDir = mkdtempSync(join(tmpdir(), "mfc-agent-log-change-"));
    const service: any = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
      delivery: { platformUrl: platform.url } });
    const { task, sha } = prepareFailedTask(service, []);
    t.after(async () => { await service.shutdown(); rmSync(task.cwd, { recursive: true, force: true }); rmSync(dataDir, { recursive: true, force: true }); });
    task.summary.delivery.pipeline_run_id = "7";
    const pending = agentArtifactReader(service, task)();
    await until(() => platform.requests.length === 1, "已开始查询");
    if (change === "repo") task.summary.repo_url = "https://codehub.example/other";
    if (change === "ref") task.summary.delivery.source_branch = "another";
    if (change === "sha") task.summary.delivery.sha = "c".repeat(40);
    if (change === "mr") task.summary.delivery.mr_url = "https://codehub.example/mr/2";
    if (change === "generation") task.summary.delivery_generation = "next";
    if (change === "run") task.summary.delivery.pipeline_run_id = "8";
    if (change === "session") task.controlEpoch++;
    platform.respond([{ name: "pipeline_log_summary.json", text: JSON.stringify({ pipeline_id: "7", observed_sha: sha }) },
      { name: "old-run.log", text: "old content" }]);
    assert.equal((await pending).isError, true);
    assert.equal(existsSync(join(task.summary.workspace, "pipeline", "old-run.log")), false);
  });
}

for (const source of ["checks", "summary"] as const) test(`已有当前编译定位时直接派修，不等大材料或展示同 SHA 旧日志 (${source})`, async t => {
  const platform = await heldArtifactServer(t);
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-evidence-direct-"));
  const service: any = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.url, pollTimeoutMs: 300 } });
  const checks: PipelineCheck[] = source === "summary" ? [] : [{ dimension: "COMPILE", status: "failed", details: [
    { message: "fatal error: current.hpp not found", file: "src/main.cpp", line: 17 },
  ] }];
  const { task, sha } = prepareFailedTask(service, checks);
  t.after(async () => { await service.shutdown(); rmSync(task.cwd, { recursive: true, force: true }); rmSync(dataDir, { recursive: true, force: true }); });
  const dir = join(task.summary.workspace, "pipeline");
  scopePipelineArtifacts(dir, sha);
  writeFileSync(join(dir, "build_log_previous_run.txt"), "previous run only");
  const summary = source === "summary" ? "src/main.cpp:17: fatal error: current.hpp not found" : "";
  const work = service.dispatchCiRepair(task, sha, summary, 2, task.controlEpoch);
  await until(() => task.summary.status === "queued", "用已有的错误定位派发修复", 1500);
  await work;
  assert.equal(platform.requests.length, 0);
  assert.equal(task.summary.delivery.loop.round, 1);
  assert.equal(existsSync(join(dir, "build_log_previous_run.txt")), false);
  assert.ok(existsSync(join(task.summary.workspace, "pipeline-history")));
  assert.match(task.mission, /current\.hpp not found/);
  assert.doesNotMatch(task.mission, /没有可信的失败证据|previous_run/);
});

for (const outcome of ["queued", "active", "halted", "missing", "timeout", "superseded"] as const) test(`部分证据先派修，补取结果只处理原修复轮 (${outcome})`, async t => {
  const platform = await heldArtifactServer(t);
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-evidence-parallel-"));
  const notices: string[] = [];
  const service: any = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.url, pollTimeoutMs: outcome === "timeout" ? 350 : 1200 } });
  service.notifyPipelineEvidenceGap = () => notices.push("missing");
  const { task, sha } = prepareFailedTask(service, [
    { dimension: "COMPILE", status: "failed", details: [{ message: "cannot find symbol", file: "src/main.cpp", line: 17 }] },
    { dimension: "UT", status: "failed" },
  ]);
  service.removeFromQueue(task.summary.id);
  t.after(async () => { task.driver = undefined; await service.shutdown(); rmSync(task.cwd, { recursive: true, force: true }); rmSync(dataDir, { recursive: true, force: true }); });
  await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
  await until(() => platform.requests.length === 1, "已发起并行补取");
  assert.equal(task.summary.status, "queued");
  assert.deepEqual(task.summary.delivery.evidence_gap.missing_dimensions, ["UT"]);
  assert.match(task.mission, /缺口维度不许猜改/);
  assert.deepEqual(notices, [], "平台取证尚在进行时不通知人工");
  const updates: string[] = [];
  const agentRead = outcome === "active" ? agentArtifactReader(service, task)() : undefined;
  if (outcome === "active") {
    task.summary.status = "running";
    task.driver = { isIdle: false, steer: async (message: string) => { updates.push(message); } };
  } else if (outcome === "halted") {
    service.removeFromQueue(task.summary.id);
    task.summary.status = "verifying";
    task.summary.delivery.loop.state = "halted";
    task.mission = undefined;
  } else if (outcome === "superseded") {
    task.summary.delivery = { ...task.summary.delivery, evidence_gap: undefined };
    scopePipelineArtifacts(join(task.summary.workspace, "pipeline"), sha, true);
  }
  if (outcome !== "timeout") platform.respond(outcome === "missing" ? [] : [{ name: "build_log_ut.txt", text: JEST_LOG }]);
  if (outcome === "superseded") {
    await until(platform.disconnected, "旧补取请求结束");
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(existsSync(join(task.summary.workspace, "pipeline", "build_log_ut.txt")), false);
    assert.doesNotMatch(task.mission, /\[平台补充流水线报错\]/);
  } else if (outcome === "missing" || outcome === "timeout") {
    await until(() => notices.length === 1, "平台仍无证据才通知人工");
    assert.ok(existsSync(join(task.summary.workspace, "pipeline", "流水线证据缺口.md")));
    if (outcome === "timeout") await until(platform.disconnected, "补取到期关闭连接");
  } else {
    await until(() => !task.summary.delivery.evidence_gap, "平台补齐证据");
    assert.match(task.mission, /\[平台补充流水线报错\].*build_log_ut\.txt/s);
    if (outcome === "active") assert.match(updates.join("\n"), /build_log_ut\.txt/);
    if (outcome === "halted") assert.equal(task.summary.status, "queued", "新材料直接续原轮");
    if (agentRead) assert.deepEqual(JSON.parse((await agentRead).content[0].text).files, ["build_log_ut.txt"]);
    assert.deepEqual(notices, []);
  }
  assert.equal(task.summary.delivery.loop.round, 1);
  assert.equal(platform.requests.length, 1);
  assert.equal(service.queue.filter((id: string) => id === task.summary.id).length, 1);
});

test("部分证据后台请求中重启，只续取证据并保留原修复轮", async t => {
  const platform = await heldArtifactServer(t);
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-evidence-partial-restart-"));
  const options = { dataDir, provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.url, pollTimeoutMs: 3000 } };
  const before: any = new TaskService(options);
  const { task, sha } = prepareFailedTask(before, [
    { dimension: "COMPILE", status: "failed", details: [{ message: "cannot find symbol", file: "src/main.cpp", line: 17 }] },
    { dimension: "UT", status: "failed" },
  ]);
  const after: any = new TaskService(options);
  t.after(async () => {
    await Promise.all([before.shutdown(), after.shutdown()]);
    rmSync(task.cwd, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  });
  await before.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
  await until(() => platform.requests.length === 1, "重启前补取请求已发出");
  const savedDeadline = task.summary.delivery.evidence_gap.retry_deadline;
  await before.shutdown();
  after.options.host = LEGACY_TEST_HOST;
  after.recover();
  const recovered = after.tasks.get(task.summary.id);
  assert.equal(recovered.summary.delivery.evidence_gap.retry_deadline, savedDeadline);
  await until(() => platform.requests.length === 2, "重启只续取部分证据");
  platform.respond([{ name: "build_log_ut.txt", text: JEST_LOG }]);
  await until(() => !recovered.summary.delivery.evidence_gap, "恢复后补齐证据");
  assert.equal(recovered.summary.status, "queued");
  assert.equal(recovered.summary.delivery.loop.round, 1);
  assert.equal(after.queue.filter((id: string) => id === task.summary.id).length, 1);
});

test("全缺证据时，卡住的首次产物请求使用已落盘的总期限", async t => {
  const platform = await heldArtifactServer(t);
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-evidence-held-"));
  const service: any = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.url, pollTimeoutMs: 300, evidenceRetryMs: 5000 } });
  const { task, sha } = prepareFailedTask(service, [{ dimension: "COMPILE", status: "failed", tool: "build2.0" }]);
  t.after(async () => { await service.shutdown(); rmSync(task.cwd, { recursive: true, force: true }); rmSync(dataDir, { recursive: true, force: true }); });
  const work = service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
  await until(() => platform.requests.length === 1, "首次产物请求发出");
  const duringRequest = JSON.parse(readFileSync(join(task.summary.workspace, "task.json"), "utf8")).summary;
  assert.ok(Number.isFinite(Date.parse(duringRequest.delivery.evidence_gap?.retry_deadline)));
  await until(() => task.summary.delivery.evidence_gap?.state === "waiting_human" && platform.disconnected(), "总期限结束后转人工补证", 1800);
  await work;
  assert.match(platform.requests[0], /^GET \/pipeline\/artifacts\?/);
  assert.equal(task.summary.status, "verifying");
  assert.equal(task.summary.delivery.loop, undefined);
  assert.equal(task.summary.delivery.evidence_gap.attempts, 1);
});

test("下一次取证间隔长于剩余期限时，按期限转人工补证", async t => {
  let requests = 0;
  const server = createServer((_request, response) => { requests++; response.end('{"files":[]}'); });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-evidence-expiry-"));
  const service: any = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: `http://127.0.0.1:${address.port}`, pollTimeoutMs: 300, evidenceRetryMs: 5000 } });
  const { task, sha } = prepareFailedTask(service, [{ dimension: "COMPILE", status: "failed" }]);
  t.after(async () => {
    await service.shutdown();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    rmSync(task.cwd, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  });
  await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
  assert.equal(task.summary.delivery.evidence_gap.state, "retrying");
  await until(() => task.summary.delivery.evidence_gap.state === "waiting_human", "达到期限，不等待完整取证间隔", 1800);
  assert.equal(requests, 1);
  assert.equal(task.summary.delivery.loop, undefined);
});

test("全部红灯无具体证据时不派 Agent、不消耗修复轮次并通知人", async () => {
  const platform = new FakeGitPlatform();
  const luban = new FakeLubanServer();
  await platform.start();
  await luban.start();
  const service: any = new TaskService({
    dataDir: mkdtempSync(join(tmpdir(), "mfc-evidence-missing-")),
    provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.baseUrl, pollTimeoutMs: 0 },
    notifier: new Notifier({ endpoint: luban.endpoint }),
  });
  try {
    const { task, sha } = prepareFailedTask(service, [
      { dimension: "COMPILE", status: "failed", tool: "build2.0" },
      { dimension: "CODECHECK", status: "failed", tool: "CodeCheck" },
    ]);
    await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
    assert.equal(task.summary.status, "verifying");
    assert.equal(task.summary.delivery.loop, undefined,
      "没有具体报错时不能凭空扣修复轮次");
    assert.equal(task.summary.delivery.evidence_gap.state, "waiting_human");
    assert.deepEqual(task.summary.delivery.evidence_gap.missing_dimensions,
      ["COMPILE", "CODECHECK"]);
    const gapMaterial = join(
      task.summary.workspace, "pipeline", "流水线证据缺口.md");
    assert.equal(existsSync(gapMaterial), true,
      "平台材料全空时也必须给人一个可批注的入口");
    assert.match(readFileSync(gapMaterial, "utf-8"), /编译\/构建、CodeCheck/);
    const visible = await listArtifactsAsync(undefined, {
      pipelineRoot: join(task.summary.workspace, "pipeline"),
    });
    assert.equal(visible[0]?.name, PIPELINE_EVIDENCE_GAP_ARTIFACT,
      "宿主生成材料必须真的出现在工作台材料接口，而不只是落盘");
    assert.match(String((await readArtifactAsync(undefined,
      PIPELINE_EVIDENCE_GAP_ARTIFACT, {
        pipelineRoot: join(task.summary.workspace, "pipeline"),
      }))?.content), /添加批注并点击“贴回报错”/);
    await until(() => luban.messages.length === 1, "证据缺口通知");
    assert.match(String(luban.messages[0].text), /编译\/构建、CodeCheck/);
    assert.match(String(luban.messages[0].text), /工作台.*批注/);
  } finally {
    await service.shutdown();
    await platform.stop();
    await luban.stop();
  }
});

test("部分维度有证据时只派可见问题，缺口并行求助", async () => {
  const platform = new FakeGitPlatform();
  const luban = new FakeLubanServer();
  platform.artifacts.push({
    name: "build_error_excerpt_compile.txt",
    text: "src/main.cpp:9: error: no matching function",
  });
  await platform.start();
  await luban.start();
  const service: any = new TaskService({
    dataDir: mkdtempSync(join(tmpdir(), "mfc-evidence-partial-")),
    provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.baseUrl, pollTimeoutMs: 0 },
    notifier: new Notifier({ endpoint: luban.endpoint }),
  });
  try {
    const { task, sha } = prepareFailedTask(service, [
      { dimension: "COMPILE", status: "failed", tool: "build2.0" },
      { dimension: "CODECHECK", status: "failed", tool: "CodeCheck" },
    ]);
    await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
    assert.equal(task.summary.status, "queued");
    assert.equal(task.summary.delivery.loop.round, 1);
    assert.equal(task.summary.delivery.evidence_gap.state, "partial");
    assert.match(task.mission, /CodeCheck.*不许猜改/);
    assert.match(task.mission, /build_error_excerpt_compile\.txt/);
    await until(() => luban.messages.length === 1, "部分缺口通知");
  } finally {
    await service.shutdown();
    await platform.stop();
    await luban.stop();
  }
});

test("有限重试期间平台补出证据会自动恢复派发修复", async () => {
  const platform = new FakeGitPlatform();
  await platform.start();
  const service: any = new TaskService({
    dataDir: mkdtempSync(join(tmpdir(), "mfc-evidence-retry-")),
    provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: {
      platformUrl: platform.baseUrl,
      pollIntervalMs: 30,
      evidenceRetryMs: 30,
      pollTimeoutMs: 1_000,
    },
  });
  try {
    const { task, sha } = prepareFailedTask(service, [
      { dimension: "COMPILE", status: "failed", tool: "build2.0" },
    ]);
    await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
    assert.equal(task.summary.delivery.evidence_gap.state, "retrying");
    assert.equal(task.summary.delivery.loop, undefined);
    platform.artifacts.push({
      name: "build_error_excerpt_compile.txt",
      text: "src/main.cpp:9: fatal error: missing.hpp: No such file",
    });
    await until(() => task.summary.status === "queued", "证据恢复后自动派发修复");
    assert.equal(task.summary.delivery.loop.round, 1);
    assert.equal(task.summary.delivery.evidence_gap, undefined);
  } finally {
    await service.shutdown();
    await platform.stop();
  }
});

test("工作台批注可回灌缺失报错并自动恢复同一 SHA", async () => {
  const platform = new FakeGitPlatform();
  await platform.start();
  const service: any = new TaskService({
    dataDir: mkdtempSync(join(tmpdir(), "mfc-evidence-human-")),
    provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.baseUrl, pollTimeoutMs: 0 },
  });
  try {
    const { task, sha } = prepareFailedTask(service, [
      { dimension: "CODECHECK", status: "failed", tool: "CodeCheck" },
    ]);
    const gates = "其他门禁：设计检视报告 src/other.cpp:8 命中 G.FUN.00，当前 MR 可在 task_context 查询";
    await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch, gates);
    const note = service.addAnnotation(task.summary.id, {
      author: "demo-owner",
      artifact: PIPELINE_EVIDENCE_GAP_ARTIFACT, pipeline_source: publicationScope(task.summary),
      file: "src/main.cpp",
      line: 42,
      anchor: "void oversizedFunction()",
      note: "平台原文：G.FUN.01-CPP，src/main.cpp:42，函数超过 80 行",
      kind: "code",
    });
    assert.equal(task.summary.delivery.loop, undefined, "另一项门禁的错误不能充当流水线证据");
    await service.sendAnnotations(task.summary.id, [note.id], "demo-owner");
    await until(() => task.summary.status === "queued", "人工证据回灌后派发修复");
    assert.equal(task.summary.delivery.loop.round, 1);
    assert.match(task.mission, /人工从工作台贴回/);
    assert.match(task.mission, /no_proxy='\*' ec kw.*ec read.*来源仓、文件和行号/);
    assert.match(task.mission, /建议豁免前.*实际查询词与结果.*ec 不可用.*请责任人确认/);
    assert.match(task.mission, /G\.FUN\.01-CPP/);
    assert.ok(task.mission.includes(gates), "原先查询到的门禁事实随补证后的任务保留");
    assert.equal(service.listAnnotations(task.summary.id).items[0].sent_via,
      "pipeline_evidence");
  } finally {
    await service.shutdown();
    await platform.stop();
  }
});

async function annotationFixture(t: TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-feedback-material-"));
  const service: any = new TaskService({ dataDir, provider: "fixture", model: "fixture",
    modelsJson: {}, maxConcurrent: 0, delivery: { platformUrl: "", pollTimeoutMs: 0 } });
  const { task, sha } = prepareFailedTask(service, [
    { dimension: "COMPILE", status: "failed" }, { dimension: "UT", status: "failed" },
  ]);
  service.removeFromQueue(task.summary.id);
  t.after(async () => {
    await service.shutdown();
    rmSync(task.cwd, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  });
  task.summary.delivery.pipeline_run_id = "run-A";
  await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
  const content = await readArtifactAsync(task.cwd, PIPELINE_EVIDENCE_GAP_ARTIFACT,
    { pipelineRoot: join(task.summary.workspace, "pipeline") });
  const version = content!.pipeline_source;
  assert.deepEqual(version, { ...publicationScope(task.summary), run_id: "run-A" });
  assert.doesNotMatch(content!.content, /<!-- pipeline-source/);
  const add = (artifact: string, file: string, note: string, versionRead?: typeof version) =>
    service.addAnnotation(task.summary.id, {
      author: "demo-owner", artifact, file, note, line: 1, anchor: "上下文不是报错", kind: "code",
      pipeline_source: versionRead,
    });
  const review = () => add("未提交改动", "build.gradle", "将默认工程名称改为海星");
  const evidence = (text = "src/main.cpp:17: fatal error: missing.hpp") =>
    add(PIPELINE_EVIDENCE_GAP_ARTIFACT, "src/main.cpp", text, version);
  const rows = () => service.listAnnotations(task.summary.id).items;
  const submit = (ids: string[], sender = "demo-owner") => service.sendAnnotations(task.summary.id, ids, sender);
  return { task, version, review, evidence, add, rows, submit };
}

for (const mixed of [false, true]) {
  test(`含 build 的文件名仍走检视，混合补证=${mixed}`, async t => {
    const f = await annotationFixture(t);
    const review = f.review();
    const evidence = mixed ? f.evidence() : undefined;
    const ids = evidence ? [evidence.id, review.id] : [review.id];
    await assert.rejects(f.submit(ids, "another-developer"));
    assert.ok(f.rows().every((note: any) => note.status === "draft"));
    const { sent } = await f.submit(ids);
    assert.deepEqual(new Set(sent), new Set(ids));
    assert.equal(f.rows().find((row: any) => row.id === review.id).sent_via, "review_repair");
    assert.deepEqual(f.task.summary.delivery.loop.workspace_review_annotation_ids, [review.id]);
    assert.match(f.task.mission, /将默认工程名称改为海星/);
    if (evidence) {
      assert.equal(f.rows().find((row: any) => row.id === evidence.id).sent_via, "pipeline_evidence");
      assert.ok(f.task.mission.includes(evidence.note));
    }
  });
}

for (const classified of [false, true]) {
  test(`人工报错交给 Agent，只更新能定位的失败项，能归类=${classified}`, async t => {
    const f = await annotationFixture(t);
    const note = f.evidence(classified ? "src/main.cpp:17: fatal error: missing.hpp" : "平台原文：E739 蓝色模块未装载");
    await f.submit([note.id]);
    await until(() => f.task.summary.status === "queued", "带着人的报错继续");
    const gap = f.task.summary.delivery.evidence_gap;
    assert.deepEqual(gap.missing_dimensions, classified ? ["UT"] : ["COMPILE", "UT"]);
    assert.equal(gap.human_evidence, note.note, "证据只含人工原文");
    assert.ok(f.task.mission.includes(note.note));
    assert.doesNotMatch(f.task.mission, /你手里没有可信的/);
  });
}

test("接手期间贴回报错只排队", async t => {
  const f = await annotationFixture(t);
  f.task.summary.status = "paused";
  const note = f.evidence();
  await f.submit([note.id]);
  assert.equal(f.task.summary.status, "paused");
  assert.equal(f.rows()[0].sent_via, "queued_decision");
  assert.equal(f.task.summary.delivery.evidence_gap.human_evidence, undefined);
});

for (const change of ["取证结束", "新提交", "相同提交的新流水线", "相同提交的新 MR", "重新交付", "旧页面保存草稿", "无版本的旧草稿"] as const) {
  test(`历史报错可供明确交办时参考，不归入当前失败项：${change}`, async t => {
    const f = await annotationFixture(t);
    const delivery = f.task.summary.delivery;
    if (change === "旧页面保存草稿") delivery.pipeline_run_id = "run-B";
    const evidence = change === "无版本的旧草稿"
      ? f.add(PIPELINE_EVIDENCE_GAP_ARTIFACT, "src/main.cpp", "历史原文 E221") : f.evidence();
    if (change === "取证结束") delivery.evidence_gap = undefined;
    if (change === "新提交") delivery.evidence_gap.sha = delivery.sha = "b".repeat(40);
    if (change === "相同提交的新流水线") delivery.pipeline_run_id = "run-B";
    if (change === "相同提交的新 MR") delivery.mr_url = "https://codehub.example/mr/2";
    if (change === "重新交付") f.task.summary.delivery_generation = "next";
    await assert.rejects(f.submit([evidence.id]), /历史报错批注保留原文/);
    assert.equal(f.task.summary.status, "verifying");
    assert.equal(delivery.evidence_gap?.human_evidence, undefined);
    const review = f.review();
    const { sent, receipt } = await f.submit([review.id, evidence.id]);
    assert.deepEqual(sent, [review.id]);
    assert.match(receipt, /历史报错批注保留原文/);
    assert.match(f.task.mission, /将默认工程名称改为海星/);
    assert.match(f.task.mission, /历史流水线报错.*仅供参考/);
    assert.ok(f.task.mission.includes(evidence.note));
    assert.equal(f.rows().find((note: any) => note.id === evidence.id).status, "draft");
  });
}

test("最后一轮停下且重启后，晚到人工证据仍续同一轮并保留预算", async t => {
  const platform = new FakeGitPlatform();
  platform.artifacts.push({
    name: "build_error_excerpt_compile.txt",
    text: "src/main.cpp:9: error: no matching function",
  });
  await platform.start();
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-evidence-late-human-"));
  const options = {
    dataDir,
    provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.baseUrl, pollTimeoutMs: 0 },
  };
  let service: any = new TaskService(options);
  try {
    const created = prepareFailedTask(service, [
      { dimension: "COMPILE", status: "failed", tool: "build2.0" },
      { dimension: "CODECHECK", status: "failed", tool: "CodeCheck" },
    ]);
    const { sha } = created;
    let task = created.task;
    t.after(() => { rmSync(task.cwd, { recursive: true, force: true }); rmSync(dataDir, { recursive: true, force: true }); });
    let repairs = 0;
    const open = service.openFeedbackBatch.bind(service);
    service.openFeedbackBatch = (...args: unknown[]) => { repairs++; return open(...args); };
    await service.dispatchCiRepair(task, sha, "", 1, task.controlEpoch);
    task.summary.status = "verifying";
    task.mission = undefined;
    task.summary.delivery.loop.state = "halted";
    service.persist(task, true);
    await service.shutdown();
    service = new TaskService(options);
    service.options.host = LEGACY_TEST_HOST;
    const reopened = service.openFeedbackBatch.bind(service);
    service.openFeedbackBatch = (...args: unknown[]) => { repairs++; return reopened(...args); };
    service.recover();
    task = service.tasks.get(task.summary.id);
    assert.equal(task.summary.status, "verifying");
    assert.equal(task.summary.delivery.loop.state, "halted", "重启不重开或耗尽这一轮");
    const note = service.addAnnotation(task.summary.id, {
      author: "demo-owner", artifact: PIPELINE_EVIDENCE_GAP_ARTIFACT, pipeline_source: publicationScope(task.summary),
      file: "src/main.cpp", line: 42, anchor: "oversizedFunction",
      note: "平台原文：src/main.cpp:42 命中 G.FUN.01-CPP，函数过长",
      kind: "code",
    });
    await service.sendAnnotations(task.summary.id, [note.id], "demo-owner");
    await until(() => task.summary.status === "queued", "晚到证据续修");
    assert.equal(task.summary.delivery.loop.round, 1,
      "补齐原输入不是新失败轮次");
    assert.equal(repairs, 1, "人工补证沿用已打开的反馈批次");
    assert.equal(task.summary.delivery.loop.max, 1, "最后一轮也能接收补充材料");
    assert.equal(task.summary.delivery.loop.last_sha, sha);
    assert.equal(task.summary.delivery.evidence_gap, undefined);
    assert.match(task.mission, /G\.FUN\.01-CPP/);
  } finally {
    await service.shutdown();
    await platform.stop();
  }
});

test("服务重启后从同一 SHA 继续取证，不误走 prepush 或主任务", async () => {
  const platform = new FakeGitPlatform();
  await platform.start();
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-evidence-recover-"));
  const options = {
    dataDir,
    provider: "fixture",
    model: "fixture",
    modelsJson: {},
    maxConcurrent: 0,
    delivery: { platformUrl: platform.baseUrl, pollTimeoutMs: 0 },
  };
  const before: any = new TaskService(options);
  let id = "";
  try {
    const { task, sha } = prepareFailedTask(before, [
      { dimension: "COMPILE", status: "failed", tool: "build2.0" },
    ]);
    id = task.summary.id;
    await before.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
    assert.equal(task.summary.delivery.evidence_gap.state, "waiting_human");
  } finally {
    await before.shutdown();
  }

  platform.artifacts.push({
    name: "build_error_excerpt_recovered.txt",
    text: "src/main.cpp:77: fatal error: recovered.hpp not found",
  });
  const after: any = new TaskService(options);
  try {
    after.options.host = LEGACY_TEST_HOST;
    assert.deepEqual(after.recover(), { restored: 1, requeued: 0 });
    await until(() => after.get(id)?.status === "queued",
      "重启后证据恢复并派发修复");
    assert.equal(after.get(id)?.delivery?.loop?.round, 1);
    assert.equal(after.get(id)?.detail.includes("prepush"), false);
  } finally {
    await after.shutdown();
    await platform.stop();
  }
});

test("UT 红灯+镜像日志有 Jest 失败原文→照常派发修复，无证据缺口", async () => {
  const platform = new FakeGitPlatform();
  await platform.start();
  platform.artifacts.push({
    name: "build_log_ut-1.txt",
    text: JEST_LOG,
  });
  const service: any = new TaskService({
    dataDir: mkdtempSync(join(tmpdir(), "mfc-evidence-ut-jest-")),
    provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.baseUrl, pollTimeoutMs: 0 },
  });
  try {
    const { task, sha } = prepareFailedTask(service, [
      { dimension: "UT", status: "failed", tool: "build2.0" },
    ]);
    await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
    assert.equal(task.summary.status, "queued",
      "UT 维有可定位原文,照常派发修复");
    assert.equal(task.summary.delivery.loop.round, 1);
    assert.equal(task.summary.delivery.evidence_gap, undefined,
      "证据全有时不得生成证据缺口求助");
    assert.match(task.mission, /build_log_ut-1\.txt/,
      "修复使命点名镜像日志,让会话读原文定位");
    assert.doesNotMatch(task.mission, /证据缺口/);
  } finally {
    await service.shutdown();
    await platform.stop();
  }
});

test("issue-28 形态：维度错配的质量门红灯从等人工变派发修复", async () => {
  const platform = new FakeGitPlatform();
  await platform.start();
  platform.artifacts.push(...issue28Artifacts());
  const service: any = new TaskService({
    dataDir: mkdtempSync(join(tmpdir(), "mfc-evidence-issue28-")),
    provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.baseUrl, pollTimeoutMs: 0 },
  });
  try {
    const { task, sha } = prepareFailedTask(service, [
      { dimension: "CODECHECK", status: "failed", tool: "CodeCCP2.0" },
    ]);
    await service.dispatchCiRepair(task, sha, "", 2, task.controlEpoch);
    assert.equal(task.summary.status, "queued",
      "维度错配由跨维度兜底救回,自动派发修复");
    assert.equal(task.summary.delivery.loop.round, 1);
    assert.equal(task.summary.delivery.evidence_gap, undefined,
      "不再生成证据缺口求助");
    assert.match(task.mission, /维度归类错配的兜底采信/);
    assert.match(task.mission, /build_log_.*跨维度兜底/,
      "兜底来源带错配标注,修复会话按日志原文定位");
  } finally {
    await service.shutdown();
    await platform.stop();
  }
});

for (const change of ["disabled", "exhausted"]) test(`材料请求在途时自动修复额度变更，在登记反馈和派发前服从新额度（${change}）`, async t => {
  const platform = await heldArtifactServer(t);
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-evidence-budget-"));
  const service: any = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {}, maxConcurrent: 0,
    delivery: { platformUrl: platform.url, pollTimeoutMs: 1000, repairRounds: 3 } });
  const { task, sha } = prepareFailedTask(service, [{ dimension: "UT", status: "failed" }]);
  t.after(async () => { await service.shutdown(); rmSync(task.cwd, { recursive: true, force: true }); rmSync(dataDir, { recursive: true, force: true }); });
  if (change === "exhausted") task.summary.delivery.loop = { round: 1, max: 3, state: "monitoring" };
  service.openFeedbackBatch = () => assert.fail("最新预算不允许派单");
  const work = service.dispatchCiRepair(task, sha, "", 3, task.controlEpoch);
  await until(() => platform.requests.length === 1, "开始从平台获取材料");
  task.summary.repair_rounds = change === "disabled" ? 0 : 1;
  platform.respond([{ name: "build_log_ut.txt", text: JEST_LOG }]);
  await work;
  assert.equal(task.mission, undefined);
  assert.equal(task.summary.delivery.loop?.round, change === "disabled" ? undefined : 1);
  assert.match(task.summary.detail, change === "disabled" ? /自动修复已关闭/ : /预算用完/);
  assert.equal(task.summary.delivery.evidence_gap.state, "waiting_human");
  service.retry(task.summary.id, "demo-owner");
  assert.equal(task.summary.delivery.evidence_gap.state, "waiting_human");
  assert.match(task.summary.detail, change === "disabled" ? /自动修复已关闭/ : /预算用完/);
  assert.equal(task.mission, undefined);
  assert.equal(platform.requests.length, 1);
});
