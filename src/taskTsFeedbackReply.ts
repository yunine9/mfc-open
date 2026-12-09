import { FeedbackStore } from "./feedbackStore.ts";
import { discussionKey, discussionRevision, type DiscussionItem } from "./mrDiscussions.ts";
import { discussionIdFromKey, discussionKeyFromParts, discussionRevisionFromKey } from "./taskServiceHelpers.ts";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Annotation, AnnotationResponse } from "./annotations.ts";
import { parseReviewReplies, type DeliveryOutbox, type DeliveryOutboxItem, type ReviewReplyPayload } from "./deliveryOutbox.ts";
import { durableWriteFileSync } from "./durableWrite.ts";
import { TaskControlError } from "./errors.ts";
import { agentReviewAnnotations } from "./feedbackPolicy.ts";
import type { KernelFeedbackItem } from "./kernelDelivery.ts";
import { TaskHostLedger, type TaskMrReplySource } from "./taskHostTools.ts";
import type { TaskSummary } from "./taskSummary.ts";
import { writeTaskFeedbackResult, type ActiveFeedbackReceipt } from "./taskFeedbackReceipt.ts";

function currentMrSource(item: Annotation, mrUrl?: string) {
  const source = item.external_review;
  return source && mrUrl && (source.scope === mrUrl || source.mr_url === mrUrl) ? source : undefined;
}

export function resolveTsFeedbackReply(
  id: string, revision: number | undefined, annotations: Annotation[], active?: ActiveFeedbackReceipt, mrUrl?: string,
) {
  const versioned = /^(.+)@r(\d+)$/.exec(id);
  if (versioned) {
    const suffixRevision = Number(versioned[2]);
    if (!Number.isSafeInteger(suffixRevision) || (revision !== undefined && revision !== suffixRevision)) {
      throw new TaskControlError("annotation_id 中的版本号与 revision 参数无效或不一致");
    }
    id = versioned[1];
    revision = suffixRevision;
  }
  const delivered = agentReviewAnnotations(annotations).filter(item => item.sent_at && item.sent_via !== "owner_pending" && !item.resolution);
  const discussionId = id.replace(/^mr-discussion:/, "");
  const matching = active?.items.filter(item => item.id === id
    || (item.source === "mr_discussion" && item.source_id === discussionId)) ?? [];
  const indexed = matching.length <= 1 ? matching[0] : matching.find(item => item.source_revision === revision);
  if (matching.length > 1 && !indexed) throw new TaskControlError("这条讨论有多个版本，请指定实际收到的版本");
  const annotationId = indexed?.source === "workspace" ? indexed.source_id : id;
  const named = annotations.find(item => item.id === annotationId);
  if (!named && indexed?.source === "workspace") throw new TaskControlError("未找到已送达的工作台意见，请核对意见编号和版本");
  const candidates = named ? delivered.filter(item => item.id === named.id)
    : delivered.filter(item => currentMrSource(item, mrUrl)?.discussion_id === (indexed?.source_id ?? discussionId));
  if (candidates.length > 1) throw new TaskControlError("该讨论对应多条已提交意见，请指定工作台意见编号和版本");
  const annotation = candidates[0];
  if (named && !annotation) throw new TaskControlError("这条意见当前版本尚未送达，请核对已送达的意见及版本");
  if (!annotation && !indexed) throw new TaskControlError("这条意见当前未交给本会话处理");
  const expected = annotation ? (annotation.rework ?? 0) : (indexed?.source_revision ?? 0);
  const matchedVersionedFeedbackId = Boolean(
    indexed && indexed.id === id && !versioned && new RegExp(`(?:^|:)r${expected}(?:[:@]|$)`).test(id),
  );
  if (expected > 0 && revision === undefined && !matchedVersionedFeedbackId) {
    const targetId = annotation?.id ?? id;
    throw new TaskControlError(`该意见已进入第 ${expected} 版返工，请在 revision 参数或 ${targetId}@r${expected} 中明确指定实际处理的版本号`);
  }
  if ((revision !== undefined && revision !== expected)
      || (indexed?.source === "workspace" && (indexed.source_revision ?? 0) !== expected)) throw new TaskControlError(`意见版本已变化，请核对已送达的第 ${expected} 版`);
  const source = annotation ? currentMrSource(annotation, mrUrl) : undefined;
  if (annotation?.external_review && !source) throw new TaskControlError("该意见属于另一条 MR，请核对当前讨论");
  if (indexed?.source === "mr_discussion" && source?.source_revision !== undefined
      && indexed.source_revision !== source.source_revision) {
    throw new TaskControlError("MR 讨论已更新，请核对已送达的讨论版本");
  }
  const matchesAnnotation = (item: KernelFeedbackItem) => annotation && (
    item.source === "workspace" && item.source_id === annotation.id && (item.source_revision ?? 0) === expected
    || item.source === "mr_discussion" && !!source && item.source_id === source.discussion_id
      && (source.source_revision === undefined || item.source_revision === source.source_revision));
  const results = active?.items.filter(item => item === indexed || matchesAnnotation(item)) ?? [];
  return { annotation, revision: expected, results,
    discussionId: source?.discussion_id ?? (indexed?.source === "mr_discussion" ? indexed.source_id : undefined),
    discussionRevision: source?.source_revision ?? indexed?.source_revision ?? 0 };
}

