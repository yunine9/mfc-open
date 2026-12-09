import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentReviewAnnotations } from "../src/feedbackPolicy.ts";
import { TaskService } from "../src/taskService.ts";
import { readArtifact, listArtifactDocuments } from "../src/artifacts.ts";
import { OVERALL_STORY_ARTIFACT, readCurrentStory, readStoryState, storyHash, storyPath, writeStoryState } from "../src/overallStoryStore.ts";
import type { StoryInput, StoryRun } from "../src/overallStory.ts";
import { overallStoryMission } from "../src/overallStoryAgent.ts";
import { REQUIREMENT_GRAPH_ARTIFACT } from "../src/annotations.ts";
import { writeStoryArtifacts } from "./requirementGraphFixture.ts";
import { KERNEL_ROOT } from "./kernelFixture.ts";

function fixture(autoArchitecture = false, singleDelivery = false) {
  const root = mkdtempSync(join(tmpdir(), "mfc-main-story-"));
  const options = { autoArchitecture, dataDir: root, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    host: { kernelRoot: KERNEL_ROOT } };
  const service = new TaskService(options);
  const parent = service.create("按模块交付通知功能", {
    account: "owner", ticket: "REQ-STORY", requirementAnalysis: true,
    repos: ["https://example.invalid/svc.git"],
  });
  const state = (service as any).tasks.get(parent.id);
  state.cwd = join(parent.workspace, "repositories");
  const directory = join(state.cwd, ".mae-flow-work", parent.ticket!);
  const definition = {
    repository_assessments: [{ name: "svc", url: parent.repositories![0],
      outcome: "change_required", reason: "通知和查询模块需要实现" }],
    repositories: [
      { id: "notify", name: "通知", url: parent.repositories![0], responsibility: "发送通知及模块验证" },
      ...(!singleDelivery ? [{ id: "query", name: "查询", url: parent.repositories![0], responsibility: "查询通知及模块验证" }] : []),
    ], dependencies: [],
  };
  const draft = writeStoryArtifacts(directory, parent.ticket!, "# Story\n\n通知接口契约\n", definition).chain;
  (service as any).refreshRequirementGraph(state);
  const sources = { publishedStory: false, taskMaterialRoot: parent.workspace, analysisStory: `${parent.ticket}/story.md` };
  const createChildren = () => {
    state.summary.requirement_graph.repositories.forEach((node: any, i: number) => { node.ticket = `REQ-STORY-${i}`; });
    (service as any).createRepositoryDeliveries(state);
    sources.publishedStory = true;
    return state.summary.requirement_graph.repositories.map((node: any) => (service as any).tasks.get(node.task_id));
  };
  return { root, options, service, parent, state, directory, draft, definition, sources, createChildren,
    async dispose() { state.driver = undefined; await service.shutdown(); rmSync(root, { recursive: true, force: true }); } };
}

test("确认建单发布 Story 后只补图一次，重复采用不重复调用模型", async () => {
  const f = fixture(true);
  try {
    let calls = 0;
    const coordinator = f.service.overallStories;
    (coordinator as any).options.run = async (_task: unknown, job: StoryRun) => {
      calls++;
      assert.equal(job.architectureOnly, true);
      assert.equal(job.before, f.draft);
      throw new Error("架构模型暂不可用");
    };
    f.createChildren();
    assert.equal(readCurrentStory(f.parent.workspace), f.draft);
    assert.equal(coordinator.status(f.parent.id).job?.by, "系统");
    await coordinator.settled(f.parent.id);
    assert.equal(calls, 1);
    assert.equal(coordinator.status(f.parent.id).error, "架构模型暂不可用");
    f.createChildren();
    assert.equal(calls, 1);
    assert.equal(coordinator.status(f.parent.id).error_kind, "architecture");
  } finally { await f.dispose(); }
});

