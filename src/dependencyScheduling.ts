import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { AnnotationPermissionError } from "./annotations.ts";
import { NotFoundError, TaskControlError } from "./errors.ts";
import { repositoryIdentity } from "./knowledgeAssetModel.ts";
import type { TaskSummary, RequirementGraph } from "./taskService.ts";

import type { DependencyTaskRef, DependencyAdjustment, EarlyStartInput, EarlyStartPreview } from "./dependencySchedulingTypes.ts";
export type { DependencyAdjustment, EarlyStartInput, EarlyStartPreview } from "./dependencySchedulingTypes.ts";

interface ScheduledTask {
  summary: TaskSummary; cwd?: string; driver?: unknown; container?: unknown;
  prepushActive?: unknown; assistantActive?: unknown; containerReopen?: unknown;
}
export interface DependencyHost<T extends ScheduledTask = ScheduledTask> {
  tasks: Map<string, T>;
  completed(task: T | undefined): boolean;
  persist(task: T, strict?: boolean): void;
  wake(task: T): void;
}

function ref(task: TaskSummary | undefined, id: string): DependencyTaskRef {
  return { id, title: task?.title || id, ticket: task?.ticket || "", repository: task?.repo_url || task?.repositories?.[0] || "" };
}
function ownerOf<T extends ScheduledTask>(host: DependencyHost<T>, task: T): string {
  if (!task.summary.parent_task_id) return task.summary.luban_account ?? "本地用户";
  const parent = host.tasks.get(task.summary.parent_task_id);
  if (!parent) throw new TaskControlError("主任务记录缺失，无法确认谁能调整执行顺序");
  return parent.summary.luban_account ?? "本地用户";
}
function worker(summary: TaskSummary): boolean {
  return !["canceled", "coordinating"].includes(summary.status)
    && !(summary.status === "failed" && !summary.delivery?.mr_url && !summary.delivery?.git_push) && !summary.requirement_analysis_requested
    && summary.requirement_graph?.stage !== "analysis"
    && !summary.requirement_graph?.repositories.some(node => !!node.task_id && node.task_id !== summary.id);
}
function repo(summary: TaskSummary): string {
  return repositoryIdentity(summary.repo_url || summary.repositories?.[0] || "");
}
/** 所有路径都遍历，不能用“只删最后一个前置”漏掉长链、菱形与跨主任务依赖。 */
function ancestors<T extends ScheduledTask>(host: DependencyHost<T>, id: string,
  replacement?: { id: string; dependencies: string[] }): Set<string> {
  const found = new Set<string>();
  const visiting = new Set<string>();
  const walk = (current: string) => {
    if (visiting.has(current)) throw new TaskControlError("任务依赖存在循环，暂不能调整执行顺序");
    if (found.has(current)) return;
    visiting.add(current);
    const dependencies = replacement?.id === current ? replacement.dependencies : host.tasks.get(current)?.summary.blocked_by ?? [];
    for (const dependency of dependencies) walk(dependency);
    visiting.delete(current); found.add(current);
  };
  walk(id); found.delete(id);
  return found;
}
function pristine(task: ScheduledTask): boolean {
  // recover 会给所有任务设置 resume，包括一直在等前置的子任务。
  // 恢复标记只决定续跑方式，不能当成已开工凭据；这里只检查真实现场。
  return !task.cwd && !task.driver && !task.container && !task.containerReopen
    && !task.prepushActive && !task.assistantActive && !task.summary.baseline_build
    && !task.summary.delivery && !existsSync(join(task.summary.workspace, ".mae-flow.json"));
}