const hashReply = (body: string) => createHash("sha256").update(body.trim()).digest("hex");

function matchesMr(row: TaskMrReplySource, summary: TaskSummary): boolean {
  const delivery = summary.delivery;
  const url = row.mr_url ?? row.mr;
  if (url && delivery?.mr_url) return url === delivery.mr_url;
  return row.mr_id !== undefined && delivery?.mr_id !== undefined
    && String(row.mr_id) === String(delivery.mr_id);
}

export function mrReplySources(summary: TaskSummary): { tracked: boolean; current: TaskMrReplySource[] } {
  const rows = new TaskHostLedger(summary).read().mr_reply_sources ?? summary.delivery?.mr_reply_sources;
  return { tracked: rows !== undefined, current: (rows ?? []).filter(row => matchesMr(row, summary)) };
}

type DiscussionVersion = { id: string; revision: number; key: string };

export function knownMrDiscussionVersions(summary: TaskSummary, includeCurrentDrafts = false): DiscussionVersion[] {
  const delivery = summary.delivery;
  const rows = new Map<string, DiscussionVersion>();
  const add = (id: string, revision: number, authoritativeHash = false) => {
    if (id && (authoritativeHash || revision >= (rows.get(id)?.revision ?? -1))) rows.set(id, { id, revision, key: discussionKeyFromParts(id, revision) });
  };
  for (const key of delivery?.loop?.review_ids?.split(",").filter(Boolean) ?? []) {
    add(discussionIdFromKey(key), discussionRevisionFromKey(key));
  }
  for (const item of new FeedbackStore(join(summary.workspace, "feedback", "index.jsonl")).list()) {
    if (item.source === "mr_discussion") add(item.source_id, item.source_revision);
  }
  for (const name of ["discussions.json", "mr-discussions.json", "observed-discussions.json"]) {
    const file = join(summary.workspace, "reviews", name);
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    try {
      const items = JSON.parse(readFileSync(file, "utf8"));
      if (Array.isArray(items)) for (const item of items) if (item?.id != null) {
        // 平台未提供版本号时，内容摘要只能判断相等，由最新讨论快照决定先后。
        add(String(item.id), discussionRevision(item), !Number.isSafeInteger(item.revision));
      }
    } catch { /* 留用已持久化的讨论版本。 */ }
  }
  if (includeCurrentDrafts) for (const row of mrReplySources(summary).current) {
    if (!rows.has(row.id)) add(row.id, row.revision);
  }
  return [...rows.values()];
}

export function matchesMrReply(sources: readonly TaskMrReplySource[], id: string, revision: number, body: string): boolean {
  return sources.some(row => row.id === id && row.revision === revision
    && (row.body_sha256 ?? row.bodyHash) === hashReply(body));
}

export function matchesOutboxMr(summary: TaskSummary, payload: ReviewReplyPayload): boolean {
  return (payload.mr === undefined || String(payload.mr) === String(summary.delivery?.mr_id))
    && (!payload.mr_url || payload.mr_url === summary.delivery?.mr_url);
}

export function publishedMrReply(item: DeliveryOutboxItem): boolean {
  return item.state === "delivered" || item.replied === true;
}

export function reviewReplyKey(item: DeliveryOutboxItem): string {
  return discussionKeyFromParts(item.payload.discussion_id, item.payload.source_revision);
}

export function publishedMrReplies(summary: TaskSummary, items: DeliveryOutboxItem[]): Map<string, DeliveryOutboxItem> {
  const published = new Map<string, DeliveryOutboxItem>();
  for (const item of items) if (publishedMrReply(item) && matchesOutboxMr(summary, item.payload)) {
    const key = reviewReplyKey(item);
    if (!published.get(key)?.resolved) published.set(key, item);
  }
  return published;
}

export function reusePublishedMrReply(outbox: DeliveryOutbox, item: DeliveryOutboxItem, prior: DeliveryOutboxItem): void {
  if (item.payload.resolve && prior.resolved !== true) outbox.markManual(item.id, "正文已发布，等待平台确认讨论解决", true);
  else outbox.markDelivered(item.id, undefined, prior.resolved);
}

