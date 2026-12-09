import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ReviewRoundChanges } from "../src/reviewRoundChanges.ts";
import { OVERALL_STORY_ARTIFACT, storyRevisionPath, writeStoryState } from "../src/overallStoryStore.ts";
import { readArtifact, reviewDocumentFiles } from "../src/artifacts.ts";
import { submitAnnotationSnapshot } from "../src/annotationSubmission.ts";
import { AnnotationStore, type Annotation } from "../src/annotations.ts";

function fixture(t: { after(fn: () => void): void }) {
  const home = mkdtempSync(join(tmpdir(), "mfc-round-"));
  const workspace = join(home, "task"), root = join(workspace, "repo"), dir = join(home, "history");
  mkdirSync(root, { recursive: true });
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", ["-c","user.name=Test","-c","user.email=test@local","-C",root,...args], { stdio: "pipe" });
  const write = (name: string, text: string) => writeFileSync(join(root, name), text);
  git("init", "-q"); write("code.ts", "original\n"); git("add", "."); git("commit","-qm","initial");
  const sources = () => ({ workspace, root, texts: () => [], documents: () => reviewDocumentFiles(root, {taskMaterialRoot: workspace}) });
  const archive = new ReviewRoundChanges(dir, sources);
  const note: Annotation = { id: "note/1", kind: "code", author: "reviewer", artifact: "__workspace_diff__", file: "code.ts",
    line: 1, anchor: "original", note: "修订", status: "sent", created_at: "2026-11-01T00:00:00Z" };
  const finish = (version: number, evidence: string[] = []) => archive.finish({ ...note, rework: version, returned: version,
    response: { outcome: "fixed", revision: version, responded_at: "response-" + version, summary: "改完", evidence } });
  return { root, workspace, home, write, git, archive, note, finish, sources, dir };
}
test("两次返工按交办与答复的净变化定格，包含仓外文档、新文件和未提交代码", async t => {
  const f = fixture(t);
  f.write("code.ts", "working\n");
  const plan = join(f.workspace, "chain-plan.md");
  writeFileSync(plan, "上一次设计\n");
  await f.archive.begin([f.note]);
  f.write("code.ts", "first\n"); writeFileSync(plan, "第一次设计\n"); f.write("changes.test.ts","test1\n");
  await f.archive.begin([f.note]); // queued -> processing 不能覆盖起点
  await f.finish(0, ["changes.test.ts:1", "chain-plan.md:1"]);
  await f.archive.begin([{ ...f.note, rework: 1 }]);
  f.write("code.ts", "second\n"); rmSync(join(f.root, "changes.test.ts")); writeFileSync(plan, "第二次设计\n");
  await f.finish(1);
  rmSync(f.root, { recursive: true });
  const recovered = new ReviewRoundChanges(f.dir, f.sources);
  const diff = (at: number, path: string, kind = "code") => recovered.read(f.note.id, "response-" + at, { path, kind });
  assert.deepEqual(await diff(0, "code.ts"), { available: true, previous: "working\n", current: "first\n" });
  assert.deepEqual(await diff(1, "code.ts"), { available: true, previous: "first\n", current: "second\n" });
  assert.equal((await diff(1, "changes.test.ts")).current, "");
  assert.equal((await diff(0, "task-materials/chain-plan.md", "doc")).previous, "上一次设计\n");
  const list = await recovered.read(f.note.id, "response-0");
  assert.equal(list.files?.find(f => f.kind === "doc")?.related, true);
  assert.equal((await recovered.read(f.note.id, "legacy")).available, false);
  assert.equal((await diff(1,"../task.json")).available, false);
});
test("轮内提交和撤销按文件净变化计算，提交的两个版本可在仓库删除后读取", async t => {
  const f = fixture(t);
  f.write("unchanged", "same"); await f.archive.begin([f.note]);
  f.write("unchanged", "transient"); f.write("unchanged", "same");
  f.write("code.ts", "committed\n"); f.git("add","code.ts"); f.git("commit","-qm","update");
  await f.finish(0);
  rmSync(f.root, { recursive: true });
  const list = await f.archive.read(f.note.id, "response-0");
  assert.deepEqual(list.files?.map(f => f.path), ["code.ts"]);
  assert.deepEqual(await f.archive.read(f.note.id, "response-0", { kind: "code", path: "code.ts" }),
    { available: true, previous: "original\n", current: "committed\n" });
});
test("二进制和越界链接不返回目标内容，未变化的大文件不误计", async t => {
  const f = fixture(t);
  writeFileSync(join(f.root,"large.txt"),Buffer.alloc(600 * 1024, 65));
  await f.archive.begin([f.note]);
  writeFileSync(join(f.root,"bin"),Buffer.from([0, 1]));
  writeFileSync(join(f.home,"private"),"private");
  symlinkSync(join(f.home,"private"),join(f.root,"external"));
  await f.finish(0);
  const summary = await f.archive.read(f.note.id,"response-0");
  assert.deepEqual(summary.files?.map(f => f.path).sort(), ["bin", "external"]);
  for (const path of ["external","bin"]) assert.equal((await f.archive.read(f.note.id,"response-0",{path,kind:"code"})).available,false);
});
test("首个 Git 提交保留交办时已有的未跟踪正文", async t => {
  const f = fixture(t);
  rmSync(join(f.root, ".git"), { recursive: true });
  f.git("init", "-q");
  await f.archive.begin([f.note]);
  f.write("code.ts", "first commit\n"); f.git("add", "."); f.git("commit", "-qm", "initial");
  await f.finish(0);
  assert.deepEqual(await f.archive.read(f.note.id, "response-0", {kind:"code", path:"code.ts"}),
    { available: true, previous: "original\n", current: "first commit\n" });
});
test("All 只合并同一意见的归档，逐文件用最早和最后版本，撤销的改动消失", async t => {
  const f = fixture(t);
  await f.archive.begin([f.note]);
  f.write("code.ts", "first\n"); f.write("temporary.txt", "temporary");
  await f.finish(0);
  await f.archive.begin([{ ...f.note, rework: 1 }]);
  f.write("code.ts", "second\n"); rmSync(join(f.root, "temporary.txt"));
  writeFileSync(join(f.workspace, "chain-plan.md"), "plan");
  await f.finish(1);
  rmSync(f.root, { recursive: true });
  assert.deepEqual((await f.archive.read(f.note.id, "all")).files?.map(f => f.path).sort(),
    ["code.ts", "task-materials/chain-plan.md"]);
  assert.deepEqual(await f.archive.read(f.note.id, "all", { kind: "code", path: "code.ts" }),
    { available: true, previous: "original\n", current: "second\n" });
  assert.equal((await f.archive.read("another-note", "all")).available, false);
});

