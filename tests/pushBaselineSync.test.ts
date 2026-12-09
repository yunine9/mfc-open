import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, unlinkSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TaskService } from "../src/taskService.ts";
import { KernelHost } from "../src/kernelHost.ts";
import { openKernelFeedback } from "../src/kernelDelivery.ts";
import { createTaskHostTools, queueTaskHostOperation, finishTaskHostOperation, recordTaskHostInstruction, TaskHostLedger } from "../src/taskHostTools.ts";
import { sealPipelineLifecycle } from "./kernelHostFixture.ts";
import { deliveryChangeSnapshot } from "../src/artifacts.ts";
import { FakeGitPlatform } from "../src/gitPlatform.ts";
import { createMergeRequest } from "../src/mrClient.ts";
import { EventLog } from "../src/semanticEvents.ts";
import type { AnnotationStore } from "../src/annotations.ts";

const kernelRoot = join(process.cwd(), "kernel");
function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env,
    GIT_AUTHOR_NAME: "test", GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "test", GIT_COMMITTER_EMAIL: "test@example.com" } }).trim();
}
function fixture(t: TestContext, nestedRepository = false) {
  const root = mkdtempSync(join(tmpdir(), "push-baseline-"));
  const service: any = new TaskService({ dataDir: join(root, "data"), provider: "test",
    model: "test", modelsJson: {}, maxConcurrent: 0 });
  const summary = service.create("推送前同步基准分支");
  t.after(async () => { await service.shutdown(); execFileSync("chmod", ["-R", "u+rwX", root]); rmSync(root, { recursive: true, force: true }); });
  const remote = join(root, "remote.git");
  const cwd = nestedRepository ? join(summary.workspace, "repositories", "1-repo") : join(summary.workspace, "repo");
  git(root, "init", "--bare", "-q", remote);
  git(root, "init", "-q", "-b", "main", cwd);
  writeFileSync(join(cwd, "main.ts"), "export const value = 0;\n");
  git(cwd, "add", "main.ts"); git(cwd, "commit", "-qm", "base");
  git(cwd, "push", "-q", remote, "main");
  const base = git(cwd, "rev-parse", "HEAD");
  git(cwd, "checkout", "-qb", "feature");
  const task = service.tasks.get(summary.id);
  task.cwd = cwd; task.summary.repo_url = remote; task.summary.baseline = "main";
  task.summary.status = "running"; task.summary.waiting = undefined;
  task.summary.delivery = { source_branch: "feature", target_branch: "main", sha: base };
  task.mission = "继续处理检视意见并保留逐条回复";
  service.removeFromQueue(task.summary.id);
  writeFileSync(join(cwd, ".mae-flow.json"), JSON.stringify({ current: "delivery_watch", revision: 3,
    execution_contract: { schema: "mae-flow-execution/1", host: "cloud", compile: "pipeline",
      ut_write: "agent", ut_run: "pipeline", codecheck: "pipeline", git_push: "host", continuous_review: true, source: "order" },
    choices: { workflow: "完整开发" }, config: { "分支名": "feature", "基线分支": "main" },
    step_heads: { branch_create: base, delivery_watch: base },
    quality: { external_verification: { verdict: "PASS", sha: base } }, history: [], initial_dirty: [],
  }));
  sealPipelineLifecycle({ cwd, workspace: summary.workspace, taskId: summary.id, kernelRoot });
  service.options.host = { kernelRoot, python: "python3", continuousReview: true };
  const peer = join(root, "peer");
  git(root, "clone", "-q", "-b", "main", remote, peer);
  const upstream = (file: string, text: string) => {
    writeFileSync(join(peer, file), text); git(peer, "add", file);
    git(peer, "commit", "-qm", "upstream"); git(peer, "push", "-q", "origin", "main");
    return git(peer, "rev-parse", "HEAD");
  };
  const push = async (id: string) => {
    task.summary.status = "running";
    const host = service.taskHostRuntime(task);
    host.allowPush = async () => true;
    await queueTaskHostOperation(host, id, { action: "push", reason: "推送当前修改" });
    await finishTaskHostOperation(host);
    return new TaskHostLedger(task.summary).read().operations.find(op => op.id === id)!;
  };
  return { root, cwd, remote, peer, service, task, base, upstream, push };
}

function legacyPushWaiting(task: any, step: string, callId = step) {
  const waiting = task.humanGate.createWaiting({ taskId: task.summary.id, step, callId,
    questionInput: { questions: [{ question: "是否推送？", options: ["确认推送", "先调整"] }] } });
  task.summary.waiting = waiting;
  task.summary.status = "waiting_for_human";
  return waiting;
}