async function confirmSingleStory(t: TestContext) {
  const f = fixture(false, true);
  let restored: TaskService | undefined;
  t.after(async () => { await restored?.shutdown(); await f.dispose(); });
  const repository = join(f.state.cwd, "1-svc");
  execFileSync("git", ["init", "-q", "-b", "master", repository]);
  const opened = f.state.humanGate.createWaiting({ taskId: f.parent.id, step: "requirement-analysis", callId: "confirm-single-story",
    questionInput: { questions: [{ question: "是否确认方案？", options: ["确认并生成任务", "需要修改"] }] } });
  f.state.summary.waiting = opened;
  f.state.summary.status = "waiting_for_human";
  f.service["sealRequirementGraphReview"](f.state, opened);
  const approved = await f.service.confirmRequirementGraph(f.parent.id, { repository_tickets: { notify: "REQ-DEV" } });
  assert.equal(approved.requirement_graph?.source_document, "story.md");
  assert.equal(approved.requirement_graph?.repositories[0].task_id, approved.id);
  assert.equal(approved.ticket, "REQ-DEV");
  assert.equal(f.state.cwd, repository);
  assert.equal(existsSync(join(f.parent.workspace, "repositories", ".mae-flow-chain.md")), false);
  assert.equal(readCurrentStory(approved.workspace), f.draft);
  return { ...f, approved, repository, async restart() {
    await f.service.shutdown();
    restored = new TaskService(f.options);
    restored.recover();
    return restored;
  } };
}

test("单仓开发的整体 Story 更新持续采用已采纳分析，重启后来源一致", async t => {
  const f = await confirmSingleStory(t);
  const { approved, repository } = f;
  const initial = readStoryState(approved.workspace).revisions[0];
  const materials = join(repository, ".mae-flow-work");
  const old = "# 旧仓内 Story\n仓内留档。\n", openspec = "# OpenSpec\n辅助说明。\n";
  const development = "# 开发 Story\n只记录本仓实现。\n";
  for (const [subdir, file, content] of [["old", "story.md", old], ["openspec", "STORY.md", openspec]]) {
    mkdirSync(join(materials, subdir), { recursive: true });
    writeFileSync(join(materials, subdir, file), content);
  }
  assert.equal(f.service.artifactRoot(approved.id), repository);
  const runs: StoryRun[] = [];
  const generate = async (service: TaskService, change: string) => {
    const coordinator = service.overallStories;
    (coordinator as any).options.ready = () => {};
    (coordinator as any).options.run = async (_task: unknown, job: StoryRun) => {
      runs.push(job);
      mkdirSync(job.root, { recursive: true });
      writeFileSync(join(job.root, "story.md"), `${job.before}${change}\n`);
    };
    coordinator.generate(approved.id, "owner");
    await coordinator.settled(approved.id);
    assert.equal(coordinator.status(approved.id).error, undefined);
  };
  await generate(f.service, "补充全局验收一。");
  const developmentDir = join(materials, approved.ticket!);
  mkdirSync(developmentDir, { recursive: true });
  writeFileSync(join(developmentDir, "story.md"), development);
  assert.equal(readCurrentStory(approved.workspace), `${f.draft}补充全局验收一。\n`);
  await generate(f.service, "补充全局验收二。");
  const beforeRestart = readCurrentStory(approved.workspace);
  const restored = await f.restart();
  assert.equal(readCurrentStory(approved.workspace), beforeRestart);
  await generate(restored, "补充全局验收三。");

  assert.equal(runs.length, 3);
  assert.deepEqual(runs.map(run => run.before), [f.draft, `${f.draft}补充全局验收一。\n`, beforeRestart]);
  assert.equal(readCurrentStory(approved.workspace), `${beforeRestart}补充全局验收三。\n`);
  assert.equal(readFileSync(join(developmentDir, "story.md"), "utf8"), development);
  for (const { input } of runs) {
    assert.ok(input.sources.every(source => !source.missing), `实际来源：${JSON.stringify(input.sources)}`);
    assert.ok(Object.values(input.files).includes(f.draft), "送入模型的实际材料包含已采纳分析全文");
    assert.ok(!Object.values(input.files).includes(development));
    assert.ok(!Object.values(input.files).includes(openspec));
  }
  const revisions = readStoryState(approved.workspace).revisions;
  assert.equal(revisions.length, 4);
  assert.equal(restored.overallStories.revision(approved.id, initial.id).content, f.draft);
  assert.ok(revisions.every(revision => revision.sources.every(source => !source.missing)));
  assert.ok(revisions.every(revision => revision.sources.some(source => source.sha256 === storyHash(f.draft))),
    "每版都可以追溯到原始分析 Story 字节");
  assert.ok(revisions.every(revision => !revision.source_changes?.length), "同一分析源持续使用无需记录切换");
});