test("接手前原主线继续，最后一份答复冻结检视轮，回到同一文件另记接续轮", async t => {
  const f = fixture(t);
  const observe = f.archive.mainTurnObserver();
  const event = (eventId: number, kind: "user_message" | "turn_finished" | "session_ended",
    sessionId = "main", via?: string) => observe({
      eventId, kind, sessionId, taskId: "t", ts: new Date(1770000000000 + eventId * 1000).toISOString(),
      payload: via ? { via } : {},
    });
  await event(1, "user_message");
  f.write("code.ts", "主线进度\n");
  await f.archive.begin([f.note]);
  await event(2, "user_message", "main", "interrupt");
  await event(3, "user_message", "child");
  await event(4, "turn_finished", "child");
  await event(5, "user_message"); // 主会话内部重试
  f.write("code.ts", "答复时\n");
  await f.finish(0);
  f.write("code.ts", "交回主线后\n");
  await event(6, "turn_finished");
  await event(7, "user_message");
  f.write("code.ts", "失败前的实际改动\n");
  await event(8, "session_ended");
  const recovered = new ReviewRoundChanges(f.dir, f.sources);
  const periods = await recovered.periods([f.note]);
  assert.deepEqual(periods.filter(p => p.kind === "agent").map(p => p.id).sort(), ["r1", "r2", "r3"]);
  const file = { kind: "code", path: "code.ts" };
  assert.deepEqual(await recovered.readAgent("r1",file), { available: true, previous: "original\n", current: "主线进度\n" });
  const expected = { available: true, previous: "主线进度\n", current: "答复时\n" };
  assert.deepEqual(await recovered.readAgent("r2",file), expected);
  assert.deepEqual(await recovered.read(f.note.id,"response-0",file), expected);
  assert.deepEqual(await recovered.readAgent("r3",file), { available: true, previous: "答复时\n", current: "失败前的实际改动\n" });
  assert.equal((await recovered.readAgent("../objects",file)).available, false);
  assert.equal((await recovered.readAgent("r100",file)).available, false);
});