async function waitFor(ready: () => boolean, description: string) {
  const deadline = Date.now() + 20_000;
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(description);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

for (const scenario of ["直接推送", "先同步再推送", "混有业务修改"]) test(`#680 推送遇到旧 CodeCheck 忽略行（${scenario}）`, async t => {
  const mixed = scenario === "混有业务修改";
  const f = fixture(t);
  const initial = f.upstream(".gitignore", "*.old\n");
  git(f.cwd, "fetch", "-q", f.remote, "main"); git(f.cwd, "merge", "--ff-only", initial);
  const files = Array.from({ length: 83 }, (_, i) => `build-${i}.log`);
  for (const file of files) writeFileSync(join(f.cwd, file), "generated");
  git(f.cwd, "add", ...files); git(f.cwd, "commit", "-qm", "business change");
  const business = git(f.cwd, "rev-parse", "HEAD");
  const target = f.upstream(".gitignore", "*.old\n*.upstream\n");
  for (const file of files) unlinkSync(join(f.cwd, file));
  mkdirSync(join(f.cwd, ".codecheckcli"));
  const ignore = join(f.cwd, ".gitignore");
  appendFileSync(ignore, (mixed ? "personal-rule\n" : "") + ".codecheckcli\n");
  let scans = 0;
  const skill = join(f.task.summary.workspace, "host-skill-snapshot", "codecheck-prepush");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: codecheck-prepush\ndescription: 交付前检查\n---\n运行 CodeCheck");
  f.task.summary.host_skills_pinned = true;
  f.service.options.codecheck = { runner: async () => {
    scans++;
    appendFileSync(ignore, ".codecheckcli\n"); // 模拟现场 CLI 的文件副作用
    return "检查完成";
  } };
  if (scenario === "先同步再推送") {
    const host = f.service.taskHostRuntime(f.task);
    assert.match(await host.syncBranch("feature", "main"), /已同步/);
  }
  const op = await f.push("recover-old-codecheck");
  assert.equal(scans, mixed ? 0 : 1, op.result);
  if (mixed) {
    assert.equal(op.state, "failed"); // 仅本次操作结束，任务可恢复。
    assert.equal(f.task.summary.status, "verifying");
    assert.match(f.task.summary.delivery.stalled, /\.gitignore/);
    assert.equal(readFileSync(ignore, "utf8"), "*.old\npersonal-rule\n.codecheckcli\n");
    assert.equal(git(f.cwd, "rev-parse", "HEAD"), business);
    assert.equal(git(f.remote, "branch", "--list", "feature"), "");
    // 人处理后，现有任务重试入口可以接续同一份代码。
    writeFileSync(ignore, "*.old\n");
    let resumed = false;
    f.service.tryDeliver = async () => { resumed = true; };
    f.service.retry(f.task.summary.id);
    assert.equal(resumed, true);
    assert.equal(f.task.summary.delivery.stalled, undefined);
  } else {
    assert.equal(op.state, "succeeded", op.result);
    assert.equal(git(f.remote, "show", "-s", "--format=%P", "feature"), business + " " + target);
    assert.equal(readFileSync(ignore, "utf8"), "*.old\n*.upstream\n");
    assert.match(readFileSync(join(f.cwd, ".git/info/exclude"), "utf8"), /^\.codecheckcli\/$/m);
  }
  assert.equal(git(f.cwd, "diff", "--name-only", "--diff-filter=D").split("\n").length, 83);
});

for (const layout of ["单仓目录", "多仓目录"] as const) test(`首次及再次 push 都包含最新基准分支；新 SHA 可登记到真实内核（${layout}）`, async t => {
  const f = fixture(t, layout === "多仓目录");
  writeFileSync(join(f.cwd, "feature.ts"), "export const feature = true;\n");
  git(f.cwd, "add", "feature.ts"); git(f.cwd, "commit", "-qm", "feature");
  for (const round of [1, 2]) {
    const target = f.upstream(`upstream${round}.ts`, `export const round = ${round};\n`);
    const op = await f.push(`push-${round}`);
    assert.equal(op.state, "succeeded", op.result);
    const remoteHead = git(f.remote, "rev-parse", "feature");
    assert.equal(remoteHead, op.sha);
    assert.equal(git(f.cwd, "merge-base", "--is-ancestor", target, remoteHead), "");
    const state = JSON.parse(readFileSync(join(f.cwd, ".mae-flow.json"), "utf8"));
    assert.equal(state.delivery_loop.published.sha, remoteHead);
    const manifests = new EventLog(f.service.eventLogPath(f.task.summary.id)).replay().filter(row => row.kind === "push_file_list");
    const manifest = manifests.at(-1)!.payload as any;
    assert.equal(manifest.head_sha, remoteHead);
    assert.deepEqual(manifest.files.map((file: any) => file.path), round === 1 ? ["feature.ts"] : ["upstream2.ts"],
      "首次只列目标分支之外的变化；再次合入上游时列出本次任务分支实际新增变化，不重复历史文件");
  }
});

test("宿主工具 push 同步后调用 CodeCheck，自动推送修复后的提交", async t => {
  const f = fixture(t);
  const skillDir = join(f.service.options.dataDir, "skills", "codecheck-prepush");
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(skillDir, "SKILL.md"), "---\nname: codecheck-prepush\ndescription: 推送前检查\nknowledge_nature: engineering\ntechnologies: [agnostic]\n---\n完成本次检查。\n");
  f.task.summary.host_skills_pinned = false;
  f.task.summary.ticket = "T559";
  f.service.options.commitConvention = "本部署使用 [T559][fix] 描述";
  writeFileSync(join(f.cwd, "feature.ts"), "export const feature = true;\n");
  git(f.cwd, "add", "feature.ts"); git(f.cwd, "commit", "-qm", "[T559][feat] feature");
  const synced = f.upstream("synced.ts", "export const upstream = true;\n");
  let calls = 0;
  f.service.options.codecheck = { runner: async (request: any) => {
    calls++;
    assert.match(f.task.summary.detail, /CodeCheck.*已耗时/);
    request.onScan("started");
    assert.equal(request.base, synced);
    assert.equal(git(f.cwd, "diff", "--name-only", request.base, request.head), "feature.ts");
    assert.match(request.prompt, /当前分支：feature/);
    assert.match(request.prompt, /本部署使用 \[T559\]\[fix\] 描述/);
    assert.ok(existsSync(join(request.repo, "synced.ts")), "先同步目标分支再检查");
    writeFileSync(join(request.repo, "checked.ts"), "export const checked = true;\n");
    git(request.repo, "add", "checked.ts"); git(request.repo, "commit", "-qm", "[T559][fix] checked");
    return "CodeCheck 通过";
  } };
  const host = f.service.taskHostRuntime(f.task);
  host.allowPush = async () => true;
  const tool = createTaskHostTools(host).find(item => item.name === "task_control")!;
  assert.match(tool.description, /主仓 push 会自动同步远端任务分支和目标分支/);
  await queueTaskHostOperation(host, "checked-push", { action: "push", reason: "推送当前修改" });
  await finishTaskHostOperation(host);
  const operation = new TaskHostLedger(f.task.summary).read().operations.find(op => op.id === "checked-push")!;
  assert.equal(operation.state, "succeeded", operation.result);
  assert.deepEqual(new TaskHostLedger(f.task.summary).read().operations.map(op => op.input.action), ["push"]);
  assert.equal(git(f.remote, "show", "feature:checked.ts"), "export const checked = true;");
  assert.equal(git(f.remote, "rev-parse", "feature"), operation.sha);
  assert.equal((await f.push("repeat-checked-push")).state, "succeeded");
  assert.equal(calls, 1, "同一提交重推不会重启检查");
  const progress = new EventLog(f.service.eventLogPath(f.task.summary.id)).replay()
    .filter(row => row.kind === "codecheck_progress").map(row => String(row.payload.text));
  assert.equal(progress.length, 3);
  assert.match(progress[0], /准备检查/);
  assert.match(progress[1], /第 1 次增量扫描/);
  assert.match(progress[2], /自查结束.*CodeCheck 通过/);
});

