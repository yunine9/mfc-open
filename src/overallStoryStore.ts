import { storyArchitecture, type StoryArchitecture } from "./storyArchitecture.ts";
import { readArchitectureFile } from "./storyArchitectureValidation.ts";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { writeDeliveryDocument } from "./deliveryUnitDocuments.ts";

export const OVERALL_STORY_ARTIFACT = "task-materials/overall-story.md";
export interface StorySource {
  id: string; task_id?: string; name: string; artifact?: string;
  sha256?: string; missing?: string; input_file?: string;
  /** 分析采纳稿引用不可变修订，不从仓库开发材料重新选取。 */
  kind?: "analysis";
}
export interface StorySnapshot { fingerprint: string; sources: StorySource[] }
export interface StorySourceChange {
  id: string; name: string; kind: "source" | "content";
  before?: StorySource; after?: StorySource;
}
export interface StoryRevision extends StorySnapshot {
  id: string; at: string; by: string; additions: number; deletions: number;
  annotation_ids: string[];
  source_changes?: StorySourceChange[];
}
export interface StoryState {
  current?: string;
  revisions: StoryRevision[];
  confirmed?: { revision: string; by: string; at: string };
  job?: { id: string; started_at: string; by: string; kind?: "architecture"; progress?: string };
  error?: string;
  /** 失败归属必须跟错误一起持久化，避免架构图错误散落到 Story 等无关界面。 */
  error_kind?: "story" | "architecture";
  /** 预览耗尽修复次数后，确认同一份 Story 时不再启动相同生成任务。 */
  architecture_error_story_sha256?: string;
}
export const storyHash = (content: string) => createHash("sha256").update(content).digest("hex");

/** 来源切换与同一来源的内容更新分开记录，只作追溯，不增加确认步骤。 */
export function storySourceChanges(before: StorySnapshot, after: StorySnapshot): StorySourceChange[] {
  const old = new Map(before.sources.map(source => [source.id, source]));
  const next = new Map(after.sources.map(source => [source.id, source]));
  return [...new Set([...old.keys(), ...next.keys()])].flatMap(id => {
    const a = old.get(id), b = next.get(id);
    const switched = !a || !b || a.task_id !== b.task_id || a.artifact !== b.artifact || a.kind !== b.kind;
    if (!switched && a.sha256 === b.sha256) return [];
    return [{ id, name: b?.name ?? a!.name, kind: switched ? "source" as const : "content" as const,
      ...(a ? { before: a } : {}), ...(b ? { after: b } : {}) }];
  });
}

/** 正本是不可变修订，state.json 是唯一发布指针。失败副本不会覆盖人正在看的文档。 */
export function storyPath(workspace: string, file: string): string {
  const root = realpathSync(workspace);
  const target = join(root, "overall-story", file);
  const rel = relative(root, target);
  if (rel.startsWith("..") || !rel) throw new Error("非法 Story 路径");
  let cursor = root;
  for (const part of rel.split(sep)) {
    cursor = join(cursor, part);
    if (existsSync(cursor) && (lstatSync(cursor).isSymbolicLink()
      || !realpathSync(cursor).startsWith(root + sep))) throw new Error("Story 路径越界");
  }
  return target;
}
export function readStoryState(workspace: string): StoryState {
  const path = storyPath(workspace, "state.json");
  if (!existsSync(path)) return { revisions: [] };
  return JSON.parse(readFileSync(path, "utf8")) as StoryState;
}
export function writeStoryState(workspace: string, state: StoryState): void {
  const path = storyPath(workspace, "state.json");
  mkdirSync(storyPath(workspace, ""), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temporary, JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(temporary, path);
}
export function storyRevisionPath(workspace: string, id: string, file = "story.md"): string {
  if (!/^[\da-f-]{36}$/.test(id) || !["story.md", "architecture.json", "diff.patch"].includes(file)) throw new Error("非法 Story 修订");
  return storyPath(workspace, `revisions/${id}/${file}`);
}
export function currentStoryFile(workspace: string): string | undefined {
  const state = readStoryState(workspace);
  return state.current && state.revisions.some((r) => r.id === state.current)
    ? storyRevisionPath(workspace, state.current) : undefined;
}
export function readCurrentStory(workspace: string): string {
  const path = currentStoryFile(workspace);
  return path ? readFileSync(path, "utf8") : "";
}

/** A repository copy can be refreshed while it still matches a published revision. */
export function syncPublishedStoryCopy(workspace: string, cwd: string, ticket: string, content: string): void {
  if (!/^[\w-]+$/.test(ticket)) return;
  const path = join(cwd, ".mae-flow-work", ticket, "story.md");
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info?.isFile() || info.nlink !== 1 || realpathSync(path) !== join(realpathSync(cwd), ".mae-flow-work", ticket, "story.md")) return;
  const current = readFileSync(path, "utf8");
  if (current === content) return;
  const revisions = readStoryState(workspace).revisions;
  const published = revisions.slice().reverse().some(({ id }) => {
    const source = storyRevisionPath(workspace, id);
    return lstatSync(source, { throwIfNoEntry: false })?.size === info.size
      && readFileSync(source, "utf8") === current;
  });
  if (published) writeDeliveryDocument(path, current, content);
}
/** 发布图、修订附图和历史仓内图都按同一份正文校验。只有可展示的图才能被复用。 */
export function selectStoryArchitecture(workspace: string, story: string, fallback?: { path: string; workspace: string }) {
  const revisionSource = () => {
    const state = readStoryState(workspace);
    if (!state.current || !state.revisions.some(item => item.id === state.current)) return undefined;
    return { path: storyRevisionPath(workspace, state.current, "architecture.json"), workspace };
  };
  let rejected: { projection: StoryArchitecture; path: string } | undefined;
  for (const locate of [() => ({ path: storyPath(workspace, "architecture.json"), workspace }), revisionSource, () => fallback]) {
    const source = locate();
    if (!source) continue;
    const artifact = readArchitectureFile(source.path, source.workspace);
    if (artifact === undefined) continue;
    const projection = storyArchitecture(story, artifact);
    if (projection.diagrams.length) return { projection, artifact, path: source.path };
    if (!projection.warnings.length) projection.warnings.push("当前 Story 的图源没有可展示的架构图");
    rejected ??= { projection, path: source.path };
  }
  return { projection: rejected?.projection ?? storyArchitecture(story), artifact: undefined, path: rejected?.path };
}

export function readCurrentStoryArchitecture(workspace: string, story = readCurrentStory(workspace)): string | undefined {
  return selectStoryArchitecture(workspace, story).artifact;
}