test("重启后处理旧整体 Story 批注，恢复分析来源并保留已发布的人工作品", async t => {
  const f = await confirmSingleStory(t);
  const { approved, repository } = f, { workspace, id } = approved;
  const adoptedState = readStoryState(workspace), adopted = adoptedState.revisions[0];
  const initialInputPath = storyPath(workspace, `revisions/${adopted.id}/inputs.json`);
  const initial = JSON.parse(readFileSync(initialInputPath, "utf8")) as StoryInput;
  const unit = approved.requirement_graph!.repositories[0];
  const source = { id: unit.id, name: unit.name, task_id: id };
  const legacyInput = (sources: StoryInput["sources"], children: Record<string, string> = {}) => {
    const files = { "requirement.md": initial.files["requirement.md"], "decomposition.json": initial.files["decomposition.json"],
      ...children, "sources.json": JSON.stringify(sources, null, 2) };
    return { files, sources, fingerprint: storyHash(JSON.stringify(files)) };
  };
  const first = legacyInput([{ ...source, missing: "存在多份 Story，无法确定当前版本" }]);
  writeFileSync(initialInputPath, JSON.stringify(first));
  adoptedState.revisions[0] = { ...adopted, sources: first.sources, fingerprint: first.fingerprint };
  writeStoryState(workspace, adoptedState);
  const recovered = f.service.overallStories.status(id);
  assert.equal(recovered.stale, false, "只修复旧版缺失来源记录，不能把已确认正文标成过期");
  assert.equal(recovered.can_confirm, true);
  assert.deepEqual(recovered.confirmed, adoptedState.confirmed);
  assert.deepEqual(readStoryState(workspace), adoptedState, "读取时不改写历史版本与确认记录");
  const developmentDir = join(repository, ".mae-flow-work", approved.ticket!);
  mkdirSync(developmentDir, { recursive: true });
  const development = "# 开发 Story\n本仓实现细节。\n";
  writeFileSync(join(developmentDir, "story.md"), development);
  const second = legacyInput([{ ...source, artifact: `${approved.ticket}/story.md`, sha256: storyHash(development),
    input_file: "children/1.md" }], { "children/1.md": development });
  const oldRevision = randomUUID();
  const oldRoot = storyPath(workspace, `revisions/${oldRevision}`);
  const previous = `${f.draft}人工补充的回滚验收口径。\n`;
  mkdirSync(oldRoot, { recursive: true });
  writeFileSync(join(oldRoot, "story.md"), previous);
  writeFileSync(join(oldRoot, "inputs.json"), JSON.stringify(second));
  writeStoryState(workspace, { current: oldRevision, revisions: [
    { id: adopted.id, at: adopted.at, by: adopted.by, additions: adopted.additions, deletions: adopted.deletions,
      annotation_ids: [], sources: first.sources, fingerprint: first.fingerprint },
    { id: oldRevision, at: new Date().toISOString(), by: "owner", additions: 1, deletions: 0,
      annotation_ids: [], sources: second.sources, fingerprint: second.fingerprint },
  ] });

  const service = await f.restart();
  const coordinator = service.overallStories;
  const runs: StoryRun[] = [];
  (coordinator as any).options.ready = () => {};
  (coordinator as any).options.run = async (_task: unknown, job: StoryRun) => {
    runs.push(job);
    mkdirSync(job.root, { recursive: true });
    writeFileSync(join(job.root, "story.md"), `${job.before}明确回滚后保留历史通知。\n`);
    writeFileSync(join(job.root, "receipts.json"), JSON.stringify(job.annotations.map(item => ({
      annotation_id: item.id, outcome: "fixed", summary: "已补充回滚后的历史通知验收", evidence: ["story.md:6"],
    }))));
  };
  const note = service.addAnnotation(id, { author: "owner", kind: "doc", artifact: OVERALL_STORY_ARTIFACT,
    file: OVERALL_STORY_ARTIFACT, anchor: "人工补充的回滚验收口径。", line: 5, note: "明确回滚后历史通知是否保留" });
  assert.deepEqual((await service.sendAnnotations(id, [note.id], "owner")).sent, [note.id]);
  await coordinator.settled(id);
  assert.equal(coordinator.status(id).error, undefined);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].before, previous, "仍以最新发布正文处理批注，保留人工修改");
  assert.ok(Object.values(runs[0].input.files).includes(f.draft), "旧版开发材料不再污染本轮输入");
  assert.ok(!Object.values(runs[0].input.files).includes(development));
  assert.equal(service.listAnnotations(id).items.find(item => item.id === note.id)?.response?.outcome, "fixed");
  assert.equal(readCurrentStory(workspace), `${previous}明确回滚后保留历史通知。\n`);
  const change = readStoryState(workspace).revisions.at(-1)?.source_changes?.find(item => item.kind === "source");
  assert.equal(change?.before?.sha256, storyHash(development));
  assert.equal(change?.after?.sha256, storyHash(f.draft));
  assert.deepEqual(runs[0].sourceChanges, [change]);
  const mission = overallStoryMission(runs[0]);
  assert.ok(mission.includes(storyHash(development)), "模型任务和会话事件可追溯旧开发稿");
  assert.ok(mission.includes(storyHash(f.draft)), "模型任务和会话事件可追溯已确认分析稿");
  assert.equal(readFileSync(join(oldRoot, "inputs.json"), "utf8"), JSON.stringify(second), "旧版本冻结的来源记录原样保留");
});