test("团队同一时间的文件变化只有成功写工具才能标出执行者；文档答复指向真实工作轮", async t => {
  const f = fixture(t);
  writeFileSync(join(f.workspace, "chain-plan.md"), "派发时的原稿\n");
  const plan = join(f.root, ".mae-flow-chain.md");
  writeFileSync(plan, "上轮已修订的计划\n");
  const observe = f.archive.mainTurnObserver();
  const event = (id: number, kind: "user_message" | "tool_finished" | "turn_finished",
    payload: Record<string, unknown> = {}, sessionId = "main") => observe({
    eventId: id, ts: new Date().toISOString(), kind, sessionId, payload, taskId: "t",
  });
  await event(11,"user_message");
  await f.archive.begin([f.note]);
  f.write("code.ts", "他人同时修改\n");
  await event(12,"tool_finished",{ name: "Edit", is_error: true, input: { path: "code.ts" } });
  writeFileSync(plan, "更新计划\n");
  await event(13,"tool_finished",{ name: "Write", is_error: false, input: { path: plan } }, "child-1");
  f.write("script-result.txt", "构建结果\n");
  await event(14,"tool_finished",{ name: "Bash", is_error: false, input: { command: "build" } });
  await f.finish(0);
  await event(15,"turn_finished");
  assert.equal((await f.archive.periods([f.note])).find(p => p.kind === "review")?.responseTurn,"r2");
  assert.deepEqual(await f.archive.readAgent("r2", { kind: "doc", path: "task-materials/chain-plan.md" }),
    { available: true, previous: "上轮已修订的计划\n", current: "更新计划\n" });
  for (const result of [await f.archive.readAgent("r2"), await f.archive.read(f.note.id,"response-0")]) {
    assert.deepEqual(result.files?.find(file => file.kind === "doc")?.tool,
      { eventId: 13, session: "child-1", name: "Write" });
    assert.equal(result.files?.filter(file => file.kind === "code").length,2);
    assert.ok(result.files?.filter(file => file.kind === "code").every(file => !file.tool));
  }
});

test("主轮没有可读的 Git 仓时如实标明范围不完整，仍能核对任务文档", async t => {
  const f = fixture(t);
  rmSync(join(f.root, ".git"), { recursive: true });
  const observe = f.archive.mainTurnObserver();
  await observe({ kind: "user_message", taskId: "t", sessionId: "main", ts: "start", eventId: 1, payload: {} });
  writeFileSync(join(f.workspace, "chain-plan.md"), "计划\n");
  await observe({ kind: "turn_finished", taskId: "t", sessionId: "main", ts: "end", eventId: 2, payload: {} });
  const manifest = await f.archive.readAgent("r1");
  assert.equal(manifest.partial, true);
  assert.equal(manifest.files?.[0].path, "task-materials/chain-plan.md");
});

test("从任务目录执行相对 Edit，仍按嵌套 Git 仓的文件路径核对", async t => {
  const f = fixture(t);
  const observe = f.archive.mainTurnObserver(f.workspace);
  const base = { taskId: "t", sessionId: "main" };
  await observe({ ...base, kind: "user_message", eventId: 1, ts: "01", payload: {} });
  f.write("code.ts", "changed\n");
  await observe({ ...base, kind: "tool_finished", eventId: 2, ts: "02",
    payload: { name: "Edit", is_error: false, input: { path: "repo/code.ts" } } });
  await observe({ ...base, kind: "turn_finished", eventId: 3, ts: "03", payload: {} });
  const file = (await f.archive.readAgent("r1")).files?.[0];
  assert.equal(file?.path, "code.ts");
  assert.equal(file?.tool?.eventId, 2);
});