test("每次真实 push 前留下增量清单：重复修改、删除、重命名和外来提交均按远端起点计算", async t => {
  const f = fixture(t);
  const manifests: any[] = [];
  const original = f.service.presentPushFileList.bind(f.service);
  f.service.presentPushFileList = (task: any, manifest: any) => {
    const remote = git(f.remote, "ls-remote", "--heads", f.remote, "refs/heads/feature").split(/\s+/)[0];
    if (remote) assert.equal(manifest.base_sha, remote, "在传输发生前核对远端实际起点");
    manifests.push(manifest); original(task, manifest);
  };
  for (const file of ["repeat.ts", "deleted.ts", "renamed.ts"]) writeFileSync(join(f.cwd, file), file + "\n");
  git(f.cwd, "add", "repeat.ts", "deleted.ts", "renamed.ts"); git(f.cwd, "commit", "-qm", "feat: initial delivery");
  assert.equal((await f.push("initial")).state, "succeeded");
  writeFileSync(join(f.cwd, "repeat.ts"), "modified again\n");
  git(f.cwd, "rm", "deleted.ts"); git(f.cwd, "mv", "renamed.ts", "renamed-new.ts");
  git(f.cwd, "add", "repeat.ts"); git(f.cwd, "commit", "-qm", "feat: repairs");
  assert.equal((await f.push("repairs")).state, "succeeded");
  assert.deepEqual(manifests.at(-1).files, [
    { path: "deleted.ts", label: "删除" }, { path: "renamed-new.ts", label: "重命名", previous: "renamed.ts" },
    { path: "repeat.ts", label: "修改" },
  ]);
  // 人已向任务分支提交的文件不再算作 Agent 本次待推送内容。
  git(f.peer, "fetch", "-q", "origin", "feature"); git(f.peer, "checkout", "-qb", "feature", "origin/feature");
  writeFileSync(join(f.peer, "human.ts"), "human code\n"); git(f.peer, "add", "human.ts"); git(f.peer, "commit", "-qm", "feat: human change"); git(f.peer, "push", "-q", "origin", "feature");
  writeFileSync(join(f.cwd, "repeat.ts"), "third change\n"); git(f.cwd, "commit", "-qam", "feat: third change");
  assert.equal((await f.push("after-human")).state, "succeeded");
  assert.deepEqual(manifests.at(-1).files, [{ path: "repeat.ts", label: "修改" }]);
  assert.equal(manifests.length, 3);
  const items = f.service.conversation(f.task.summary.id).items.filter((item: any) => item.kind === "push_file_list");
  assert.equal(items.length, 0, "自动推送照常记录文件范围，协作区无需展示清单");
});

test("#432 漏选后分批补齐 12→15→16→19 文件，同步和重启后均不删修复或重复确认", async t => {
  const f = fixture(t);
  let service = f.service, task = f.task;
  const initial = Array.from({ length: 12 }, (_, i) => `feature-${i}.ts`);
  const groups = [["MessageCode.xml", "OtherMessageCode.xml", "MsgCodeMgr.hpp"], ["CMakeLists.txt"], ["app_define.json", "ServiceImpl.cpp", "ControllerTest.cpp"]];
  for (const path of initial) writeFileSync(join(f.cwd, path), "initial change\n");
  git(f.cwd, "add", ...initial); git(f.cwd, "commit", "-qm", "feat: initial files");
  task.summary.push_confirmation = true;
  task.summary.delivery_selection = { status: "confirmed", paths: initial, excluded_paths: groups[0], observed_paths: [...initial, ...groups[0]],
    head: git(f.cwd, "rev-parse", "HEAD"), baseline: f.base, waiting_id: "reviewed-12", updated_at: new Date().toISOString() };
  const exclude = join(f.cwd, ".git/info/exclude");
  writeFileSync(exclude, "# user rules\n/user-notes.txt\n# mae-flow: local assets excluded from this delivery\n/.claude/\n" + groups[0].map(path => `/${path}`).join("\n") + "\n");
  service.registerAgentPlatformLocalExcludes(f.cwd);
  assert.ok(!readFileSync(exclude, "utf8").includes("/MsgCodeMgr.hpp"), "启动时清除旧清单留下的永久 ignore");
  assert.ok(readFileSync(exclude, "utf8").includes("/user-notes.txt"), "保留用户自己的规则");
  writeFileSync(join(f.cwd, "user-notes.txt"), "private local notes\n");
  let confirmations = 0;
  const delivered = [...initial];
  for (let i = 0; i < groups.length; i++) {
    service.notifyWaiting = () => { confirmations++; };
    for (const path of groups[i]) writeFileSync(join(f.cwd, path), `required repair ${i}\n`);
    git(f.cwd, "add", ...groups[i]); git(f.cwd, "commit", "-qm", `feat: required repair ${i}`);
    delivered.push(...groups[i]);
    f.upstream(`upstream-${i}.ts`, "upstream changes\n");
    task.summary.status = "running";
    const host = service.taskHostRuntime(task); host.allowPush = async () => true;
    await queueTaskHostOperation(host, `repair-${i}`, { action: "push", reason: "补齐需求实现与编译依赖" });
    await finishTaskHostOperation(host);
    const operation = new TaskHostLedger(task.summary).read().operations.find(op => op.id === `repair-${i}`)!;
    assert.equal(operation.state, "succeeded", operation.result);
    assert.equal(confirmations, 0);
    for (const path of delivered) assert.ok(git(f.remote, "show", `feature:${path}`).length, path);
    assert.equal(git(f.remote, "ls-tree", "--name-only", "feature", "--", "user-notes.txt"), "");
    const snapshot = (await deliveryChangeSnapshot(f.cwd))!;
    assert.equal((await service.deliveryContribution(task, snapshot)).paths.length, [15, 16, 19][i]);
    const manifest = new EventLog(service.eventLogPath(task.summary.id)).replay().filter(row => row.kind === "push_file_list").at(-1)!.payload as any;
    const expected = i === 0 ? delivered : [...groups[i], `upstream-${i}.ts`];
    assert.deepEqual(manifest.files.map((file: any) => file.path).sort(), [...expected].sort(),
      "重启后增量起点仍是远端已推送提交，不回退任务起点或旧勾选清单");
    if (i === 0) {
      service.persist(task); await service.shutdown();
      service = new TaskService({ ...service.options, maxConcurrent: 0 });
      t.after(() => service.shutdown());
      assert.equal(service.recover().restored, 1);
      task = service.tasks.get(task.summary.id);
      service.removeFromQueue(task.summary.id);
    }
  }
});

test("旧的待调整清单不会自动开启审批，正常交付只发布已提交文件", async t => {
  const f = fixture(t);
  writeFileSync(join(f.cwd, "needed.ts"), "required implementation\n");
  git(f.cwd, "add", "needed.ts"); git(f.cwd, "commit", "-qm", "feat: implementation");
  writeFileSync(join(f.cwd, "build.log"), "local build output\n");
  f.task.summary.delivery_selection = { status: "requested", paths: [], excluded_paths: ["needed.ts"],
    observed_paths: ["needed.ts"], head: f.base, baseline: f.base, waiting_id: "old-selection", updated_at: new Date().toISOString() };
  const host = f.service.taskHostRuntime(f.task); host.allowPush = async () => true;
  await queueTaskHostOperation(host, "automatic", { action: "push", reason: "继续交付" });
  await finishTaskHostOperation(host);
  const op = new TaskHostLedger(f.task.summary).read().operations.find(op => op.id === "automatic")!;
  assert.equal(op.state, "succeeded", op.result);
  assert.equal(f.task.summary.waiting, undefined);
  assert.equal(git(f.remote, "show", "feature:needed.ts"), "required implementation");
  assert.equal(git(f.remote, "ls-tree", "--name-only", "feature", "build.log"), "");
  assert.equal(readFileSync(join(f.cwd, "build.log"), "utf8"), "local build output\n");
});

