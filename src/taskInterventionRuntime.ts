import { join } from "node:path";
import { EventLog, deliveredInterventionIds } from "./semanticEvents.ts";
import { randomUUID } from "node:crypto";
import { pickAnnotationSubmission, submitAnnotationSnapshot } from "./annotationSubmission.ts";
import { AnnotationPermissionError, type Annotation, type AnnotationStore } from "./annotations.ts";
import { TaskControlError } from "./errors.ts";
import { consumedICodeInterventions, interruptionReceipt, type ICodeInterventionAttempt } from "./icodeInterventionDelivery.ts";
import { ICodeCloudSession } from "./icodeSessionDriver.ts";
import type { KnowledgeResourceRef } from "./knowledgeTrace.ts";
import { readTsFlowState } from "./requirementFlowEngine.ts";
import { recordTaskConversationInput } from "./taskHostTools.ts";
import type { TaskState } from "./taskRuntimeState.ts";
import type { TaskSummary } from "./taskSummary.ts";
import {
  buildInterventionPrompt, type QueuedInterventionItem, type SteerKnowledgeReference,
  type UnifiedInterventionRequest, type UnifiedInterventionResult,
} from "./unifiedIntervention.ts";

export interface TaskInterventionHost {
  annotations(): AnnotationStore;
  workspaceOwnedByMain(): boolean;
  specialCardWaiting(): boolean;
  canQueue(): boolean;
  formatAnnotations(items: Annotation[]): string;
  resolveKnowledge(references: SteerKnowledgeReference[]): {
    text: string; footprints: KnowledgeResourceRef[]; labels: string[];
  };
  recordKnowledge(footprints: KnowledgeResourceRef[]): void;
  project(): TaskSummary;
  persist(): void;
  queueMainSession(detail: string): void;
  stopPrePush(sender: string): Promise<TaskSummary>;
}

function icodeDriver(task: TaskState): ICodeCloudSession | undefined {
  return task.driver instanceof ICodeCloudSession ? task.driver as unknown as ICodeCloudSession : undefined;
}

function assertMainWriter(task: TaskState, host: TaskInterventionHost): void {
  if (task.assistantActive || !host.workspaceOwnedByMain()) {
    throw new TaskControlError("开发助手仍掌握工作区，请先交回主任务");
  }
}

