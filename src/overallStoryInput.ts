import { lstatSync, readFileSync } from "node:fs";
import { listArtifactDocuments, readArtifact } from "./artifacts.ts";
import {
  readStoryState, storyHash, storyRevisionPath,
  type StorySnapshot, type StorySource,
} from "./overallStoryStore.ts";
import type { TaskSummary } from "./taskService.ts";

export interface StoryInput extends StorySnapshot { files: Record<string, string> }

interface Owner { summary: TaskSummary }
interface SourceLookup<T extends Owner> {
  task(id: string): T | undefined;
  artifactRoot(id: string): string | undefined;
}
interface AdoptedStory { revision: string; content: string }

const ANALYSIS_INPUT_FILE = "analysis.md";
const REVISION_ARTIFACT = /^overall-story\/revisions\/([\da-f-]{36})\/story\.md$/;
const STORY_MAX_BYTES = 512 * 1024;

function analysisArtifact(revision: string): string {
  return `overall-story/revisions/${revision}/story.md`;
}

function readAnalysisRevision(workspace: string, revision: string, sha256: string): AdoptedStory | undefined {
  try {
    const path = storyRevisionPath(workspace, revision);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > STORY_MAX_BYTES) return undefined;
    const content = readFileSync(path, "utf8");
    if (content.trim() && storyHash(content) === sha256) return { revision, content };
  } catch { /* 缺失或不可信的修订不能用作分析稿。 */ }
  return undefined;
}

function adoptedStory(task: Owner): AdoptedStory | undefined {
  const { id, workspace, requirement_graph: graph } = task.summary;
  try {
    const { revisions } = readStoryState(workspace);
    const published = new Set(revisions.map(revision => revision.id));
    const checked = new Set<string>();
    for (const { sources } of revisions) {
      const source = sources.find(item => item.kind === "analysis" && item.task_id === id && item.artifact && item.sha256);
      const revision = source?.artifact?.match(REVISION_ARTIFACT)?.[1];
      if (!revision || !published.has(revision) || !source?.sha256) continue;
      const key = `${revision}:${source.sha256}`;
      if (checked.has(key)) continue;
      checked.add(key);
      const adopted = readAnalysisRevision(workspace, revision, source.sha256);
      if (adopted) return adopted;
    }
    // 旧版本可能把采纳稿登记为缺失。用已确认需求图的摘要找到实际采纳的正文。
    const approved = graph?.chain_sha256;
    if (approved) for (const { id: revision } of revisions) {
      if (checked.has(`${revision}:${approved}`)) continue;
      const adopted = readAnalysisRevision(workspace, revision, approved);
      if (adopted) return adopted;
    }
  } catch { /* 无法确认来源时交给调用方显示缺失。 */ }
  return undefined;
}

function snapshot(files: Record<string, string>, sources: StorySource[]): StoryInput {
  files["sources.json"] = JSON.stringify(sources, null, 2);
  return { files, sources, fingerprint: storyHash(JSON.stringify(files)) };
}

/** 自关联的交付仓不提供整体 Story 来源。仅更新快照里的分析稿及其来源记录。 */
function withAnalysisStory(task: Owner, files: Record<string, string>, sources: StorySource[],
  missingOnly: boolean, adoption?: AdoptedStory): StoryInput | undefined {
  if (task.summary.requirement_graph?.source_document !== "story.md") return undefined;
  const self = (source: StorySource) => source.task_id === task.summary.id && (!missingOnly || Boolean(source.missing));
  if (!sources.some(self)) return undefined;
  const candidate = adoption ?? adoptedStory(task);
  const adopted = candidate && REVISION_ARTIFACT.test(analysisArtifact(candidate.revision))
    && Buffer.byteLength(candidate.content) <= STORY_MAX_BYTES && candidate.content.trim() ? candidate : undefined;
  if (missingOnly && !adopted) return undefined;
  const frozenFiles = { ...files };
  delete frozenFiles["sources.json"];
  const retained = new Set(sources.filter(source => !self(source)).map(source => source.input_file));
  const restored = sources.map(source => {
    if (!self(source)) return source;
    if (source.input_file && !retained.has(source.input_file)
        && (source.input_file === ANALYSIS_INPUT_FILE || /^children\/\d+\.md$/.test(source.input_file))) {
      delete frozenFiles[source.input_file];
    }
    const { id, name, task_id } = source;
    if (!adopted) return { id, name, task_id, missing: "已采纳的分析 Story 不可读" };
    return { id, name, task_id, kind: "analysis" as const,
      artifact: analysisArtifact(adopted.revision),
      sha256: storyHash(adopted.content), input_file: ANALYSIS_INPUT_FILE };
  });
  if (adopted) frozenFiles[ANALYSIS_INPUT_FILE] = adopted.content;
  return snapshot(frozenFiles, restored);
}

export function restoreAnalysisStoryInput(task: Owner, input: StoryInput, missingOnly = false): StoryInput {
  return withAnalysisStory(task, input.files, input.sources, missingOnly) ?? input;
}

/** 整体 Story 输入按真实文件摘要识别，不依赖频繁刷新的任务时间。 */
export function collectStoryInput<T extends Owner>(task: T, options: SourceLookup<T>, adoption?: AdoptedStory): StoryInput {
  const graph = task.summary.requirement_graph;
  const files: Record<string, string> = { "requirement.md": task.summary.requirement };
  files["decomposition.json"] = JSON.stringify({ repositories: graph?.repositories.map((r) => ({
    id: r.id, name: r.name, task_id: r.task_id, scope: r.scope,
    // 旧汇总稿保持原输入摘要形态，升级本身不能把历史设计标成过期。
    ...(graph.source_document === "story.md" ? { responsibility: r.responsibility } : {}),
  })), dependencies: graph?.dependencies }, null, 2);
  const sources: StorySource[] = (graph?.repositories ?? []).map((r, index) => {
    const source: StorySource = { id: r.id, name: r.name, task_id: r.task_id };
    if (graph?.source_document === "story.md" && r.task_id === task.summary.id) return source;
    const child = r.task_id ? options.task(r.task_id) : undefined;
    const root = child ? options.artifactRoot(child.summary.id) : undefined;
    if (!child || !root) return { ...source, missing: "子任务 Story 尚不可读" };
    try {
      const ticket = child.summary.ticket ?? r.ticket;
      let artifact = ticket ? `${ticket}/story.md` : undefined;
      if (!artifact) {
        const candidates = listArtifactDocuments(root)
          .filter(doc => doc.name.endsWith("/story.md") && !/^openspec\//i.test(doc.name));
        if (candidates.length !== 1) return { ...source, missing: candidates.length
          ? "存在多份 Story，无法确定当前版本" : "尚未产出 Story" };
        artifact = candidates[0].name;
      }
      const content = readArtifact(root, artifact);
      if (!content && ticket) return { ...source, missing: `单号 ${ticket} 尚未产出 Story` };
      if (!content || content.truncated || !content.content.trim()) return { ...source, missing: "Story 为空、过大或不可读" };
      const inputFile = `children/${index + 1}.md`;
      files[inputFile] = content.content;
      return { ...source, artifact, sha256: storyHash(content.content), input_file: inputFile };
    } catch { return { ...source, missing: "Story 读取失败" }; }
  });
  return withAnalysisStory(task, files, sources, false, adoption) ?? snapshot(files, sources);
}
