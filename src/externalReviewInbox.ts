import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { AnnotationStore, type Annotation } from "./annotations.ts";
import { discussionRevision } from "./mrDiscussions.ts";
import type { Notifier } from "./notifier.ts";
import { endedMrFeedback, FeedbackStore, type FeedbackRecord } from "./feedbackStore.ts";
import { mrReviewMatches } from "./mrReviewFeedback.ts";

export interface ExternalReviewSource {
  scope: string;
  discussion_id: string;
  content_key: string;
  source_revision?: number;
  mr_url?: string;
}
export interface ExternalReviewItem {
  id: string; revision?: number; updated_at?: string; body?: string; author?: string; file?: string; line?: number;
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

const reviewContentKey = (body: string, author?: string, file?: string) =>
  hash([body.trim(), author ?? "", file ?? ""]);

function repeatedReport(notes: Annotation[], scope: string, contentKey: string, line?: number): Annotation | undefined {
  return notes.findLast(note => note.external_review?.scope === scope
    && note.external_review.content_key === contentKey && note.line === (line ?? 0));
}

/** 旧版本轮询可能为同一份原文反复建立草稿。仅折叠多余的未动草稿，保留所有人工处理记录。 */
export function distinctReviewNotes(notes: Annotation[]): Annotation[] {
  const firstDraft = new Map<string, string>();
  const handled = new Set<string>();
  const draftKeys = new Map<string, string>();
  for (const note of notes) {
    const source = note.external_review;
    if (!source || source.source_revision === undefined) continue;
    const key = JSON.stringify([source.scope, source.discussion_id, source.source_revision, source.content_key]);
    if (note.status !== "draft" || note.edited_at || note.owner_reply || note.agent_context || note.agent_assigned
        || note.sent_at || note.rework || note.route !== "owner_reply") {
      handled.add(key);
    } else {
      draftKeys.set(note.id, key);
      if (!firstDraft.has(key)) firstDraft.set(key, note.id);
    }
  }
  return notes.filter(note => {
    const key = draftKeys.get(note.id);
    return !key || (!handled.has(key) && firstDraft.get(key) === note.id);
  });
}

/** 导入时已合并的重复报告，在看板计数和责任人确认时也必须指向同一条批注。 */
export function mrFeedbackNote(record: Pick<FeedbackRecord, "source_id" | "source_revision" | "summary" | "author" | "file" | "line">,
  notes: Annotation[], mrUrl?: string): Annotation | undefined {
  const contentKey = reviewContentKey(record.summary, record.author, record.file);
  const matches = notes.filter(note => mrReviewMatches(record, note, mrUrl));
  return matches.findLast(note => note.external_review?.content_key === contentKey)
    ?? matches.at(-1) ?? (mrUrl ? repeatedReport(notes, mrUrl, contentKey, record.line) : undefined);
}

export function unmatchedMrFeedback(rows: FeedbackRecord[], notes: Annotation[], mrUrl?: string): FeedbackRecord[] {
  const reports = new Map<string, FeedbackRecord>();
  for (const row of rows) {
    if (row.source !== "mr_discussion" || mrFeedbackNote(row, notes, mrUrl)) continue;
    // 同一讨论版本可能在多次提交上留有反馈记录。
    const key = JSON.stringify([row.source_id, row.source_revision]);
    const previous = reports.get(key);
    if (!previous || endedMrFeedback(previous) || !endedMrFeedback(row)) reports.set(key, row);
  }
  return [...reports.values()];
}

/** 来源去重只负责同步，不参与授权、代码版本校验或批注闭环。删除仍留 add 记录。 */
export function importExternalReviews(store: AnnotationStore, input: {
  scope: string; mrUrl?: string; owner: string; items: ExternalReviewItem[];
}): Annotation[] {
  const known = store.list();
  const added: Annotation[] = [];
  let seq = Math.max(0, ...known.map(item => item.seq ?? 0));
  for (const item of input.items) {
    const body = String(item.body ?? "").trim();
    if (!body || !item.id) continue;
    // 同一讨论的时间戳、SHA 和行号漂移不等于新增意见。
    const contentKey = reviewContentKey(body, item.author, item.file);
    const revision = discussionRevision(item);
    const legacyMatch = known.some(note => !note.external_review && note.anchor === `MR 讨论 #${item.id}` && note.note.trim() === body);
    const sameThread = known.findLast(note => note.external_review?.scope === input.scope
      && note.external_review.discussion_id === String(item.id));
    const duplicate = sameThread
      ? sameThread.external_review?.content_key === contentKey || known.some(note =>
        note.external_review?.scope === input.scope && note.external_review.discussion_id === String(item.id)
        && note.external_review.content_key === contentKey && note.external_review.source_revision === revision)
      : legacyMatch || repeatedReport(known, input.scope, contentKey, item.line);
    if (duplicate) continue;
    const record = store.add({
      author: item.author || "MR 检视人", artifact: "__external_mr_review__",
      file: item.file || "MR 检视报告", line: item.line ?? 0,
      anchor: `MR 讨论 #${item.id}`, note: body, kind: "code",
      route: "owner_reply", assignee: input.owner, seq: ++seq,
      external_review: { scope: input.scope, discussion_id: String(item.id), content_key: contentKey, source_revision: revision,
        ...(input.mrUrl ? { mr_url: input.mrUrl } : {}) },
    });
    known.push(record); added.push(record);
  }
  return added;
}

/** 有讨论原文才建立可交办的批注。仅剩反馈记录的旧报告保留原记录，由责任人直接闭环。 */
export function importStoredExternalReviews(store: AnnotationStore, workspace: string, scope: string, owner: string,
    options: { items?: ExternalReviewItem[]; feedback?: FeedbackRecord[] } = {}): void {
  let observed = options.items;
  if (!observed) {
    try {
      const raw = JSON.parse(readFileSync(join(workspace, "reviews", "observed-discussions.json"), "utf8"));
      if (Array.isArray(raw)) observed = raw.filter(item => item && item.id != null && typeof item.body === "string");
    } catch { /* 缺少观察材料不影响工作台意见。 */ }
  }
  if (!observed?.length) return;
  let ended = new Set<string>();
  try {
    const rows = options.feedback ?? new FeedbackStore(join(workspace, "feedback", "index.jsonl")).list();
    ended = new Set(rows.filter(endedMrFeedback).map(row => `${row.source_id}:r${row.source_revision}`));
  } catch { /* 索引错误由任务详情单独展示。 */ }
  importExternalReviews(store, { scope, mrUrl: scope, owner,
    items: observed.filter(item => !ended.has(`${item.id}:r${discussionRevision(item)}`)) });
}

const notifying = new Set<string>();
/** 每五分钟汇总尚未通知的新批注；成功后才记账，普通轮询和重启不重发。 */
export async function notifyExternalReviews(input: {
  store: AnnotationStore; workspace: string; scope: string; owner: string;
  taskId: string; link: string; notifier?: Notifier; now?: number;
}): Promise<void> {
  if (!input.notifier || !input.owner) return;
  const dir = join(input.workspace, "reviews");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `external-notified-${hash([input.scope, input.owner])}.json`);
  if (notifying.has(path)) return;
  notifying.add(path);
  try {
    const state: { checked_at: number; ids: string[] } = existsSync(path)
      ? JSON.parse(readFileSync(path, "utf8")) : { checked_at: 0, ids: [] };
    const now = input.now ?? Date.now();
    if (state.checked_at && now - state.checked_at < 300_000) return;
    const save = () => { writeFileSync(`${path}.tmp`, JSON.stringify(state)); renameSync(`${path}.tmp`, path); };
    state.checked_at = now; save();
    const sent = new Set(state.ids);
    const fresh = distinctReviewNotes(input.store.list()).filter(note => note.external_review?.scope === input.scope
      && !sent.has(note.id) && note.status === "draft" && !note.agent_assigned && !note.owner_reply && !note.resolution);
    if (!fresh.length) return;
    const result = await input.notifier.notifyReviewReady({
      taskId: input.taskId, senderAccount: input.owner, account: input.owner, link: input.link,
      summary: `MR 新增 ${fresh.length} 条待判断意见。可自行闭环、补充要求后批量交办。\n`
        + fresh.slice(0, 5).map(note => `- ${note.note.replace(/\s+/g, " ").slice(0, 100)}`).join("\n"),
      revisionKey: `external:${hash(fresh.map(note => note.id))}`,
    });
    if (result.delivered) { state.ids.push(...fresh.map(note => note.id)); save(); }
  } finally { notifying.delete(path); }
}
