/**
 * 三种反馈来源的逐条回执都必须能登记进真内核——不是只有流水线那条。
 *
 * 2026-09-02 修掉 canonical() 把 undefined 键签进摘要的 bug 之后,用户追问
 * "是不是没别的问题了"。空口不算数:工作台批注(Cloud 平台的检视意见)和
 * MR 讨论(检视人意见)各自拼回执的代码路径不同——批注走 annotations.jsonl
 * 的 response,MR 走 review_replies.md——这里让 taskService 真实的
 * recordActiveFeedbackResult 对着真内核各走一遍,登记成功才算数。
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { TaskService } from "../src/taskService.ts";
import { FakeLubanServer, Notifier } from "../src/notifier.ts";
import { FeedbackStore } from "../src/feedbackStore.ts";
import { AnnotationStore } from "../src/annotations.ts";
import { KERNEL_UNAVAILABLE, openKernelFeedback } from "../src/kernelDelivery.ts";
import { discussionRevision, observeMrDiscussions } from "../src/mrDiscussions.ts";
import { importExternalReviews } from "../src/externalReviewInbox.ts";
import { sealPipelineLifecycle } from "./kernelHostFixture.ts";
import { withLiveReviewReceipts } from "../src/liveReviewReceipts.ts";
import { createServer } from "node:http";
import { TaskHostLedger, createTaskHostTools, queueTaskHostOperation, finishTaskHostOperation, recoverHostPushProjection } from "../src/taskHostTools.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { GateService } from "../src/gateService.ts";

const KERNEL_ROOT = join(process.cwd(), "kernel");
const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "sources", GIT_AUTHOR_EMAIL: "s@example.com",
  GIT_COMMITTER_NAME: "sources", GIT_COMMITTER_EMAIL: "s@example.com",
};

for (const scenario of ["内核批次", "历史讨论清单", "已排队的有效回复"]) test(`旧 MR 回复在原会话核对后发送（${scenario}）`, async () => {
  const kernelBatch = scenario === "内核批次", alreadyStaged = scenario === "已排队的有效回复";
  const s = await watchingService(`review-handoff-${scenario}`), api = s.service as any;
  const git = (...args: string[]) => execFileSync("git", ["-C", s.cwd, ...args], { encoding: "utf8", env: GIT_ENV }).trim();
  let replies = 0, resumes = 0;
  const repliesPath = join(s.workspace, "review_replies.md");
  const model = new ScriptedModelServer([
    { text: "已完成代码修改。" },
    { tool: { name: "write", input: { path: repliesPath, content: "[d1]\n已补齐实现并核对调用方。\n" } } },
    { text: "已补充 MR 回复。" },
  ], "scripted-v1", { linear: true, beforeScene: ({ index }) => {
    if (index !== 1) return;
    assert.equal(replies, 0);
    const persisted = JSON.parse(readFileSync(join(s.workspace, "task.json"), "utf8"));
    assert.match(persisted.mission, /review_replies\.md[\s\S]*\[d1\]/,
      "补正指令先保存，服务重启可继续交回同一任务");
  } });
  const server = createServer((req, res) => {
    if (req.url?.endsWith("/reply-versioned")) { replies++; req.resume(); res.end(JSON.stringify({ replied: true, resolved: false })); }
    else if (req.url?.startsWith("/mr/discussions?")) res.end(JSON.stringify({ discussions: [{ id: "d1", revision: 1 }] }));
    else if (req.url === "/mr" && req.method === "POST") { req.resume(); res.end(JSON.stringify({ id: 1, url: "https://code/mr/1" })); }
    else if (req.url?.startsWith("/pipeline/status")) res.end(JSON.stringify({ runs: [{
      sha: s.internal.summary.delivery.git_push.sha, status: "success", run_id: "new-run" }] }));
    else { res.statusCode = 404; res.end(); }
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  await model.start();
  try {
    const remote = join(s.workspace, "remote.git");
    git("init", "--bare", "-q", remote); git("checkout", "-qb", "feature");
    git("push", "-q", remote, "master");
    s.internal.summary.repo_url = remote;
    s.internal.summary.status = "running";
    s.internal.summary.delivery = { mr_url: "https://code/mr/1", mr_id: 1,
      loop: { kind: "review", review_source: "platform", review_ids: "d1:r1", state: "repairing" } };
    const oldMission = "MR 上有 1 条检视意见待处理\n[本轮 MR 检视修复目标结束]";
    s.internal.mission = oldMission;
    if (kernelBatch) s.open("handoff", [{ id: "mr:d1", source: "mr_discussion", source_id: "d1", source_revision: 1,
      kind: "code_review", summary: "补齐实现", verification: "reviewer" }]);
    writeFileSync(join(s.cwd, "main.ts"), "export const ready = false;\n");
    git("add", "main.ts"); git("commit", "-qm", "fix review");
    const flow = readState(s.cwd); flow.current = "external_verify";
    writeFileSync(join(s.cwd, ".mae-flow.json"), JSON.stringify(flow)); // 模拟 Agent 已完成本轮编码步骤。
    const oldDraft = kernelBatch ? "[d1]\n原回复\n[d1]\n重复回复\n" : "";
    writeFileSync(repliesPath, oldDraft);
    api.options.delivery = { platformUrl: `http://127.0.0.1:${(server.address() as any).port}`, pollIntervalMs: 100_000 };
    api.ensureMergeWatch = () => {};
    api.existingMergeRequestAllowsDelivery = async () => true;
    api.pollPipeline = async () => {};
    api.queueMainSession = () => { resumes++; };
    const host = api.taskHostRuntime(s.internal);
    host.allowPush = async () => true;
    await queueTaskHostOperation(host, "review-push", { action: "push", reason: "完成检视修复" });
    await finishTaskHostOperation(host);
    const ledger = new TaskHostLedger(s.internal.summary), op = ledger.read().operations[0];
    assert.equal(op.state, "succeeded", op.result);
    assert.equal(resumes, 1);
    assert.equal(replies, 0);
    assert.equal(s.internal.summary.status, "running");
    assert.equal(s.internal.summary.delivery.pipeline_background, true);
    assert.equal(s.internal.mission, oldMission);
    assert.match(s.internal.pendingMainSteers.pop(), /宿主操作 review-push succeeded/);
    assert.equal(git("--git-dir", remote, "rev-parse", "feature"), op.sha);
    ledger.update({ ...op, state: "running" }); // 收据已落盘，工具结果可能尚未传给原会话。
    s.internal.mission += "\n用户：也核对下文档";
    assert.equal(recoverHostPushProjection(s.internal.summary), false);
    assert.equal(ledger.pending()?.id, op.id);
    const recovering = api.taskHostRuntime(s.internal);
    recovering.push = async () => { throw new Error("不应重复传输"); };
    await finishTaskHostOperation(recovering);
    assert.equal(ledger.read().operations[0].state, "succeeded");
    assert.equal(resumes, 2);
    assert.equal(replies, 0);
    assert.match(s.internal.mission, /也核对下文档/);
    assert.match(s.internal.pendingMainSteers.pop(), /宿主操作 review-push succeeded/);
    assert.equal(readFileSync(repliesPath, "utf8"), oldDraft);
    if (alreadyStaged) {
      writeFileSync(repliesPath, "[d1]\n已补齐实现并核对调用方。\n");
      assert.deepEqual(await api.stageReviewReplies(s.internal, op.sha), { ok: true });
      assert.equal(replies, 0);
    }
    const agentDir = join(s.workspace, "mr-reply-agent");
    mkdirSync(agentDir);
    writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
    const events = new EventLog(join(agentDir, "events.jsonl"));
    const driver = await CloudSession.create({
      taskId: s.internal.summary.id, workspace: s.cwd, agentDir, provider: "maeflow", model: "scripted-v1",
      eventLog: events, transcript: new TranscriptStore(join(agentDir, "transcript.jsonl"), "main"),
      gate: new GateService({ workspace: s.workspace, cwd: s.cwd }), humanGate: s.internal.humanGate,
      extraTools: createTaskHostTools(api.taskHostRuntime(s.internal)),
    });
    s.internal.driver = driver;
    await api.settle(s.internal, driver.start("核对当前修订并结束本轮。"));
    if (alreadyStaged) {
      assert.equal(model.requests.length, 1, "已排队的同版本回复由宿主发送，不叫 Agent 重写");
    } else {
      assert.match(JSON.stringify(model.requests[1]), kernelBatch ? /讨论 ID 重复：d1/ : /逐条回复不完整，缺 d1/);
      assert.match(JSON.stringify(model.requests[1]), /review_replies\.md[\s\S]*\[d1\]/);
    }
    assert.equal(events.replay().filter(event => event.kind === "session_started").length, 1);
    if (kernelBatch) {
      const batch = readState(s.cwd).delivery_loop.batches.find((b: any) => b.batch_id === "handoff");
      assert.ok(batch.result_digest, "补交后登记真实内核结果");
    }
    assert.equal(replies, 1, s.internal.summary.detail);
    assert.equal(s.internal.mission, undefined);
    assert.equal(readFileSync(join(s.workspace, "review_replies.md"), "utf8"), "");
    assert.equal(s.internal.summary.status, "await_merge", s.internal.summary.detail);
    assert.equal(readState(s.cwd).current, "delivery_watch");
    ledger.update({ ...op, state: "running", review_handoff: true }); // 旧进程已完成交接，最后一步还没写回操作记录。
    assert.equal(recoverHostPushProjection(s.internal.summary), false);
    assert.equal(ledger.pending(), undefined);
    assert.equal(await finishTaskHostOperation(api.taskHostRuntime(s.internal)), false);
    assert.equal(resumes, 2);
    assert.equal(replies, 1);
  } finally { server.closeAllConnections(); server.close(); await model.stop(); await s.stop(); }
});

test("跨 CI 轮次已答讨论不重复入账；新正文按新意见交办，其他 MR 的回复不算", async () => {
  const s = await watchingService("review-history"), api = s.service as any;
  try {
    s.internal.summary.status = "await_merge";
    s.internal.summary.repo_url = "repo";
    s.internal.summary.delivery = { mr_id: 1, mr_url: "https://code/mr/1", loop: { kind: "ci", state: "verifying" } };
    const outbox = api.deliveryOutbox(s.internal);
    for (const [id, mr] of [["done", 1], ["other", 2]] as const) {
      const entry = outbox.enqueueReviewReply({ discussion_id: id, source_revision: 1, body: "已处理",
        repo: "repo", mr, resolve: false, expected_sha: "a".repeat(40) });
      outbox.markDelivered(entry.id);
    }
    // 发送台账跨 CI/检视轮次保留：已答事实的权威记录仍在账上，按仓+MR 各归各位。
    const delivered = outbox.list().filter((item: any) =>
      item.kind === "review_reply" && item.state === "delivered");
    assert.equal(delivered.length, 2);
    assert.ok(delivered.some((item: any) =>
      item.payload.discussion_id === "done" && String(item.payload.mr) === "1"));
    assert.ok(delivered.some((item: any) =>
      item.payload.discussion_id === "other" && String(item.payload.mr) === "2"));

    // 外部意见一律先入待判断批注等责任人交办（cbe741e 拍板，不再自动派发修复）；
    // 合入监听每轮重新拉取讨论，走的是同一条 importExternalReviews 同步。
    const store = api.annotations(s.internal);
    const scope = "https://code/mr/1";
    const observe = (items: Array<{ id: string; body: string }>) => importExternalReviews(store,
      { scope, mrUrl: scope, owner: "本地用户", items });
    const [note] = observe([{ id: "done", body: "补充要求" }]);
    assert.equal(note.route, "owner_reply");
    assert.equal(note.agent_assigned, undefined, "入账只落待判断批注，不自动派发修复");

    // 责任人已答复后，同一讨论在等检视人点“已解决”期间反复轮询不复活。
    store.replyAsOwner(note.id, "本地用户", "已在 MR 回复中说明", true);
    assert.equal(observe([{ id: "done", body: "补充要求" }]).length, 0);

    // 同一讨论出现新正文 = 新的待判断批注，等责任人重新判断。
    const followUps = observe([{ id: "done", body: "补充要求（检视人追问）" }]);
    assert.equal(followUps.length, 1);

    // 其他 MR 的台账回复不算：mr2 上已答复不抑制 mr1 同名讨论入账。
    assert.equal(observe([{ id: "other", body: "另一条意见" }]).length, 1);
    assert.equal(delivered.length, outbox.list().filter((item: any) =>
      item.kind === "review_reply" && item.state === "delivered").length,
      "重新观察不改动发送台账");
  } finally { await s.stop(); }
});

async function until(probe: () => boolean, what: string, ms = 20_000) {
  const deadline = Date.now() + ms;
  while (!probe()) {
    if (Date.now() > deadline) throw new Error(`等待超时: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const readState = (cwd: string) =>
  JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf-8"));

async function watchingService(label: string) {
  const model = new ScriptedModelServer([{ text: "完成。" }]);
  await model.start();
  const service = new TaskService({
    dataDir: mkdtempSync(join(tmpdir(), `mfc-sources-${label}-`)),
    provider: "maeflow", model: "scripted-v1",
    modelsJson: model.modelsJson(),
  });
  const id = service.create(`反馈来源回执 ${label}`, { account: "worker" }).id;
  const waiting = service.get(id)?.waiting;
  if (waiting?.step === "cloud_requirement_analysis_confirm") {
    const question = (waiting.question.questions as Array<{ question: string }>)[0].question;
    await service.decide(id, { waiting_id: waiting.waiting_id, state_version: waiting.state_version,
      selected_options: { [question]: "需求已确认，进入需求分析" } });
  }
  await until(() => service.get(id)?.status === "completed", "首轮会话收口");
  const internal = (service as any).tasks.get(id);
  const workspace = internal.summary.workspace as string;
  const cwd = join(workspace, "repo");
  mkdirSync(cwd, { recursive: true });
  const git = (...args: string[]) => execFileSync(
    "git", ["-C", cwd, ...args], { encoding: "utf-8", env: GIT_ENV }).trim();
  git("init", "--quiet", "-b", "master");
  writeFileSync(join(cwd, "main.ts"), "export const ready = true;\n");
  git("add", "main.ts");
  git("commit", "--quiet", "-m", "baseline");
  const head = git("rev-parse", "HEAD");
  writeFileSync(join(cwd, ".mae-flow.json"), JSON.stringify({
    current: "delivery_watch", revision: 3,
    execution_contract: {
      schema: "mae-flow-execution/1", host: "cloud",
      compile: "pipeline", ut_write: "agent", ut_run: "pipeline",
      codecheck: "pipeline", git_push: "host",
      continuous_review: true, source: "order",
    },
    config: { "分支名": "feature", "基线分支": "master" },
    step_heads: { branch_create: head, delivery_watch: head },
    quality: { external_verification: { verdict: "PASS", sha: head } },
    history: [], initial_dirty: [],
  }));
  internal.cwd = cwd;
  sealPipelineLifecycle({ cwd, workspace, taskId: id, kernelRoot: KERNEL_ROOT });
  (service as any).options.host = {
    kernelRoot: KERNEL_ROOT, python: "python3", continuousReview: true,
  };
  const open = (batchId: string, items: Array<Record<string, unknown>>) => {
    openKernelFeedback({
      host: { kernelRoot: KERNEL_ROOT }, cwd, workspace,
      batch: {
        schema: "mae-flow-feedback-batch/1",
        batch_id: batchId, task_id: id, base_sha: head,
        opened_at: new Date().toISOString(),
        items: items as any,
      },
    });
    (service as any).syncFeedbackStoreFromKernel(internal);
  };
  const stop = async () => {
    await service.cancel(id, "tester").catch(() => undefined);
    await service.shutdown();
    await model.stop();
  };
  return { service, internal, workspace, cwd, open, stop };
}

test("task-4 形态：四条文件回执、三条已发送、一条草稿，运行中登记后可交还真内核", async () => {
  const { service, internal, workspace, cwd, open, stop } = await watchingService("live-workspace");
  try {
    const store = new AnnotationStore(join(workspace, "annotations.jsonl"));
    const items = [1, 2, 3, 4].map((line) => store.add({ author: "reviewer",
      artifact: "main.ts", file: "main.ts", line, anchor: "ready", note: "补充空值处理", kind: "code" }));
    store.markSent(items.slice(0, 3).map((a) => a.id), "review_repair");
    open("fb-live", [{ id: `ws:${items[0].id}`, source: "workspace", source_id: items[0].id,
      source_revision: 0, kind: "code", summary: items[0].note, verification: "author" }]);
    internal.summary.delivery = { loop: { review_source: "workspace", state: "repairing",
      workspace_review_annotation_ids: items.map((a) => a.id) } };
    writeFileSync(join(cwd, "main.ts"), "export const ready = false;\n");
    execFileSync("git", ["add", "main.ts"], { cwd, env: GIT_ENV });
    execFileSync("git", ["commit", "-qm", "repair"], { cwd, env: GIT_ENV });
    const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim();
    mkdirSync(join(workspace, "reviews"), { recursive: true });
    writeFileSync(join(workspace, "reviews/local-receipts.json"), JSON.stringify({ receipts:
      items.map((a) => ({ annotation_id: a.id, revision: 0, outcome: "fixed",
        summary: "已补充空值处理与对应测试", evidence: ["main.ts:1"] })) }));
    const hooks = withLiveReviewReceipts(undefined, { current: () => true,
      files: [join(workspace, "annotations.jsonl"), join(workspace, "reviews/local-receipts.json")],
      list: () => store.list(), consume: () => (service as any).consumeReviewProcessingReceipts(internal), log() {} });
    await hooks.preTool!({ eventId: 1, taskId: internal.summary.id, sessionId: "main", ts: "",
      kind: "tool_requested", payload: { name: "Bash", input: { command: "current" } } });
    assert.ok(store.list().slice(0, 3).every((a) => a.response?.fixed_sha === head));
    assert.equal(store.list()[3].response, undefined);
    assert.equal((service as any).recordActiveFeedbackResult(internal), undefined);
    const batch = readState(cwd).delivery_loop.batches.find((b: any) => b.batch_id === "fb-live");
    assert.ok(batch.result_digest);
    assert.equal(batch.results[0].status, "fixed");
    assert.ok(store.list().every((a) => a.status !== "verified"));
  } finally { await stop(); }
});

test("一条结果登记就提醒当前责任人，其他意见、推送和流水线可以继续", async () => {
  const { service, internal, workspace, stop } = await watchingService("review-ready-notification");
  const luban = new FakeLubanServer();
  await luban.start();
  try {
    service.options.notifier = new Notifier({ endpoint: luban.endpoint });
    internal.summary.status = "running";
    const store = (service as any).annotations(internal) as AnnotationStore;
    const first = store.add({ author: "reviewer", artifact: "main.ts", file: "main.ts", line: 1,
      anchor: "ready", note: "核对空值分支", kind: "code" });
    const second = importExternalReviews(store, { scope: "mr-1", owner: "worker", items: [
      { id: "1", body: "重试前先校验状态", author: "codehub-reviewer", file: "main.ts", line: 1 },
    ] })[0];
    store.assignToAgent(second.id, "worker");
    store.markSent([first.id, second.id], "review_repair", "worker");
    const receiptFile = join(workspace, "reviews/local-receipts.json");
    mkdirSync(join(workspace, "reviews"), { recursive: true });
    const fixed = { annotation_id: first.id, revision: 0, outcome: "fixed",
      summary: "增加空值分支和对应的测试", evidence: ["main.ts:1"] };
    writeFileSync(receiptFile, JSON.stringify({ receipts: [fixed] }));
    const hooks = withLiveReviewReceipts(undefined, { current: () => true,
      files: [store.path, receiptFile], list: () => store.list(),
      consume: () => (service as any).consumeReviewProcessingReceipts(internal), log() {} });
    const tool = { eventId: 1, taskId: internal.summary.id, sessionId: "main", ts: "",
      kind: "tool_finished" as const, payload: { name: "write" } };
    await hooks.postTool!(tool);
    await until(() => luban.messages.length === 1, "首条回执的复检提醒");
    assert.equal(internal.summary.status, "running");
    assert.equal(internal.summary.delivery?.git_push, undefined);
    assert.equal(store.list().find(row => row.id === second.id)?.response, undefined);
    assert.equal(luban.messages[0].account, "worker");
    assert.match(String(luban.messages[0].link), new RegExp(`#thread=${first.id}$`));
    const before = await service.listAnnotationsAsync(internal.summary.id, { username: "worker", can_override: false, can_route_others: true });
    assert.equal(before.closures.find(row => row.id === first.id)?.can_resolve, true);
    assert.equal(before.closures.find(row => row.id === second.id)?.can_resolve, false);

    // 同版回执由文件或其他入口再次提交时，仍只有一条提醒。
    store.respond(first.id, { ...fixed, outcome: "fixed" });
    store.respond(second.id, { outcome: "needs_clarification", summary: "哪个状态允许重试？", evidence: [] });
    assert.equal(service.options.notifier.list().length, 1);
    store.answerClarification(second.id, "只有等待确认时允许");
    store.respond(second.id, { outcome: "not_fixed", summary: "既有等待状态判断覆盖了这个场景", evidence: [] });
    const progress = await hooks.toolResultNote!({ name: "Bash", input: { command: "current" } });
    assert.match(String(progress), /其中 1 条有修改，尚有 0 条待答复/);
    await until(() => luban.messages.length === 2, "MR 意见有了可核对结果");
    assert.match(String(luban.messages[1].link), new RegExp(`#thread=${second.id}$`));
    assert.match(String(luban.messages[1].text), /未修改说明/);
    store.reopen(first.id, "worker", undefined, true);
    store.markSent([first.id], "review_repair", "worker");
    store.respond(first.id, { ...fixed, revision: 1, outcome: "fixed" });
    await until(() => luban.messages.length === 3, "退回后的新一轮结果提醒");
    assert.equal(luban.messages.filter(message => message.link === luban.messages[0].link).length, 2);
  } finally { await stop(); await luban.stop(); }
});

test("工作台批注来源:Agent 逐条回应(不带证据)登记进真内核", async () => {
  const { service, internal, workspace, cwd, open, stop } =
    await watchingService("workspace");
  try {
    const store = new AnnotationStore(join(workspace, "annotations.jsonl"));
    const first = store.add({
      author: "reviewer", artifact: "story.md", file: "story.md", line: 3,
      anchor: "空值分支", note: "空值分支没处理", kind: "doc",
    });
    const second = store.add({
      author: "reviewer", artifact: "main.ts", file: "main.ts", line: 1,
      anchor: "ready", note: "命名不清晰", kind: "code",
    });
    store.markSent([first.id, second.id], "interrupt");
    open("fb-ws", [
      { id: `ws:${first.id}`, source: "workspace", source_id: first.id,
        source_revision: 0, kind: "doc", summary: first.note, verification: "author" },
      { id: `ws:${second.id}`, source: "workspace", source_id: second.id,
        source_revision: 0, kind: "code", summary: second.note, verification: "author" },
    ]);
    // 一条给了证据,一条没给——不给证据是常态,不能因此拒收。
    store.respond(first.id, {
      outcome: "not_fixed", summary: "该路径不可达，已在文档说明", evidence: [],
    });
    store.respond(second.id, {
      outcome: "needs_clarification", summary: "两种命名都合理，需要作者定",
      evidence: ["main.ts:1"],
    });
    const failure = (service as any).recordActiveFeedbackResult(internal);
    assert.match(failure, /工作台/, "需要人工判断时明确说明反馈来源");
    assert.match(failure, /两种命名都合理，需要作者定/,
      "needs_clarification 的具体判断保留在停机原因中");
    assert.doesNotMatch(failure, /该路径不可达，已在文档说明/, "已解释条目不混入待人工原因");
    const batch = readState(cwd).delivery_loop.batches.find(
      (item: any) => item.batch_id === "fb-ws");
    assert.ok(batch.result_digest, "内核已登记本批回执");
    assert.deepEqual(batch.results.map((item: any) => item.status).sort(),
      ["explained", "needs_human"]);
    assert.equal((service as any).recordActiveFeedbackResult(internal), failure,
      "结果重放仍保留真正需要人工判断的意见");
    const shown = service.get(internal.summary.id)?.feedback?.find(item => item.id === `ws:${second.id}`);
    assert.equal(shown?.source, "workspace");
    assert.equal(shown?.summary, second.note);
    assert.match(shown?.resolution ?? "", /两种命名都合理，需要作者定/);
    assert.equal(readState(cwd).current, "feedback_triage");
  } finally {
    await stop();
  }
});

test("缺少 schema 的旧回执仍登记混合反馈，并保留真正需要人工的逐条原因", async () => {
  const { service, internal, workspace, cwd, open, stop } = await watchingService("human-summary");
  const api = service as any;
  try {
    const batchId = "fb-human-summary";
    open(batchId, [
      { id: "pipeline:human", source: "pipeline", source_id: "COMPILE", source_revision: 0,
        kind: "quality_failure", summary: "流水线需要调整测试配置", verification: "机器门禁" },
      { id: "mr:human", source: "mr_discussion", source_id: "discussion-human", source_revision: 0,
        kind: "code_review", summary: "检视人要求更改公共接口", verification: "reviewer" },
      { id: "build:explained", source: "build_fix", source_id: "build-explained", source_revision: 0,
        kind: "quality_failure", summary: "旧配置告警", verification: "机器门禁" },
    ]);
    const results = [
      { id: "pipeline:human", status: "needs_human", summary: "目标分支 UT 要求需要仓库管理员确认。" },
      { id: "mr:human", status: "needs_human", summary: "检视人要求修改接口，调用契约需要作者决定。" },
      { id: "build:explained", status: "explained", summary: "这条已解释，无需人工处理。" },
    ];
    writeFileSync(api.feedbackResultPath(internal, batchId), JSON.stringify({ batch_id: batchId, results }));
    const failure = api.recordActiveFeedbackResult(internal);
    assert.match(failure, /流水线.*目标分支 UT 要求需要仓库管理员确认/);
    assert.match(failure, /MR.*检视人要求修改接口，调用契约需要作者决定/);
    assert.doesNotMatch(failure, /这条已解释|旧配置告警/);
    const recorded = readState(cwd).delivery_loop.batches.find((batch: any) => batch.batch_id === batchId);
    assert.equal(recorded.status, "needs_human", "展示原因不能替代人工裁决或自动放行");
    assert.deepEqual(recorded.results.map(({ id, status, summary }: any) => ({ id, status, summary })), results);
    assert.equal(service.get(internal.summary.id)?.feedback?.find(item => item.id === "build:explained")?.status,
      "awaiting_verification", "首次登记的已解释条目等待核验，不跟着整批人工待办或自动闭环");
    assert.equal(api.recordActiveFeedbackResult(internal), failure, "结果已登记后的重放显示同一份具体原因");
    const projected = service.get(internal.summary.id)?.feedback ?? [];
    assert.equal(projected.find(item => item.id === "build:explained")?.status, "awaiting_verification");
    for (const result of results.filter(result => result.status === "needs_human")) {
      assert.equal(projected.find(item => item.id === result.id)?.resolution, result.summary);
    }
    rmSync(join(workspace, "feedback", "index.jsonl"));
    assert.equal(api.recordActiveFeedbackResult(internal), failure, "展示来自权威逐条结果，不依赖可重建索引是否存在");
    const restored = service.get(internal.summary.id)?.feedback ?? [];
    assert.equal(restored.find(item => item.id === "build:explained")?.status, "awaiting_verification",
      "索引恢复后的逐条状态与首次登记一致");
    for (const result of results.filter(result => result.status === "needs_human")) {
      assert.equal(restored.find(item => item.id === result.id)?.resolution, result.summary);
    }
    assert.equal(readState(cwd).current, "feedback_triage");
  } finally { await stop(); }
});

test("Build-Fix 缺失、空文件和损坏回执都可接回 Agent，自动补正有上限", async () => {
  // 私有网络 task-38 实锤:prepush 校验失败登记了 build_fix 批次,12:29 建批、
  // 12:48 部署重启,Agent 一次都没被拉起来处理过。恢复时读不到 result json
  // 就报"Agent 没有留下本批逐条反馈回执"并停摆等人——可 Agent 压根没机会写。
  const { service, internal, open, stop } = await watchingService("buildfix");
  try {
    open("fb-bf", [
      { id: "build_fix:c1:r0", source: "build_fix", source_id: "c1",
        source_revision: 0, kind: "quality_failure",
        summary: "编译未通过：报告中的命令没有在本会话真实成功执行",
        verification: "机器门禁" },
    ]);
    const missing = (service as any).recordActiveFeedbackResult(internal);
    assert.match(missing, /本批逐条反馈回执尚未落盘/);
    assert.match(missing, /尚未登记逐条处理结果/);
    assert.doesNotMatch(missing, /Agent 没有留下/,
      "没给过机会就别说人家没留下");
    const path = (service as any).feedbackResultPath(internal, "fb-bf");
    writeFileSync(path, "");
    assert.equal((service as any).recordActiveFeedbackResult(internal), missing,
      "旧版本预建的零字节文件表示尚未登记");

    // 恢复路径:不停摆,重新派给修复会话,清单随使命带上。
    internal.summary.status = "verifying";
    internal.summary.delivery = {
      mr_state: "验证中",
      waiting_on: `${KERNEL_UNAVAILABLE}：登记回执时内核未就绪`,
    };
    (service as any).persist(internal);
    await (service as any).runDeliveryRecovery(internal, internal.controlEpoch);
    assert.equal(internal.summary.status, "queued",
      "这批还没人处理过,应该重新派单");
    assert.equal(internal.summary.delivery.stalled, undefined,
      "不能停摆等人");
    assert.match(String(internal.mission ?? ""), /尚未登记逐条处理结果/);
    assert.match(String(internal.mission ?? ""), /build_fix:c1:r0/,
      "使命里要带上本批反馈清单");

    // 可修复的旧格式问题也回到 Agent，并留下具体原因与本批 ID。
    internal.summary.status = "verifying";
    internal.summary.delivery = {
      mr_state: "验证中",
      waiting_on: `${KERNEL_UNAVAILABLE}：登记回执时内核未就绪`,
    };
    writeFileSync(path, "{ 不是 JSON");
    const broken = (service as any).recordActiveFeedbackResult(internal);
    assert.match(broken, /无法读取/);
    assert.doesNotMatch(broken, /尚未落盘/);
    await (service as any).runDeliveryRecovery(internal, internal.controlEpoch);
    assert.equal(internal.summary.status, "queued");
    assert.equal(internal.summary.delivery.stalled, undefined);
    assert.match(internal.mission, /不是完整的 JSON[\s\S]*task_feedback_result[\s\S]*build_fix:c1:r0/);

    internal.summary.status = "verifying";
    internal.summary.delivery.waiting_on = `${KERNEL_UNAVAILABLE}：登记回执时内核未就绪`;
    await (service as any).runDeliveryRecovery(internal, internal.controlEpoch);
    assert.equal(internal.summary.status, "verifying",
      "给过同批自修机会后保留现场，避免无限重派");
    assert.match(internal.summary.delivery.stalled, /不是完整的 JSON/);
  } finally {
    await stop();
  }
});

test("MR 检视人意见来源:review_replies.md 逐条回复登记进真内核", async () => {
  const { service, internal, workspace, cwd, open, stop } =
    await watchingService("mr");
  try {
    open("fb-mr", [
      { id: "mr:d-1", source: "mr_discussion", source_id: "d-1", source_revision: 0,
        kind: "code_review", summary: "请补空值分支", verification: "reviewer" },
      { id: "mr:d-2", source: "mr_discussion", source_id: "d-2", source_revision: 0,
        kind: "code_review", summary: "日志级别过高", verification: "reviewer" },
    ]);
    const retry = (service as any).activeFeedbackReceiptInstructions(internal);
    assert.ok(retry.includes(JSON.stringify(join(workspace, "review_replies.md"))));
    assert.match(retry, /\[d-1\]/);
    assert.match(retry, /\[d-2\]/);
    assert.doesNotMatch(retry, /\[mr:d-1\]/);
    writeFileSync(join(workspace, "review_replies.md"), "[d-1] 已修改\n[d-1] 不修改\n[d-2] 已降低日志级别");
    assert.match((service as any).recordActiveFeedbackResult(internal), /ID 重复/);
    assert.equal(readState(cwd).delivery_loop.batches[0].result_digest, undefined);
    writeFileSync(join(workspace, "review_replies.md"), [
      "[d-1] 已补空值分支，见 main.ts 第 3 行。",
      "[d-2]",
      "已降为 debug 级别。",
      "",
    ].join("\n"));
    const failure = (service as any).recordActiveFeedbackResult(internal);
    assert.equal(failure, undefined, `登记不该失败:${failure}`);
    const batch = readState(cwd).delivery_loop.batches.find(
      (item: any) => item.batch_id === "fb-mr");
    assert.ok(batch.result_digest, "内核已登记本批回执");
    assert.equal(batch.results.length, 2);
    assert.ok(batch.results.every((item: any) => item.status === "explained"));
  } finally {
    await stop();
  }
});

test("MR 部分回复已发送后补交，不把旧讨论正文混进新回复", async () => {
  const { service, internal, workspace, cwd, stop } = await watchingService("partial-mr");
  try {
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim();
    internal.summary.repo_url = "https://code.example.invalid/repo.git";
    internal.summary.delivery = { loop: { kind: "review", review_source: "mr_discussion",
      review_ids: "d-new:r0,d-old:r0", replied_ids: "d-old:r0" } };
    (service as any).prePushRevision = async () => ({ sha });
    writeFileSync(join(workspace, "review_replies.md"), "[d-new] 新讨论的回复\n[d-old] 已发送的旧回复");
    assert.deepEqual(await (service as any).stageReviewReplies(internal, undefined, true), { ok: true });
    assert.equal((service as any).deliveryOutbox(internal).list().length, 0, "预检不能提前入账或发送");
    assert.match(readFileSync(join(workspace, "review_replies.md"), "utf8"), /新讨论的回复/);
    assert.deepEqual(await (service as any).stageReviewReplies(internal), { ok: true });
    const entries = (service as any).deliveryOutbox(internal).list();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].payload.discussion_id, "d-new");
    assert.equal(entries[0].payload.body, "新讨论的回复");
  } finally { await stop(); }
});

test("流水线回执逐项给出批次、容器格式、ID 错误，准确回执才登记", async () => {
  const { service, internal, cwd, open, stop } = await watchingService("pipeline-id");
  try {
    const id = `pipeline:${"94746097".padEnd(40, "a")}:CODECHECK+COMPILE:r0@${"94746097".padEnd(40, "a")}`;
    const summary = "FAILED stage=CodeCCP2.0 job=CodeCCP2.0\n【质量门禁指标】请核对";
    open("fb-pipeline-id", [{ id, source: "pipeline", source_id: "CODECHECK+COMPILE",
      source_revision: 0, kind: "quality_failure", summary, verification: "机器门禁" }]);
    const instructions = (service as any).activeFeedbackReceiptInstructions(internal) as string;
    assert.match(instructions, /task_feedback_result/);
    assert.ok(instructions.includes(JSON.stringify(id)));
    assert.doesNotMatch(instructions, /"schema"|"batch_id"/);
    const receipt = { batch_id: "fb-pipeline-id", results: [] as Array<Record<string, string>> };
    const path = (service as any).feedbackResultPath(internal, "fb-pipeline-id");
    writeFileSync(path, JSON.stringify({ batch_id: "another-batch", results: {} }));
    assert.match((service as any).recordActiveFeedbackResult(internal), /batch_id 不匹配[\s\S]*results 缺失或不是数组/);
    const check = () => {
      writeFileSync(path, JSON.stringify(receipt));
      return (service as any).recordActiveFeedbackResult(internal);
    };
    receipt.results[0] = { id: id + "：" + summary.split("\n")[0], status: "explained",
      summary: "已核对流水线原始报告，需重新执行检查", evidence: "流水线报告" };
    assert.match(check(), /不属于当前批次[\s\S]*还需登记/);
    assert.equal(readState(cwd).delivery_loop.batches[0].result_digest, undefined);
    receipt.results[0].id = id;
    receipt.results.push({ ...receipt.results[0] });
    assert.match(check(), /反馈 ID .* 重复/);
    receipt.results.pop();
    assert.equal(check(), undefined);
    assert.ok(readState(cwd).delivery_loop.batches[0].result_digest);
  } finally { await stop(); }
});

test("#691 旧任务点重跑时先补登记已有回执，损坏时保留原批次交回 Agent", async () => {
  const { service, internal, cwd, open, stop } = await watchingService("691-manual");
  const api = service as any, batchId = "fb-691-old";
  try {
    open(batchId, [{ id: "build:691-old", source: "build_fix", source_id: "build-old",
      source_revision: 0, kind: "quality_failure", summary: "核对构建记录", verification: "pipeline" }]);
    const path = api.feedbackResultPath(internal, batchId);
    const oldFailure = "逐条反馈回执的 schema、batch_id 或 results 不正确";
    const stall = () => {
      internal.summary.status = "verifying";
      internal.summary.delivery = { stalled: oldFailure, waiting_on: oldFailure,
        loop: { kind: "ci", round: 2, state: "halted", feedback_receipt_retry_for: batchId } };
    };
    stall();
    writeFileSync(path, "{");
    assert.equal(service.retry(internal.summary.id).status, "queued");
    assert.match(internal.mission, /不是完整的 JSON[\s\S]*task_feedback_result/);
    assert.equal(internal.summary.delivery.loop.round, 2);
    assert.equal(internal.summary.delivery.stalled, undefined);

    stall();
    writeFileSync(path, JSON.stringify({ batch_id: batchId, results: [
      { id: "build:691-old", status: "explained", summary: "已复核构建记录" },
    ] }));
    service.retry(internal.summary.id);
    assert.ok(readState(cwd).delivery_loop.batches[0].result_digest);
    assert.equal(internal.summary.delivery.stalled, undefined);
  } finally { await stop(); }
});

test("#691 Pi 收到旧回执错误和工具失败原因，原会话补齐混合反馈并登记进内核", async () => {
  const { service, internal, workspace, cwd, open, stop } = await watchingService("691-live");
  const api = service as any;
  const batchId = "fb-691";
  const pipeline = { feedback_id: "pipeline:691", status: "explained", summary: "已核对原始日志" };
  const build = { feedback_id: "build_fix:691", status: "explained", summary: "已核对构建记录" };
  const mr = { feedback_id: "mr:691", status: "explained", summary: "已解释兼容性考虑" };
  const path = api.feedbackResultPath(internal, batchId);
  const model = new ScriptedModelServer([
    { text: "已检查反馈。" },
    { tool: { name: "write", input: { path, content: "{}" } } },
    { tool: { name: "task_feedback_result", input: { ...pipeline, summary: "  " } } },
    { tool: { name: "task_feedback_result", input: pipeline } },
    { tool: { name: "task_feedback_result", input: build } },
    { tool: { name: "task_feedback_result", input: mr } },
    { text: "逐条结果已补齐。" },
  ], "scripted-v1", { linear: true });
  await model.start();
  let driver: CloudSession | undefined;
  try {
    open(batchId, [
      { id: pipeline.feedback_id, source: "pipeline", source_id: "compile", source_revision: 0,
        kind: "quality_failure", summary: "流水线有告警", verification: "pipeline" },
      { id: build.feedback_id, source: "build_fix", source_id: "build", source_revision: 0,
        kind: "quality_failure", summary: "核对构建记录", verification: "pipeline" },
      { id: mr.feedback_id, source: "mr_discussion", source_id: "691", source_revision: 0,
        kind: "code_review", summary: "核对兼容性", verification: "reviewer" },
    ]);
    writeFileSync(path, "{");
    internal.summary.status = "running";
    const agentDir = join(workspace, "691-agent");
    mkdirSync(agentDir);
    writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
    const events = new EventLog(join(agentDir, "events.jsonl"));
    driver = await CloudSession.create({
      taskId: internal.summary.id, workspace: cwd, agentDir, provider: "maeflow", model: "scripted-v1",
      eventLog: events, transcript: new TranscriptStore(join(agentDir, "transcript.jsonl"), "main"),
      gate: new GateService({ workspace, cwd, managedFeedbackReceipts: true }),
      humanGate: internal.humanGate, extraTools: createTaskHostTools(api.taskHostRuntime(internal)),
    });
    internal.driver = driver;
    await api.settle(internal, driver.start(api.activeFeedbackReceiptInstructions(internal)));
    assert.match(JSON.stringify(model.requests[1]), /不是完整的 JSON/);
    assert.match(JSON.stringify(model.requests[2]), /请用 task_feedback_result 登记逐条反馈结果/);
    assert.match(JSON.stringify(model.requests[3]), /summary 缺少处理说明/);
    assert.match(JSON.stringify(model.requests[4]), /请继续登记 build_fix:691、mr:691/);
    assert.match(JSON.stringify(model.requests[6]), /3\/3 条结果/);
    const batch = readState(cwd).delivery_loop.batches.find((item: any) => item.batch_id === batchId);
    assert.ok(batch.result_digest, internal.summary.detail);
    assert.deepEqual(batch.results.map((item: any) => item.id), [pipeline.feedback_id, build.feedback_id, mr.feedback_id]);
    assert.equal(internal.summary.delivery?.stalled, undefined);
    assert.equal(events.replay().filter(event => event.kind === "session_started").length, 1);
    assert.equal(service.get(internal.summary.id)?.feedback?.find(row => row.id === build.feedback_id)?.resolution, build.summary);
  } finally {
    driver?.dispose();
    await model.stop();
    await stop();
  }
});

test("#691 写文件后、原子替换前中断，正式回执保留上一版或保持未创建", () => {
  const root = mkdtempSync(join(tmpdir(), "mfc-receipt-atomic-"));
  const input = { feedback_id: "build:1", status: "explained", summary: "已核对" };
  const previous = JSON.stringify({ batch_id: "batch", results: [
    { id: "build:1", status: "explained", summary: "旧回执" },
  ] });
  try {
    for (const hasPrevious of [true, false]) {
      const path = join(root, hasPrevious ? "existing.json" : "new.json");
      if (hasPrevious) writeFileSync(path, previous);
      const active = { batchId: "batch", path, items: [{ id: "build:1" }] };
      assert.throws(() => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
        import fs from "node:fs";
        import { syncBuiltinESMExports } from "node:module";
        import { writeTaskFeedbackResult } from "./src/taskFeedbackReceipt.ts";
        fs.renameSync = () => process.exit(42);
        syncBuiltinESMExports();
        writeTaskFeedbackResult(${JSON.stringify(active)}, ${JSON.stringify(input)});
      `], { stdio: "pipe" }), { status: 42 });
      if (hasPrevious) assert.equal(readFileSync(path, "utf8"), previous);
      else assert.equal(existsSync(path), false);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("结果 A 在推送前登记，发布 B 后幂等收口仍可信，篡改结果必须拒绝", async () => {
  const { service, internal, workspace, cwd, open, stop } =
    await watchingService("published-result-replay");
  const statePath = join(cwd, ".mae-flow.json");
  try {
    const api = service as any;
    const git = (...args: string[]) => execFileSync("git", ["-C", cwd, ...args],
      { encoding: "utf8", env: GIT_ENV }).trim();
    const store = new AnnotationStore(join(workspace, "annotations.jsonl"));
    const note = store.add({ author: "owner", artifact: "main.ts", file: "main.ts",
      line: 1, anchor: "ready", note: "补齐逻辑", kind: "code" });
    store.markSent([note.id], "interrupt");
    open("published-result-replay", [{ id: `ws:${note.id}`, source: "workspace",
      source_id: note.id, source_revision: 0, kind: "code", summary: note.note,
      verification: "author" }]);
    writeFileSync(join(cwd, "main.ts"), "export const ready = false;\n");
    git("add", "main.ts"); git("commit", "-qm", "fix A");
    const resultHead = git("rev-parse", "HEAD");
    store.respond(note.id, { outcome: "fixed", summary: "已修复", evidence: ["main.ts:1"] });
    // 统计真实内核进程，不用耗时阈值，也不替代收据判定。
    const trace = join(workspace, "kernel-calls.jsonl");
    const wrapper = join(workspace, "count-python");
    writeFileSync(trace, "");
    writeFileSync(wrapper, ["#!/usr/bin/env python3", "import json, os, sys",
      `with open(${JSON.stringify(trace)}, "a") as f:`,
      '    f.write(json.dumps(sys.argv[1:]) + "\\n")',
      'os.execvp("python3", ["python3", *sys.argv[1:]])', ""].join("\n"));
    chmodSync(wrapper, 0o755);
    api.options.host.python = wrapper;
    const attestations = (): string[][] => readFileSync(trace, "utf8").trim()
      .split("\n").filter(Boolean).map((line) => JSON.parse(line))
      .filter((args: string[]) => args.includes("attest"));
    assert.equal(readState(cwd).delivery_loop.published, undefined);
    assert.equal(api.recordActiveFeedbackResult(internal), undefined,
      "首次结果登记无需推送收据，必须发生在交付之前");
    assert.ok(attestations().some((args) => args.includes("--feedback-loop")),
      "首次登记前核验反馈事实");
    assert.equal(attestations().filter((args) => args.includes("--feedback-loop")).length, 2,
      "登记前后各核验一次反馈事实，不再传递流程动作白名单");
    const originalBatch = readState(cwd).delivery_loop.batches[0];
    assert.equal(originalBatch.result_head, resultHead);

    // 模拟宿主整理交付产生新提交；登记发布事实不会重写 Agent 的处理版本。
    writeFileSync(join(cwd, "extra.txt"), "delivery adjustment\n");
    git("add", "extra.txt"); git("commit", "-qm", "fix B");
    const publishedHead = git("rev-parse", "HEAD");
    assert.notEqual(resultHead, publishedHead);
    api.recordPublishedPush(internal,
      { sha: publishedHead, ref: "refs/heads/feature", remote: "origin" });
    const published = readState(cwd);
    assert.equal(published.delivery_loop.published.sha, publishedHead);
    // 内核正常推进或其他事实更新，不应让已登记结果、提示词和索引消失。
    published.current = "external_verify";
    published.user_intervention = { updated: true };
    writeFileSync(statePath, JSON.stringify(published));
    assert.equal(api.activeKernelFeedback(internal)?.items.length, 1,
      "步骤推进后提示词仍能读取活动反馈");
    for (let replay = 0; replay < 2; replay++) {
      const before = attestations().length;
      assert.equal(api.recordActiveFeedbackResult(internal), undefined);
      assert.equal(attestations().length - before, 1,
        "每次重放重新核验一次，展示复用本次已核验快照");
      assert.equal(new FeedbackStore(join(workspace, "feedback", "index.jsonl"))
        .list().find((item) => item.source_id === note.id)?.status, "awaiting_verification",
        "处理回执不能冒充用户验收通过");
      assert.deepEqual(readState(cwd).delivery_loop.batches[0], originalBatch,
        "重放只补投影，不重写结果或冒充最终质量闭环");
    }

    const beforeSync = attestations().length;
    api.syncFeedbackStoreFromKernel(internal);
    assert.equal(attestations().length - beforeSync, 1, "独立展示同步仍重新核验");

    // 在核验与投影之间换掉磁盘状态：只能展示刚核验的快照，下一次必须拒绝伪造。
    const sync = api.syncFeedbackStoreFromKernel;
    const altered = structuredClone(published);
    altered.delivery_loop.batches[0].results[0].summary = "伪造处理结论";
    api.syncFeedbackStoreFromKernel = function(task: unknown, projectionOnly: boolean, state: unknown) {
      writeFileSync(statePath, JSON.stringify(altered));
      return sync.call(this, task, projectionOnly, state);
    };
    try {
      assert.equal(api.recordActiveFeedbackResult(internal), undefined);
      assert.ok(!readFileSync(join(workspace, "feedback", "index.jsonl"), "utf8")
        .includes("伪造处理结论"), "不能投影未经核验的新磁盘状态");
      assert.match(api.recordActiveFeedbackResult(internal), /缺少 Cloud 宿主权威收据/);
    } finally {
      api.syncFeedbackStoreFromKernel = sync;
      writeFileSync(statePath, JSON.stringify(published));
    }

    const brokenPython = join(workspace, "unavailable-python");
    writeFileSync(brokenPython, "#!/bin/sh\necho invalid-response\n");
    chmodSync(brokenPython, 0o755);
    api.options.host.python = brokenPython;
    const beforeFailure = readFileSync(join(workspace, "feedback", "index.jsonl"), "utf8");
    try {
      assert.match(api.recordActiveFeedbackResult(internal), new RegExp(KERNEL_UNAVAILABLE),
        "先前成功不能掩盖当前内核故障，保留自动恢复分类");
      assert.equal(readFileSync(join(workspace, "feedback", "index.jsonl"), "utf8"), beforeFailure);
    } finally {
      api.options.host.python = wrapper;
    }
    assert.equal(api.recordActiveFeedbackResult(internal), undefined, "内核恢复后可直接重试成功");

    for (const field of ["result_head", "result_digest", "summary"]) {
      const altered = JSON.parse(JSON.stringify(published));
      const batch = altered.delivery_loop.batches[0];
      if (field === "summary") batch.results[0].summary = "伪造处理结论";
      else batch[field] = field === "result_head" ? publishedHead : "forged";
      writeFileSync(statePath, JSON.stringify(altered));
      try {
        assert.match(api.recordActiveFeedbackResult(internal), /缺少 Cloud 宿主权威收据/,
          `${field} 被篡改时不能因认可发布收据而放行`);
      } finally {
        writeFileSync(statePath, JSON.stringify(published));
      }
    }
    assert.equal(api.recordActiveFeedbackResult(internal), undefined);
  } finally {
    await stop();
  }
});

for (const changed of [false, true]) test(`396：20 条人工已闭环意见先登记再交付，不催重复处理（代码变化=${changed}）`, async () => {
  const s = await watchingService(`396-${changed}`), api = s.service as any;
  try {
    const store = new AnnotationStore(join(s.workspace, "annotations.jsonl"));
    const notes = Array.from({ length: 20 }, (_, i) => store.add({ author: "owner", artifact: "main.ts",
      file: "main.ts", line: i + 1, anchor: "ready", note: "确认这处实现", kind: "code" }));
    store.markSent(notes.map(n => n.id), "review_repair");
    s.open("fb-396", notes.map(n => ({ id: `workspace:${n.id}`, source: "workspace", source_id: n.id,
      source_revision: 0, kind: "code_review", summary: n.note, verification: "author" })));
    assert.equal(readState(s.cwd).delivery_loop.batches[0].status, "repairing");
    assert.equal(api.activeFeedbackResult(s.internal), undefined,
      "工作台意见直接消费批注事实，不再要求另一份 JSON 回执");
    for (const note of notes) {
      if (changed) {
        store.respond(note.id, { outcome: "fixed", summary: "已按要求修改", evidence: ["main.ts:1"] });
        store.resolveAsOwner(note.id, "owner", { revision: 0, outcome: "fixed", reason: "已核对" });
      } else store.verify(note.id, "owner");
    }
    if (changed) {
      writeFileSync(join(s.cwd, "main.ts"), "export const ready = false;\n");
      execFileSync("git", ["add", "main.ts"], { cwd: s.cwd, env: GIT_ENV });
      execFileSync("git", ["commit", "-qm", "修复"], { cwd: s.cwd, env: GIT_ENV });
    }
    s.internal.summary.status = "running";
    s.internal.summary.delivery = { pipeline: "success", loop: { kind: "review", state: "repairing",
      review_source: "workspace", workspace_review_annotation_ids: notes.map(n => n.id) } };
    let nudges = 0, deliveries = 0;
    s.internal.driver = { isIdle: true, takeUndeliveredSteers: () => [], finalReply: () => "已处理",
      dispose() {}, continueWith: async () => { nudges++; throw new Error("不应重复催办"); } };
    api.tryDeliver = async () => { deliveries++; s.internal.summary.status = "verifying"; };
    assert.equal(readState(s.cwd).current, "feedback_triage");
    await api.settle(s.internal, Promise.resolve({ status: "turn_finished" }), s.internal.controlEpoch);
    assert.equal(nudges, 0, s.internal.summary.detail);
    assert.equal(deliveries, 1, s.internal.summary.detail);
    assert.equal(readState(s.cwd).current, changed ? "external_verify" : "delivery_watch");
    const batch = readState(s.cwd).delivery_loop.batches[0];
    assert.equal(batch.results.length, 20);
    assert.ok(batch.results.every((row: any) => row.status === "explained"));
    assert.equal(batch.status, changed ? "awaiting_verification" : "closed");
    assert.equal(s.internal.summary.status, "verifying", "交给宿主不冒充 MR 合入或任务完成");
  } finally { await s.stop(); }
});

test("396：已登记结果的旧任务停在 feedback_triage 时幂等交还，不改写原回执", async () => {
  const s = await watchingService("396-replay"), api = s.service as any;
  try {
    const store = new AnnotationStore(join(s.workspace, "annotations.jsonl"));
    const note = store.add({ author: "owner", artifact: "main.ts", file: "main.ts", line: 1,
      anchor: "ready", note: "补齐实现", kind: "code" });
    store.markSent([note.id], "review_repair");
    s.open("fb-396-old", [{ id: `workspace:${note.id}`, source: "workspace", source_id: note.id,
      source_revision: 0, kind: "code_review", summary: note.note, verification: "author" }]);
    store.respond(note.id, { outcome: "fixed", summary: "已补齐", evidence: ["main.ts:1"] });
    writeFileSync(join(s.cwd, "main.ts"), "export const ready = false;\n");
    execFileSync("git", ["add", "main.ts"], { cwd: s.cwd, env: GIT_ENV });
    execFileSync("git", ["commit", "-qm", "修复"], { cwd: s.cwd, env: GIT_ENV });
    assert.equal(api.recordActiveFeedbackResult(s.internal), undefined);
    const state = readState(s.cwd), original = structuredClone(state.delivery_loop.batches[0]);
    state.current = "feedback_triage";
    writeFileSync(join(s.cwd, ".mae-flow.json"), JSON.stringify(state));
    assert.equal(api.recordActiveFeedbackResult(s.internal), undefined);
    assert.equal(readState(s.cwd).current, "external_verify");
    assert.deepEqual(readState(s.cwd).delivery_loop.batches[0], original);
  } finally { await s.stop(); }
});

test("#656 工作台确认后同步 MR 记录；历史版本、手动闭环与恢复幂等", async () => {
  const s = await watchingService("mr-owner-close");
  try {
    const id = s.internal.summary.id;
    const scope = "https://code/mr/1";
    s.internal.summary.delivery = { mr_url: scope };
    const notes = new AnnotationStore(join(s.workspace, "annotations.jsonl"));
    const feedback = new FeedbackStore(join(s.workspace, "feedback/index.jsonl"));
    const earlier = { id: "thread", revision: 3, body: "原要求" };
    const current = { ...earlier, revision: 4, body: "新要求" };
    observeMrDiscussions(s.workspace, "abc", [earlier]);
    observeMrDiscussions(s.workspace, "abc", [current, { id: "orphan", body: "历史反馈" }]);
    const [note] = importExternalReviews(notes, { scope, owner: "worker", items: [current] });
    notes.markSent([note.id], "review_repair");
    notes.respond(note.id, { outcome: "fixed", summary: "已修改", evidence: ["main.ts:1"] });
    s.service.verifyAnnotation(id, note.id, "worker");
    const latest = () => feedback.list().find(row => row.source_revision === 4)!;
    assert.equal(latest().status, "closed");
    assert.match(latest().resolution!, /已在工作台闭环/);
    assert.equal(feedback.list().find(row => row.source_revision === 3)?.status, "superseded");
    const raw = feedback.list().find(row => row.source_id === "orphan")!;
    assert.throws(() => s.service.closeMrFeedback(id, raw.id, "stranger"), /责任人/);
    s.service.closeMrFeedback(id, raw.id, "worker");
    assert.ok(!s.service.listAnnotations(id).items.some(item => item.external_review?.discussion_id === "orphan"),
      "后续观察不能把已关闭的同版本记录重新导入为待办");
    // 旧页面显示的是 MR 记录，点击之前平台已将同一报告同步为批注。
    const report = { id: "pipeline-report", revision: 6, body: "检查异常分支", author: "流水线" };
    observeMrDiscussions(s.workspace, "abc", [report]);
    const rawReport = feedback.list().find(row => row.source_id === report.id)!;
    const [mirror] = importExternalReviews(notes, { scope, owner: "worker", items: [report] });
    notes.markSent([mirror.id], "review_repair");
    const view = await s.service.listAnnotationsAsync(id, { username: "worker", can_override: false, can_route_others: true });
    const closure = view.closures.find(row => row.id === mirror.id)!;
    assert.equal(closure.bucket, "agent");
    assert.equal(closure.can_mark_closed, true);
    assert.equal(closure.can_verify, false);
    const observer = await s.service.listAnnotationsAsync(id, { username: "observer", can_override: true, can_route_others: true });
    assert.equal(observer.closures.find(row => row.id === mirror.id)?.can_mark_closed, false);
    assert.throws(() => s.service.closeMrFeedback(id, rawReport.id, "observer"), /责任人/);
    s.service.closeMrFeedback(id, rawReport.id, "worker");
    s.service.closeMrFeedback(id, rawReport.id, "worker");
    const closedNote = notes.list().find(item => item.id === mirror.id)!;
    assert.equal(closedNote.status, "verified");
    assert.equal(closedNote.resolution?.by, "worker");
    assert.equal(closedNote.resolution?.outcome, "owner_confirmed");
    assert.equal(closedNote.response, undefined);
    assert.equal(feedback.list().find(row => row.id === rawReport.id)?.status, "closed");
    assert.equal(notes.history().filter(op => op.op === "owner_resolution" && op.id === mirror.id).length, 1);
    const republished = { ...report, id: "pipeline-report-copy" };
    observeMrDiscussions(s.workspace, "def", [republished]);
    (s.service as any).reconcileWorkspaceFeedbackAuthority(s.internal);
    const refreshed = await s.service.listAnnotationsAsync(id);
    assert.equal(refreshed.items.filter(row => row.note === report.body).length, 1);
    assert.ok(!refreshed.mr_feedback.some(row => row.source_id === republished.id));
    assert.equal(feedback.list().find(row => row.source_id === republished.id)?.status, "closed");
    const evidence = notes.add({ author: "worker", kind: "code", artifact: "report.md", file: "report.md",
      line: 1, anchor: "流水线报告", note: "补充复核" });
    notes.markSent([evidence.id], "pipeline_evidence");
    assert.throws(() => s.service.verifyAnnotation(id, evidence.id, "worker", false,
      { revision: 99, outcome: "owner_confirmed", reason: "" }), /版本已变化/);
    s.service.verifyAnnotation(id, evidence.id, "worker", false, { revision: 0, outcome: "owner_confirmed", reason: "" });
    notes.respond(evidence.id, { outcome: "fixed", summary: "迟到的答复", evidence: ["report.md"] });
    assert.equal(notes.list().find(note => note.id === evidence.id)?.resolution?.outcome, "owner_confirmed");
    const historical = { id: "legacy", body: "旧工作台留下的原文" };
    observeMrDiscussions(s.workspace, "abc", [historical]);
    const legacy = notes.add({ author: "reviewer", kind: "code", artifact: "__external_mr_review__",
      file: "MR 检视报告", line: 0, anchor: "MR 讨论 #legacy", note: historical.body,
      route: "owner_reply", assignee: "worker" });
    notes.replyAsOwner(legacy.id, "worker", "已核对原文");
    const recover = () => (s.service as any).reconcileWorkspaceFeedbackAuthority(s.internal);
    recover();
    const legacyRecord = () => feedback.list().find(row => row.source_id === historical.id
      && row.source_revision === discussionRevision(historical))!;
    assert.equal(legacyRecord().status, "open", "责任人仅答复时仍需确认");
    notes.resolveAsOwner(legacy.id, "worker", { revision: 0, outcome: "answered", reason: "" });
    recover();
    assert.equal(legacyRecord().status, "closed");
    const updated = { ...historical, body: "这次是新的修改要求" };
    observeMrDiscussions(s.workspace, "def", [updated]);
    recover();
    const newRow = feedback.list().find(row => row.source_revision === discussionRevision(updated))!;
    assert.equal(newRow.status, "open", "旧批注确认不能关掉新要求");
    feedback.resolve(newRow.id, "closed", "CodeHub 已解决");
    const before = readFileSync(feedback.path, "utf8");
    s.service.closeMrFeedback(id, raw.id, "worker");
    feedback.resolve(latest().id, "closed", "CodeHub 后续也已解决");
    recover();
    assert.equal(readFileSync(feedback.path, "utf8"), before);
    assert.equal(s.service.get(id)?.feedback?.some(row => row.status === "open"), false);
  } finally { await s.stop(); }
});