test("任务文档由独立 Git 留版本，重复采集、删除和重启均不污染业务仓", async t => {
  const f = fixture(t);
  const businessState = () => ["rev-parse HEAD", "ls-files --stage", "status --porcelain=v2", "remote -v"]
    .map(args => f.git(...args.split(" ")).toString());
  const initial = businessState();
  const docs = (...args: string[]) => execFileSync("git", ["--git-dir", join(f.dir, "documents.git"), ...args], { encoding: "utf8" }).trimEnd();
  const path = "task-materials/chain-plan.md", plan = join(f.workspace, "chain-plan.md");
  writeFileSync(plan, "旧版\n");
  writeFileSync(join(f.workspace,"host-only.txt"),"内部状态");
  await f.archive.begin([f.note]);
  writeFileSync(plan, "答复时的版本\n");
  await f.finish(0);
  await f.archive.begin([{ ...f.note, rework: 1 }]);
  assert.equal(docs("rev-list", "--count", "HEAD"), "2");
  assert.equal(docs("show", "HEAD^:" + path), "旧版");
  assert.equal(docs("show", "HEAD:" + path), "答复时的版本");
  assert.equal(docs("ls-tree", "-r", "--name-only", "HEAD"), path);
  rmSync(plan); await f.finish(1);
  assert.equal(docs("rev-list", "--count", "HEAD"), "3");
  assert.equal(docs("ls-tree", "-r", "--name-only", "HEAD"), "");
  assert.equal(docs("remote"), "");
  assert.deepEqual(businessState(), initial);
  rmSync(f.workspace, { recursive: true });
  const reopened = new ReviewRoundChanges(f.dir, f.sources);
  assert.deepEqual(await reopened.read(f.note.id, "response-1", { path, kind: "doc" }),
    { available: true, previous: "答复时的版本\n", current: "" });
  assert.deepEqual((await reopened.periods([f.note])).filter(p => p.kind === "review").map(p => p.files), [[path], [path]]);
});

test("文档过大时 Git 保留其上次可读版本，同批其他文档仍可更新", async t => {
  const f = fixture(t);
  const plan = join(f.workspace, "chain-plan.md"), brief = join(f.workspace, "unit-brief.md");
  writeFileSync(plan, "计划"); writeFileSync(brief, "任务书");
  await f.archive.begin([f.note]);
  const head = () => execFileSync("git", ["--git-dir", join(f.dir, "documents.git"), "rev-parse", "HEAD"], { encoding: "utf8" });
  const before = head();
  writeFileSync(plan, Buffer.alloc(513 * 1024, 65)); writeFileSync(brief, "新任务书");
  await f.finish(0);
  assert.notEqual(head(), before);
  const show = (path: string) => execFileSync("git", ["--git-dir", join(f.dir, "documents.git"), "show", "HEAD:task-materials/" + path], { encoding: "utf8" });
  assert.equal(show("chain-plan.md"), "计划"); assert.equal(show("unit-brief.md"), "新任务书");
  assert.equal((await f.archive.read(f.note.id, "response-0")).partial, true);
  assert.deepEqual(await f.archive.read(f.note.id, "response-0", { kind: "doc", path: "task-materials/unit-brief.md" }),
    { available: true, previous: "任务书", current: "新任务书" });
});

