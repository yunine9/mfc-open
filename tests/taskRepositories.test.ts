import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBusinessModule, updateBusinessModule } from "../src/businessModuleLibrary.ts";
import { FakeGitPlatform } from "../src/gitPlatform.ts";
import { askMrDescription } from "../src/mrDescription.ts";
import { createTaskHostTools, recordTaskHostInstruction, recoverHostPushProjection, TaskHostLedger, type HostRequest } from "../src/taskHostTools.ts";
import { TaskService, type TaskServiceOptions } from "../src/taskService.ts";
import { recoverTaskCwd } from "../src/taskWorkspaceRecovery.ts";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mfc-task-repo-"));
  const seed = join(root, "seed");
  mkdirSync(seed);
  git(seed, "init", "-q", "-b", "main");
  git(seed, "config", "user.name", "Task tests");
  git(seed, "config", "user.email", "task-tests@example.test");
  writeFileSync(join(seed, "README.md"), "base\n");
  git(seed, "add", "README.md");
  git(seed, "commit", "-qm", "initial");
  const primary = join(root, "primary.git"), auxiliary = join(root, "contracts.git");
  for (const url of [primary, auxiliary]) git(seed, "clone", "--bare", "-q", "--no-local", seed, url);
  const dataDir = join(root, "data");
  const options: TaskServiceOptions = { dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    host: { repoPath: primary, kernelRoot: join(process.cwd(), "kernel"), python: "python3" } };
  const service = new TaskService(options);
  const summary = service.create("按原计划交付主仓", { repo: primary, account: "owner", ticket: "AR80" });
  const internals = service as any;
  const task = internals.tasks.get(summary.id);
  task.summary.status = "running";
  task.cwd = join(task.summary.workspace, "primary");
  git(task.summary.workspace, "clone", "-q", "--no-local", primary, task.cwd);
  git(task.cwd, "switch", "-qc", "primary-work");
  writeFileSync(join(task.cwd, ".mae-flow.json"), JSON.stringify({ config: { 分支名: "primary-work", 基线分支: "main" } }));
  createBusinessModule(dataDir, { id: "orders", name: "交易业务", description: "订单契约", owner: "owner",
    repositories: [auxiliary] }, "owner");
  let id = 0;
  const control = async (input: Partial<HostRequest>) => {
    const tool = createTaskHostTools(internals.taskHostRuntime(task)).find(tool => tool.name === "task_control")!;
    const result = await tool.execute(`call-${++id}`, { reason: "核对跨仓契约", ...input } as any, undefined, undefined, {} as any);
    const content = result.content[0];
    assert.ok(content.type === "text");
    return { isError: result.isError, text: content.text };
  };
  const pull = (input: Partial<HostRequest> = {}) => control({ action: "pull_repo", repo: "contracts", ...input });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  return { options, service, internals, task, primary, auxiliary, root, pull, control };
}

test("仅有仓名也能从业务模块拉仓，现有克隆按 origin 和 HEAD 幂等复用", async t => {
  const f = fixture(t);
  updateBusinessModule(f.options.dataDir, "orders", { status: "archived" }, "owner");
  const archived = await f.pull();
  assert.equal(archived.isError, true);
  assert.match(archived.text, /未找到代码仓.*contracts/);
  const directive = recordTaskHostInstruction(f.task.summary, "请查看contracts的契约", "owner");
  const first = await f.pull({ request_id: directive });
  assert.equal(first.isError, false, first.text);
  const { path, head } = JSON.parse(first.text);
  assert.equal(git(path, "rev-parse", "HEAD"), head);
  assert.equal(git(path, "config", "remote.origin.pushurl"), "/dev/null/mae-flow-readonly");
  updateBusinessModule(f.options.dataDir, "orders", { status: "active" }, "owner");
  const clone = f.internals.cloneRepo;
  f.internals.cloneRepo = async () => assert.fail("重复请求不能重新克隆");
  const second = await f.pull({ repo: "orders/contracts" });
  assert.equal(second.isError, false, second.text);
  assert.deepEqual(JSON.parse(second.text), JSON.parse(first.text));
  const missing = await f.pull({ repo: "misspelled", request_id: directive });
  assert.equal(missing.isError, true);
  assert.match(missing.text, /未找到代码仓.*misspelled/);
  createBusinessModule(f.options.dataDir, { id: "other", name: "其他模块", description: "同名仓", owner: "owner",
    repositories: ["https://git.example/other/contracts.git"] }, "owner");
  const ambiguous = await f.pull();
  assert.equal(ambiguous.isError, true);
  assert.match(ambiguous.text, /多个代码仓名为/);
  git(path, "remote", "set-url", "origin", f.primary);
  const mismatch = await f.pull({ repo: "orders/contracts" });
  assert.equal(mismatch.isError, true);
  assert.match(mismatch.text, /origin 与请求地址不一致/);
  f.internals.cloneRepo = clone;
});