export function previewEarlyStart<T extends ScheduledTask>(host: DependencyHost<T>, id: string,
  actor: string, input: EarlyStartInput = {}): EarlyStartPreview {
  const task = host.tasks.get(id);
  if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
  const summary = task.summary, owner = ownerOf(host, task);
  const toRef = (key: string) => ref(host.tasks.get(key)?.summary, key);
  const pending = (key: string) => !host.completed(host.tasks.get(key));
  const direct = [...new Set(summary.blocked_by ?? [])];
  const prerequisites = direct.filter(pending);
  const released = [...new Set(input.release_ids ?? prerequisites)].sort();
  if (released.some(key => !prerequisites.includes(key))) throw new TaskControlError("前置任务已变化，请刷新影响范围后重试");
  const remaining = direct.filter(key => !released.includes(key));
  const replacement = { id, dependencies: remaining };
  const before = ancestors(host, id), after = ancestors(host, id, replacement);
  const noLongerWaiting = [...before].filter(key => !after.has(key) && pending(key)).sort();
  const parallel = [...host.tasks.values()].filter(other => other !== task && worker(other.summary)
    && (before.has(other.summary.id) || (repo(summary) && repo(other.summary) === repo(summary)))
    && !host.completed(other) && !after.has(other.summary.id)
    && !ancestors(host, other.summary.id, replacement).has(id))
    .map(other => toRef(other.summary.id)).sort((a, b) => a.id.localeCompare(b.id));
  const ticket = String(input.ticket ?? summary.ticket ?? "").trim();
  const conflicts = parallel.filter(other => ticket && other.ticket === ticket
    && repo(summary) && repositoryIdentity(other.repository) === repo(summary));
  // 切断中间节点会影响其后继的传递依赖；不能只核对目标自己的 AR。
  const downstream = [...host.tasks.values()].filter(other => other !== task && worker(other.summary) && pending(other.summary.id))
    .map(other => {
      const prior = ancestors(host, other.summary.id);
      if (!prior.has(id)) return undefined;
      const next = ancestors(host, other.summary.id, replacement);
      const lost = [...prior].filter(key => !next.has(key) && pending(key));
      if (!lost.length) return undefined;
      return { task: toRef(other.summary.id), no_longer_waiting: lost.map(toRef),
        conflicts: lost.filter(key => {
          const predecessor = host.tasks.get(key);
          return predecessor && worker(predecessor.summary) && repo(other.summary)
            && repo(predecessor.summary) === repo(other.summary) && predecessor.summary.ticket === other.summary.ticket
            && !ancestors(host, key, replacement).has(other.summary.id);
        }).map(toRef) };
    }).filter((item): item is NonNullable<typeof item> => !!item).sort((a,b) => a.task.id.localeCompare(b.task.id));
  const unavailable = summary.status !== "queued" ? "只支持尚未开工、正在等待前置任务的任务"
    : !pristine(task) ? "该任务已有执行现场，不能通过提前开始修改分支与执行安排"
    : !prerequisites.length ? "当前没有需要解除的前置等待"
    : summary.parent_task_id && ["canceled", "completed"].includes(host.tasks.get(summary.parent_task_id)!.summary.status)
      ? "主任务已结束，不能调整执行安排" : undefined;
  const errors: string[] = [];
  if (!released.length) errors.push("请选择不再等待的前置任务");
  if (!ticket) errors.push("请填写此任务的 AR 单号");
  else if (/\s/.test(ticket)) errors.push("AR 单号不能包含空白字符");
  if (conflicts.length) errors.push(`AR ${ticket} 与可能并行的同仓任务 ${conflicts.map(item => item.id).join("、")} 相同，请更换此任务的单号`);
  for (const item of downstream) if (item.conflicts.length) errors.push(
    `后续任务 ${item.task.id} 也会提前，与 ${item.conflicts.map(conflict => conflict.id).join("、")} 同仓同 AR（${item.task.ticket}）；请先调整 ${item.task.id} 的执行安排与单号`);
  const result = (remaining.filter(pending).length ? `仍需等待 ${remaining.filter(pending).join("、")}`
    : "解除等待后自动入队，有空闲执行名额时开始") + (downstream.length
      ? "；这些后续任务也可能随之提前，其他任务的执行先后保持不变" : "；其余任务保持原顺序");
  const view = { task: toRef(id), owner, can_operate: actor === owner,
    available: !unavailable, ...(unavailable ? { unavailable_reason: unavailable } : {}),
    prerequisites: prerequisites.map(toRef), release_ids: released,
    no_longer_waiting: noLongerWaiting.map(toRef), remaining: remaining.filter(pending).map(toRef),
    parallel, conflicts, downstream, ticket, errors, result };
  // 不绑定无关的 updated_at/模型进度；只绑定用户看到的影响、归属、单号和有效依赖。
  const revision = createHash("sha256").update(JSON.stringify({ ...view, can_operate: undefined,
    direct: direct.sort(), after: [...after].sort(), pristine: pristine(task) })).digest("hex");
  return { ...view, revision };
}