test("Story 工作稿跨发布继续跟踪，阅读入口的批注只对应当时的版本", async t => {
  const f = fixture(t);
  const ticket = "REQ-31", name = ticket + "/story.md";
  const work = join(f.root, ".mae-flow-work", ticket), draft = join(work, "story.md");
  mkdirSync(work, { recursive: true });
  writeFileSync(join(work, ".ticket-id"), ticket);
  writeFileSync(draft, "分析初稿");
  const sources = { taskMaterialRoot: f.workspace, analysisStory: name };
  let oldSnapshot = true;
  const archive = new ReviewRoundChanges(f.dir, () => ({
    ...f.sources(), documents: () => reviewDocumentFiles(f.root, sources).map(doc =>
      oldSnapshot && doc.annotationName ? { ...doc, name: doc.annotationName, annotationName: undefined } : doc),
  }));
  const note = { ...f.note, kind: "doc" as const, file: "story.md", artifact: OVERALL_STORY_ARTIFACT };
  const respond = (revision: number) => archive.finish({ ...note, rework: revision,
    response: { outcome: "fixed", summary: "已修改", evidence: [], revision, responded_at: String(revision) } });
  await archive.begin([note]);
  oldSnapshot = false;
  writeFileSync(draft, "分析修订");
  await respond(0);
  const files = (revision: number) => archive.read(note.id, String(revision));
  assert.deepEqual((await files(0)).files?.map(f => [f.path, f.related]), [[name, true]]);
  const id = "00000000-0000-0000-0000-000000000001";
  const published = storyRevisionPath(f.workspace, id);
  mkdirSync(dirname(published), { recursive: true });
  writeFileSync(published, "发布稿");
  writeStoryState(f.workspace, { current: id, revisions: [{ id, at: "now", by: "owner", annotation_ids: [],
    additions: 1, deletions: 0, source_changes: [], fingerprint: "s", sources: [] }] });
  await archive.begin([{ ...note, rework: 1 }]);
  writeFileSync(draft, "下一轮分析");
  await respond(1);
  assert.deepEqual((await files(1)).files?.map(f => [f.path, f.related]), [[name, false]]);
  assert.equal(readArtifact(f.root, OVERALL_STORY_ARTIFACT, sources)?.content, "发布稿");
  rmSync(f.workspace, { recursive: true });
  assert.deepEqual(await archive.read(note.id, "1", { kind: "doc", path: name }),
    { available: true, previous: "分析修订", current: "下一轮分析" });
});

test("一次交办的三条意见共看整轮，晚回、再交办和重启不改变归属", async t => {
  const f = fixture(t);
  const observe = f.archive.mainTurnObserver();
  await observe({ kind: "user_message", taskId: "t", sessionId: "main", eventId: 10, ts: new Date().toISOString(), payload: {} });
  f.write("code.ts", "主线第一步\n");
  const jobs: Promise<unknown>[] = [];
  const store = new AnnotationStore(join(f.workspace, "annotations.jsonl"), true, undefined,
    item => jobs.push(f.archive.finish(item)), items => jobs.push(f.archive.submitted(items)), items => f.archive.prepare(items));
  const [a,b,c,d] = ["A","B","C","D"].map(note => store.add({ ...f.note, note }));
  const rounds = async () => (await f.archive.periods(store.list())).filter(p => p.kind === "agent").map(p => p.id).sort();
  await assert.rejects(submitAnnotationSnapshot(store, [a], "owner", "", async () => { throw Error("交办失败"); }));
  assert.deepEqual(await rounds(), ["r1"]);
  const abc = store.list().filter(item => item.id !== d.id);
  await submitAnnotationSnapshot(store, abc, "owner", "", async selected => {
    store.markSentFor(selected.slice(0, 2), "queued_decision");
    store.markSentFor(selected.slice(2), "queued_decision");
  });
  store.markSentFor(abc, "decision");
  assert.deepEqual(await rounds(), ["r1"]);
  await f.archive.begin([abc.find(item => item.id === a.id)!], store.list());
  const reply = (id: string) => store.respond(id, { outcome: "fixed", evidence: [],
    summary: "已修改", responded_at: "reply-" + id });
  f.write("code.ts", "合批修改\n"); reply(a.id);
  writeFileSync(join(f.workspace, "chain-plan.md"), "改了文档"); reply(b.id);
  f.write("code.ts", "接着做主线\n");
  await submitAnnotationSnapshot(store, [d], "owner", "", async selected => { store.markSentFor(selected, "interrupt"); });
  await f.archive.begin([d], store.list());
  // C 此刻才写回，不能自动归入已经开始的下一批。
  reply(c.id); reply(d.id);
  await Promise.all(jobs);
  const recovered = new ReviewRoundChanges(f.dir, f.sources);
  const periods = await recovered.periods(store.list());
  assert.deepEqual(await rounds(), ["r1", "r2", "r3"]);
  for (const item of abc) {
    const at = "reply-" + item.id;
    assert.equal(periods.find(p => p.id === item.id)?.responseTurn, "r2");
    const list = await recovered.read(item.id, at);
    assert.deepEqual(list, await recovered.readAgent("r2"));
    assert.deepEqual(list.files?.map(f => f.kind).sort(), ["code","doc"]);
    assert.deepEqual(await recovered.read(item.id, at, { path: "code.ts", kind: "code" }),
      { available: true, previous: "主线第一步\n", current: "接着做主线\n" });
  }
  assert.equal(periods.find(p => p.id === d.id)?.responseTurn,"r3");
  assert.deepEqual((await recovered.read(d.id, "reply-" + d.id)).files, []);
});

