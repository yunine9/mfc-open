import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { TaskService } from "../src/taskService.ts";
import { sealPipelineLifecycle } from "./kernelHostFixture.ts";
import { queueTaskHostOperation, TaskHostLedger, createTaskHostTools, finishTaskHostOperation } from "../src/taskHostTools.ts";
import { taskRepositoryPath } from "../src/taskRepositories.ts";
import { projectPushReceipt } from "../src/pipelineHandoff.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { GateService } from "../src/gateService.ts";
import { FakeTaskContainerHarness } from "./support/fakeTaskContainer.ts";
import { verificationOwner } from "../src/taskVerificationControl.ts";
import { recordKernelFeedbackResult, recordKernelPublishedPush } from "../src/kernelDelivery.ts";
import { KernelHost } from "../src/kernelHost.ts";

const grace = 5 * 60_000;
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function fixture(t: TestContext, image?: string) {
  const parent = image ? join(homedir(), ".cache", "mae-flow-cloud-tests") : tmpdir();
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(join(parent, "merge-workspace-"));
  const logs: string[] = [];
  const containers = new FakeTaskContainerHarness();
  const service: any = new TaskService({
    dataDir: join(root, "tasks"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    isolation: { image: image ?? "test", ...(image ? { cacheRoot: join(root, "build-cache"), user: `${process.getuid?.() || 1000}:${process.getgid?.() || 1000}` } : { containerFactory: containers.factory }) },
    log: message => logs.push(message),
  });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const { id, workspace } = service.create("补充库存边界测试", { account: "owner", deferQueue: true });
  const task = service.tasks.get(id);
  const cwd = join(workspace, "repo"), remote = join(root, "remote.git");
  mkdirSync(cwd);
  git(root, "init", "--bare", remote);
  git(cwd, "init", "-b", "work");
  git(cwd, "config", "user.email", "test@example.test");
  git(cwd, "config", "user.name", "Test");
  writeFileSync(join(cwd, "rule"), "old\n");
  writeFileSync(join(cwd, "obsolete"), "original\n");
  git(cwd, "add", "rule", "obsolete");
  git(cwd, "commit", "-qm", "baseline");
  git(cwd, "push", remote, "work");
  const sha = git(cwd, "rev-parse", "HEAD");
  task.summary.repo_url = remote;
  task.summary.status = "verifying";
  task.summary.delivery = { mr_id: 1 };
  projectPushReceipt(task.summary, { sha, ref: "refs/heads/work", remote });
  task.cwd = task.containerWorkspace = cwd;
  const container = task.container = await service.startCodingContainer(task);
  service.recordPipelineEvidence = async () => ({ verdict: "PASS" });
  let offset = 0;
  const now = Date.now.bind(Date);
  t.mock.method(Date, "now", () => now() + offset);
  const tick = async (ms = 0) => {
    offset += ms;
    await service.releaseIdleMergeContainer(task);
  };
  const green = () => service.pipelineVerdict(task, task.summary.delivery.sha, "success", "", undefined, task.controlEpoch);
  return { service, task, id, workspace, container, logs, cwd, remote, sha, tick, green };
}

test("等待合入只释放持续空闲、干净且已发布的主仓和辅助仓", async t => {
  const { service, task, container, logs, cwd, sha, tick, green } = await fixture(t);
  await green();
  assert.equal(task.summary.status, "await_merge");
  await tick();
  await tick(grace - 1000);
  assert.equal(task.container, container);
  for (const path of ["rule", "obsolete", "new-file"]) {
    if (path === "obsolete") rmSync(join(cwd, path));
    else writeFileSync(join(cwd, path), "edit\n");
    if (path === "rule") git(cwd, "add", path);
    await tick(grace);
    assert.equal(task.container, container);
    assert.ok(logs.at(-1)?.includes(path), logs.at(-1));
    if (path === "new-file") rmSync(join(cwd, path));
    else git(cwd, "restore", "--source=HEAD", "--staged", "--worktree", path);
  }
  const url = "https://example.test/aux.git", aux = taskRepositoryPath(cwd, url, "auxiliary", true);
  git(cwd, "clone", "-q", cwd, aux);
  task.summary.auxiliary_repositories = [{ url, base_sha: sha, branch: "work", target_branch: "main" }];
  writeFileSync(join(aux, "rule"), "auxiliary change\n");
  await tick(grace);
  assert.equal(task.container, container);
  git(aux, "-c", "user.name=Test", "-c", "user.email=test@example.test", "commit", "-qam", "auxiliary");
  const auxHead = git(aux, "rev-parse", "HEAD");
  await tick(grace);
  assert.equal(task.container, container, "辅助仓提交后也要对照其自己的推送收据");
  new TaskHostLedger(task.summary).update({ id: "push", at: new Date().toISOString(), state: "succeeded",
    input: { action: "push", reason: "辅助仓" }, repo_url: url, push_receipt: { sha: auxHead, remote: url, ref: "refs/heads/work" } });
  const annotations = service.annotations(task);
  const item = annotations.add({ author: "owner", artifact: "代码", anchor: "rule", note: "请补上边界" });
  annotations.markSent([item.id], "interrupt", "owner");
  await tick(grace);
  assert.equal(task.container, container);
  annotations.respond(item.id, { revision: 0, outcome: "fixed", summary: "已补上" });
  task.pendingMainSteers = ["再看一下"];
  await tick(grace);
  assert.equal(task.container, container);
  task.pendingMainSteers = undefined;
  await tick();
  const controller = new AbortController();
  const running = container.exec("__MFC_HOLD__", cwd, { onData() {}, signal: controller.signal });
  await tick(grace);
  assert.equal(task.container, container);
  controller.abort();
  await running;
  await tick();
  await tick(grace - 1000);
  assert.equal(task.container, container);
  await tick(1100);
  assert.equal(task.container, undefined);
});

function seedContinuousReview({ service, task, cwd, sha, id, workspace }: Awaited<ReturnType<typeof fixture>>, alreadyGreen = true) {
  const kernelRoot = join(process.cwd(), "kernel");
  service.options.host = { kernelRoot, python: "python3", continuousReview: true };
  writeFileSync(join(cwd, ".mae-flow.json"), JSON.stringify({
    current: alreadyGreen ? "delivery_watch" : "external_verify", revision: 3, config: { "分支名": "work", "基线分支": "main" },
    execution_contract: { schema: "mae-flow-execution/1", host: "cloud", compile: "pipeline",
      ut_write: "agent", ut_run: "pipeline", codecheck: "pipeline", git_push: "host", continuous_review: true, source: "order" },
    step_heads: { branch_create: sha, [alreadyGreen ? "delivery_watch" : "external_verify"]: sha },
    quality: {}, history: [], initial_dirty: [],
  }));
  if (alreadyGreen) sealPipelineLifecycle({ cwd, workspace, taskId: id, kernelRoot });
  else recordKernelPublishedPush({ host: service.options.host, cwd, workspace, taskId: id,
    receipt: task.summary.delivery.git_push });
  task.summary.status = alreadyGreen ? "await_merge" : "verifying";
  task.summary.delivery.pipeline = alreadyGreen ? "success" : "running";
}

test("待合入的任务收到责任人普通插话后，原内核重新检视并保留原分支与原 MR", async t => {
  const f = await fixture(t);
  seedContinuousReview(f);
  const { service, task, cwd, sha, id } = f;
  let finishCleanup!: () => void;
  task.mergeContainerStop = new Promise<void>(resolve => { finishCleanup = resolve; });
  const sent = service.interrupt(id, "确认采用 B，请替换 A", "owner");
  try {
    assert.equal(service.get(id)?.status, "queued", "无需等旧验证环境清理完才撤下待合入状态");
    assert.equal(verificationOwner(task, sha)(), false);
  } finally { finishCleanup(); }
  await sent;
  const kernel = JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf8"));
  assert.equal(kernel.current, "feedback_triage");
  assert.equal(task.summary.status, "queued");
  assert.equal(task.summary.id, id);
  assert.equal(git(cwd, "branch", "--show-current"), "work");
  assert.equal(task.summary.delivery.mr_id, 1);
  assert.equal(verificationOwner(task, sha)(), false);
});

for (const scenario of ["已绿", "漏登记后补正", "原流水线运行中"] as const) {
  test(`纯咨询沿同一 SHA 自动恢复（${scenario}）`, async t => {
    const f = await fixture(t);
    const { service, task, workspace, cwd, sha, id } = f;
    const alreadyGreen = scenario !== "原流水线运行中";
    seedContinuousReview(f, alreadyGreen);
    delete service.recordPipelineEvidence;
    const polls: Array<{ background?: boolean }> = [];
    service.effectivePlatformUrl = () => "http://127.0.0.1";
    service.ensureMergeWatch = () => {};
    service.pollPipeline = async (_task: unknown, _epoch: number, options: { background?: boolean }) => { polls.push(options); };
    await service.interrupt(id, "现有实现怎么处理空值？", "owner");
    assert.equal(task.summary.status, "queued");
    const active = service.activeFeedbackResult(task);
    assert.ok(active?.items.length === 1);
    const model = new ScriptedModelServer([
      ...(scenario === "漏登记后补正" ? [{ text: "现有实现返回空数组。" }] : []),
      { tool: { name: "task_feedback_result", input: { feedback_id: active.items[0].id, status: "explained", summary: "空值返回空数组，保留原提交。" } } },
      { text: "现有实现返回空数组，无需改代码。" },
    ], "scripted-v1", { linear: true });
    await model.start();
    t.after(() => model.stop());
    const agentDir = join(workspace, "pi-agent");
    mkdirSync(agentDir, { recursive: true });
    writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
    const driver = task.driver = await CloudSession.create({
      taskId: id, workspace: cwd, agentDir, provider: "maeflow", model: "scripted-v1",
      eventLog: new EventLog(join(workspace, "events.jsonl")), transcript: new TranscriptStore(join(workspace, "transcript.jsonl"), "main"),
      gate: new GateService(), humanGate: task.humanGate, extraTools: createTaskHostTools(service.taskHostRuntime(task)),
    });
    task.summary.status = "running";
    const message = task.pendingMainSteers.join("\n\n");
    task.pendingMainSteers = undefined;
    const turn = driver.start(`${message}\n${service.activeFeedbackReceiptInstructions(task)}`);
    await service.settle(task, turn, task.controlEpoch);
    const inner = JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf8"));
    assert.equal(inner.current, "delivery_watch");
    assert.equal(inner.delivery_loop.batches[0].results[0].status, "explained");
    assert.equal(task.pendingOwnerMessages?.length, 0);
    assert.equal(git(cwd, "rev-parse", "HEAD"), sha);
    assert.equal(task.summary.waiting, undefined);
    if (scenario === "漏登记后补正") {
      assert.match(JSON.stringify(model.requests[1]), /尚未登记逐条处理结果/);
    }
    assert.equal(task.summary.status, alreadyGreen ? "await_merge" : "verifying", task.summary.detail);
    if (!alreadyGreen) {
      assert.ok(polls.some(options => options.background));
      assert.ok(polls.some(options => !options.background));
      delete service.recordPipelineEvidence;
      task.summary.delivery.pipeline = "success";
      await f.green();
      assert.equal(task.summary.status, "await_merge", task.summary.detail);
    }
  });
}

test("责任人改码通过反馈工具登记后返回实现，B 经代码检视前无法推送", async t => {
  const f = await fixture(t);
  seedContinuousReview(f);
  const { service, task, cwd, remote, sha, id, workspace } = f;
  await service.interrupt(id, "把现有方案 A 改为 B", "owner");
  const active = service.activeFeedbackResult(task);
  const feedback = createTaskHostTools(service.taskHostRuntime(task)).find(tool => tool.name === "task_feedback_result")!;
  writeFileSync(join(cwd, "rule"), "B\n");
  git(cwd, "add", "rule"); git(cwd, "commit", "-qm", "改为 B");
  const head = git(cwd, "rev-parse", "HEAD");
  const controller = new AbortController();
  await feedback.execute("message-B", { feedback_id: active.items[0].id, status: "fixed", summary: "替换为方案 B" }, controller.signal,
    undefined, {} as never);
  assert.equal(service.recordActiveFeedbackResult(task), undefined);
  assert.equal(JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf8")).current, "build");
  await assert.rejects(service.pushFromHost(task, "work", head), /先完成当前提交的代码检视/);
  assert.equal(git(remote, "rev-parse", "work"), sha);

  // 备好实现后的检视材料，后续由真实问答、内核 Hook 和宿主推送推进。
  const statePath = join(cwd, ".mae-flow.json");
  const state = JSON.parse(readFileSync(statePath, "utf8"));
  writeFileSync(statePath, JSON.stringify({ ...state, current: "delivery_review", implementation_base_head: sha,
    delivery_manifest: { files: ["rule"] }, config: { ...state.config, "单号": "REQ5" } }));
  const kernelRoot = service.options.host.kernelRoot;
  const transcriptPath = join(workspace, "transcript.jsonl");
  const kernel = new KernelHost({ kernelRoot, workspace: cwd, transcriptPath, taskId: id });
  const question = "确认方案 B 的代码？", approval = "代码检视通过";
  const model = new ScriptedModelServer([
    { tool: { name: "AskUserQuestion", input: { purpose: "confirmation", questions: [{ question, options: [approval, "先调整"], recommended: approval }] } } },
    { tool: { name: "bash", input: { command: `python3 '${join(kernelRoot, "scripts/mae-flow.py")}' done` } } },
    { text: "代码检视已通过。" },
  ], "scripted-v1", { linear: true });
  await model.start();
  t.after(() => model.stop());
  const agentDir = join(workspace, "pi-agent");
  mkdirSync(agentDir, { recursive: true });
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  const session = await CloudSession.create({ taskId: id, workspace: cwd, agentDir, provider: "maeflow", model: "scripted-v1",
    gate: new GateService(), humanGate: task.humanGate, currentStep: () => "delivery_review",
    eventLog: new EventLog(join(workspace, "events.jsonl")), transcript: new TranscriptStore(transcriptPath, "main"),
    hostHooks: { preTool: event => kernel.preTool(event), postTool: event => kernel.postTool(event), flush: () => kernel.flush() },
  });
  t.after(() => session.dispose());
  const { waiting } = await session.start("请检视方案 B");
  assert.ok(waiting, readFileSync(join(workspace, "events.jsonl"), "utf8"));
  assert.equal(git(remote, "rev-parse", "work"), sha);
  const resolved = task.humanGate.resolve(waiting.waiting_id, { stateVersion: waiting.state_version,
    decision: approval, answers: { [question]: approval }, decidedBy: "owner" });
  assert.equal((await session.resumeWithDecision(resolved)).status, "turn_finished");
  assert.equal(JSON.parse(readFileSync(statePath, "utf8")).step_heads.push, head);
  assert.equal(service.recordActiveFeedbackResult(task), undefined);
  assert.equal(JSON.parse(readFileSync(statePath, "utf8")).current, "external_verify");
  assert.equal((await service.pushFromHost(task, "work", head)).sha, head);
  assert.equal(git(remote, "rev-parse", "work"), head);
});

for (const recover of [false, true]) test(`#698 已闭环工作台意见退出原批次并允许阶段性推送（恢复=${recover}）`, async t => {
  const f = await fixture(t);
  seedContinuousReview(f);
  const { service, task, cwd, remote, sha, id, workspace } = f;
  const store = service.annotations(task);
  const note = store.add({ author: "owner", artifact: "rule", file: "rule", line: 1,
    anchor: "old", note: "修正测试边界", kind: "code" });
  store.markSent([note.id], "review_repair", "owner");
  store.respond(note.id, { revision: 0, outcome: "fixed", summary: "已修正测试边界" });
  const reviews = join(workspace, "reviews");
  mkdirSync(reviews, { recursive: true });
  const material = join(reviews, "local-annotations.json");
  writeFileSync(material, JSON.stringify({ annotations: [note] }));
  const items = [{ id: note.id, source: "workspace", source_id: note.id, source_revision: 0,
    summary: note.note, kind: "code_review", verification: "owner", material }];
  service.openFeedbackBatch(task, "workspace", items);
  writeFileSync(join(cwd, "rule"), "new\n");
  git(cwd, "add", "rule"); git(cwd, "commit", "-qm", "fix test boundary");
  const head = git(cwd, "rev-parse", "HEAD");
  service.openFeedbackBatch(task, "workspace", items);
  const statePath = join(cwd, ".mae-flow.json");
  const state = JSON.parse(readFileSync(statePath, "utf8"));
  writeFileSync(statePath, JSON.stringify({ ...state, current: "build" }));
  const decision = { revision: 0, outcome: "fixed" as const, reason: "已经检查" };
  if (recover) {
    store.resolveAsOwner(note.id, "owner", decision);
    await service.stopTaskContainer(task, "测试恢复");
    task.summary.status = "failed";
    assert.equal(service.retry(id, "owner").status, "queued");
  } else {
    service.verifyAnnotation(id, note.id, "owner", false, decision);
  }
  const view = JSON.parse(readFileSync(material, "utf8")).annotations[0];
  assert.equal(view.status, "verified");
  assert.equal(view.needs_owner_closure, false);
  const saved = readFileSync(statePath, "utf8");
  const closed = JSON.parse(saved);
  assert.deepEqual(closed.delivery_loop.batches.map((batch: any) => batch.status), ["closed", "closed"]);
  assert.ok(closed.delivery_loop.batches.every((batch: any) => batch.closed_at));
  assert.deepEqual(closed.delivery_loop.close_events, []);
  assert.equal(closed.delivery_loop.active_batch_id, "");
  assert.equal(closed.current, "build");
  service.openFeedbackBatch(task, "workspace", items);
  assert.equal(readFileSync(statePath, "utf8"), saved);

  task.pendingOwnerMessages = [{ id: "inspection-note", text: "请把已核对的结果告诉我" }];
  assert.equal(git(remote, "rev-parse", "work"), sha);
  const host = service.taskHostRuntime(task);
  host.allowPush = async () => true;
  host.preparePush = undefined;
  const push = createTaskHostTools(host).find(tool => tool.name === "task_control")!;
  const queued = await push.execute("push-reviewed-work", { action: "push", reason: "发布已核对的修改" },
    new AbortController().signal, undefined, {} as never);
  assert.match(JSON.stringify(queued), /queued/);
  await finishTaskHostOperation(host);
  const operation = new TaskHostLedger(task.summary).read().operations.at(-1);
  assert.equal(operation?.state, "succeeded", operation?.result);
  assert.equal(operation?.push_receipt?.sha, head);
  assert.ok(task.pendingMainSteers.some((text: string) => text.includes("push-reviewed-work succeeded")));
  assert.equal(git(remote, "rev-parse", "work"), head);
});

test("#698 闭环当前批次保留 Agent 原回执，下一批继续处理", async t => {
  const f = await fixture(t);
  seedContinuousReview(f);
  const { service, task, cwd, workspace, id } = f;
  const store = service.annotations(task);
  const open = (summary: string) => {
    const note = store.add({ author: "owner", artifact: "rule", anchor: "old", note: summary });
    store.markSent([note.id], "review_repair", "owner");
    const batch = service.openFeedbackBatch(task, "workspace", [
      { id: note.id, source: "workspace", source_id: note.id, source_revision: 0,
        kind: "code_review", summary, verification: "owner" },
    ]);
    return { note, batch };
  };
  const first = open("修正第一条"), second = open("核对第二条");
  const report = "修改已完成";
  store.respond(first.note.id, { revision: 0, outcome: "fixed", summary: report });
  recordKernelFeedbackResult({ host: service.options.host, cwd, workspace, taskId: id,
    batchId: first.batch.batch_id, changed: true,
    results: [{ id: first.batch.items[0].id, status: "fixed", summary: report }] });
  const kernelState = () => JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf8"));
  assert.equal(kernelState().current, "external_verify");
  service.verifyAnnotation(id, first.note.id, "owner", false, { revision: 0, outcome: "fixed", reason: "已核对" });
  const state = kernelState();
  assert.equal(state.current, "feedback_triage");
  assert.equal(state.delivery_loop.active_batch_id, second.batch.batch_id);
  assert.deepEqual(state.delivery_loop.batches.map((batch: any) => batch.status), ["closed", "repairing"]);
  assert.equal(state.delivery_loop.batches[0].results[0].summary, report);
  assert.equal(store.list().find((item: { id: string }) => item.id === second.note.id).status, "sent");
});

test("B 未处理完时平台合入 A，记录真实合入并保留待处理提示", async t => {
  const f = await fixture(t);
  seedContinuousReview(f);
  const { service, task, cwd, sha, id } = f;
  await service.interrupt(id, "验收要求改成 B", "owner");
  await service.settleMergeState(task, "merged", sha);
  assert.equal(task.summary.status, "completed", task.summary.detail);
  assert.match(task.summary.detail, /已合入，最新修改要求仍待处理/);
  assert.equal(JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf8")).current, "end");
  await assert.rejects(service.interrupt(id, "继续 B", "owner"), /已合入.*继续修改/);
});

test("插话后原容器保留临时文件，Agent 能提交并由宿主推送到真实 Git 远端", async t => {
  const image = process.env.MFC_REAL_BUILD_IMAGE;
  const { service, task, id, workspace, cwd, container, remote, sha, green, tick } = await fixture(t, image);
  const marker = image ? "/tmp/mfc-677-validation" : ".git/mfc-677-validation";
  const model = new ScriptedModelServer([
    { tool: { name: "bash", input: { command: "touch .git/ready; while [ ! -e .git/proceed ]; do sleep 0.1; done" } } },
    { tool: { name: "bash", input: { command: `echo new > rule && grep -qx new rule && echo tested > ${marker}` } } },
    { text: "定向检查已通过，准备提交。" },
    { tool: { name: "bash", input: { command: `grep -qx tested ${marker} && git add rule && git commit -qm fix` } } },
    { text: "已提交。" },
  ], "scripted-v1", { linear: true });
  await model.start();
  t.after(() => model.stop());
  const agentDir = join(workspace, "pi-agent");
  mkdirSync(agentDir, { recursive: true });
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  writeFileSync(join(cwd, ".mae-flow.json"), JSON.stringify({ current: "delivery_watch" }));
  const driver = task.driver = await CloudSession.create({
    taskId: id, workspace: cwd, agentDir, provider: "maeflow", model: "scripted-v1",
    eventLog: new EventLog(join(workspace, "events.jsonl")), transcript: new TranscriptStore(join(workspace, "transcript.jsonl"), "main"),
    gate: new GateService(), humanGate: task.humanGate,
    bashOperations: { exec: async (command, dir, options) => (await service.activeTaskContainer(task)).exec(command, dir, options) },
  });
  const turn = driver.start("核对现场，按责任人的要求修改。");
  const deadline = Date.now() + 20_000;
  while (!existsSync(join(cwd, ".git/ready")) && Date.now() < deadline) await delay(25);
  try {
    assert.ok(existsSync(join(cwd, ".git/ready")), "Agent 已开始执行第一条命令");
    await service.interrupt(id, "把 rule 改成 new 并验证、提交", "owner");
    await green();
  } finally { writeFileSync(join(cwd, ".git/proceed"), "1"); }
  const outcome = await turn;
  assert.equal(outcome.status, "turn_finished");
  assert.equal(readFileSync(join(cwd, "rule"), "utf8").trim(), "new");
  assert.equal(git(cwd, "rev-parse", "HEAD"), sha);
  assert.equal(driver.isIdle, true);
  await green();
  assert.equal(task.driver, driver);
  assert.equal(task.container, container);
  assert.equal(git(remote, "show", "work:rule"), "old");
  // 交接时真实调用宿主传输，流水线和 MR 对端不依赖私有网络。
  service.tryDeliver = async () => {
    const receipt = await service.pushFromHost(task, "work", git(cwd, "rev-parse", "HEAD"));
    projectPushReceipt(task.summary, receipt);
    task.summary.status = "verifying";
    await green();
  };
  service.effectivePlatformUrl = () => "http://127.0.0.1";
  service.ensureMergeWatch = () => {};
  await service.settle(task, Promise.resolve(outcome), task.controlEpoch);
  assert.ok(model.requests.some(request => JSON.stringify(request.messages).includes("只提交确实要交付的文件")));
  assert.equal(task.pendingOwnerMessages?.length, 0);
  assert.equal(task.summary.status, "await_merge", task.summary.detail);
  assert.equal(git(remote, "show", "work:rule"), "new");
  assert.equal(task.summary.delivery.git_push.sha, git(remote, "rev-parse", "work"));
  assert.equal(verificationOwner(task, task.summary.delivery.git_push.sha)(), true);
  assert.equal(task.container, container);
  await tick();
  await tick(grace + 50);
  assert.equal(task.container, undefined);
  if (image) t.diagnostic(`Docker ${image}，远端 ${sha.slice(0, 10)} → ${task.summary.delivery.sha.slice(0, 10)}`);
});

for (const containerPresent of [true, false]) {
  test(`已推送版本通过时，未提交的修改仍归原会话（容器${containerPresent ? "保留" : "已停止"}）`, async t => {
    const { service, task, container, cwd, sha } = await fixture(t, process.env.MFC_REAL_BUILD_IMAGE);
    if (!containerPresent) { await container.stop(); task.container = undefined; }
    const kernelRoot = join(process.cwd(), "kernel");
    service.options.host = { kernelRoot, python: "python3", continuousReview: true };
    delete service.recordPipelineEvidence;
    writeFileSync(join(cwd, ".mae-flow.json"), JSON.stringify({
      current: "delivery_watch", revision: 3, config: { "分支名": "work", "基线分支": "main" },
      execution_contract: { schema: "mae-flow-execution/1", host: "cloud", compile: "pipeline",
        ut_write: "agent", ut_run: "pipeline", codecheck: "pipeline", git_push: "host", continuous_review: true, source: "order" },
      step_heads: { branch_create: sha, delivery_watch: sha }, quality: { external_verification: { verdict: "PASS", sha } },
      history: [], initial_dirty: [],
    }));
    sealPipelineLifecycle({ cwd, workspace: task.summary.workspace, taskId: task.summary.id, kernelRoot });
    writeFileSync(join(cwd, "rule"), "work in progress");
    task.summary.status = "running";
    const driver = task.driver = { isIdle: true, takeUndeliveredSteers: () => [], dispose() {}, async abort() {} };
    const host = service.taskHostRuntime(task);
    await host.release("trigger_pipeline");
    assert.equal(await host.acceptPipeline(sha, { sha, status: "success" }), false);
    assert.equal(task.summary.status, "running");
    assert.equal(task.retainedSession.driver, driver);
    assert.equal(git(cwd, "status", "--porcelain", "--", "rule"), "M rule");
  });
}

for (const action of ["sync_branch", "retry_verification", "push"] as const) {
  test(`宿主拒绝 ${action} 后，原容器里的临时文件和宿主修改都还在`, async t => {
    const image = process.env.MFC_REAL_BUILD_IMAGE;
    const { service, task, cwd, container } = await fixture(t, image);
    const marker = image ? "/tmp/mfc-677-rejected" : ".git/mfc-677-rejected";
    await container.exec(`echo saved > ${marker}`, cwd, { onData() {} });
    writeFileSync(join(cwd, "rule"), "still editing");
    if (action === "sync_branch") git(cwd, "add", "rule");
    writeFileSync(join(cwd, ".mae-flow.json"), JSON.stringify({ current: "build", config: { "分支名": "work", "基线分支": "main" } }));
    task.summary.status = "running";
    task.driver = { isIdle: true, takeUndeliveredSteers: () => [], dispose() {}, async abort() {} };
    if (action === "push") {
      service.existingMergeRequestAllowsDelivery = async () => { task.summary.detail = "MR 已关闭"; return false; };
    }
    const host = service.taskHostRuntime(task);
    await queueTaskHostOperation(host, "test", { action, reason: "请求宿主操作" });
    await service.finishHostAction(task);
    const op = new TaskHostLedger(task.summary).read().operations.at(-1)!;
    assert.equal(op.state, "failed");
    assert.match(op.result!, { sync_branch: /请先核对暂存区/, retry_verification: /未配置宿主验证/, push: /MR 已关闭/ }[action]);
    assert.equal(readFileSync(join(cwd, "rule"), "utf8"), "still editing");
    assert.equal(task.container === container, true, "应保留原容器");
    const next = await service.activeTaskContainer(task);
    const result = await next.exec(`grep -qx saved ${marker}`, cwd, { onData() {} });
    assert.equal(result.exitCode, 0);
  });
}

test("分支同步遇到仍在执行的容器命令，保留命令和原容器", async t => {
  const { service, task, cwd, container } = await fixture(t);
  const host = service.taskHostRuntime(task);
  const abort = new AbortController();
  const running = container.exec("__MFC_HOLD__", cwd, { onData() {}, signal: abort.signal });
  try {
    await assert.rejects(host.syncBranch("work", "main"), /工作区还有正在执行的操作/);
    assert.equal(task.container, container);
    assert.equal(container.hasActiveProcesses, true);
  } finally {
    abort.abort();
    await running;
  }
});

test("检查 Git 期间收到插话，负责人立即取得原容器，迟到的回收不能停止它", async t => {
  const { service, task, id, container, green, tick } = await fixture(t);
  await green();
  await tick();
  let resume!: () => void, scanning!: () => void;
  const started = new Promise<void>(resolve => { scanning = resolve; });
  const resumeScan = new Promise<void>(resolve => { resume = resolve; });
  const read = service.prePushDirtyPaths.bind(service);
  service.prePushDirtyPaths = async (...args: unknown[]) => { scanning(); await resumeScan; return read(...args); };
  const checking = tick(grace);
  await started;
  try {
    await service.interrupt(id, "补测退货，不要丢掉现有环境", "owner");
    assert.equal(task.summary.status, "queued");
  } finally { resume(); }
  await checking;
  assert.equal(task.container, container);
  assert.equal(await service.activeTaskContainer(task), container);
  assert.match(task.pendingMainSteers.join("\n"), /补测退货/);
});

test("已开始停止空闲容器时，新命令等删除完成，只启动一个替代容器", async t => {
  const { service, task, container, green, tick } = await fixture(t);
  await green();
  await tick();
  let resume!: () => void, stopping!: () => void;
  const started = new Promise<void>(resolve => { stopping = resolve; });
  const resumeStop = new Promise<void>(resolve => { resume = resolve; });
  const stop = container.stop.bind(container);
  container.stop = async () => { stopping(); await resumeStop; await stop(); };
  const releasing = tick(grace);
  await started;
  const first = service.activeTaskContainer(task), second = service.activeTaskContainer(task);
  resume();
  await releasing;
  const reopened = await first;
  assert.notEqual(reopened, container);
  assert.equal(await second, reopened);
  assert.equal(task.container, reopened);
});

test("执行器已确认老容器停止时，下次取用重建，保留工作区文件", async t => {
  const { service, task, container, cwd } = await fixture(t, process.env.MFC_REAL_BUILD_IMAGE);
  writeFileSync(join(cwd, "rule"), "尚未提交");
  await container.stop();
  // 测试执行器不提供 Docker 的生命周期属性。
  if (container.isAlive === undefined) Object.defineProperty(container, "isAlive", { value: false });
  const replacement = await service.activeTaskContainer(task);
  assert.notEqual(replacement, container);
  assert.equal(readFileSync(join(cwd, "rule"), "utf8"), "尚未提交");
});

test("已有等待合入任务：仍在收尾的会话保留，真正无人使用的旧会话才回收", async t => {
  const { task, container, green, tick } = await fixture(t);
  await green();
  let disposed = false;
  const driver = task.driver = { isIdle: true, pendingSteers: () => [], dispose: () => { disposed = true; } };
  task.settlingDriver = driver;
  await tick();
  await tick(grace + 500);
  assert.equal(disposed, false);
  assert.equal(task.container, container);
  task.settlingDriver = undefined;
  await tick();
  await tick(grace + 500);
  assert.equal(disposed, true);
  assert.equal(task.container, undefined);
});

for (const included of [true, false]) {
  test(`接管期间 MR 已合入，交回后核对干净工作区里${included ? "已发布" : "未发布"}的新提交`, async t => {
    const { service, task, cwd, remote, sha } = await fixture(t);
    writeFileSync(join(cwd, "rule"), "接手后提交的内容\n");
    git(cwd, "commit", "-qam", "接手后继续修改");
    const head = git(cwd, "rev-parse", "HEAD");
    if (included) git(cwd, "push", remote, "work");
    const merged = git(remote, "rev-parse", "work");
    assert.equal(merged, included ? head : sha);
    Object.assign(task.summary.delivery, { mr_state: "已合入", merged_sha: merged, takeover_remote_end: "merged" });
    await service.settleAfterTakeover(task, "merged");
    assert.equal(git(cwd, "rev-parse", "HEAD"), head);
    assert.equal(readFileSync(join(cwd, "rule"), "utf8"), "接手后提交的内容\n");
    if (included) {
      assert.equal(task.summary.status, "completed");
      assert.equal(task.summary.delivery.takeover_remote_end, undefined);
    } else {
      assert.equal(task.summary.status, "verifying");
      assert.equal(task.summary.delivery.takeover_remote_end, "merged");
      assert.match(task.summary.delivery.stalled, /未确认包含当前本地提交/);
    }
  });
}