/** 同步校验、单任务原子落盘后才唤醒调度；没有第二个状态写入者，也不调用 Agent。 */
export function applyEarlyStart<T extends ScheduledTask>(host: DependencyHost<T>, id: string,
  actor: string, input: EarlyStartInput): TaskSummary {
  const task = host.tasks.get(id);
  if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
  const owner = ownerOf(host, task);
  if (owner !== actor) throw new AnnotationPermissionError(`只有主任务责任人 ${owner} 可以调整执行顺序`);
  const previous = task.summary.dependency_adjustments?.find(change => change.revision === input.revision);
  if (previous && previous.by === actor && previous.ticket === (input.ticket?.trim() ?? previous.ticket)
      && JSON.stringify(previous.released) === JSON.stringify([...new Set(input.release_ids ?? previous.released)].sort())) {
    host.wake(task); return task.summary; // 网络重试只重放回执，不重复移除依赖或生成任务。
  }
  const preview = previewEarlyStart(host, id, actor, input);
  if (!preview.available) throw new TaskControlError(preview.unavailable_reason!);
  if (!input.revision || input.revision !== preview.revision) throw new TaskControlError("执行安排或单号已变化，请重新查看影响后确认");
  if (preview.errors.length) throw new TaskControlError(preview.errors.join("；"));
  const oldSummary = task.summary;
  const remaining = (oldSummary.blocked_by ?? []).filter(key => !preview.release_ids.includes(key));
  const change: DependencyAdjustment = { revision: preview.revision, at: new Date().toISOString(), by: actor,
    released: preview.release_ids, remaining, no_longer_waiting: preview.no_longer_waiting.map(item => item.id),
    parallel: preview.parallel.map(item => item.id), downstream: preview.downstream.map(item => item.task.id), previous_ticket: oldSummary.ticket ?? "", ticket: preview.ticket };
  task.summary = { ...oldSummary, blocked_by: remaining,
    ticket: preview.ticket,
    requirement_graph: oldSummary.requirement_graph ? { ...oldSummary.requirement_graph, repositories: oldSummary.requirement_graph.repositories.map(node => ({ ...node, ticket: preview.ticket })) } : undefined,
    detail: preview.remaining.length ? `等待前置任务 ${preview.remaining.map(item => item.id).join("、")} 完成`
      : "责任人已解除前置等待，正在排队启动", dependency_adjustments: [...(oldSummary.dependency_adjustments ?? []), change] };
  try { host.persist(task); } catch (error) { task.summary = oldSummary; throw error; }
  host.wake(task);
  return task.summary;
}

/** 业务设计仍沿用 Story；这段只覆盖已经被责任人改变的调度与单号。 */
export function dependencyScheduleContext(summary: TaskSummary): string {
  if (!summary.dependency_adjustments?.length) return "";
  const last = summary.dependency_adjustments.at(-1)!;
  const released = [...new Set(summary.dependency_adjustments.flatMap(change => change.no_longer_waiting))];
  return ["## 责任人已调整执行安排", `- 操作者：${last.by}；时间：${last.at}`,
    `- 当前 AR 单号：${summary.ticket}。分支和提交使用此单号。`,
    `- 不再等待这些任务合入：${released.join("、")}。原任务书或 Story 中相应的等待安排已被本记录取代。`,
    `- 保留的前置任务：${summary.blocked_by?.join("、") || "无"}。`,
    "- 这是责任人的调度决定，不代表上游已完成。按当前基线继续本任务，代码和接口情况据实处理；不要自行恢复已解除的等待。"].join("\n");
}