export async function runTaskIntervention(
  task: TaskState,
  input: UnifiedInterventionRequest,
  actor: string | undefined,
  host: TaskInterventionHost,
  snapshot?: Annotation[],
): Promise<UnifiedInterventionResult & { task: TaskSummary }> {
  assertMainWriter(task, host);
  if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
  if (task.summary.status === "canceled") throw new TaskControlError("任务已停止，不能再发送指令");
  if (task.summary.delivery?.takeover_remote_end === "merged"
    || /^(?:已合入|merged)/.test(task.summary.delivery?.mr_state ?? "")
    || task.summary.status === "completed") {
    throw new TaskControlError("任务已合入完成，如需继续改动请发起继续修改");
  }
  if (host.specialCardWaiting()) throw new TaskControlError("当前正等待专门的确认，请先在决定卡中处理");
  if (task.summary.status === "pausing") throw new TaskControlError("任务正在暂停，请稍后发送");

  const sender = actor ?? "本地用户";
  const owner = task.summary.luban_account ?? "本地用户";
  const requested = [...new Set((input.annotation_ids ?? []).map(String).filter(Boolean))];
  if (!snapshot && requested.length) {
    if (sender !== owner) throw new AnnotationPermissionError(`只有当前任务责任人 ${owner} 可以将检视意见交办给 Agent`);
    const store = host.annotations();
    const picked = pickAnnotationSubmission(store.list(), requested, sender, true);
    assertAnnotationsNotQueued(task, picked);
    return submitAnnotationSnapshot(store, picked, sender, "",
      current => runTaskIntervention(task, input, sender, host, current));
  }

  if (sender !== owner && !["running", "queued"].includes(task.summary.status)) {
    throw new TaskControlError(`只有任务责任人 ${owner} 可以向当前状态的任务发送指令`);
  }
  const picked = snapshot ?? [];

  const knowledge = input.references?.length ? host.resolveKnowledge(input.references) : undefined;
  const body = [input.text?.trim(), knowledge && `[引用知识] 请结合以下已固定版本的材料：\n\n${knowledge.text}`]
    .filter(Boolean).join("\n\n");
  if (!body && !picked.length) throw new TaskControlError("请输入消息或勾选至少一条检视意见");

  if (task.prepushActive) {
    const epoch = ++task.controlEpoch;
    await host.stopPrePush(sender);
    assertMainWriter(task, host);
    if (task.controlEpoch !== epoch || host.specialCardWaiting()) throw new TaskControlError("任务状态已变化，请刷新后重新发送");
  }
  const store = host.annotations();
  const currentItems = store.list();
  if (picked.some(item => !currentItems.some(current =>
    current.id === item.id && (current.rework ?? 0) === (item.rework ?? 0) && current.note === item.note
    && !current.resolution && ["draft", "sent"].includes(current.status)))) {
    throw new TaskControlError("部分检视意见已更新，请刷新后重新发送");
  }

  const text = buildInterventionPrompt({
    text: body, annotations: picked, formattedAnnotations: host.formatAnnotations(picked),
    stage: readTsFlowState(task.cwd)?.current,
  });
  const id = `q-${randomUUID()}`;
  const role = sender === owner ? "责任人" : "协作者";
  const item: QueuedInterventionItem = {
    id, actor: sender,
    text: `[${role} ${sender}]${picked.length ? "" : ` [消息编号 ${id}]`} ${text}`,
    owner_text: picked.length ? undefined : body,
    display: (input.text?.trim() || (picked.length ? `已提交 ${picked.length} 条检视意见` : "（已引用知识）")).slice(0, 160),
    annotation_ids: picked.map(note => note.id),
    annotation_versions: picked.map(note => ({ id: note.id, revision: note.rework ?? 0, note: note.note })),
    references: knowledge?.labels,
    created_at: new Date().toISOString(),
  };
  const previous = task.queuedInterventions;
  task.queuedInterventions = [...listInterventionQueue(task), item];
  try { host.persist(); }
  catch (error) { task.queuedInterventions = previous; throw error; }
  if (knowledge) host.recordKnowledge(knowledge.footprints);

  let delivered: UnifiedInterventionResult["delivered"] = "queued";
  const driver = icodeDriver(task);
  if (task.summary.status === "running" && task.driver) {
    if (input.mode !== "queue" && await driver?.sendQueuedIntervention(item.id)) delivered = "immediate";
  } else if (!["queued", "waiting_for_human"].includes(task.summary.status) && host.canQueue()) {
    host.queueMainSession("已收到新消息，正在接续主会话");
    delivered = "woke_session";
  }
  return {
    delivered, sent_annotation_ids: item.annotation_ids, queued_count: listInterventionQueue(task).length,
    message: delivered === "immediate" ? "已送达主会话" : "已接收消息，等待主会话接收",
    task: host.project(),
  };
}

export function assertAnnotationsNotQueued(task: TaskState, items: Annotation[]): void {
  const queued = new Set(listInterventionQueue(task).flatMap(entry =>
    entry.annotation_versions.map(version => `${version.id}:r${version.revision}`)));
  if (items.some(item => queued.has(`${item.id}:r${item.rework ?? 0}`))) {
    throw new TaskControlError("所选意见已排队，请等待会话接收");
  }
}

export function listInterventionQueue(task: TaskState): QueuedInterventionItem[] {
  return task.queuedInterventions ?? [];
}

export function hasSendableIntervention(task: TaskState): boolean {
  return listInterventionQueue(task).some(item => !item.icode_attempt);
}

export function pendingInterruptRowsFromQueue(task: TaskState, delivered = new Set<string>()): Array<{
  text: string; at: string; delivered: false; deferred: "mission"; references?: string[]; said: [];
}> {
  return listInterventionQueue(task)
    .filter(item => !item.annotation_ids.length && !delivered.has(item.id))
    .map(item => ({
      text: item.icode_attempt ? `${item.display}（等待确认送达）` : item.display,
      at: item.created_at,
      delivered: false as const,
      deferred: "mission" as const,
      ...(item.references?.length ? { references: item.references } : {}),
      said: [] as [],
    }));
}

function queuedSelection(task: TaskState, queueId: string, actor: string | undefined) {
  const target = listInterventionQueue(task).find(item => item.id === queueId);
  const sender = actor ?? "本地用户";
  if (target && sender !== (task.summary.luban_account ?? "本地用户") && sender !== target.actor) {
    throw new TaskControlError("只能调整自己排队的指令");
  }
  if (target && task.driver?.isSendingIntervention(queueId)) {
    throw new TaskControlError("消息正交给主会话，无法撤回或调整");
  }
  return target;
}