for (const status of ["confirmed", "requested"] as const) test(`旧会话恢复清单操作直接结束，不再改写 ${status} 历史记录或调用内核`, async t => {
  const f = fixture(t);
  writeFileSync(join(f.cwd, "feature.ts"), "feature\n");
  git(f.cwd, "add", "feature.ts"); git(f.cwd, "commit", "-qm", "feat: feature");
  f.task.summary.delivery_selection = { status, paths: ["feature.ts"], excluded_paths: ["missed.ts"],
    observed_paths: ["feature.ts", "missed.ts"], head: git(f.cwd, "rev-parse", "HEAD"), baseline: f.base,
    waiting_id: "original-decision", confirmation_mode: "human", updated_at: new Date().toISOString() };
  const host = f.service.taskHostRuntime(f.task);
  const requestId = recordTaskHostInstruction(f.task.summary, "补回 missed.ts，修复需要的 dependency.ts 也一起提交");
  await queueTaskHostOperation(host, "legacy-restore", { action: "restore_delivery_paths",
    reason: "落实责任人最新意见", request_id: requestId, paths: ["missed.ts", "dependency.ts"] });
  for (const path of ["missed.ts", "dependency.ts"]) writeFileSync(join(f.cwd, path), "required repair\n");
  git(f.cwd, "add", "missed.ts", "dependency.ts"); git(f.cwd, "commit", "-qm", "feat: repair");
  await finishTaskHostOperation(host);
  const operation = new TaskHostLedger(f.task.summary).read().operations.find(op => op.id === "legacy-restore")!;
  assert.equal(operation.state, "succeeded", operation.result);
  assert.equal(f.task.summary.delivery_selection.status, status);
  assert.equal(f.task.summary.delivery_selection.waiting_id, "original-decision");
  assert.equal(f.task.summary.delivery_selection.confirmation_mode, "human");
  assert.deepEqual(f.task.summary.delivery_selection.excluded_paths, ["missed.ts"]);
  assert.deepEqual(f.task.summary.delivery_selection.paths, ["feature.ts"]);
  assert.equal(f.task.summary.waiting, undefined);
  const state = JSON.parse(readFileSync(join(f.cwd, ".mae-flow.json"), "utf8"));
  assert.ok(!JSON.stringify(state).includes("dependency.ts"), "旧清单操作不再向内核写入文件限制");
});

test("旧已确认操作缺文件快照，排队后补齐代码仍沿用确认并记录实际发布 SHA", async t => {
  const f = fixture(t);
  f.task.summary.push_confirmation = true;
  const host = f.service.taskHostRuntime(f.task); host.allowPush = async () => true;
  await queueTaskHostOperation(host, "legacy-approved-push", { action: "push", reason: "继续已确认的推送" });
  const ledger = new TaskHostLedger(f.task.summary);
  ledger.update({ ...ledger.pending()!, push_confirmed: true });
  writeFileSync(join(f.cwd, "dependency.ts"), "necessary repair\n");
  git(f.cwd, "add", "dependency.ts"); git(f.cwd, "commit", "-qm", "feat: repair dependency");
  const head = git(f.cwd, "rev-parse", "HEAD");
  await finishTaskHostOperation(host);
  const operation = ledger.read().operations.find(op => op.id === "legacy-approved-push")!;
  assert.equal(operation.state, "succeeded", operation.result);
  assert.equal(f.task.summary.waiting, undefined);
  assert.equal(git(f.remote, "rev-parse", "feature"), head);
  assert.equal(f.task.summary.delivery.sha, head);
  assert.equal(f.task.summary.delivery_selection, undefined, "推送不再生成文件选择记录");
});

for (const continuous of [false, true]) test(`同步完成后远端${continuous ? "持续" : "再次"}推进：${continuous ? "三次后停下，不唤醒 Agent 空转" : "同一次宿主操作内重新同步推送"}`, async t => {
  const f = fixture(t);
  git(f.cwd, "push", "-q", f.remote, "feature");
  git(f.peer, "fetch", "-q", "origin", "feature"); git(f.peer, "checkout", "-qb", "feature", "origin/feature");
  writeFileSync(join(f.cwd, "mine.ts"), "my change\n");
  git(f.cwd, "add", "mine.ts"); git(f.cwd, "commit", "-qm", "feat: my change");
  const original = f.service.pushFromHostTransport.bind(f.service);
  let sends = 0, foreign = "";
  f.service.pushFromHostTransport = async (...args: unknown[]) => {
    sends++;
    if (continuous || sends === 1) {
      writeFileSync(join(f.peer, `peer-${sends}.ts`), "peer change\n");
      git(f.peer, "add", "."); git(f.peer, "commit", "-qm", "feat: peer change");
      git(f.peer, "push", "-q", "origin", "feature"); foreign = git(f.peer, "rev-parse", "HEAD");
    }
    return original(...args);
  };
  const operation = await f.push("racing-push");
  assert.equal(sends, continuous ? 3 : 2, operation.result);
  if (continuous) {
    assert.equal(operation.state, "failed"); assert.equal(f.task.summary.status, "failed");
    assert.match(operation.result!, /三次推送均被拒绝.*已停止自动重试/);
    assert.equal(f.service.queue.includes(f.task.summary.id), false);
    assert.equal(git(f.remote, "rev-parse", "feature"), foreign);
  } else {
    assert.equal(operation.state, "succeeded", operation.result);
    assert.equal(operation.push_receipt?.sha, operation.sha);
    assert.equal(git(f.remote, "rev-parse", "feature"), operation.sha);
    assert.equal(git(f.cwd, "merge-base", "--is-ancestor", foreign, operation.sha!), "");
    assert.equal(git(f.remote, "show", "feature:mine.ts"), "my change");
    assert.equal(git(f.remote, "show", "feature:peer-1.ts"), "peer change");
    const manifests = new EventLog(f.service.eventLogPath(f.task.summary.id)).replay().filter(row => row.kind === "push_file_list");
    const last = manifests.at(-1)!.payload as any;
    assert.equal(last.base_sha, foreign, "重试在同步后重新按新的远端起点计算");
    assert.deepEqual(last.files, [{ path: "mine.ts", label: "新增" }]);
  }
});