interface TicketCandidate<T> {
  task: T;
  order: number;
}

interface TicketGroup<T> {
  members: Array<TicketCandidate<T>>;
  eligible?: Array<TicketCandidate<T>>;
  active?: Array<TicketCandidate<T>>;
  earlierQueued?: TicketCandidate<T>;
}

/** 同一个队列视图共用分组和队列位置。只有同仓同号候选才检查传递依赖。 */
export function createTicketConflictLookup<T extends ScheduledTask>(host: DependencyHost<T>, queue: string[]) {
  const groups = new Map<string, TicketGroup<T>>();
  const byTask = new Map<T, { group: TicketGroup<T>; candidate: TicketCandidate<T> }>();
  for (const task of host.tasks.values()) {
    if (!task.summary.ticket || !worker(task.summary)) continue;
    const repository = repo(task.summary);
    if (!repository) continue;
    const key = JSON.stringify([task.summary.ticket, repository]);
    let group = groups.get(key);
    if (!group) {
      group = { members: [] };
      groups.set(key, group);
    }
    const candidate = { task, order: byTask.size };
    byTask.set(task, { group, candidate });
    group.members.push(candidate);
  }

  const rank = new Map<string, number>();
  const ready = new Set<T>();
  const earlierQueued = new Map<T, TicketCandidate<T>>();
  for (const id of queue) {
    if (rank.has(id)) continue;
    rank.set(id, rank.size);
    const task = host.tasks.get(id);
    const entry = task && byTask.get(task);
    if (!task || !entry || entry.group.members.length < 2) continue;
    const { group, candidate } = entry;
    if (group.earlierQueued) earlierQueued.set(task, group.earlierQueued);
    if (task.summary.status !== "queued"
        || (task.summary.blocked_by ?? []).some(key => !host.completed(host.tasks.get(key)))) continue;
    ready.add(task);
    // 冲突原因沿用任务表的先后顺序，即使恢复后的队列顺序与它不同。
    if (!group.earlierQueued || candidate.order < group.earlierQueued.order) group.earlierQueued = candidate;
  }

  const upstream = new Map<string, Set<string>>();
  const hasAncestor = (task: T, id: string) => {
    if (!task.summary.blocked_by?.length) return false;
    let found = upstream.get(task.summary.id);
    if (!found) {
      found = ancestors(host, task.summary.id);
      upstream.set(task.summary.id, found);
    }
    return found.has(id);
  };
  return (task: T): T | undefined => {
    const group = byTask.get(task)?.group;
    if (!group || group.members.length < 2) return undefined;
    group.active ??= group.members.filter(({ task }) => task.summary.status !== "queued" && !host.completed(task));
    const active = group.active[0]?.task === task ? group.active[1] : group.active[0];
    const queued = earlierQueued.get(task);
    const first = queued && (!active || queued.order < active.order) ? queued : active;
    if (!first) return undefined;

    const overlaps = (other: T) => !hasAncestor(task, other.summary.id) && !hasAncestor(other, task.summary.id);
    if (overlaps(first.task)) return first.task;

    // 同号任务可能属于同一条依赖链。只在首个候选有依赖关系时继续查组内候选。
    const position = rank.get(task.summary.id) ?? -1;
    if (!group.eligible) {
      const activeTasks = new Set(group.active.map(candidate => candidate.task));
      group.eligible = group.members.filter(({ task: candidate }) => activeTasks.has(candidate) || ready.has(candidate));
    }
    return group.eligible.find(({ task: other }) => other !== task
      && (other.summary.status !== "queued" || rank.get(other.summary.id)! < position)
      && overlaps(other))?.task;
  };
}

/** 同号只容许一个在途执行者；恢复出两个候选时按就绪队列顺序占用。 */
export function concurrentTicketConflict<T extends ScheduledTask>(host: DependencyHost<T>, task: T, queue: string[]): T | undefined {
  return createTicketConflictLookup(host, queue)(task);
}

