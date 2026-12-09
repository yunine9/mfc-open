import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";

import { collectStoryInput, restoreAnalysisStoryInput, type StoryInput } from "../src/overallStoryInput.ts";
import { storyHash, storyRevisionPath, writeStoryState, type StoryRevision } from "../src/overallStoryStore.ts";
import type { TaskSummary } from "../src/taskService.ts";

const analysis = "# 分析稿\n已经确认的验收约定\n";
const implementation = "# 开发稿\n具体实现细节\n";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mfc-story-input-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const workspace = join(root, "task-1");
  mkdirSync(workspace);
  const task = { summary: {
    id: "task-1", workspace, requirement: "原需求", ticket: "REQ-DEV", status: "completed",
    created_at: "2026-11-13T00:00:00Z",
    requirement_graph: { stage: "confirmed", source_document: "story.md",
      chain_sha256: storyHash(analysis), dependencies: [], repositories: [
        { id: "repo", name: "模块", url: "https://git.example/repo.git", task_id: "task-1", ticket: "REQ-DEV" },
      ] },
  } as TaskSummary };
  const child = { summary: { id: "task-2", workspace: join(root, "task-2") } as TaskSummary };
  const repo = join(workspace, "repo");
  let scans = 0;
  const options = {
    task: (id: string) => id === child.summary.id ? child : id === task.summary.id ? task : undefined,
    artifactRoot: (id: string) => { scans++; return id === child.summary.id ? child.summary.workspace : repo; },
  };
  const writeArtifact = (cwd: string, artifact: string, content: string) => {
    const path = join(cwd, ".mae-flow-work", artifact);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  const revision = (content: string, sources: StoryRevision["sources"] = []): StoryRevision => {
    const id = randomUUID(), path = storyRevisionPath(workspace, id);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    return { id, sources, fingerprint: "legacy", at: "2026-11-13T00:00:00Z", by: "owner",
      additions: 0, deletions: 0, annotation_ids: [] };
  };
  return { task, child, repo, workspace, options, writeArtifact, revision, scans: () => scans };
}

function frozenInput(sources: StoryInput["sources"], content: Record<string, string> = {}): StoryInput {
  const files = { "requirement.md": "旧版本需求", "decomposition.json": "旧版本拆分", ...content,
    "sources.json": JSON.stringify(sources, null, 2) };
  return { files, sources, fingerprint: storyHash(JSON.stringify(files)) };
}

test("单仓自关联不会把精确匹配的开发稿当成已确认分析稿", t => {
  const f = fixture(t);
  f.writeArtifact(f.repo, "REQ-DEV/story.md", implementation);
  f.writeArtifact(f.repo, "openspec/STORY.md", "# 无关设计");
  const adopted = f.revision(analysis, [{ id: "repo", name: "模块", task_id: f.task.summary.id, missing: "存在多份 Story" }]);
  const later = f.revision("# 已发布的后续版本\n");
  writeStoryState(f.workspace, { current: later.id, revisions: [adopted, later] });
  const input = collectStoryInput(f.task, f.options);
  assert.equal(input.files["analysis.md"], analysis);
  assert.equal(input.sources[0].artifact, `overall-story/revisions/${adopted.id}/story.md`);
  assert.equal(input.sources[0].sha256, storyHash(analysis));
  assert.equal(input.sources[0].kind, "analysis");
  assert.equal(f.scans(), 0);
});

test("首次采纳与后续收集使用相同来源和摘要，不读取开发仓", t => {
  const f = fixture(t);
  const id = randomUUID();
  const input = collectStoryInput(f.task, f.options, { revision: id, content: analysis });
  assert.equal(input.files["analysis.md"], analysis);
  assert.deepEqual(input.sources, [{ id: "repo", name: "模块", task_id: f.task.summary.id,
    kind: "analysis", artifact: `overall-story/revisions/${id}/story.md`,
    sha256: storyHash(analysis), input_file: "analysis.md" }]);
  const path = storyRevisionPath(f.workspace, id);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, analysis);
  writeStoryState(f.workspace, { current: id, revisions: [{ id, sources: input.sources,
    fingerprint: input.fingerprint, at: "2026-11-13T00:00:00Z", by: "owner",
    additions: 0, deletions: 0, annotation_ids: [] }] });
  f.writeArtifact(f.repo, "REQ-DEV/story.md", implementation);
  assert.deepEqual(collectStoryInput(f.task, f.options), input);
  assert.equal(f.scans(), 0);
});