test("推送已成功、反查前远端又追加：确认祖先关系，不把成功误报成失败", async t => {
  const f = fixture(t);
  writeFileSync(join(f.cwd, "mine.ts"), "my change\n");
  git(f.cwd, "add", "mine.ts"); git(f.cwd, "commit", "-qm", "feat: my change");
  const hook = join(f.remote, "hooks", "post-receive");
  writeFileSync(hook, `#!/bin/sh
while read old new ref; do
  tree=$(git rev-parse "$new^{tree}")
  next=$(printf 'feat: concurrent follow-up\\n' | git -c user.name=peer -c user.email=peer@test commit-tree "$tree" -p "$new")
  git update-ref "$ref" "$next" "$new" || exit 1
done
`);
  chmodSync(hook, 0o755);
  const operation = await f.push("accepted-before-peer");
  assert.equal(operation.state, "succeeded", operation.result);
  const remote = git(f.remote, "rev-parse", "feature");
  assert.notEqual(remote, operation.sha, "反查看到的是外部追加后的提交");
  assert.equal(git(f.remote, "merge-base", "--is-ancestor", operation.sha!, remote), "");
  assert.equal(operation.push_receipt?.sha, git(f.cwd, "rev-parse", "HEAD"), "收据只能登记本次实际推送的 SHA");
});

test("自动交付入口遇到并发推送，也在宿主内同步重试且只触发最终 SHA 的流水线", async t => {
  const f = fixture(t);
  const platform = new FakeGitPlatform(); platform.barePath = f.remote; await platform.start();
  t.after(() => platform.stop());
  f.service.options.delivery = { platformUrl: platform.baseUrl, pollIntervalMs: 100_000, repairRounds: 0 };
  const content = "first=0\n" + "\n".repeat(12) + "last=0\n";
  writeFileSync(join(f.cwd, "main.ts"), content); git(f.cwd, "commit", "-qam", "feat: initial implementation");
  const published = git(f.cwd, "rev-parse", "HEAD");
  git(f.cwd, "push", "-q", f.remote, "feature");
  const mr = await createMergeRequest({ platformUrl: platform.baseUrl, repo: f.remote, sourceBranch: "feature", targetBranch: "main", title: "并发推送" });
  f.task.summary.delivery = { ...f.task.summary.delivery, mr_url: mr.url, mr_id: mr.id,
    git_push: { sha: published, ref: "refs/heads/feature", remote: "origin" }, sha: published };
  f.task.summary.status = "verifying"; f.task.mission = undefined;
  f.task.summary.push_confirmation = false;
  writeFileSync(join(f.cwd, "main.ts"), content.replace("first=0", "first=1")); git(f.cwd, "commit", "-qam", "feat: my change");
  f.task.summary.delivery_selection = { status: "confirmed", paths: ["main.ts"], observed_paths: ["main.ts"], excluded_paths: [],
    head: git(f.cwd, "rev-parse", "HEAD"), baseline: f.base, waiting_id: "approved", updated_at: new Date().toISOString() };
  git(f.peer, "fetch", "-q", "origin", "feature"); git(f.peer, "checkout", "-qb", "feature", "origin/feature");
  const original = f.service.pushFromHostTransport.bind(f.service); let sends = 0;
  f.service.pushFromHostTransport = async (...args: unknown[]) => {
    if (++sends === 1) {
      writeFileSync(join(f.peer, "main.ts"), content.replace("last=0", "last=1")); git(f.peer, "add", ".");
      git(f.peer, "commit", "-qm", "feat: peer change"); git(f.peer, "push", "-q", "origin", "feature");
    }
    return original(...args);
  };
  await f.service.tryDeliver(f.task, f.task.controlEpoch);
  assert.equal(sends, 2, JSON.stringify(f.task.summary));
  const sha = git(f.remote, "rev-parse", "feature");
  assert.equal(f.task.summary.delivery.git_push.sha, sha);
  assert.equal(platform.pipelines.length, 1, JSON.stringify(f.task.summary));
  assert.equal(platform.pipelines[0].sha, sha);
  const manifest = new EventLog(f.service.eventLogPath(f.task.summary.id)).replay().filter(row => row.kind === "push_file_list").at(-1)!.payload as any;
  assert.equal(manifest.head_sha, sha);
  assert.deepEqual(manifest.files, [{ path: "main.ts", label: "修改" }], "自动入口在最后一次真实推送前也生成清单");
  assert.equal(git(f.remote, "show", "feature:main.ts"), content.replace("first=0", "first=1").replace("last=0", "last=1").trim());
});

for (const oldWaiting of ["none", "waiting", "paused"] as const) test(`有未闭环意见时自动更新原 MR（历史待办：${oldWaiting}）`, async t => {
  const f = fixture(t);
  const platform = new FakeGitPlatform();
  platform.barePath = f.remote;
  await platform.start();
  t.after(() => platform.stop());
  f.service.options.delivery = { platformUrl: platform.baseUrl, pollIntervalMs: 100_000, repairRounds: 0 };
  git(f.cwd, "push", "-q", f.remote, "feature");
  const mr = await createMergeRequest({ platformUrl: platform.baseUrl, repo: f.remote, sourceBranch: "feature",
    targetBranch: "main", title: "检视待闭环时交付" });
  f.task.summary.delivery.mr_url = mr.url;
  f.task.summary.delivery.mr_id = mr.id;
  f.task.summary.delivery.git_push = { sha: f.base, ref: "refs/heads/feature", remote: "origin" };
  f.task.summary.status = "verifying";
  f.task.mission = undefined;
  f.task.summary.push_confirmation = true; // 旧设置升级后不再产生推送确认。
  let service = f.service;
  let task = f.task;
  writeFileSync(join(f.cwd, "main.ts"), "export const value = 1;\n");
  git(f.cwd, "commit", "-qam", "feat: implementation");
  const head = git(f.cwd, "rev-parse", "HEAD");
  const store: AnnotationStore = f.service.annotations(f.task);
  const notes = ["暂存意见", "已有答复待核对", "已交办待答复", "随决定等候"].map(note =>
    store.add({ author: "本地用户", artifact: "__workspace_diff__", file: "main.ts", line: 1,
      kind: "code", anchor: "export const value = 1;", note }));
  const [, answered, processing, queued] = notes;
  store.markSent([answered.id, processing.id], "review_repair", "本地用户");
  store.respond(answered.id, { outcome: "fixed", summary: "已经更新初始值", evidence: ["main.ts:1"] });
  store.markSent([queued.id], "queued_decision", "本地用户");
  f.task.summary.delivery.loop = { kind: "review", state: "repairing", review_source: "workspace",
    workspace_review_recheck_required: true, workspace_review_annotation_ids: [answered.id, processing.id] };
  if (oldWaiting === "none") {
    await service.tryDeliver(task, task.controlEpoch);
  } else {
    const waiting = legacyPushWaiting(task, "cloud_push_confirm");
    if (oldWaiting === "paused") {
      task.summary.status = "paused";
      task.summary.control = { last_action: "pause", actor: "本地用户",
        at: new Date().toISOString(), paused_from: "waiting_for_human" };
    }
    service.persist(task);
    await service.shutdown();
    service = new TaskService({ ...service.options });
    t.after(() => service.shutdown());
    assert.equal(service.recover().restored, 1);
    task = service.tasks.get(task.summary.id);
    if (oldWaiting === "paused") {
      assert.equal(task.summary.status, "paused");
      assert.equal(git(f.remote, "rev-parse", "feature"), f.base);
      service.resume(task.summary.id, "本地用户");
    }
    await waitFor(() => !task.deliveryActive, "恢复后的推送未结束");
    assert.equal(task.humanGate.get(waiting.waiting_id).status, "superseded");
  }
  const published = git(f.remote, "rev-parse", "feature");
  assert.notEqual(published, f.base);
  assert.equal(git(f.remote, "show", "feature:main.ts"), git(f.cwd, "show", `${head}:main.ts`));
  assert.equal(task.summary.delivery.git_push.sha, published);
  assert.equal(task.summary.waiting, undefined);
  assert.equal(platform.mergeRequests.length, 1);
  assert.equal(task.summary.delivery.mr_id, mr.id);
  assert.equal(platform.pipelines.length, 1);
  assert.equal(platform.pipelines[0].sha, published);
  const noteStates = new Map(store.list().map(item => [item.id, item] as const));
  const publishedNotes = notes.map(note => noteStates.get(note.id)!);
  assert.deepEqual(publishedNotes.map(note => [note.status, note.sent_via]),
    [["draft", undefined], ["sent", "review_repair"], ["sent", "review_repair"],
      oldWaiting === "none" ? ["sent", "queued_decision"] : ["draft", undefined]]);
  assert.equal(publishedNotes[1].response?.outcome, "fixed");
});