test("只有责任人明确确认才能加入辅助仓，卡片中的提问和协作者消息不算确认", async t => {
  const f = fixture(t);
  const notice = `确认辅助交付仓 ${f.auxiliary}`;
  const casual = recordTaskHostInstruction(f.task.summary, "可以看看 contracts", "owner");
  recordTaskHostInstruction(f.task.summary, notice, "collaborator");
  const ledger = new TaskHostLedger(f.task.summary);
  const collaborator = ledger.read().instructions.at(-1)!.id;
  const card = f.task.humanGate.createWaiting({ taskId: f.task.summary.id, step: "ask",
    callId: "aux-permission", questionInput: { questions: [{ question: notice, options: [notice, "仅参考"] }] } });
  f.task.humanGate.resolve(card.waiting_id, { stateVersion: card.state_version, decision: "仅参考", decidedBy: "owner" });
  for (const request_id of [undefined, casual, collaborator, card.waiting_id]) {
    const refused = await f.pull({ mode: "auxiliary", request_id });
    assert.equal(refused.isError, true);
    assert.match(refused.text, /责任人/);
  }
  assert.deepEqual(f.task.summary.repositories, [f.primary]);
  const agreed = f.task.humanGate.createWaiting({ taskId: f.task.summary.id, step: "ask",
    callId: "aux-agreement", questionInput: { questions: [{ question: "是否允许辅助交付？", options: [notice, "仅参考"] }] } });
  f.task.humanGate.resolve(agreed.waiting_id, { stateVersion: agreed.state_version, decision: notice, decidedBy: "owner" });
  const accepted = await f.pull({ mode: "auxiliary", request_id: agreed.waiting_id });
  assert.equal(accepted.isError, false, accepted.text);
});

test("模拟 task-80 运行中加仓、复用参考克隆并升级交付，真实推送辅助分支和创建 MR", async t => {
  const f = fixture(t);
  const platform = new FakeGitPlatform();
  platform.barePath = f.primary;
  await platform.start();
  t.after(() => platform.stop());
  f.options.delivery = { platformUrl: platform.baseUrl };
  const reference = await f.pull();
  assert.equal(reference.isError, false, reference.text);
  assert.deepEqual(await f.pull(), reference);
  assert.equal(new TaskHostLedger(f.task.summary).pending(), undefined);
  const request_id = recordTaskHostInstruction(f.task.summary, "确认辅助交付仓 contracts", "owner");
  const upgraded = await f.pull({ mode: "auxiliary", request_id });
  assert.equal(upgraded.isError, false, upgraded.text);
  const { path, branch, target_branch } = JSON.parse(upgraded.text);
  assert.equal(target_branch, "main");
  assert.equal(git(path, "branch", "--show-current"), branch);
  assert.notEqual(path, JSON.parse(reference.text).path);
  assert.deepEqual(f.task.summary.repositories, [f.primary, f.auxiliary]);
  assert.equal(f.task.summary.repo_url, f.primary);
  assert.equal(f.internals.isRequirementAnalysis(f.task), false);
  assert.equal(recoverTaskCwd(f.task.summary, f.task.summary.workspace, f.task.cwd), f.task.cwd);
  assert.deepEqual(await f.pull({ mode: "auxiliary" }), upgraded, "已登记无需再次确认");
  assert.deepEqual(await f.pull(), reference, "参考仓仍可以按原方式使用");

  git(path, "switch", "-q", "main");
  const wrongBranch = await f.control({ action: "push", repo: "contracts" });
  assert.equal(wrongBranch.isError, true);
  assert.match(wrongBranch.text, /已绑定的工作分支/);
  git(path, "switch", "-q", branch);
  writeFileSync(join(path, "contracts.md"), "new contract\n");
  git(path, "add", "contracts.md");
  git(path, "-c", "user.name=Task tests", "-c", "user.email=task-tests@example.test", "commit", "-qm", "update contract");
  const sha = git(path, "rev-parse", "HEAD");
  const beforePush = await f.control({ action: "create_mr", repo: "contracts" });
  assert.equal(beforePush.isError, false, beforePush.text);
  const ledger = new TaskHostLedger(f.task.summary);
  await f.internals.finishHostAction(f.task);
  assert.match(ledger.read().operations.at(-1)?.result ?? "", /请先推送该辅助仓/);
  f.task.summary.status = "running";

  const push = await f.control({ action: "push", repo: "contracts" });
  assert.equal(push.isError, false, push.text);
  assert.equal(await f.internals.finishHostAction(f.task), true);
  assert.equal(f.task.summary.waiting, undefined);
  const pushed = ledger.read().operations.at(-1);
  assert.equal(pushed?.state, "succeeded", pushed?.result);
  assert.equal(pushed?.push_receipt?.sha, sha);
  assert.equal(platform.branchSha(branch, f.auxiliary), sha);
  assert.equal(git(f.primary, "branch", "--list", branch), "");
  assert.equal(f.task.summary.delivery?.git_push, undefined);
  assert.equal(recoverHostPushProjection(f.task.summary), false);

  f.task.summary.status = "running";
  const description = askMrDescription(f.task.humanGate, f.task.summary.id, "AR80");
  f.task.humanGate.resolve(description.waiting_id, { stateVersion: description.state_version,
    decision: "更新订单接口契约", decidedBy: "owner" });
  for (let i = 0; i < 2; i++) {
    f.task.summary.status = "running";
    const create = await f.control({ action: "create_mr", repo: f.auxiliary });
    assert.equal(create.isError, false, create.text);
    await f.internals.finishHostAction(f.task);
    const operation = ledger.read().operations.at(-1);
    assert.equal(operation?.state, "succeeded", operation?.result);
    assert.match(operation?.result ?? "", /辅助仓.*MR：http/);
  }
  assert.equal(platform.seenIdentity.filter(request => request.path === "/mr").length, 1);
  assert.equal(f.task.summary.delivery?.mr_url, undefined);
  assert.equal(git(f.task.cwd, "branch", "--show-current"), "primary-work");

  const saved = JSON.parse(readFileSync(join(f.task.summary.workspace, "task.json"), "utf8"));
  assert.equal(saved.summary.auxiliary_repositories[0].url, f.auxiliary);
  assert.equal(recoverTaskCwd(saved.summary, saved.summary.workspace, saved.cwd), f.task.cwd);
});