test("不存在可信采纳修订时明确缺失，开发稿不能兜底", t => {
  const f = fixture(t);
  f.writeArtifact(f.repo, "REQ-DEV/story.md", implementation);
  const registered = f.revision(implementation);
  const unregistered = f.revision(analysis);
  registered.sources = [
    { id: "repo", name: "模块", task_id: f.task.summary.id, kind: "analysis", sha256: storyHash(analysis),
      artifact: `overall-story/revisions/${unregistered.id}/story.md`, input_file: "analysis.md" },
  ];
  writeStoryState(f.workspace, { current: registered.id, revisions: [registered] });
  const untrusted = () => {
    const input = collectStoryInput(f.task, f.options);
    assert.match(input.sources[0].missing ?? "", /分析 Story 不可读/);
    assert.equal(input.files["analysis.md"], undefined);
    assert.equal(f.scans(), 0);
  };
  untrusted();
  registered.sources[0].artifact = `overall-story/revisions/${registered.id}/story.md`;
  writeStoryState(f.workspace, { current: registered.id, revisions: [registered] });
  untrusted();
  const currentFile = storyRevisionPath(f.workspace, registered.id);
  rmSync(currentFile);
  symlinkSync(storyRevisionPath(f.workspace, unregistered.id), currentFile);
  untrusted();
});

test("采纳稿的来源记录优先于需求图摘要，正文超限时不进入输入", t => {
  const f = fixture(t);
  const accepted = f.revision(analysis);
  accepted.sources = [{ id: "repo", name: "模块", task_id: f.task.summary.id, kind: "analysis",
    artifact: `overall-story/revisions/${accepted.id}/story.md`, sha256: storyHash(analysis), input_file: "analysis.md" }];
  f.task.summary.requirement_graph!.chain_sha256 = storyHash("当前拆分图的新摘要");
  const oversizedContent = "a".repeat(512 * 1024 + 1);
  const oversized = f.revision(oversizedContent);
  assert.match(collectStoryInput(f.task, f.options, { revision: oversized.id,
    content: oversizedContent }).sources[0].missing ?? "", /分析 Story 不可读/);
  oversized.sources = [{ ...accepted.sources[0], artifact: `overall-story/revisions/${oversized.id}/story.md`,
    sha256: storyHash(oversizedContent) }];
  writeStoryState(f.workspace, { current: accepted.id, revisions: [oversized, accepted] });
  assert.equal(collectStoryInput(f.task, f.options).files["analysis.md"], analysis);
  writeStoryState(f.workspace, { current: oversized.id, revisions: [oversized] });
  const rejected = collectStoryInput(f.task, f.options);
  assert.equal(rejected.files["analysis.md"], undefined);
  assert.match(rejected.sources[0].missing ?? "", /分析 Story 不可读/);
});

test("修复旧冻结输入只换自节点，比较来源时保留旧开发稿记录", t => {
  const f = fixture(t);
  const adopted = f.revision(analysis);
  writeStoryState(f.workspace, { current: adopted.id, revisions: [adopted] });
  const child = { id: "child", name: "第二模块", task_id: f.child.summary.id,
    artifact: "REQ-2/story.md", input_file: "children/2.md", sha256: storyHash("冻结的子稿") };
  const before = frozenInput([
    { id: "repo", name: "旧模块名", task_id: f.task.summary.id, artifact: "REQ-DEV/story.md",
      input_file: "children/1.md", sha256: storyHash(implementation) }, child,
  ], { "children/1.md": implementation, "children/2.md": "冻结的子稿" });
  assert.equal(restoreAnalysisStoryInput(f.task, before, true), before);
  const restored = restoreAnalysisStoryInput(f.task, before);
  assert.equal(restored.files["analysis.md"], analysis);
  assert.equal(restored.sources[0].name, "旧模块名");
  assert.equal(restored.files["children/1.md"], undefined);
  assert.equal(restored.files["children/2.md"], before.files["children/2.md"]);
  assert.deepEqual(restored.sources[1], child);
  assert.equal(restored.files["requirement.md"], before.files["requirement.md"]);
  assert.equal(restored.files["decomposition.json"], before.files["decomposition.json"]);
  assert.deepEqual(JSON.parse(restored.files["sources.json"]), restored.sources);
  assert.notEqual(restored.fingerprint, before.fingerprint);
  assert.equal(before.files["children/1.md"], implementation);

  const missing = frozenInput([
    { id: "repo", name: "模块", task_id: f.task.summary.id, missing: "存在多份 Story" }, child,
  ], { "children/2.md": "冻结的子稿" });
  assert.equal(restoreAnalysisStoryInput(f.task, missing, true).files["analysis.md"], analysis);
  const noSelf = frozenInput([child], { "children/2.md": "冻结的子稿" });
  assert.equal(restoreAnalysisStoryInput(f.task, noSelf), noSelf);
});