test("分析 Story 使用稳定入口：可批注、仍走分析 Agent；缺少同步摘要不能建单", async () => {
  const f = fixture();
  try {
    const docs = listArtifactDocuments(f.state.cwd, f.sources);
    assert.equal(docs.filter((doc) => doc.purpose === "overall_story").length, 1);
    assert.equal(readArtifact(f.state.cwd, OVERALL_STORY_ARTIFACT, f.sources)?.content, f.draft);
    assert.ok(!docs.some((doc) => doc.name === "REQ-STORY/story.md"));
    f.state.summary.status = "running";
    const messages: string[] = [];
    f.state.driver = { steer: async (text: string) => { messages.push(text); } };
    const note = f.service.addAnnotation(f.parent.id, { author: "owner", kind: "doc",
      artifact: OVERALL_STORY_ARTIFACT, file: OVERALL_STORY_ARTIFACT,
      anchor: "通知接口契约", line: 4, note: "说明失败重试" });
    const graphNote = f.service.addAnnotation(f.parent.id, { author: "owner", kind: "doc",
      artifact: REQUIREMENT_GRAPH_ARTIFACT, file: REQUIREMENT_GRAPH_ARTIFACT,
      anchor: "模块 notify", line: 2, note: "通知模块负责重试" });
    const sent = await f.service.sendAnnotations(f.parent.id, [note.id, graphNote.id], "owner");
    assert.deepEqual(sent.sent, [note.id, graphNote.id]);
    assert.equal(messages.length, 1);
    assert.deepEqual(agentReviewAnnotations(f.service.listAnnotations(f.parent.id).items).map((item) => item.id), [note.id, graphNote.id], "分析 Story 的意见由当前分析 Agent 逐条交回执，不能被已发布 Story 的专用通道排除");
    assert.match(messages[0], /\.mae-flow-work\/REQ-STORY\/story.md/);
    assert.match(messages[0], /story_sha256/);
    assert.equal(readStoryState(f.parent.workspace).current, undefined);
    writeFileSync(join(f.directory, "story.md"), `${f.draft}\n未同步修改`);
    assert.throws(f.createChildren, /内容已经变化/);
    assert.ok(f.state.summary.requirement_graph.repositories.every((node: any) => !node.task_id));
  } finally { await f.dispose(); }
});

