import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { prepareContainerHostPaths } from "../src/containerOwnership.ts";
import {
  createTicketConflictLookup, runnableQueuePositions, scheduledGraphDependencies,
} from "../src/dependencyScheduling.ts";
import {
  clearExecutionPlanCache, readCurrentExecutionPlanReading, readCurrentExecutionPlanReadingAsync,
} from "../src/executionPlan.ts";
import { FeedbackStore, FeedbackStoreCorruptionError, type FeedbackRecord } from "../src/feedbackStore.ts";
import { FileProjectionCache } from "../src/fileProjectionCache.ts";
import {
  clearICodeMutationsCache, hasICodeMutations, listICodeChangePeriods, resolveICodeSessionDir,
} from "../src/icodeMutationsAdapter.ts";
import { TaskService, type TaskSummary } from "../src/taskService.ts";

function directory(t: TestContext): string {
  const dir = fs.mkdtempSync(join(tmpdir(), "mfc-backend-phase2-"));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  return dir;
}

function observeReads(t: TestContext, match: (path: string) => boolean) {
  const read = fs.readFileSync;
  const spy = t.mock.method(fs, "readFileSync", (...args: Parameters<typeof read>) => read(...args));
  syncBuiltinESMExports();
  t.after(() => {
    spy.mock.restore();
    syncBuiltinESMExports();
  });
  return () => spy.mock.calls.filter(call => match(String(call.arguments[0]))).length;
}

test("iCode reuses a multi-MB snapshot and line counts, invalidating on size or mtime changes", t => {
  clearICodeMutationsCache();
  const workspace = directory(t);
  const agentDir = join(workspace, "agent");
  const sessionsRoot = join(workspace, "sessions");
  const id = "12bc951c-213f-1234-8765-12bc951c213f";
  const session = join(sessionsRoot, id.replaceAll("-", ""));
  const mutationsDir = join(session, "mutations");
  const beforeHash = "a".repeat(64);
  const afterHash = "b".repeat(64);
  const otherHash = "c".repeat(64);
  fs.mkdirSync(agentDir);
  fs.mkdirSync(mutationsDir, { recursive: true });
  fs.writeFileSync(join(agentDir, "icode-session-id.txt"), id);
  fs.writeFileSync(join(mutationsDir, beforeHash), "before\n");
  fs.writeFileSync(join(mutationsDir, afterHash), "first\nsecond\n");
  fs.writeFileSync(join(mutationsDir, otherHash), "first\nsecond\nthird\n");
  const snapshot = join(session, "session.recovery.json");
  const save = (hash: string, count: number, at: number) => {
    const mutation = { path: join(workspace, "code.ts"), timestamp: 1_780_000_000,
      before_hash: beforeHash, after_hash: hash };
    fs.writeFileSync(snapshot, JSON.stringify({
      ignoredTranscript: "x".repeat(4 * 1024 * 1024),
      state: { chrys_mutations: { turns: Array.from({ length: count }, () => ({ mutations: [mutation] })) } },
    }));
    fs.utimesSync(snapshot, at, at);
  };
  const readCount = observeReads(t, path => path.startsWith(workspace));
  const parse = t.mock.method(JSON, "parse");
  const readdir = t.mock.method(fs, "readdirSync");
  syncBuiltinESMExports();
  t.after(() => { readdir.mock.restore(); syncBuiltinESMExports(); });
  const input = { workspace, repoRoot: workspace, agentDir, sessionsRoot };
  save(afterHash, 1, 1_780_000_000);
  const coldAt = performance.now();
  assert.equal(hasICodeMutations(input), true);
  const [period] = listICodeChangePeriods(input);
  const cold = performance.now() - coldAt;
  assert.equal(period.additions, 2);
  assert.equal(period.deletions, 1);
  period.fileStats![0]!.additions = 999;
  period.files!.push("unrelated");
  const initialReads = readCount();
  const initialParses = parse.mock.callCount();
  const initialScans = readdir.mock.callCount();
  const warmAt = performance.now();
  for (let i = 0; i < 50; i++) {
    assert.equal(hasICodeMutations(input), true);
    const [current] = listICodeChangePeriods(input);
    assert.equal(current.fileStats![0]!.additions, 2);
    assert.deepEqual(current.files, ["code.ts"]);
  }
  const warm = (performance.now() - warmAt) / 50;
  assert.equal(readCount(), initialReads);
  assert.equal(parse.mock.callCount(), initialParses);
  assert.equal(readdir.mock.callCount(), initialScans);
  t.diagnostic(`iCode cold ${cold.toFixed(3)} ms, warm mean ${warm.toFixed(3)} ms`);
  const original = fs.statSync(snapshot);
  save(otherHash, 1, 1_780_000_001);
  assert.equal(fs.statSync(snapshot).size, original.size);
  assert.equal(listICodeChangePeriods(input)[0]?.additions, 3);
  const beforeGrowth = fs.statSync(snapshot);
  save(otherHash, 2, 1_780_000_001);
  assert.equal(fs.statSync(snapshot).mtimeMs, beforeGrowth.mtimeMs);
  assert.deepEqual(listICodeChangePeriods(input).map(period => period.id), ["r1", "r2"]);

  const renamed = join(sessionsRoot, id.replace("-", ""));
  fs.renameSync(session, renamed);
  assert.equal(resolveICodeSessionDir(id, agentDir, sessionsRoot)?.sessionDir, renamed);
  const afterRenameScans = readdir.mock.callCount();
  assert.equal(resolveICodeSessionDir(id, agentDir, sessionsRoot)?.sessionDir, renamed);
  assert.equal(readdir.mock.callCount(), afterRenameScans);
  clearICodeMutationsCache();
  const afterClear = readCount();
  assert.equal(hasICodeMutations(input), true);
  assert.ok(readCount() > afterClear);
});