test("真实冲突先返回原检视会话；内核允许解决、提交和重新推送，不要求旧 SHA 许可", async t => {
  const f = fixture(t);
  openKernelFeedback({ host: { kernelRoot }, cwd: f.cwd, workspace: f.task.summary.workspace,
    batch: { schema: "mae-flow-feedback-batch/1", batch_id: "review", task_id: f.task.summary.id,
      base_sha: f.base, opened_at: new Date().toISOString(), items: [{ id: "review-1", source: "mr_discussion",
        source_id: "r1", source_revision: 0, kind: "code_review", summary: "修改返回值", verification: "reviewer" }] } });
  writeFileSync(join(f.cwd, "main.ts"), "export const value = 1;\n");
  git(f.cwd, "add", "main.ts"); git(f.cwd, "commit", "-qm", "review fix");
  const target = f.upstream("main.ts", "export const value = 2;\n");
  const failed = await f.push("conflicted-push");
  assert.equal(failed.state, "failed");
  assert.match(failed.result!, /真实合并冲突/);
  assert.equal(git(f.remote, "branch", "--list", "feature"), "");
  assert.match(f.task.mission, /继续处理检视意见/);
  assert.match(readFileSync(join(f.cwd, "main.ts"), "utf8"), /<<<<<<</);
  assert.ok(existsSync(join(f.cwd, ".git", "MERGE_HEAD")));
  const kernel = new KernelHost({ kernelRoot, workspace: f.cwd, taskId: f.task.summary.id,
    transcriptPath: join(f.task.summary.workspace, "transcript.jsonl") });
  for (const [name, input] of [["task_control", { action: "sync_branch", reason: "解决冲突" }],
    ["Edit", { file_path: join(f.cwd, "main.ts"), old_string: "", new_string: "" }],
    ["Bash", { command: "git add main.ts && git commit --no-edit" }]] as const) {
    const result = await kernel.preTool({ eventId: 1, taskId: f.task.summary.id, sessionId: "main", ts: "",
      kind: "tool_requested", payload: { call_id: `resolve-${name}`, name, input } });
    assert.notEqual(result?.action, "deny", JSON.stringify(result));
  }
  writeFileSync(join(f.cwd, "main.ts"), "export const value = 3;\n");
  git(f.cwd, "add", "main.ts"); git(f.cwd, "commit", "--no-edit", "-q");
  const pushed = await f.push("resolved-push");
  assert.equal(pushed.state, "succeeded", pushed.result);
  assert.equal(git(f.cwd, "merge-base", "--is-ancestor", target, pushed.sha!), "");
  const state = JSON.parse(readFileSync(join(f.cwd, ".mae-flow.json"), "utf8"));
  assert.equal(state.delivery_loop.active_batch_id, "review", "同步不能丢弃未完成检视批次");
  assert.equal(state.delivery_loop.published.sha, pushed.sha);
});

test("拉取基准分支失败时不推送，原目标保留供恢复", async t => {
  const f = fixture(t);
  f.task.summary.delivery.target_branch = "missing-target";
  const op = await f.push("missing-target");
  assert.equal(op.state, "failed");
  assert.match(op.result!, /fetch missing-target/);
  assert.equal(git(f.remote, "branch", "--list", "feature"), "");
  assert.match(f.task.mission, /继续处理检视意见/);
});

test("同步上游平台目录后仍可带本地编译产物推送，仅 HEAD 进入原 MR 分支", async t => {
  const f = fixture(t);
  writeFileSync(join(f.cwd, "feature.ts"), "export const feature = true;\n");
  git(f.cwd, "add", "feature.ts"); git(f.cwd, "commit", "-qm", "task source");
  const initial = git(f.cwd, "rev-parse", "HEAD");
  mkdirSync(join(f.peer, ".claude"));
  f.upstream(".claude/upstream.md", "upstream instructions\n");
  const target = f.upstream("toolType.dat", "baseline binary");
  await f.service.syncTargetBeforePush(f.task, "main", f.task.controlEpoch);
  writeFileSync(join(f.cwd, "toolType.dat"), "local build output");
  mkdirSync(join(f.cwd, "imap")); writeFileSync(join(f.cwd, "imap/output.o"), "object");
  f.task.summary.delivery_selection = { status: "confirmed", head: initial, baseline: f.base,
    paths: ["feature.ts"], observed_paths: ["feature.ts"], excluded_paths: [], waiting_id: "reviewed", updated_at: "now" };
  const head = git(f.cwd, "rev-parse", "HEAD");
  const op = await f.push("push-with-local-output");
  assert.equal(op.state, "succeeded", op.result);
  assert.equal(git(f.remote, "rev-parse", "feature"), head);
  assert.equal(git(f.remote, "show", "feature:toolType.dat"), "baseline binary");
  assert.equal(git(f.remote, "ls-tree", "--name-only", "feature", "imap"), "");
  assert.equal(git(f.cwd, "merge-base", "--is-ancestor", target, head), "");
  assert.equal(readFileSync(join(f.cwd, "toolType.dat"), "utf8"), "local build output");
  assert.deepEqual((await deliveryChangeSnapshot(f.cwd))!.committed_paths, ["feature.ts"]);
  const state = JSON.parse(readFileSync(join(f.cwd, ".mae-flow.json"), "utf8"));
  assert.equal(state.delivery_loop.published.sha, head, "真实内核接受同步后的发布 SHA");
});

