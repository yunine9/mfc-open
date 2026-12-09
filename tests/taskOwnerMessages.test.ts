import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TaskService } from "../src/taskService.ts";
import { verificationOwner } from "../src/taskVerificationControl.ts";
import { projectPushReceipt } from "../src/pipelineHandoff.ts";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mfc-owner-messages-"));
  const options = { dataDir: root, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 };
  const service = new TaskService(options) as any;
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const { id, workspace } = service.create("采用方案 A", { account: "owner", deferQueue: true });
  const task = service.tasks.get(id);
  task.cwd = workspace;
  task.summary.status = "verifying";
  task.summary.delivery = { sha: "old-a", mr_id: 1, pipeline: "success",
    git_push: { sha: "old-a", ref: "refs/heads/work", remote: "origin" } };
  return { service, task, id, workspace, options };
}

test("A 的迟到绿灯不能推进处理中任务，也不能推进已经推送 B 的 MR", async t => {
  const { service, task, id } = fixture(t);
  let release!: () => void;
  service.recordPipelineEvidence = () => new Promise(resolve => { release = () => resolve({ verdict: "PASS" }); });
  const oldEpoch = task.controlEpoch;
  const verdict = service.pipelineVerdict(task, "old-a", "success", "", undefined, oldEpoch);
  assert.ok(release);
  await service.interrupt(id, "确认用 B 替换 A", "owner");
  assert.equal(task.summary.status, "queued");
  assert.equal(task.pendingOwnerMessages.length, 1);
  assert.equal(verificationOwner(task, "old-a")(), false);
  release();
  await verdict;
  assert.equal(task.summary.status, "queued");
  assert.equal(task.summary.delivery.pipeline, "success");
  task.pendingMainSteers = undefined;
  task.pendingOwnerMessages = undefined;
  projectPushReceipt(task.summary, { sha: "new-b", ref: "refs/heads/work", remote: "origin" });
  task.summary.status = "verifying";
  service.recordPipelineEvidence = async () => { throw Error("旧 SHA 不得核销"); };
  await service.pipelineVerdict(task, "old-a", "success", "", undefined, task.controlEpoch);
  assert.equal(task.summary.status, "verifying");
  assert.equal(task.summary.delivery.git_push.sha, "new-b");
});

test("重启先恢复未收完的责任人消息，按 ID 去重，旧绿灯不能抢先推进", async t => {
  const { service, task, id, workspace, options } = fixture(t);
  task.driver = { isIdle: false, steer: async () => {} };
  await service.interrupt(id, "把实现换成 B", "owner");
  task.driver = undefined;
  const taskPath = join(workspace, "task.json");
  const snapshot = JSON.parse(readFileSync(taskPath, "utf8"));
  const [message] = snapshot.pending_main_steers;
  assert.match(message.text, /把实现换成 B/);
  assert.equal(snapshot.summary.status, "running");
  snapshot.summary.status = "verifying"; // 模拟旧投影仍停在流水线阶段。
  snapshot.pending_main_steers.push(message);
  mkdirSync(workspace, { recursive: true });
  writeFileSync(join(workspace, ".mae-flow.json"), JSON.stringify({ current: "external_verify" }));
  writeFileSync(taskPath, JSON.stringify(snapshot));

  for (let attempt = 0; attempt < 2; attempt++) {
    const recovered = new TaskService(options) as any;
    recovered.recover();
    try {
      const resumed = recovered.tasks.get(id);
      assert.equal(resumed.summary.status, "queued", "恢复消息优先于内核等待验证步骤");
      assert.deepEqual(resumed.pendingOwnerMessages.map((row: { id: string }) => row.id), [message.id]);
      assert.deepEqual(resumed.pendingMainSteers, [message.text]);
      assert.equal(verificationOwner(resumed, "old-a")(), false);
    } finally { await recovered.shutdown(); }
  }
});

test("协作者消息保留建议语义，尚未恢复的交付状态仍由责任人控制", async t => {
  const { service, task, id } = fixture(t);
  await assert.rejects(service.interrupt(id, "建议改用 B", "guest"), /没有在跑的会话/);
  assert.equal(task.summary.status, "verifying");
  assert.equal(verificationOwner(task, "old-a")(), true);
  task.summary.status = "running";
  await service.interrupt(id, "建议改用 B", "guest");
  assert.equal(task.summary.status, "running");
  assert.equal(task.pendingOwnerMessages, undefined);
  assert.match(task.pendingMainSteers[0], /协作者 guest 插话.*建议改用 B/);
});

test("升级前尚未处理的要求恢复为原消息，旧字段从当前任务移除", async t => {
  const { service, task, id, workspace, options } = fixture(t);
  await service.interrupt(id, "切换为方案 B", "owner");
  const taskPath = join(workspace, "task.json");
  const saved = JSON.parse(readFileSync(taskPath, "utf8"));
  saved.summary.status = "verifying";
  saved.summary.requirement_change = { decision_seq: 1, decision_id: task.pendingOwnerMessages[0].id };
  delete saved.pending_main_steers;
  writeFileSync(taskPath, JSON.stringify(saved));
  const recovered = new TaskService(options) as any;
  try {
    recovered.recover();
    assert.equal(recovered.get(id)?.status, "queued");
    const pending = recovered.tasks.get(id).pendingOwnerMessages;
    assert.deepEqual(pending.map((row: { id: string }) => row.id), [task.pendingOwnerMessages[0].id]);
    assert.equal(pending[0].text, "切换为方案 B");
    assert.equal(JSON.parse(readFileSync(taskPath, "utf8")).summary.requirement_change, undefined);
  } finally { await recovered.shutdown(); }
});
