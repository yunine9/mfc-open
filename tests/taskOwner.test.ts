import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test, type TestContext } from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { TaskService } from "../src/taskService.ts";
import { LocalAuth } from "../src/auth.ts";
import { createTaskServer } from "../src/server.ts";
import { FakeLubanServer, Notifier } from "../src/notifier.ts";
import { LubanApprovalGateway, lubanApprovalCode } from "../src/lubanApproval.ts";

const token = "task-owner-notification-test-token-32-bytes";
async function fixture(t: TestContext, backoffMs = [0]) {
  const dir = mkdtempSync(join(tmpdir(), "mfc-task-owner-"));
  const luban = new FakeLubanServer(); await luban.start();
  const notifier = new Notifier({ endpoint: luban.endpoint, backoffMs, mobileApproval: true,
    approvalCode: input => lubanApprovalCode({ ...input, token }) });
  const service = new TaskService({ dataDir: dir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0, notifier });
  const created = service.create("中途交接需求任务", { account: "alice" });
  const task = (service as any).tasks.get(created.id);
  t.after(async () => { await service.shutdown(); await luban.stop(); rmSync(dir, { recursive: true, force: true }); });
  return { dir, luban, notifier, service, task, id: created.id };
}
async function until(check: () => boolean) {
  for (let i = 0; i < 150; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
  assert.fail("等待通知完成超时");
}
function waiting(s: Awaited<ReturnType<typeof fixture>>) {
  s.task.summary.status = "waiting_for_human";
  s.task.summary.waiting = s.task.humanGate.createWaiting({ taskId: s.id, step: "design_review", callId: "review-1",
    context: "设计文档已就绪，请确认本轮方案。", questionInput: { questions: [{ question: "是否通过？", options: ["通过", "修改"] }] } });
  (s.service as any).notifyWaiting(s.task);
}

test("任何已登录成员可变更责任人，无角色或令牌限制；变更持久化且原责任人不再操作任务", async t => {
  const s = await fixture(t);
  const auth = new LocalAuth(join(s.dir, "auth.json"));
  auth.bootstrapAdmin("admin", "admin-password");
  for (const user of ["alice", "bob", "charlie"]) auth.createUser(user, "test-password", "developer");
  const server = createTaskServer(s.service, { auth });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const cookies: Record<string, string> = {};
  for (const user of ["alice", "bob", "charlie"]) {
    const login = await fetch(url + "/auth/login", { method: "POST", body: JSON.stringify({ username: user, password: "test-password" }) });
    cookies[user] = login.headers.get("set-cookie")!.split(";")[0];
  }
  const change = (account: string, cookie = cookies.charlie) => fetch(`${url}/tasks/${s.id}/owner`, {
    method: "PUT", headers: { cookie }, body: JSON.stringify({ account }),
  });
  assert.equal((await change("bob", "")).status, 401);
  assert.equal((await change("missing")).status, 400);
  assert.equal((await change("bob")).status, 200);
  assert.equal(s.service.get(s.id)?.luban_account, "bob");
  assert.equal(s.service.get(s.id)?.status, "queued");
  assert.equal(JSON.parse(readFileSync(join(s.task.summary.workspace, "task.json"), "utf8")).summary.luban_account, "bob");
  assert.equal((await fetch(`${url}/tasks/${s.id}/pause`, { method: "POST", headers: { cookie: cookies.alice } })).status, 403);
  assert.equal((await fetch(`${url}/tasks/${s.id}/pause`, { method: "POST", headers: { cookie: cookies.bob } })).status, 200);
  const restored = new TaskService({ ...s.service.options, notifier: undefined });
  t.after(() => restored.shutdown());
  restored.recover(); assert.equal(restored.get(s.id)?.luban_account, "bob");
});

test("交接保留当前决定卡，新责任人收到待办和后续结果，旧手机审批入口失效", async t => {
  const s = await fixture(t); waiting(s);
  await until(() => s.task.notifyRecord?.delivered);
  const prior = structuredClone(s.task.summary.waiting);
  const oldCode = s.notifier.latestApproval("alice")!.code;
  const epoch = s.task.controlEpoch;
  s.service.setOwner(s.id, "bob", "charlie");
  await until(() => s.task.notifyRecord?.account === "bob" && s.task.notifyRecord.delivered);
  assert.deepEqual(s.task.summary.waiting, prior);
  assert.equal(s.task.controlEpoch, epoch);
  assert.equal(s.service.get(s.id)?.status, "waiting_for_human");
  assert.equal(s.notifier.latestApproval("alice"), undefined);
  assert.notEqual(s.notifier.latestApproval("bob")!.code, oldCode);
  const count = s.luban.messages.length;
  s.service.setOwner(s.id, "bob", "charlie");
  assert.equal(s.luban.messages.length, count, "保存相同责任人不重复通知");
  const gateway = new LubanApprovalGateway(s.service, { token, accountEnabled: () => true });
  const old = await gateway.handle({ token, rawBody: JSON.stringify({ message_id: "old", sender: "alice", content: `mae-flow 选择 ${oldCode} 1` }) });
  assert.doesNotMatch(old.text, /已提交|已确认/);
  assert.equal(s.task.summary.waiting.status, "waiting");
  const current = await gateway.handle({ token, rawBody: JSON.stringify({ message_id: "new", sender: "bob", content: "mae-flow 待审批" }) });
  assert.match(current.text, /中途交接需求任务/);
  s.task.summary.status = "verifying";
  (s.service as any).notifyOutcome(s.task);
  await until(() => s.luban.messages.some(row => row.account === "bob" && String(row.text).includes("流水线验证中")));
  assert.equal(s.luban.messages.filter(row => row.account === "alice").length, 1);
});

test("换人取消旧收件人的延迟重试，保留其他收件人，旧结果不会覆盖新通知", async t => {
  const s = await fixture(t, [80]); waiting(s);
  const collaborator = s.notifier.notifyWaiting({ taskId: s.id, waitingId: `${s.id}:collaborator`, account: "charlie", step: "analysis", summary: "请补充意见", link: "http://example.test/work/task" });
  s.service.setOwner(s.id, "bob", "charlie");
  await collaborator;
  await until(() => s.task.notifyRecord?.account === "bob" && s.task.notifyRecord.delivered);
  assert.ok(s.luban.messages.some(row => row.account === "charlie"));
  assert.ok(s.luban.messages.some(row => row.account === "bob"));
  assert.ok(!s.luban.messages.some(row => row.account === "alice"));
  assert.equal(s.service.get(s.id)?.notify?.delivered, true);
});

test("最终代码检视报告生成期间交接，报告完成后只通知新责任人", async t => {
  const s = await fixture(t);
  const repo = join(s.dir, "code");
  execFileSync("git", ["init", "-q", "-b", "main", repo]);
  execFileSync("git", ["-C", repo, "-c", "user.name=test", "-c", "user.email=test@example.com",
    "commit", "-qm", "baseline", "--allow-empty"]);
  execFileSync("git", ["-C", repo, "update-ref", "refs/remotes/origin/main", "HEAD"]);
  s.task.cwd = repo;
  s.task.summary.delivery = { target_branch: "main" };
  s.task.summary.status = "waiting_for_human";
  const card = s.task.humanGate.createWaiting({ taskId: s.id, step: "delivery_review", callId: "final-review",
    context: "请检视本轮代码。", questionInput: { questions: [{ question: "是否通过？", options: ["通过", "修改"] }] } });
  s.task.summary.waiting = card;

  let finish!: () => void;
  const release = new Promise<void>(resolve => { finish = resolve; });
  let started!: () => void;
  const generating = new Promise<void>(resolve => { started = resolve; });
  t.mock.method((s.service as any).deliverySummaries, "runner", async () => {
    started(); await release;
    return { status: "completed", body: "本轮代码检视报告。" };
  });
  const send = t.mock.method(s.notifier, "notifyWaiting");
  const report = s.service.generateDeliveryReport(s.id);
  try {
    await Promise.race([generating, report]);
    assert.equal(s.service.get(s.id)?.delivery_report?.status, "running");
    s.service.setOwner(s.id, "bob", "charlie");
    assert.equal(send.mock.callCount(), 0, "报告尚未完成，交接时不提前发送检视待办");
  } finally {
    finish();
    await report;
  }
  const ready = s.service.get(s.id)!;
  assert.equal(ready.delivery_report?.status, "completed");
  assert.equal(ready.delivery_report?.review_waiting_id, card.waiting_id);
  assert.equal(ready.waiting?.waiting_id, card.waiting_id);
  await until(() => s.task.notifyRecord?.delivered);
  assert.deepEqual(s.luban.messages.map(message => message.account), ["bob"]);
  assert.equal(s.notifier.latestApproval("bob")?.waitingId, card.waiting_id);
  assert.equal(s.notifier.latestApproval("alice"), undefined);
});

test("暂停和运行中都可交接；已有通知的同种结果改发新责任人", async t => {
  const s = await fixture(t);
  for (const [status, account] of [["running", "bob"], ["paused", "charlie"]]) {
    s.task.summary.status = status;
    const epoch = s.task.controlEpoch;
    s.service.setOwner(s.id, account, "alice");
    assert.equal(s.service.get(s.id)?.status, status); assert.equal(s.task.controlEpoch, epoch);
  }
  s.task.summary.status = "verifying";
  (s.service as any).notifyOutcome(s.task);
  await until(() => s.luban.messages.some(row => row.account === "charlie"));
  s.service.setOwner(s.id, "bob", "alice");
  (s.service as any).notifyOutcome(s.task);
  await until(() => s.luban.messages.some(row => row.account === "bob"));
});