function queuedAnnotationSnapshot(store: AnnotationStore, item: QueuedInterventionItem): Annotation[] {
  const versions = new Map(item.annotation_versions.map(version => [version.id, version]));
  return store.list().filter(note => {
    const version = versions.get(note.id);
    return version && version.revision === (note.rework ?? 0) && version.note === note.note;
  });
}

export function consumeQueuedInterventions(task: TaskState, ids: string[], store: AnnotationStore, persist: () => void): void {
  const consumed = new Set(ids);
  for (const item of listInterventionQueue(task)) {
    if (!consumed.has(item.id)) continue;
    if (item.owner_text) recordTaskConversationInput(task.summary, item.owner_text, item.actor, item.id);
    store.markSentFor(queuedAnnotationSnapshot(store, item), "interrupt", item.actor);
  }
  const previous = task.queuedInterventions;
  task.queuedInterventions = listInterventionQueue(task).filter(item => !consumed.has(item.id));
  try { persist(); }
  catch (error) { task.queuedInterventions = previous; throw error; }
}

export function cancelQueuedIntervention(
  task: TaskState, queueId: string, actor: string | undefined, store: AnnotationStore, persist: () => void,
): QueuedInterventionItem[] {
  const target = queuedSelection(task, queueId, actor);
  if (target) {
    const previous = listInterventionQueue(task);
    task.queuedInterventions = previous.filter(item => item.id !== queueId);
    try { persist(); }
    catch (error) { task.queuedInterventions = previous; throw error; }
    store.resetUnsentAssignments(queuedAnnotationSnapshot(store, target));
  }
  return listInterventionQueue(task);
}

export async function promoteQueuedIntervention(
  task: TaskState, queueId: string, actor: string | undefined, host: TaskInterventionHost,
): Promise<QueuedInterventionItem[]> {
  assertMainWriter(task, host);
  if (host.specialCardWaiting()) throw new TaskControlError("请先在决定卡中处理当前待办");
  const target = queuedSelection(task, queueId, actor);
  if (target) {
    if (target.icode_attempt) throw new TaskControlError("上次发送尚未确认。核对后可撤回这条待确认消息");
    if (task.summary.status === "running" && await icodeDriver(task)?.sendQueuedIntervention(queueId)) return listInterventionQueue(task);
    if (listInterventionQueue(task).some(item => item.id === queueId)) {
      task.queuedInterventions = [target, ...listInterventionQueue(task).filter(item => item.id !== queueId)];
      host.persist();
    }
  }
  return listInterventionQueue(task);
}

export function saveICodeInterventionAttempts(task: TaskState, attempts: ReadonlyMap<string, ICodeInterventionAttempt | undefined>, persist: () => void): void {
  const items = listInterventionQueue(task).filter(row => attempts.has(row.id));
  if (items.length !== attempts.size) throw new TaskControlError("消息已离开队列，请刷新后重试");
  const previous = items.map(item => item.icode_attempt);
  for (const item of items) item.icode_attempt = attempts.get(item.id);
  try { persist(); }
  catch (error) {
    items.forEach((item, index) => { item.icode_attempt = previous[index]; });
    throw error;
  }
}

export function reconcileQueuedInterventions(task: TaskState, store: () => AnnotationStore, persist: () => void,
  recoverNative = false): QueuedInterventionItem[] {
  const pending = listInterventionQueue(task);
  if (!pending.length) return pending;
  const log = new EventLog(join(task.summary.workspace, "events.jsonl"));
  const delivered = deliveredInterventionIds(log.replay());
  if (recoverNative) for (const item of consumedICodeInterventions(pending, join(task.summary.workspace, "agent"))) {
    if (delivered.has(item.id)) continue;
    log.append({ taskId: task.summary.id, sessionId: "main", eventId: log.lastEventId() + 1,
      ts: new Date().toISOString(), kind: "user_message", payload: interruptionReceipt(item) });
    delivered.add(item.id);
  }
  const ids = pending.filter(item => delivered.has(item.id)).map(item => item.id);
  if (ids.length) consumeQueuedInterventions(task, ids, store(), persist);
  return listInterventionQueue(task);
}