test("升级前的执行轮和没有批次的历史回执仍打开原归档", async t => {
  const f = fixture(t);
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const snapshot = (text: string) => {
    const data = JSON.stringify({ code: [], docs: [{ path: "spec.md", image: { blob: hash(text) } }],
      incomplete: false, docsComplete: true, codeComplete: true });
    mkdirSync(join(f.dir, "objects"), { recursive: true });
    writeFileSync(join(f.dir, "objects", hash(text)), text);
    writeFileSync(join(f.dir, "objects", hash(data)), data);
    return hash(data);
  };
  const round = { before: snapshot("旧稿"), after: snapshot("已修改"), related: ["spec.md"],
    startedAt: "2026-10-01", at: "2026-10-02", returned: 0, revision: 0, responseTurn: "18" };
  const directory = join(f.dir, "notes", hash(f.note.id));
  mkdirSync(directory, { recursive: true }); mkdirSync(join(f.dir, "agent"));
  writeFileSync(join(directory, "round-" + hash(round.at)), JSON.stringify(round));
  writeFileSync(join(f.dir, "agent", "18"), JSON.stringify({ ...round, endEventId: 20, failed: false }));
  await f.archive.begin([{ ...f.note, rework: 1 }]);
  const selection = { path: "spec.md", kind: "doc" };
  const expected = { available: true, previous: "旧稿", current: "已修改" };
  assert.deepEqual(await f.archive.readAgent("18", selection), expected);
  assert.deepEqual(await f.archive.read(f.note.id, round.at, selection), expected);
  const periods = await f.archive.periods([f.note]);
  assert.deepEqual(periods.filter(p => p.kind === "agent").map(p => p.label).sort(), ["第 1 轮", "第 2 轮"]);
});

test("连续接手两批而尚未写文件，两份回执指向实际一起修改的轮次", async t => {
  const f = fixture(t), a = f.note, b = { ...a, id: "B" };
  await f.archive.submitted([a]); await f.archive.submitted([b]);
  await f.archive.begin([a]); await f.archive.begin([b]);
  f.write("code.ts", "一起修复");
  await f.finish(0);
  await f.archive.finish({ ...b, response: { outcome: "fixed", revision: 0, responded_at: "B1", summary: "一起修复", evidence: [] } });
  for (const [id, at] of [[a.id, "response-0"], [b.id, "B1"]]) {
    assert.equal((await f.archive.read(id, at, { kind: "code", path: "code.ts" })).current, "一起修复");
  }
  assert.deepEqual((await f.archive.periods([a,b])).filter(p => p.kind === "review").map(p => p.responseTurn), ["r2","r2"]);
});

