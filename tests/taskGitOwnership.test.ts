import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { prepareContainerHostPaths } from "../src/containerOwnership.ts";
import { TaskService } from "../src/taskService.ts";

const containerUid = 1001;
const user = `${containerUid}:${containerUid}`;
const linuxRoot = process.platform === "linux" && process.getuid?.() === 0;

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", `safe.directory=${cwd}`, "-c", "user.name=test",
    "-c", "user.email=test@localhost", ...args], {
    cwd, encoding: "utf8", env: { ...process.env,
      GIT_AUTHOR_DATE: "2026-11-19T00:00:00Z", GIT_COMMITTER_DATE: "2026-11-19T00:00:00Z" },
  }).trim();
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "task-git-owner-"));
  const workspace = join(root, "task");
  const cwd = join(workspace, "repositories", "business");
  const logs: string[] = [];
  mkdirSync(cwd, { recursive: true });
  chmodSync(root, 0o755);
  git(cwd, "init", "-qb", "feature");
  git(cwd, "commit", "--allow-empty", "-qm", "[T652][docs] 修复代码");
  const sha = git(cwd, "rev-parse", "HEAD");
  const before = { sha, workspace_fingerprint: createHash("sha256").update(sha).digest("hex") };
  const invalid = [{ sha, subject: git(cwd, "log", "-1", "--format=%s") }];
  const service: any = new TaskService({ dataDir: join(root, "data"), provider: "test",
    model: "test", modelsJson: {}, maxConcurrent: 0,
    isolation: { image: "test", user }, log: (message: string) => logs.push(message) });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const task = { cwd, summary: { id: "task-652", workspace, ticket: "T652", detail: "" } };
  service.invalidTaskCommitSubjects = async () => [];
  prepareContainerHostPaths({ workspace: cwd, user, volumes: [], markerRoot: join(root, "markers") });
  const objects = join(cwd, ".git", "objects");
  return { root, workspace, cwd, logs, service, task, before, invalid, objects };
}

for (const outcome of ["success", "error", "ref locked"] as const) {
  test(`重写提交后移交实际代码仓的 Git 属主（${outcome}）`, async t => {
    const f = fixture(t);
    const repair = t.mock.fn();
    f.service.repairTaskGitOwnership = repair;
    if (outcome === "error") {
      f.service.invalidTaskCommitSubjects = async () => { throw new Error("检查中断"); };
    } else if (outcome === "ref locked") {
      writeFileSync(join(f.cwd, ".git", "refs", "heads", "feature.lock"), "");
    }
    const work = f.service.rewriteUnpushedCommitMessages(f.task, f.before, f.invalid);
    if (outcome === "success") {
      assert.notEqual((await work).after.sha, f.before.sha);
    } else {
      await assert.rejects(work, outcome === "error" ? /检查中断/ : /未覆盖新现场/);
      assert.equal(git(f.cwd, "rev-parse", "HEAD"), f.before.sha);
    }
    assert.equal(repair.mock.callCount(), 1);
    assert.deepEqual(repair.mock.calls[0].arguments, [f.task, f.cwd]);
  });
}