test("宿主等待推送的旧任务重启后自动推送；连续 CI 修复与排队后的重建提交直接发布", async t => {
  const f = fixture(t);
  f.task.summary.push_confirmation = true;
  git(f.cwd, "push", "-q", f.remote, "feature");
  f.task.summary.delivery.git_push = { sha: f.base, ref: "refs/heads/feature", remote: "origin" };
  writeFileSync(join(f.cwd, "feature.ts"), "export const feature = 1;\n");
  git(f.cwd, "add", "feature.ts"); git(f.cwd, "commit", "-qm", "CI repair");
  const first = git(f.cwd, "rev-parse", "HEAD");
  await queueTaskHostOperation(f.service.taskHostRuntime(f.task), "first", { action: "push", reason: "修复后推送" });
  const waiting = legacyPushWaiting(f.task, "host_push_confirm", "first");
  f.service.persist(f.task);
  await f.service.shutdown();
  const service: any = new TaskService({ ...f.service.options });
  t.after(() => service.shutdown());
  let notifications = 0;
  service.notifyWaiting = () => { notifications++; };
  assert.equal(service.recover().restored, 1);
  const task = service.tasks.get(f.task.summary.id);
  await waitFor(() => !task.hostActionActive, "旧宿主推送未完成");
  assert.equal(task.humanGate.get(waiting.waiting_id).status, "superseded");
  assert.equal(new TaskHostLedger(task.summary).read().operations[0].state, "succeeded");
  assert.equal(git(f.remote, "rev-parse", "feature"), first);
  const runtime = () => {
    task.summary.status = "running";
    return service.taskHostRuntime(task);
  };
  for (const round of [2, 3]) {
    writeFileSync(join(f.cwd, "feature.ts"), `export const feature = ${round};\n`);
    git(f.cwd, "commit", "-qam", "next CI repair");
    const nextHost = runtime();
    await queueTaskHostOperation(nextHost, `repair-${round}`, { action: "push", reason: "继续修复" });
    // 模拟排队后宿主重建 merge/提交说明；只变提交对象，不再当成授权失效。
    git(f.cwd, "commit", "--amend", "-qm", `compliant repair ${round}`);
    const head = git(f.cwd, "rev-parse", "HEAD");
    assert.notEqual(task.summary.delivery.sha, head);
    await finishTaskHostOperation(nextHost);
    const op = new TaskHostLedger(task.summary).read().operations.find(row => row.id === `repair-${round}`)!;
    assert.equal(op.state, "succeeded", op.result);
    assert.equal(op.sha, head);
    assert.equal(git(f.remote, "rev-parse", "feature"), head);
    assert.equal(task.summary.delivery.sha, head);
    assert.equal(task.summary.waiting, undefined);
  }
  assert.equal(notifications, 0, "恢复和后续修复均不问推送");
});

test("升级保留旧卡已落盘的明确修改决定，原提交不会自动推送", async t => {
  const f = fixture(t);
  writeFileSync(join(f.cwd, "feature.ts"), "export const feature = true;\n");
  git(f.cwd, "add", "feature.ts"); git(f.cwd, "commit", "-qm", "feature");
  await queueTaskHostOperation(f.service.taskHostRuntime(f.task), "rework", { action: "push", reason: "推送" });
  const waiting = legacyPushWaiting(f.task, "host_push_confirm", "rework");
  f.task.humanGate.resolve(waiting.waiting_id, {
    stateVersion: waiting.state_version, decision: "先调整", notes: "小协作平台手机审批：保留原行为",
  });
  f.service.persist(f.task);
  await f.service.shutdown();
  const service: any = new TaskService({ ...f.service.options });
  t.after(() => service.shutdown());
  assert.equal(service.recover().restored, 1);
  const task = service.tasks.get(f.task.summary.id);
  assert.equal(task.summary.status, "queued");
  assert.match(task.mission, /保留原行为/);
  assert.doesNotMatch(task.mission, /小协作平台手机审批/);
  assert.equal(new TaskHostLedger(task.summary).read().operations[0].state, "failed");
  assert.equal(git(f.remote, "branch", "--list", "feature"), "");
});

test("#654 先调整只引用待处理意见，已闭环意见不会唤醒 Agent", async t => {
  const f = fixture(t);
  const notes = f.service.annotations(f.task);
  const draft = notes.add({ author: "本地用户", kind: "code", artifact: "diff", file: "a.txt",
    line: 1, anchor: "原代码", note: "补齐空输入分支" });
  const closed = notes.add({ author: "本地用户", kind: "code", artifact: "diff", file: "a.txt",
    line: 2, anchor: "原代码", note: "已说明的旧意见" });
  notes.drop(closed.id, "本地用户");
  await queueTaskHostOperation(f.service.taskHostRuntime(f.task), "draft-adjust", { action: "push", reason: "推送" });
  const waiting = legacyPushWaiting(f.task, "host_push_confirm", "draft-adjust");
  const decision = f.task.humanGate.resolve(waiting.waiting_id, {
    stateVersion: waiting.state_version, decision: "先调整", decidedBy: "本地用户",
  });
  f.service.finishHostPushDecision(f.task, decision);
  assert.match(f.task.mission, /补齐空输入分支/);
  assert.doesNotMatch(f.task.mission, /已说明的旧意见/);
  assert.equal(notes.list().find((note: { id: string }) => note.id === draft.id)?.status, "draft");
  assert.equal(git(f.remote, "branch", "--list", "feature"), "");
});

