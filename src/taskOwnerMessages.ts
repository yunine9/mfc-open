import type { TaskState } from "./taskRuntimeState.ts";
import type { TaskSummary } from "./taskSummary.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readCheckoutGit } from "./taskRepositories.ts";

export interface PendingOwnerMessage {
  id: string;
  text: string;
  feedback?: true;
  decision?: true;
  /** 已打开的旧反馈沿用原标识，恢复时不另开一批。 */
  feedbackSource?: string;
}

export const ownerFeedbackSource = (message: PendingOwnerMessage) => message.feedbackSource ?? `owner-input:${message.id}`;

export function rememberOwnerMessage(task: TaskState, message: PendingOwnerMessage): void {
  if (task.pendingOwnerMessages?.some(entry => entry.id === message.id)) return;
  (task.pendingOwnerMessages ??= []).push(message);
}

export function savePendingMainSteers(task: TaskState) {
  const owner = task.pendingOwnerMessages ?? [];
  const other = task.pendingMainSteers?.filter(text => !owner.some(entry => entry.text === text)) ?? [];
  return owner.length || other.length ? [...owner, ...other] : undefined;
}

export function restorePendingMainSteers(value: unknown): Pick<TaskState, "pendingMainSteers" | "pendingOwnerMessages"> {
  if (!Array.isArray(value)) return {};
  const owner = new Map<string, PendingOwnerMessage>();
  const other: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item) other.push(item);
    else if (item && typeof item.id === "string" && typeof item.text === "string") owner.set(item.id, item);
  }
  return { pendingMainSteers: other, pendingOwnerMessages: [...owner.values()] };
}

export function ownerMessagesForRecovery(task: TaskState, answered = task.pendingResume?.waiting_id): string[] {
  return (task.pendingOwnerMessages ?? [])
    .filter(message => message.id !== answered)
    .map(message => message.text);
}

/** 责任人消息可能在另一批反馈即将交付时到达。新提交仍需走原代码检视。 */
export function markOwnerFeedbackForUnreviewedHead(task: TaskState): boolean {
  const messages = task.pendingOwnerMessages, published = task.summary.delivery?.git_push?.sha;
  if (!task.cwd || !published || !messages?.length || messages.some(message => message.feedback)) return false;
  const head = readCheckoutGit(task.cwd, ["rev-parse", "--verify", "HEAD"]);
  if (head === published) return false;
  const state = JSON.parse(readFileSync(join(task.cwd, ".mae-flow.json"), "utf8"));
  if (state.step_heads?.push === head) return false;
  messages[messages.length - 1].feedback = true;
  return true;
}

export function finishOwnerMessages(task: TaskState, messages: readonly PendingOwnerMessage[]): void {
  if (!messages.length) return;
  const finished = new Set(messages.map(message => message.id));
  task.pendingOwnerMessages = task.pendingOwnerMessages?.filter(message => !finished.has(message.id));
}

/** 更新前已经保存的最新要求，只在读旧任务时转换为原消息。 */
export function removeLegacyOwnerMessage(summary: TaskSummary) {
  const stored = summary as TaskSummary & { requirement_change?: {
    decision_id?: string; decision_seq?: number; applicable_plan_rev?: number;
    consumed?: { version: string; head: string }; review?: { version: string; sha: string; waiting_id: string };
    publication?: { version: string; sha: string };
  } };
  const old = stored.requirement_change;
  delete stored.requirement_change;
  if (!old?.decision_id) return;
  const version = `${old.applicable_plan_rev ?? 0}/${old.decision_seq ?? 0}`;
  if (old.publication?.version === version && old.publication.sha === summary.delivery?.sha) return;
  const obsoleteWaiting = old.review?.version === version && old.consumed?.version === version
    && old.review.sha === old.consumed.head && old.review.sha === summary.delivery?.git_push?.sha
    ? old.review.waiting_id : undefined;
  return { id: old.decision_id, version, obsoleteWaiting };
}