/** 启动与提前开始共用同一份 blocked_by 事实。 */
export function refreshDependencyQueue<T extends ScheduledTask>(host: DependencyHost<T>, queue: string[]): void {
  if (!queue.length) return;
  const removed = new Set<string>();
  for (const id of queue) {
    const task = host.tasks.get(id);
    if (!task || task.summary.status !== "queued") continue;
    const dependencies = task.summary.blocked_by ?? [];
    const gone = dependencies.filter(key => !host.tasks.has(key) || host.tasks.get(key)!.summary.status === "canceled");
    if (gone.length) {
      removed.add(id); task.summary.status = "failed";
      task.summary.detail = `前置任务 ${gone.join("、")} 已取消或不存在,本任务不会启动`;
      host.persist(task, false); continue;
    }
  }
  if (removed.size) {
    let next = 0;
    for (const id of queue) {
      if (!removed.delete(id)) queue[next++] = id;
    }
    queue.length = next;
  }
  const conflictFor = createTicketConflictLookup(host, queue);
  for (const id of queue) {
    const task = host.tasks.get(id);
    if (!task || task.summary.status !== "queued") continue;
    const dependencies = task.summary.blocked_by ?? [];
    const stuck = dependencies.filter(key => host.tasks.get(key)?.summary.status === "failed");
    const waiting = dependencies.filter(key => !host.completed(host.tasks.get(key)));
    const conflict = conflictFor(task);
    const detail = conflict ? `AR ${task.summary.ticket} 正由同仓任务 ${conflict.summary.id} 使用，等待该任务完成或调整单号`
      : stuck.length ? `前置任务 ${stuck.join("、")} 失败,重试它后本任务自动启动;不打算修就取消本任务`
      : waiting.length ? `等待前置任务 ${waiting.join("、")} 完成` : undefined;
    if (detail && task.summary.detail !== detail) { task.summary.detail = detail; host.persist(task, false); }
  }
}

/** 分工图显示运行中的真实等待关系；原始 Story 继续保留业务设计。 */
export function scheduledGraphDependencies<T extends ScheduledTask>(host: DependencyHost<T>, graph: RequirementGraph) {
  const byTask = new Map(graph.repositories.filter(node => node.task_id).map(node => [node.task_id!, node.id]));
  type Edge = RequirementGraph["dependencies"][number];
  const edgesBySource = new Map<string, { edges: Edge[]; byTarget: Map<string, Edge> }>();
  for (const edge of graph.dependencies) {
    let group = edgesBySource.get(edge.from);
    if (!group) {
      group = { edges: [], byTarget: new Map() };
      edgesBySource.set(edge.from, group);
    }
    group.edges.push(edge);
    if (!group.byTarget.has(edge.to)) group.byTarget.set(edge.to, edge);
  }
  return graph.repositories.flatMap(node => {
    const child = node.task_id ? host.tasks.get(node.task_id) : undefined;
    const group = edgesBySource.get(node.id);
    if (!child) return group?.edges ?? [];
    return (child.summary.blocked_by ?? []).flatMap(id => {
      const to = byTask.get(id);
      return to ? [group?.byTarget.get(to)
        ?? { from: node.id, to, reason: "按当前执行顺序等待前置任务完成" }] : [];
    });
  });
}

/** 只给当前可以占用执行名额的任务编号。 */
export function runnableQueuePositions<T extends ScheduledTask>(host: DependencyHost<T>, queue: string[]): Map<string, number> {
  const positions = new Map<string, number>();
  if (!queue.length) return positions;
  const conflictFor = createTicketConflictLookup(host, queue);
  let index = 0;
  for (const id of queue) {
    const task = host.tasks.get(id);
    if (task?.summary.status !== "queued"
        || (task.summary.blocked_by ?? []).some(key => !host.completed(host.tasks.get(key))) || conflictFor(task)) continue;
    if (!positions.has(id)) positions.set(id, index);
    index++;
  }
  return positions;
}

export function runnableQueueIndex<T extends ScheduledTask>(host: DependencyHost<T>, queue: string[], id: string): number {
  return runnableQueuePositions(host, queue).get(id) ?? -1;
}
