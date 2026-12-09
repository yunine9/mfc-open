import { createHash, randomUUID } from "node:crypto";
import { chownSync, existsSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NotFoundError } from "./errors.ts";
import type { TaskState } from "./taskRuntimeState.ts";
import { REQUIREMENT_GRAPH_APPROVE } from "./requirementDecisionContract.ts";
import type { WaitingRecord } from "./humanGate.ts";
import { parseRequirementProjectionSources, validateRequirementProjection } from "./requirementProjection.ts";
import { assertTaskReadRoot } from "./taskHostDiagnostics.ts";
import type { RequirementGraph, TaskSummary } from "./taskSummary.ts";

const sha256 = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const revisionMarker = /<!--\s*mae-flow-plan-revision:\s*([^\s]+)\s*-->/g;
function matchesReviewCard(waiting: WaitingRecord, storySha?: string, graphSha?: string): boolean {
  const context = waiting.question.host_context as { kind?: string; story_sha256?: string; graph_sha256?: string } | undefined;
  if (context?.kind === "analysis_review") return context.story_sha256 === storySha && context.graph_sha256 === graphSha;
  // 兼容用内容摘要作为调用编号的旧卡。
  return !/^requirement-plan-[a-f0-9]{64}-[a-f0-9]{64}$/.test(waiting.call_id)
    || waiting.call_id === `requirement-plan-${storySha}-${graphSha}`;
}

const validRevision = (value: string) => /^[A-Za-z0-9._:-]{1,80}$/.test(value);

function writeSubmissionFile(path: string, text: string): void {
  const stat = lstatSync(path);
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, text, { flag: "wx", mode: stat.mode & 0o777, flush: true });
    if (process.getuid?.() === 0) chownSync(temporary, stat.uid, stat.gid);
    renameSync(temporary, path);
  } finally { rmSync(temporary, { force: true }); }
}

export function prepareAnalysisPlanSubmission(cwd: string, summary: TaskSummary): void {
  const root = join(cwd, ".mae-flow-work", summary.ticket ?? summary.id);
  const storyPath = join(root, "story.md");
  const graphPath = join(root, "requirement-graph.json");
  if (!existsSync(storyPath) || !existsSync(graphPath)) return;
  try {
    for (const path of [storyPath, graphPath]) {
      assertTaskReadRoot(cwd, path);
      if (!lstatSync(path).isFile()) throw new Error("方案材料必须是普通文件");
    }
    const storyBytes = readFileSync(storyPath);
    const originalStory = storyBytes.toString("utf8");
    if (!storyBytes.equals(Buffer.from(originalStory)) || !originalStory.trim()) throw new Error("请提交完整的 UTF-8 Story");
    const originalGraph = readFileSync(graphPath, "utf8");
    const graph = JSON.parse(originalGraph);
    if (!graph || typeof graph !== "object" || Array.isArray(graph)) throw new Error("requirement-graph.json 必须是 JSON 对象");
    const current = summary.requirement_graph;
    const previous = current?.review_snapshot;
    const markers = [...originalStory.matchAll(revisionMarker)];
    let revision = markers.length === 1 && validRevision(markers[0][1]) ? markers[0][1] : previous?.plan_revision ?? "r1";
    const render = () => {
      const body = originalStory.replace(revisionMarker, "").replace(/^\r?\n/, "");
      const marker = `<!-- mae-flow-plan-revision: ${revision} -->`;
      const story = markers.length === 1 && originalStory.startsWith(marker)
        ? originalStory : `${marker}${originalStory.includes("\r\n") ? "\r\n" : "\n"}${body}`;
      const storySha = sha256(story);
      const text = graph.plan_revision === revision && graph.story_sha256 === storySha ? originalGraph
        : JSON.stringify({ ...graph, plan_revision: revision, story_sha256: storySha }, null, 2) + "\n";
      return { story, text, storySha };
    };
    let prepared = render();
    const sameAsSealed = previous?.chain_sha256 === prepared.storySha
      && previous.projection_sha256 === sha256(prepared.text);
    if (!sameAsSealed) {
      if (previous && summary.waiting?.waiting_id === previous.waiting_id && summary.status === "waiting_for_human") {
        throw new Error("送审中的方案已经变化，请先提交当前卡的修改决定，再送审新版本");
      }
      const used = new Set(current?.reviewed_plan_revisions ?? []);
      if (previous) used.add(previous.plan_revision);
      const last = Math.max(0, ...[...used].map(value => /^r\d{1,9}$/.test(value) ? Number(value.slice(1)) : 0));
      if (used.has(revision) || (/^r\d+$/.test(revision) && Number(revision.slice(1)) <= last)) {
        revision = `r${last + 1}`;
        prepared = render();
      }
    }
    validateRequirementProjection(parseRequirementProjectionSources(prepared.text, prepared.story, "story.md"),
      summary.repositories ?? [], current);
    if (originalStory !== prepared.story) writeSubmissionFile(storyPath, prepared.story);
    if (originalGraph !== prepared.text) writeSubmissionFile(graphPath, prepared.text);
  } catch (error) {
    throw new NotFoundError(error instanceof Error ? error.message : String(error));
  }
}