test("TS execution plans use both entry points without spawning Python after a state update", async t => {
  clearExecutionPlanCache();
  const workspace = directory(t);
  const kernelRoot = join(workspace, "kernel");
  fs.mkdirSync(join(kernelRoot, "scripts"), { recursive: true });
  fs.writeFileSync(join(kernelRoot, "scripts", "mae-flow.py"), "");
  const childProcess = (await import("node:child_process")).default;
  const spawn = t.mock.method(childProcess, "spawnSync");
  const exec = t.mock.method(childProcess, "execFile");
  syncBuiltinESMExports();
  t.after(() => { spawn.mock.restore(); exec.mock.restore(); syncBuiltinESMExports(); });

  const statePath = join(workspace, ".mae-flow.json");
  const setState = (current: string, revision: number) => {
    const next = statePath + ".next";
    fs.writeFileSync(next, JSON.stringify({ schema: "mae-flow-ts/1", engine: "ts", current, revision, config: {}, quality: {},
      delivery_loop: { history: [], close_events: [], published_pushes: [] } }));
    fs.renameSync(next, statePath);
  };
  const options = { workspace, kernelRoot };
  setState("story", 1);
  assert.equal(readCurrentExecutionPlanReading(options).plan?.contract.human_decision, true);
  const measurements: number[] = [];
  for (let revision = 2; revision < 32; revision++) {
    const stage = revision % 2 ? "story" : "build";
    setState(stage, revision);
    const started = performance.now();
    const reading = revision % 2
      ? await readCurrentExecutionPlanReadingAsync(options)
      : readCurrentExecutionPlanReading(options);
    measurements.push(performance.now() - started);
    assert.equal(reading.plan?.step.id, stage);
    assert.equal(reading.plan?.step.state_revision, revision);
    assert.deepEqual(reading.kernel_warnings, []);
  }
  assert.equal(readCurrentExecutionPlanReading({ workspace }).plan?.step.id, "story");
  assert.equal(spawn.mock.callCount(), 0);
  assert.equal(exec.mock.callCount(), 0);
  measurements.sort((a, b) => a - b);
  const median = measurements[Math.floor(measurements.length / 2)]!;
  assert.ok(median < 5, `Median uncached TS read was ${median} ms`);
  t.diagnostic(`TS execution plan uncached median ${median.toFixed(3)} ms`);
});

function feedback(id: string, updated_at: string): FeedbackRecord {
  return { id, batch_id: "batch", source: "workspace", source_id: id, source_revision: 1,
    observed_sha: "a".repeat(40), summary: "反馈", verification: "owner", status: "open", updated_at };
}