test("已确认 Story 更新同步子任务材料和通知；恢复幂等，保留调度与历史版本", async () => {
  const f = fixture();
  try {
    const children = f.createChildren();
    const coordinator = (f.service as any).overallStories;
    const first = readStoryState(f.parent.workspace).current!;
    assert.ok(first);
    assert.equal(coordinator.status(f.parent.id).can_confirm, true, "子 Story 尚未生成不阻断全局设计");
    const graph = structuredClone(f.state.summary.requirement_graph);
    const steered: string[] = [];
    children[0].summary.status = "running";
    children[0].cwd = join(children[0].summary.workspace, "code");
    mkdirSync(children[0].cwd);
    children[1].cwd = join(children[1].summary.workspace, "code");
    mkdirSync(children[1].cwd);
    const localPath = join(children[1].cwd, ".mae-flow-chain.md");
    const local = f.draft + "\n本模块已按批注改好流程图。";
    writeFileSync(localPath, local);
    utimesSync(localPath, 1234567890, 1234567890);
    children[0].driver = { steer: async (text: string) => { steered.push(text); } };
    const statuses = children.map((child: any) => child.summary.status);
    coordinator.options.ready = () => {};
    coordinator.options.run = async (_task: unknown, job: StoryRun) => {
      mkdirSync(job.root, { recursive: true });
      writeFileSync(join(job.root, "story.md"), `${job.before}\n重试使用幂等键`);
    };
    coordinator.generate(f.parent.id, "owner");
    await coordinator.settled(f.parent.id);
    const published = readCurrentStory(f.parent.workspace);
    const second = readStoryState(f.parent.workspace).current!;
    assert.notEqual(second, first);
    assert.match(published, /重试使用幂等键/);
    assert.equal(coordinator.revision(f.parent.id, first).content, f.draft);
    for (const child of children) {
      assert.equal(readFileSync(join(child.summary.workspace, "chain-plan.md"), "utf8"), published);
      assert.equal(child.summary.cross_repository_updates.length, 2);
      child.driver = undefined;
    }
    assert.equal(readFileSync(join(children[0].cwd, ".mae-flow-chain.md"), "utf8"), published);
    assert.equal(readFileSync(localPath, "utf8"), local, "父 Story 新版保存在任务根，保留尚未合入的批注修改");
    const host = (f.service as any).taskHostRuntime(children[1], children[1].controlEpoch);
    assert.equal(await host.document(f.parent.id, OVERALL_STORY_ARTIFACT), published);
    assert.ok(steered[0].includes(OVERALL_STORY_ARTIFACT));
    assert.equal(steered.length, 1);
    assert.deepEqual(children.map((child: any) => child.summary.status), statuses);
    assert.deepEqual(f.state.summary.requirement_graph, graph);
    assert.equal(readArtifact(f.state.cwd, OVERALL_STORY_ARTIFACT, f.sources)?.content, published);
    // 模拟材料尚未同步完便中断；版本库才是当前设计，分析旧稿不能覆盖它。
    writeFileSync(join(children[0].summary.workspace, "chain-plan.md"), "旧副本");
    writeFileSync(join(children[0].cwd, ".mae-flow-chain.md"), "旧副本");
    (f.service as any).adoptRequirementStory(f.state);
    assert.equal(readCurrentStory(f.parent.workspace), published);
    assert.equal(readStoryState(f.parent.workspace).revisions.length, 2);
    assert.equal(children[0].summary.cross_repository_updates.length, 2);
    assert.equal(readFileSync(join(children[0].cwd, ".mae-flow-chain.md"), "utf8"), published);
    assert.equal(readFileSync(localPath, "utf8"), local, "重复采用同一版也要保留工作稿");
    assert.equal(statSync(localPath).mtimeMs, 1234567890000);
    // 真实落盘恢复：父任务与子任务均为暂停状态，不启动测试外的 Agent。
    children[1].summary.delivery = { stalled: true, scope_violation: { paths: ["shared.ts"], noted_at: "old" } };
    for (const task of [f.state, ...children]) {
      task.summary.status = "canceled";
      (f.service as any).persist(task);
    }
    writeFileSync(join(children[1].summary.workspace, "chain-plan.md"), "旧副本");
    const restored = new TaskService(f.options);
    restored.recover();
    try {
      assert.equal(readFileSync(join(children[1].summary.workspace, "chain-plan.md"), "utf8"), published);
      assert.equal(restored.get(f.parent.id)!.cross_repository_updates?.length, 2);
      assert.equal(readStoryState(f.parent.workspace).current, second);
      assert.equal(restored.get(children[1].summary.id)!.status, "canceled");
      assert.equal(restored.get(children[1].summary.id)!.delivery?.scope_violation, undefined);
      assert.equal(restored.get(children[1].summary.id)!.delivery_scope_exemptions, undefined);
    } finally { await restored.shutdown(); }
  } finally { await f.dispose(); }
});


test("无需修改也发布分析 Story；发布索引损坏时不把分析旧稿冒充最新设计", async () => {
  const f = fixture();
  try {
    writeStoryArtifacts(f.directory, f.parent.ticket!, "# Story\n现有能力满足需求", {
      repositories: [], dependencies: [], repository_assessments: [{
        ...f.definition.repository_assessments[0], outcome: "no_change", reason: "已有能力满足需求",
      }],
    }, "r2");
    assert.deepEqual(f.createChildren(), []);
    const coordinator = (f.service as any).overallStories;
    assert.equal(coordinator.status(f.parent.id).eligible, true);
    assert.match(readCurrentStory(f.parent.workspace), /现有能力满足需求/);
    writeFileSync(join(f.parent.workspace, "overall-story", "state.json"), "broken");
    assert.equal(readArtifact(f.state.cwd, OVERALL_STORY_ARTIFACT, f.sources), undefined);
    assert.ok(!listArtifactDocuments(f.state.cwd, f.sources).some((doc) => doc.name === "REQ-STORY/story.md"));
  } finally { await f.dispose(); }
});