export function assertRequirementReviewVersion(
  previous: RequirementGraph | undefined,
  active: WaitingRecord | undefined,
  source: ReturnType<typeof parseRequirementProjectionSources>,
): void {
  const { planRevision, actualChainSha, projectionSha, declaresSyncContract } = source;
  const sealed = previous?.review_snapshot;
  if (active && !matchesReviewCard(active, actualChainSha, projectionSha)) {
    throw new Error("送审中的方案已经发生变化，请先选择“需要修改”，同步新版本后再送审。");
  }
  if (!declaresSyncContract) {
    if (previous?.sync_required) throw new Error("机读依赖图仍是旧格式；请同步更新方案文档和依赖图后再确认");
    if ((previous?.chain_sha256 && previous.chain_sha256 !== actualChainSha)
        || (previous?.projection_sha256 && previous.projection_sha256 !== projectionSha)) {
      throw new Error("存量方案已经发生修改；请让 Agent 同步更新两份产物并补充 plan_revision");
    }
    return;
  }
  const changed = sealed && (sealed.chain_sha256 !== actualChainSha || sealed.projection_sha256 !== projectionSha);
  if (active?.status === "waiting" && active.waiting_id === sealed?.waiting_id
      && (changed || sealed.plan_revision !== planRevision)) {
    throw new Error(`送审中的版本 ${sealed.plan_revision} 已发生变化；请先选择“需要修改”，再送审新版本`);
  }
  if (sealed?.plan_revision === planRevision && changed) {
    throw new Error(`版本 ${planRevision} 已经送审，产物内容不能原地改写；请重新送审以生成新版本`);
  }
  if (previous?.reviewed_plan_revisions?.includes(planRevision) && sealed?.plan_revision !== planRevision) {
    throw new Error(`版本号 ${planRevision} 已经送审过，不能重复使用；请重新送审以生成新版本`);
  }
}

export function openCompletedRequirementReview(task: TaskState, prepare: () => RequirementGraph, step: string): WaitingRecord | string {
  let graph: RequirementGraph;
  try { graph = prepare(); }
  catch (error) {
    if (error instanceof NotFoundError) return error.message;
    throw error;
  }
  const existing = task.humanGate.pending().find(card => card.step === step);
  if (existing) return matchesReviewCard(existing, graph.chain_sha256, graph.projection_sha256) ? existing
    : "送审中的方案已经变化，请先处置现有确认卡，再提交新版本";
  const units = graph.repositories;
  const proposal = units.length === 0 ? "本次需求无需修改代码"
    : units.length === 1 ? `建议在本任务继续开发「${units[0].name}」`
    : `建议拆分为 ${units.length} 个交付单元：${units.map(unit => unit.name).join("、")}`;
  const waiting = task.humanGate.createWaiting({
    taskId: task.summary.id, step,
    callId: `requirement-plan-${randomUUID()}`,
    questionInput: {
      questions: [{ question: `${proposal}。是否确认方案？`, options: ["需要修改", REQUIREMENT_GRAPH_APPROVE] }],
      host_context: { kind: "analysis_review", story_sha256: graph.chain_sha256, graph_sha256: graph.projection_sha256 },
    },
    preface: task.driver?.finalReply(),
  });
  return waiting;
}