for (const [scene, notes] of [
  ["宿主卡空备注", ""],
  ["宿主卡只有手机渠道名", "小协作平台手机审批"],
  ["宿主卡已重复弹出", ""],
  ["旧宿主空返工已排队", ""],
  ["普通交付卡空备注", ""],
] as const) test(`#654 升级保留暂缓推送：${scene}`, async t => {
  const f = fixture(t);
  const cloud = scene === "普通交付卡空备注";
  const id = f.task.summary.id;
  writeFileSync(join(f.cwd, "feature.ts"), "export const feature = true;\n");
  git(f.cwd, "add", "feature.ts"); git(f.cwd, "commit", "-qm", "feature");
  const head = git(f.cwd, "rev-parse", "HEAD");
  const ledger = new TaskHostLedger(f.task.summary);
  if (!cloud) await queueTaskHostOperation(f.service.taskHostRuntime(f.task), "original", { action: "push", reason: "推送" });
  const waiting = legacyPushWaiting(f.task, cloud ? "cloud_push_confirm" : "host_push_confirm", "original");
  const decision = cloud ? "需要调整代码" : "先调整";
  f.task.humanGate.resolve(waiting.waiting_id, {
    stateVersion: waiting.state_version, decision, answers: { "是否推送？": decision }, notes,
  });
  if (scene === "宿主卡已重复弹出" || scene === "旧宿主空返工已排队") {
    ledger.update({ ...ledger.pending()!, state: "failed", result: "用户要求调整本次推送" });
    f.task.summary.waiting = undefined;
    f.task.summary.status = "running";
    f.task.mission = "用户要求调整推送，请整理后重新发起：\n先调整\n先调整\n";
    if (scene === "宿主卡已重复弹出") {
      await queueTaskHostOperation(f.service.taskHostRuntime(f.task), "reopened", { action: "push", reason: "重新发起" });
      legacyPushWaiting(f.task, "host_push_confirm", "reopened");
    } else {
      f.task.summary.status = "queued";
    }
  }
  f.service.persist(f.task);
  await f.service.shutdown();

  let service: any = new TaskService({ ...f.service.options });
  assert.equal(service.recover().restored, 1);
  let task = service.tasks.get(id);
  assert.equal(task.summary.status, "paused");
  assert.equal(task.summary.detail, "已暂缓推送，请补充调整要求或检视意见后继续");
  assert.ok(!task.mission?.includes("重新发起"));
  assert.ok(!service.queue.includes(id));
  assert.equal(git(f.remote, "branch", "--list", "feature"), "");
  await service.shutdown();

  service = new TaskService({ ...f.service.options });
  t.after(() => service.shutdown());
  assert.equal(service.recover().restored, 1);
  task = service.tasks.get(id);
  assert.equal(task.summary.status, "paused", "再次重启仍须人主动恢复");
  assert.equal(git(f.remote, "branch", "--list", "feature"), "");
  if (!cloud) {
    service.resume(id, "本地用户");
    await waitFor(() => !task.hostActionActive, "恢复后推送未完成");
    assert.equal(git(f.remote, "rev-parse", "feature"), head);
    assert.equal(task.summary.waiting, undefined);
    assert.equal(new TaskHostLedger(task.summary).read().operations.filter(op => op.state === "succeeded").length, 1);
  }
});

test("传输失败保留真实旧 SHA，重试自动推送；切到其他分支不能发布", async t => {
  const f = fixture(t);
  f.task.summary.push_confirmation = true;
  writeFileSync(join(f.cwd, "feature.ts"), "export const feature = true;\n");
  git(f.cwd, "add", "feature.ts"); git(f.cwd, "commit", "-qm", "repair");
  const head = git(f.cwd, "rev-parse", "HEAD");
  f.task.summary.delivery_selection = { paths: ["feature.ts"], excluded_paths: [], observed_paths: ["feature.ts"],
    head: f.base, baseline: f.base, status: "confirmed", waiting_id: "confirmed", updated_at: new Date().toISOString() };
  let notifications = 0; f.service.notifyWaiting = () => notifications++;
  const runtime = () => {
    f.task.summary.status = "running";
    const host = f.service.taskHostRuntime(f.task); host.allowPush = async () => true;
    return host;
  };
  const failedHost = runtime();
  failedHost.push = async () => { throw new Error("simulated network failure"); };
  await queueTaskHostOperation(failedHost, "network-failed", { action: "push", reason: "修复" });
  await finishTaskHostOperation(failedHost);
  assert.equal(new TaskHostLedger(f.task.summary).read().operations[0].state, "failed");
  assert.equal(f.task.summary.delivery.sha, f.base);
  assert.equal(git(f.remote, "branch", "--list", "feature"), "");
  const retryHost = runtime();
  await queueTaskHostOperation(retryHost, "network-retry", { action: "push", reason: "重试" });
  await finishTaskHostOperation(retryHost);
  assert.equal(git(f.remote, "rev-parse", "feature"), head);
  assert.equal(f.task.summary.delivery.sha, head);
  assert.equal(notifications, 0);
  const switchedHost = runtime();
  await queueTaskHostOperation(switchedHost, "switched-branch", { action: "push", reason: "推送" });
  git(f.cwd, "checkout", "-qb", "other");
  await finishTaskHostOperation(switchedHost);
  const switched = new TaskHostLedger(f.task.summary).read().operations.find(op => op.id === "switched-branch")!;
  assert.equal(switched.state, "failed");
  assert.match(switched.result!, /工作分支已切换/);
  assert.equal(git(f.remote, "rev-parse", "feature"), head);
});

test("自动推送既有 commit，不加入暂存或未跟踪文件", async t => {
  const f = fixture(t);
  f.task.summary.push_confirmation = true;
  writeFileSync(join(f.cwd, 'feature.ts'), 'export const feature = true;\n');
  writeFileSync(join(f.cwd, 'local.ts'), 'export const localOnly = true;\n');
  git(f.cwd, 'add', 'feature.ts', 'local.ts'); git(f.cwd, 'commit', '-qm', 'task changes');
  writeFileSync(join(f.cwd, 'selected-local.ts'), 'export const selectedLocal = true;\n');
  writeFileSync(join(f.cwd, 'unrelated.ts'), 'export const stagedOnly = true;\n');
  git(f.cwd, 'add', 'unrelated.ts');
  const host = f.service.taskHostRuntime(f.task);
  host.allowPush = async () => true;
  await queueTaskHostOperation(host, 'selected-push', { action: 'push', reason: '交付所选文件' });
  await finishTaskHostOperation(host);
  const op = new TaskHostLedger(f.task.summary).read().operations[0];
  assert.equal(op.state, 'succeeded', op.result);
  assert.equal(git(f.remote, 'show', 'feature:local.ts'), 'export const localOnly = true;');
  assert.equal(git(f.remote, 'show', 'feature:feature.ts'), 'export const feature = true;');
  assert.equal(readFileSync(join(f.cwd, 'local.ts'), 'utf8'), 'export const localOnly = true;\n');
  assert.equal(git(f.remote, 'ls-tree', '--name-only', 'feature', 'unrelated.ts'), '');
  assert.equal(git(f.cwd, 'diff', '--cached', '--name-only'), 'unrelated.ts');
  assert.equal(git(f.remote, 'ls-tree', '--name-only', 'feature', 'selected-local.ts'), '', '宿主只发布已提交的代码');
  assert.equal(f.task.summary.waiting, undefined);
  assert.equal(f.task.summary.delivery_selection, undefined);
});

test("准备推送时取消单个工具调用，不能留下下一轮会执行的推送", async t => {
  const f = fixture(t);
  const controller = new AbortController();
  const tool = createTaskHostTools(f.service.taskHostRuntime(f.task)).find(item => item.name === "task_control")!;
  const preparing = (tool.execute as any)("canceled-push", { action: "push", reason: "准备发布" }, controller.signal);
  controller.abort();
  assert.equal((await preparing).isError, true);
  assert.equal(new TaskHostLedger(f.task.summary).pending(), undefined);
});