test("插话、恢复、重启和责任人改目标按实际写入的区间切分", async t => {
  const f = fixture(t);
  let base = { key: "实现库存", title: "实现库存", goal: "原要求" };
  const archive = new ReviewRoundChanges(f.dir, f.sources, () => base);
  const observer = archive.mainTurnObserver();
  let id = 0;
  const event = (kind: "user_message" | "tool_requested" | "tool_finished" | "turn_finished", payload = {}) =>
    observer({ eventId: ++id, taskId: "t", sessionId: "main", ts: new Date().toISOString(), kind, payload });
  await event("user_message"); f.write("code.ts","主线第一步");
  await event("user_message",{ via:"interrupt" }); await event("tool_requested");
  await archive.begin([f.note]); f.write("code.ts","意见第一步");
  await archive.takeInstruction("独立插话"); f.write("new.txt","单独修改");
  await archive.resumeWork(); await event("tool_requested");
  f.write("code.ts","意见第二步"); await event("tool_finished",{ name:"Bash" });
  const recovered = new ReviewRoundChanges(f.dir,f.sources,() => base);
  await recovered.finish({ ...f.note, response:{ responded_at:"答复", revision:0, outcome:"fixed", summary:"已改", evidence:[] } });
  assert.deepEqual(await recovered.read(f.note.id,"答复",{kind:"code",path:"code.ts"}), {
    available:true, previous:"意见第一步", current:"意见第二步" });
  f.write("code.ts","主线第二步"); await event("tool_finished",{ name:"Bash" });
  await archive.takeInstruction("临时调整");
  f.write("临时.txt","临时"); base = { key:"新目标", title:"新目标", goal:"替换旧目标" };
  await event("tool_requested"); f.write("目标.txt","新目标"); await event("turn_finished");
  const periods = (await recovered.periods([f.note])).filter(p=>p.kind==="agent").sort((a,b)=>a.id.localeCompare(b.id));
  assert.deepEqual(periods.map(p=>p.title),["实现库存","检视意见","插话要求","检视意见","实现库存","插话要求","新目标"]);
  assert.deepEqual((await recovered.periods([f.note])).find(p=>p.kind==="review")?.earlierTurns, ["r2"]);
  assert.deepEqual(periods[2].files,["new.txt"]);
  assert.deepEqual(periods.at(-1)?.files,["目标.txt"]);
});

test("缺少接手记录的旧执行者保留交办到答复的范围，不猜轮号", async t => {
  const f = fixture(t);
  await f.archive.submitted([f.note]); f.write("code.ts", "旧会话");
  await f.finish(0);
  assert.equal((await f.archive.periods([f.note])).find(p=>p.kind==="review")?.responseTurn, undefined);
  assert.equal((await f.archive.read(f.note.id,"response-0",{path:"code.ts",kind:"code"})).current,"旧会话");
});

test("追问答复沿用意见版本时，旧回执和新答复各自指向实际处理的区间", async t => {
  const f = fixture(t);
  await f.archive.begin([f.note]);
  await f.archive.finish({...f.note,response:{outcome:"needs_clarification",revision:0,summary:"大小写？",responded_at:"Q",evidence:[]}});
  const clarified = {...f.note,clarifications:[{asked_at:"Q",question:"大小写？",answered_at:"A",answer:"大写",revision:0}]};
  await f.archive.submitted([clarified]);
  f.write("code.ts","答复后的处理");
  await f.archive.finish({...clarified,response:{outcome:"fixed",revision:0,summary:"大写",responded_at:"R",evidence:[]}});
  assert.deepEqual((await f.archive.read(f.note.id,"Q")).files,[]);
  assert.equal((await f.archive.read(f.note.id,"R",{kind:"code",path:"code.ts"})).current,"答复后的处理");
  const archived = (await f.archive.periods([clarified])).filter(p=>p.kind==="review");
  assert.equal(archived.find(p=>p.at==="Q")?.responseTurn,"r2");
  assert.equal(archived.find(p=>p.at==="R")?.responseTurn,undefined);
});

test("一轮结束后在后台生成共用的标题，重开页面和服务复用它", async t => {
  const f = fixture(t);
  let calls = 0;
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  let started!: () => void;
  const generating = new Promise<void>(done => { started = done; });
  const archive = new ReviewRoundChanges(f.dir, f.sources, undefined, async facts => {
    if (!facts.reviews.includes(f.note.id)) return;
    calls++;
    started();
    await held;
    return "修正退款金额";
  });
  await archive.begin([f.note]);
  const review = (await archive.periods([f.note])).find(p => p.title === "检视意见")!;
  assert.equal(await archive.roundTitle(review.id), undefined);
  f.write("code.ts", "refund\n");
  await archive.finish({ ...f.note, response: { outcome: "fixed", revision: 0,
    responded_at: new Date().toISOString(), evidence: ["code.ts"], summary: "修正退款金额" } });
  await generating;
  assert.equal((await archive.readAgent(review.id)).files?.[0].path, "code.ts");
  const first = archive.roundTitle(review.id), second = archive.roundTitle(review.id);
  release();
  assert.deepEqual(await Promise.all([first, second]), ["修正退款金额", "修正退款金额"]);
  assert.equal(calls, 1);
  assert.equal(await new ReviewRoundChanges(f.dir, f.sources).roundTitle(review.id), "修正退款金额");
});