test("feedback projections are shared between readers and preserve tail repair and middle-line errors", t => {
  const path = join(directory(t), "feedback", "index.jsonl");
  const store = new FeedbackStore(path);
  store.upsert([feedback("a", "2026-12-02T00:00:00Z"), feedback("b", "2026-12-01T00:00:00Z")]);
  const readCount = observeReads(t, file => file === path);
  const observed = store.list("observed");
  assert.deepEqual(observed.map(row => row.id), ["a", "b"]);
  observed[0]!.status = "closed";
  assert.deepEqual(new FeedbackStore(path).list().map(row => row.id), ["b", "a"]);
  assert.equal(store.list("observed")[0]?.status, "open");
  assert.equal(readCount(), 1);

  fs.appendFileSync(path, '{"op":"up');
  assert.equal(store.list().length, 2);
  store.resolve("a", "closed", "已处理");
  assert.equal(store.list("observed")[0]?.status, "closed");

  const validText = fs.readFileSync(path, "utf8");
  const badPath = join(path, "..", "replace.jsonl");
  fs.writeFileSync(badPath, "{broken}\n" + validText);
  fs.renameSync(badPath, path);
  assert.throws(() => store.list(), FeedbackStoreCorruptionError);
  assert.throws(() => store.upsert([feedback("c", "2026-12-03T00:00:00Z")]), FeedbackStoreCorruptionError);
  assert.throws(() => store.resolve("a", "open", "重开"), FeedbackStoreCorruptionError);
  fs.writeFileSync(path, validText.trimEnd());
  store.upsert([feedback("c", "2026-12-03T00:00:00Z")]);
  assert.deepEqual(store.list("observed").map(row => row.id), ["a", "b", "c"]);
});

test("the file projection cache evicts its least recently used file", t => {
  const dir = directory(t);
  const paths = [1, 2, 3].map(i => join(dir, String(i)));
  for (const path of paths) fs.writeFileSync(path, "content");
  const cache = new FileProjectionCache<number>(2);
  let reads = 0;
  const read = (index: number) => cache.read(paths[index]!, () => ++reads);
  assert.deepEqual([0, 1, 0, 2, 0, 1].map(read), [1, 2, 1, 3, 1, 4]);
});

function schedulingFixture(count: number) {
  let reads = 0;
  const tasks = new Map(Array.from({ length: count }, (_, index) => {
    const id = String(index);
    const summary = { id, status: "queued", ticket: index % 2 ? "shared" : id,
      repo_url: "https://example.com/business.git" } as TaskSummary;
    return [id, { get summary() { reads++; return summary; } }] as const;
  }));
  const queue = [...tasks.keys()].reverse();
  return { host: { tasks, completed: () => false, persist: () => {}, wake: () => {} }, queue, reads: () => reads };
}

test("dependency projection indexes a large queue and graph in linear work", t => {
  const run = (count: number) => {
    const f = schedulingFixture(count);
    const started = performance.now();
    const positions = runnableQueuePositions(f.host, f.queue);
    const duration = performance.now() - started;
    assert.equal(positions.size, count / 2 + 1);
    assert.equal(positions.get(String(count - 1)), 0);
    assert.equal(positions.get("1"), undefined);
    assert.ok(f.reads() < 30 * count, `${f.reads()} task summary reads for ${count} tasks`);
    return duration;
  };
  run(1_000);
  for (const size of [2_000, 8_000]) t.diagnostic(`${size} queued tasks: ${run(size).toFixed(3)} ms`);

  const f = schedulingFixture(5);
  const a = f.host.tasks.get("1")!;
  const b = f.host.tasks.get("3")!;
  const c = f.host.tasks.get("4")!;
  c.summary.ticket = a.summary.ticket;
  a.summary.status = "running";
  b.summary.status = "running";
  b.summary.blocked_by = ["1"];
  const conflicts = createTicketConflictLookup(f.host, f.queue.filter(id => id !== "4"));
  assert.equal(conflicts(a), undefined);
  assert.equal(conflicts(b), undefined);
  assert.equal(conflicts(c), a);

  const count = 8_000;
  let edgeReads = 0;
  const repositories = Array.from({ length: count }, (_, n) => ({ id: String(n), task_id: String(n) }));
  const dependencies = repositories.slice(1).map(node => ({
    get from() { edgeReads++; return node.id; },
    to: String(Number(node.id) - 1),
    reason: "依赖接口",
  }));
  const host = schedulingFixture(count).host;
  for (const node of repositories.slice(1)) host.tasks.get(node.id)!.summary.blocked_by = [String(Number(node.id) - 1)];
  const graph = { repositories, dependencies } as NonNullable<TaskSummary["requirement_graph"]>;
  const result = scheduledGraphDependencies(host, graph);
  assert.deepEqual(result, dependencies);
  assert.ok(edgeReads <= 3 * count, `${edgeReads} edge reads for ${count} nodes`);
});