test("子任务单号精确匹配，普通子稿正文更新能进入新快照", t => {
  const f = fixture(t);
  const node = f.task.summary.requirement_graph!.repositories[0];
  node.task_id = f.child.summary.id;
  f.child.summary.ticket = "REQ-2";
  const root = f.child.summary.workspace;
  f.writeArtifact(root, "REQ-2/STORY.md", "# 大写辅助材料");
  f.writeArtifact(root, "REQ-DEV/story.md", "# 图上旧单号");
  f.writeArtifact(root, "openspec/story.md", "# OpenSpec");
  const missing = collectStoryInput(f.task, f.options);
  assert.match(missing.sources[0].missing ?? "", /REQ-2 尚未产出 Story/);
  assert.equal(missing.files["children/1.md"], undefined);
  rmSync(join(root, ".mae-flow-work", "REQ-2", "STORY.md"));
  f.writeArtifact(root, "REQ-2/story.md", "# 子稿初版");
  const first = collectStoryInput(f.task, f.options);
  assert.equal(first.files["children/1.md"], "# 子稿初版");
  assert.equal(first.sources[0].artifact, "REQ-2/story.md");
  f.writeArtifact(root, "REQ-2/story.md", "# 子稿新版");
  const second = collectStoryInput(f.task, f.options);
  assert.equal(second.files["children/1.md"], "# 子稿新版");
  assert.equal(second.sources[0].artifact, first.sources[0].artifact);
  assert.notEqual(second.fingerprint, first.fingerprint);
  f.task.summary.requirement_graph!.source_document = "chain";
  node.responsibility = "旧版本不会把本字段写入摘要";
  const legacy = collectStoryInput(f.task, f.options);
  const expectedFiles = {
    "requirement.md": f.task.summary.requirement,
    "decomposition.json": JSON.stringify({ repositories: [{ id: node.id, name: node.name,
      task_id: node.task_id }], dependencies: [] }, null, 2),
    "children/1.md": "# 子稿新版",
    "sources.json": JSON.stringify(second.sources, null, 2),
  };
  assert.deepEqual(legacy.files, expectedFiles);
  assert.equal(legacy.fingerprint, storyHash(JSON.stringify(expectedFiles)));
});

test("无单号只接受唯一的小写 Story，跳过 OpenSpec 材料", t => {
  const f = fixture(t);
  const node = f.task.summary.requirement_graph!.repositories[0];
  node.task_id = f.child.summary.id;
  delete node.ticket;
  const root = f.child.summary.workspace;
  f.writeArtifact(root, "openspec/story.md", "# OpenSpec");
  f.writeArtifact(root, "changes/STORY.md", "# 大写 Story");
  assert.equal(collectStoryInput(f.task, f.options).sources[0].missing, "尚未产出 Story");
  f.writeArtifact(root, "first/story.md", "# 唯一子稿");
  assert.equal(collectStoryInput(f.task, f.options).files["children/1.md"], "# 唯一子稿");
  f.writeArtifact(root, "second/story.md", "# 另一个子稿");
  assert.match(collectStoryInput(f.task, f.options).sources[0].missing ?? "", /存在多份 Story/);
});