for (const outcome of ["merge", "abort", "absorb"] as const) {
  test(`分支同步在 ${outcome} 后移交实际代码仓的 Git 属主`, async t => {
    const f = fixture(t);
    const remote = join(f.root, "remote.git");
    const peer = join(f.root, "peer");
    const conflict = outcome === "abort";
    const target = outcome === "absorb" ? "feature" : "main";
    git(f.root, "init", "--bare", "-q", remote);
    git(f.cwd, "push", "-q", remote, `HEAD:refs/heads/${target}`);
    git(f.root, "clone", "-q", "--no-local", "-b", target, remote, peer);
    writeFileSync(join(peer, "upstream.txt"), "upstream\n");
    git(peer, "add", "upstream.txt");
    git(peer, "commit", "-qm", "upstream");
    git(peer, "push", "-q", "origin", target);
    const file = conflict ? "upstream.txt" : "local.txt";
    writeFileSync(join(f.cwd, file), "local\n");
    git(f.cwd, "add", file);
    git(f.cwd, "commit", "-qm", "local");
    const original = git(f.cwd, "rev-parse", "HEAD");
    const task = { ...f.task, summary: { ...f.task.summary, repo_url: remote,
      delivery: { target_branch: target, git_push: { sha: f.before.sha } } } };
    f.service.options.host = { kernelRoot: join(process.cwd(), "kernel") };
    f.service.current = () => true;
    f.service.persist = () => {};
    f.service.feedbackBaseSha = () => original;
    const handoff = f.service.repairTaskGitOwnership.bind(f.service);
    const repair = t.mock.fn(handoff);
    f.service.repairTaskGitOwnership = repair;
    const sync = f.service.branchSync(task);

    if (conflict) {
      // 真实 Git merge 产生冲突；拒绝覆盖非文件的 MERGE_HEAD 后执行 merge --abort。
      mkdirSync(join(f.cwd, ".git", "MERGE_HEAD"));
      assert.equal(await sync.repair(original, undefined), true);
      assert.match(task.summary.detail, /冲突现场安全落盘失败/);
      assert.equal(git(f.cwd, "rev-parse", "HEAD"), original);
      assert.equal(git(f.cwd, "ls-files", "-u"), "");
    } else {
      if (outcome === "absorb") assert.equal(await sync.absorb("feature"), "absorbed");
      else await sync.syncBeforePush(target);
      assert.notEqual(git(f.cwd, "rev-parse", "HEAD"), original);
      assert.equal(git(f.cwd, "show", "HEAD:upstream.txt"), "upstream");
    }
    assert.equal(repair.mock.callCount(), 1);
    assert.deepEqual(repair.mock.calls[0].arguments, [task, f.cwd]);
    if (linuxRoot) {
      assert.equal(lstatSync(join(f.cwd, ".git", "index")).uid, containerUid);
      assert.equal(lstatSync(join(f.cwd, ".git", "refs", "remotes", "origin", target)).uid, containerUid);
    }
  });
}

test("Linux root 修正提交后，UID 1001 能写入同前缀对象", { skip: !linuxRoot && "需要 Linux root 创建不同 UID 的 Git 对象并验证实际写入权限" }, async t => {
  const f = fixture(t);
  const { after } = await f.service.rewriteUnpushedCommitMessages(f.task, f.before, f.invalid);
  const prefix = after.sha.slice(0, 2);

  let content: string;
  for (let i = 0; ; i++) {
    content = `same-object-directory-${i}\n`;
    const sha = createHash("sha1").update(`blob ${Buffer.byteLength(content)}\0${content}`).digest("hex");
    if (sha.startsWith(prefix)) break;
  }
  writeFileSync(join(f.cwd, "agent.txt"), content);
  execFileSync("git", ["-c", "user.name=agent", "-c", "user.email=agent@localhost", "add", "agent.txt"], {
    cwd: f.cwd, uid: containerUid, gid: containerUid, env: { ...process.env, HOME: tmpdir() },
  });
  assert.equal(git(f.cwd, "diff", "--cached", "--name-only"), "agent.txt");
  assert.deepEqual(readdirSync(f.objects, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && lstatSync(join(f.objects, entry.name)).uid === 0)
    .map(entry => entry.name), []);
  assert.equal(lstatSync(join(f.objects, prefix, after.sha.slice(2))).uid, containerUid);
});

test("等待前修复只触及任务内的仓；修复失败有日志且保留原 Git 结果", { skip: !linuxRoot && "需要 Linux root 创建不同 UID 的 Git 对象并验证实际写入权限" }, async t => {
  const f = fixture(t);
  const leaked = join(f.objects, "aa");
  mkdirSync(leaked, { mode: 0o755 });
  f.service.checkTaskGitOwnership(f.task);
  assert.equal(lstatSync(leaked).uid, containerUid);
  assert.ok(f.logs.some(message => message.includes("已修复 Git 属主")));
  const count = f.logs.length;
  f.service.checkTaskGitOwnership(f.task);
  assert.equal(f.logs.length, count);

  const outside = join(f.root, "outside");
  mkdirSync(outside);
  git(outside, "init", "-q");
  const linkedRepo = join(f.workspace, "linked");
  symlinkSync(outside, linkedRepo);
  f.service.repairTaskGitOwnership(f.task, linkedRepo);
  assert.equal(lstatSync(join(outside, ".git")).uid, 0);

  const external = join(outside, "shared-object");
  writeFileSync(external, "untouched");
  linkSync(external, join(leaked, "shared-object"));
  const { after } = await f.service.rewriteUnpushedCommitMessages(f.task, f.before, f.invalid);
  assert.notEqual(after.sha, f.before.sha);
  assert.equal(lstatSync(external).uid, 0);
  assert.ok(f.logs.some(message => message.includes("Git 属主交还失败") && message.includes("共享硬链接")));
});