export function confirmMrReplyResolutions(summary: TaskSummary, outbox: DeliveryOutbox, discussions: DiscussionItem[]): void {
  const resolved = new Set(discussions.filter(item => item.resolved === true).map(discussionKey));
  if (!resolved.size) return;
  for (const item of outbox.list()) if (matchesOutboxMr(summary, item.payload) && publishedMrReply(item)
      && !item.resolved && resolved.has(reviewReplyKey(item))) outbox.markResolved(item.id);
}

export function updateMrReplyWait(summary: TaskSummary, items: DeliveryOutboxItem[]): boolean {
  if (!summary.delivery) return false;
  const prefix = "MR 回复需要人工核对";
  const confirmed = publishedMrReplies(summary, items);
  const matched = items.filter(item => matchesOutboxMr(summary, item.payload) && item.payload.resolve);
  const versions = new Map(matched.length ? knownMrDiscussionVersions(summary).map(row => [row.id, row.revision]) : []);
  const active = items.filter(item => matchesOutboxMr(summary, item.payload)
    && !confirmed.get(reviewReplyKey(item))?.resolved
    && (versions.get(item.payload.discussion_id) ?? item.payload.source_revision ?? 0) === (item.payload.source_revision ?? 0))
    .reverse();
  const unresolved = active.find(item => item.state === "delivered" && item.payload.resolve && item.resolved !== true);
  const manual = active.find(item => item.state === "manual" && (item.replied
    || (item.payload.expected_sha === summary.delivery?.git_push?.sha && !staleOutboxMrReply(summary, item.payload))));
  const message = manual?.last_error ?? (unresolved ? "历史记录显示已发布回复，平台尚未确认讨论已解决" : undefined);
  const previous = summary.delivery.waiting_on;
  const next = message ? `${prefix}：${message}` : previous?.startsWith(prefix) ? undefined : previous;
  if (next === previous) return false;
  summary.delivery.waiting_on = next;
  return true;
}

export function staleOutboxMrReply(summary: TaskSummary, payload: ReviewReplyPayload): boolean {
  if (!matchesOutboxMr(summary, payload)) return true;
  const { current, tracked } = mrReplySources(summary);
  const revision = payload.source_revision ?? 0, id = payload.discussion_id;
  return knownMrDiscussionVersions(summary).some(row => row.id === id && row.revision !== revision)
    || ((summary.flow_engine === "ts" || tracked) && !matchesMrReply(current, id, revision, payload.body));
}

export function projectTsFeedbackReply(input: {
  task: TaskSummary;
  discussionId?: string;
  discussionRevision: number;
  mrUrl?: string;
  active?: ActiveFeedbackReceipt;
  results: KernelFeedbackItem[];
  outcome: AnnotationResponse["outcome"];
  summary: string;
  evidence: readonly string[];
}): void {
  const { task, discussionId, active, results, outcome, evidence } = input;
  const summary = input.summary.trim();
  if (!summary) throw new TaskControlError("请填写实际处理情况");
  if (discussionId && input.mrUrl) {
    if (/[\s\[\]]/.test(discussionId)) throw new TaskControlError("MR 讨论编号无效");
    const path = resolve(task.workspace, "review_replies.md");
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat && !stat.isFile()) throw new TaskControlError("MR 回复目标必须是普通文件");
    const replies = new Map(parseReviewReplies(stat ? readFileSync(path, "utf8") : "").replies.map(item => [item.id, item.body]));
    const ledger = new TaskHostLedger(task);
    const data = ledger.read();
    const sources = (data.mr_reply_sources ?? []).filter(row => row.id !== discussionId || !matchesMr(row, task));
    if (outcome === "needs_clarification") replies.delete(discussionId);
    else {
      replies.set(discussionId, summary);
      sources.push({ id: discussionId, revision: input.discussionRevision, mr_url: input.mrUrl,
        mr_id: task.delivery?.mr_id, body_sha256: hashReply(summary) });
    }
    durableWriteFileSync(path, [...replies].map(([id, body]) => `[${id}]\n${body}`).join("\n\n") + "\n");
    ledger.write({ ...data, mr_reply_sources: sources });
    task.delivery = { ...task.delivery, mr_reply_sources: sources };
  }
  if (active) for (const item of results) {
    writeTaskFeedbackResult(active, {
      feedback_id: item.id, status: outcome === "fixed" ? "fixed" : outcome === "not_fixed" ? "explained" : "needs_human",
      summary, evidence: evidence.join("；") || undefined,
    });
  }
}