const linuxRoot = process.platform === "linux" && process.getuid?.() === 0;

for (const abort of [false, true]) {
  test(`#652 hands the real Git directory and worktree back to UID 1001 after ${abort ? "merge abort" : "merge"}`,
    { skip: !linuxRoot && "需要 Linux root 与 UID 1001" }, async t => {
      const root = directory(t);
      fs.chmodSync(root, 0o755);
      const workspace = join(root, "task");
      const cwd = join(workspace, "repositories", "business");
      const upstream = join(root, "upstream");
      fs.mkdirSync(cwd, { recursive: true });
      fs.mkdirSync(upstream);
      const git = (repo: string, ...args: string[]) => execFileSync("git",
        ["-c", `safe.directory=${repo}`, "-c", "user.name=test", "-c", "user.email=test@localhost", ...args],
        { cwd: repo, encoding: "utf8" }).trim();
      git(upstream, "init", "-qb", "main");
      fs.writeFileSync(join(upstream, "existing.txt"), "before\n");
      git(upstream, "add", ".");
      git(upstream, "commit", "-qm", "base");
      git(root, "clone", "-q", "--no-local", upstream, cwd);
      git(cwd, "checkout", "-qb", "feature");
      if (abort) {
        fs.writeFileSync(join(cwd, "existing.txt"), "local\n");
        git(cwd, "add", "existing.txt");
        git(cwd, "commit", "-qm", "local");
      }
      const before = git(cwd, "rev-parse", "HEAD");
      fs.writeFileSync(join(upstream, "existing.txt"), "upstream\n");
      fs.mkdirSync(join(upstream, "new-dir"));
      fs.writeFileSync(join(upstream, "new-dir", "added.txt"), "new\n");
      git(upstream, "add", ".");
      git(upstream, "commit", "-qm", "upstream");

      const user = "1001:1001";
      prepareContainerHostPaths({ workspace: cwd, user, volumes: [], markerRoot: join(root, "markers") });
      const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
        modelsJson: {}, maxConcurrent: 0, isolation: { image: "test", user },
        host: { kernelRoot: join(root, "kernel") } } as ConstructorParameters<typeof TaskService>[0]);
      t.after(() => service.shutdown());
      const host = service as any;
      const task = { cwd, controlEpoch: 0, summary: { id: "ownership", workspace, status: "running",
        ticket: "T652", repo_url: upstream, baseline: "main", detail: "", delivery: { target_branch: "main" } } };
      host.tasks.set(task.summary.id, task);
      host.persist = () => {};
      if (abort) {
        fs.mkdirSync(join(cwd, ".git", "MERGE_HEAD"));
        assert.equal(await host.branchSync(task).repair(before, undefined), true);
        assert.match(task.summary.detail, /冲突现场安全落盘失败/);
        assert.equal(git(cwd, "rev-parse", "HEAD"), before);
        assert.equal(git(cwd, "ls-files", "--unmerged"), "");
        fs.rmdirSync(join(cwd, ".git", "MERGE_HEAD"));
      } else {
        await host.branchSync(task).syncBeforePush("main");
        assert.notEqual(git(cwd, "rev-parse", "HEAD"), before);
        assert.equal(fs.statSync(join(cwd, "new-dir")).uid, 1001);
        assert.equal(fs.statSync(join(cwd, "new-dir", "added.txt")).uid, 1001);
      }
      assert.equal(fs.statSync(join(cwd, "existing.txt")).uid, 1001);
      const index = join(cwd, ".git", "index");
      assert.equal(fs.statSync(index).uid, 1001);
      assert.equal(fs.statSync(join(cwd, ".git", "refs", "remotes", "origin", "main")).uid, 1001);
      fs.chownSync(index, 0, 0);
      host.checkTaskGitOwnership(task);
      assert.equal(fs.statSync(index).uid, 1001);
      const agent = { cwd, uid: 1001, gid: 1001, env: { ...process.env, HOME: tmpdir() } };
      execFileSync("sh", ["-c", "printf 'uid 1001 can write\\n' >> existing.txt"], agent);
      execFileSync("git", ["add", "existing.txt"], agent);
      assert.equal(git(cwd, "diff", "--cached", "--name-only"), "existing.txt");
      execFileSync("git", ["-c", "user.name=agent", "-c", "user.email=agent@localhost",
        "commit", "-qm", "agent continuation"], agent);
      assert.equal(git(cwd, "log", "-1", "--format=%s"), "agent continuation");
    });
}
