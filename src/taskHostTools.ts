import { CONTINUE_CURRENT_WORK } from "./concurrentWorkPrompt.ts";
import { deliveryMrIid } from "./mrImportTypes.ts";
import { MergeWorktreeBlockedError } from "./errors.ts";
import { taskDiagramTool } from "./taskDiagramCheck.ts";
import { taskDocumentPage } from "./taskHostDocuments.ts";
import { collectOwnerInstructions, submittedReviewInputs, readMrDiscussionInputs, latestInstructionsText, projectOwnerInstructions, DECISION_SYNC_GUIDANCE, type OwnerInstruction } from "./ownerDecisionContext.ts";
import type { WaitingRecord } from "./humanGate.ts";
import { historicalPipelineFeedback, projectPushReceipt, validPushReceipt, type PipelineObservation } from "./pipelineHandoff.ts";
import { scopePipelineArtifacts } from "./pipelineArtifactScope.ts";
import { pushWithFreshBranch, RemoteBranchBusyError } from "./pushRace.ts";
import { LEGACY_HOST_PUSH_REPAIR } from "./taskPushConfirmation.ts";
/** Task-scoped host tools. Transport operations are handed off at a turn boundary,
 * so the existing single-writer Git/container contract also covers Agent requests. */
import { defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, lstatSync } from "node:fs";
import { dirname, join } from "node:path";
import { runSafeWorktreeGit } from "./safeGit.ts";
import { assertTaskReadRoot } from "./taskHostDiagnostics.ts";
import type { TaskSummary } from "./taskService.ts";
import type { Annotation } from "./annotations.ts";
import { deliveryChangeSnapshot } from "./artifacts.ts";
import { FeedbackStore } from "./feedbackStore.ts";
import { resolvePullRepository, resolveAuxiliaryRepository, readCheckoutGit, taskRepositoryPath, type AuxiliaryRepository, type PullRepositoryMode } from "./taskRepositories.ts";
import { listBusinessModules, readBusinessKnowledgeAsset } from "./businessModuleLibrary.ts";
import { publicationScope, receiptTargetsRepository, samePublication, type PublicationScope } from "./taskPublicationScope.ts";
import { requestPublishedPipeline, StaleTaskPublicationError } from "./taskPipelinePublication.ts";
import type { PipelineCredential, PipelineRun } from "./pipelineClient.ts";
import { captureOriginalMr } from "./taskFinalMr.ts";
import { createMergeRequest } from "./mrClient.ts";
import { mrParticipantsMessage, type MrParticipants, type MrParticipantsResult } from "./mrParticipants.ts";
import { controlKernelFeedback, attestKernelHost, type KernelDeliveryHost } from "./kernelDelivery.ts";
import { FEEDBACK_RESULT_STATUSES, writeTaskFeedbackResult, type ActiveFeedbackReceipt } from "./taskFeedbackReceipt.ts";

const HOST_ACTIONS = ["set_target", "defer_feedback", "push", "create_mr", "retry_verification", "sync_branch", "pull_repo", "trigger_pipeline", "stop_verification", "restart_session"] as const;
export type HostAction = typeof HOST_ACTIONS[number] | "restore_delivery_paths"; // 仅兼容旧的已排队操作
export interface HostRequest {
  action: HostAction;
  reason: string;
  request_id?: string;
  target?: string;
  feedback_id?: string;
  paths?: string[];
  repo?: string;
  mode?: PullRepositoryMode;
}
export interface HostOperation {
  id: string;
  input: HostRequest;
  state: "queued" | "running" | "succeeded" | "failed";
  at: string;
  sha?: string;
  branch?: string;
  target_branch?: string;
  repo_url?: string;
  result?: string;
  push_confirmed?: boolean;
  /** 待确认卡的展示快照；确认后文件增减不撤销推送决定。 */
  push_paths?: string[];
  push_waiting_id?: string;
  /** 旧版本在检视回复已登记并交给宿主后写入，仅供重启恢复读取。 */
  review_handoff?: boolean;
  push_receipt?: NonNullable<NonNullable<TaskSummary["delivery"]>["git_push"]>;
  mr_receipt?: { url: string; id?: string | number; participants?: MrParticipantsResult };
  /** 兼容升级前已发起的操作；新请求由交付记录里的 pipeline_trigger 负责恢复。 */
  trigger_started?: boolean;
  pipeline_scope?: PublicationScope;
  pipeline_receipt?: PipelineRun;
}
type Instruction = OwnerInstruction;
export interface TaskMrReplySource {
  id: string;
  revision: number;
  mr_url?: string;
  mr_id?: string | number;
  body_sha256?: string;
  /** 兼容升级前已写入的回复。 */
  mr?: string;
  bodyHash?: string;
}
interface Ledger {
  instructions: Instruction[];
  operations: HostOperation[];
  mr_reply_sources?: TaskMrReplySource[];
}

/** This ledger is outside the Agent's mounted task directory. It records host
 * execution, not a second workflow or a shadow copy of Kernel feedback status. */
export class TaskHostLedger {
  readonly path: string;
  constructor(summary: Pick<TaskSummary, "workspace" | "id">) {
    const key = createHash("sha256").update(`${summary.workspace}\0${summary.id}`).digest("hex");
    this.path = join(dirname(summary.workspace), ".host-operations", `${key}.json`);
  }
  read(): Ledger {
    if (!existsSync(this.path)) return { instructions: [], operations: [] };
    if (!lstatSync(this.path).isFile() || lstatSync(this.path).isSymbolicLink()) throw new Error("宿主操作记录不是普通文件");
    const data: Ledger = JSON.parse(readFileSync(this.path, "utf8"));
    if (!Array.isArray(data.instructions) || !Array.isArray(data.operations)) throw new Error("宿主操作记录损坏");
    return { ...data, instructions: data.instructions.map(({ id, actor, text, at, source }) => ({ id, actor, text, at, source })) };
  }
  write(data: Ledger): void {
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    if (lstatSync(dirname(this.path)).isSymbolicLink()) throw new Error("宿主操作记录目录不能是软链接");
    const temporary = `${this.path}.${randomUUID()}.tmp`;
    writeFileSync(temporary, JSON.stringify(data), { mode: 0o600, flag: "wx" });
    renameSync(temporary, this.path);
  }
  pending(): HostOperation | undefined {
    return this.read().operations.find(op => op.state === "queued" || op.state === "running");
  }
  update(operation: HostOperation): void {
    const data = this.read();
    const index = data.operations.findIndex(op => op.id === operation.id);
    if (index < 0) data.operations.push(operation); else data.operations[index] = operation;
    this.write(data);
  }
}

export function recordTaskConversationInput(summary: TaskSummary, text: string, actor?: string, id: string = randomUUID()): Instruction {
  const owner = summary.luban_account ?? "本地用户";
  const isOwner = (actor ?? "本地用户") === owner;
  const ledger = new TaskHostLedger(summary), data = ledger.read();
  const existing = data.instructions.find(item => item.id === id);
  if (existing) return existing;
  const input = { id, actor: actor ?? "本地用户", text, at: new Date().toISOString(),
    source: isOwner ? "message" : "collaboration" };
  data.instructions.push(input);
  ledger.write(data);
  return input;
}

export function recordTaskHostInstruction(summary: TaskSummary, text: string, actor?: string): string | undefined {
  const input = recordTaskConversationInput(summary, text, actor);
  return input.source === "message" ? input.id : undefined; // 协作者原话可读，但不能取得责任人操作授权。
}

function supersededPush(summary: TaskSummary, operation?: HostOperation): boolean {
  const delivery = summary.delivery;
  const sha = operation?.push_receipt?.sha;
  return operation?.input.action === "push" && !operation.repo_url && !!sha
    && delivery?.last_push_base_sha === sha && delivery.sha !== sha && delivery.git_push?.sha !== sha;
}

/** 恢复“远端收据已落盘、任务投影未落盘”的窗口；完成后的旧操作不能覆盖更新的正常推送。 */
export function recoverHostPushProjection(summary: TaskSummary): boolean {
  if (["completed", "canceled"].includes(summary.status)) return false;
  const ledger = new TaskHostLedger(summary);
  const pending = ledger.pending();
  const interrupted = pending?.input.action === "push" && !pending.repo_url ? pending.push_receipt : undefined;
  const receipt = [supersededPush(summary, pending) ? undefined : interrupted, summary.delivery?.git_push]
    .filter(validPushReceipt).find(row => receiptTargetsRepository(row.url, summary.repo_url)
      && (!summary.delivery?.source_branch || row.ref === `refs/heads/${summary.delivery.source_branch}`));
  if (!receipt) return false;
  scopePipelineArtifacts(join(summary.workspace, "pipeline"), receipt.sha);
  const current = summary.delivery?.git_push;
  if (summary.delivery?.sha === receipt.sha && current?.sha === receipt.sha && current.ref === receipt.ref
      && current.remote === receipt.remote && current.url === receipt.url) {
    if (pending?.review_handoff && receipt === interrupted && summary.delivery.mr_url
        && ["verifying", "await_merge"].includes(summary.status)) {
      ledger.update({ ...pending, state: "succeeded" });
    }
    return false;
  }
  projectPushReceipt(summary, receipt);
  return true;
}

export interface TaskHostRuntime {
  summary: TaskSummary;
  analysisOnly?: boolean;
  tsFlow?: boolean;
  cwd?: string;
  dataDir: string;
  kernel?: KernelDeliveryHost;
  platformUrl?: string;
  credential?: PipelineCredential;
  mrParticipants?(repo?: string): MrParticipants | undefined;
  assertActive(): void;
  annotations(): Annotation[];
  reviewWork?: {
    takeReview(id: string, revision: number): Promise<void>;
    takeMessage(id: string): Promise<void>;
    resume(): Promise<void> | void;
  };
  decisions?(): WaitingRecord[];
  related(): unknown;
  gates(): Promise<unknown>;
  pipelineArtifacts?(signal?: AbortSignal): Promise<unknown>;
  recordPublishedPush?: (receipt: NonNullable<NonNullable<TaskSummary["delivery"]>["git_push"]>) => void;
  reviews?(): Promise<unknown>;
  reply(id: string, revision: number | undefined, outcome: "fixed" | "not_fixed" | "needs_clarification", summary: string, evidence: string[]): void | Promise<void>;
  release(action?: HostAction): Promise<void>;
  persist(): void;
  resume(message: string, target?: string, operation?: HostOperation): void;
  fail?(message: string): void;
  stopVerification?(): Promise<void>;
  diagnostics?(): Promise<string>;
  diagramDocument?(artifact: string): Promise<string | undefined>;
  document?(taskId: string, artifact: string): Promise<string | undefined>;
  activeFeedback?(): ActiveFeedbackReceipt | undefined;
  allowPush(): Promise<boolean>;
  preparePush?(operation: HostOperation): Promise<void>;
  /** 缺少已确认 AR 描述时举起现有填写卡，返回 undefined 暂停本操作。 */
  mrTitle?(operation: HostOperation): string | undefined;
  deliverMainMr?(): Promise<void>;
  createMainMr?(input: Parameters<typeof createMergeRequest>[0]): ReturnType<typeof createMergeRequest>;
  push(branch: string, sha: string, auxiliary?: AuxiliaryRepository): Promise<NonNullable<NonNullable<TaskSummary["delivery"]>["git_push"]>>;
  verify(): Promise<unknown>;
  watch(createdMr?: boolean): void;
  /** 已到交付等待点且尚无 MR 时，true 表示宿主接续创建 MR，不再唤醒 Agent。 */
  watchPush?(): boolean | void;
  /** false 表示仅记录提前验证，调用者继续原目标；true/旧接口 void 表示交付接管。 */
  acceptPipeline(sha: string, run?: PipelineObservation, mode?: "observe" | "tool"): Promise<boolean | void>;
  syncFeedback(): void;
  syncBranch?(branch: string, target: string): Promise<string>;
  primaryRepository?: string;
  pullRepository?(url: string, mode: PullRepositoryMode, signal?: AbortSignal): Promise<{ path: string; head: string; branch?: string; target_branch?: string }>;
  collaborate?(text: string): Promise<unknown>;
  deferAnnotation?(id: string, revision: number, actor: string, reason: string): void;
}

function kernelState(host: Pick<TaskHostRuntime, "cwd">): Record<string, any> {
  if (!host.cwd) throw new Error("当前任务没有代码现场");
  const path = join(host.cwd, ".mae-flow.json");
  assertTaskReadRoot(host.cwd, path);
  if (lstatSync(path).isSymbolicLink() || !lstatSync(path).isFile()) throw new Error("内核现场不是普通文件");
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Only the authenticated loop is used to suppress scheduling. Missing or
 * unavailable evidence is not equivalent to "everything was deferred". */
export function taskDeferredFeedback(host: Pick<TaskHostRuntime, "cwd" | "kernel">): Record<string, any> {
  if (!host.cwd || !host.kernel) return {};
  const path = join(host.cwd, ".mae-flow.json");
  if (!existsSync(path)) return {};
  const state = kernelState(host);
  if (!state.delivery_loop?.deferred_feedback) return {};
  if (!attestKernelHost({ host: host.kernel, cwd: host.cwd, state, feedbackLoop: true }).feedbackLoop) {
    throw new Error("目标调整的内核记录尚未通过宿主收据核对");
  }
  return state.delivery_loop.deferred_feedback;
}

function ownerInstruction(host: TaskHostRuntime, id?: string): Instruction {
  if (!id) throw new Error("需要提供 task_context 中的责任人指令编号；已有指令无需重复询问");
  const owner = host.summary.luban_account ?? "本地用户";
  const instruction = id === "requirement"
    ? { id, actor: owner, text: host.summary.requirement, at: host.summary.created_at }
    : taskOwnerInstructions(host).find(row => row.id === id);
  if (!instruction || instruction.actor !== owner || ["cross_repository_update", "mr_discussion", "context_unavailable"].includes(instruction.source ?? "")) throw new Error("未找到对应的责任人原始指令");
  return instruction;
}

function safeMessage(host: TaskHostRuntime, value: unknown, limit = 8000): string {
  let text = value instanceof Error ? value.message : String(value);
  if (host.credential?.password) text = text.split(host.credential.password).join("[凭据已隐藏]");
  return text.replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/g, "$1[凭据已隐藏]@").slice(0, limit);
}

const inlinePulls = new WeakSet<TaskSummary>();

async function pullTaskRepository(host: TaskHostRuntime, id: string, input: HostRequest, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (host.analysisOnly || host.summary.status !== "running") throw new Error("仅需求开发运行期间可以拉取代码仓");
  if (!host.pullRepository || !input.repo?.trim()) throw new Error("请提供仓名或克隆地址，并确认当前部署支持拉仓");
  if (!input.reason.trim()) throw new Error("请说明本次操作的目的");
  const mode = input.mode ?? "reference";
  if (mode !== "reference" && mode !== "auxiliary") throw new Error("未知的拉仓用途");
  const ledger = new TaskHostLedger(host.summary);
  if (ledger.pending() || inlinePulls.has(host.summary)) throw new Error("已有宿主操作正在执行");
  const instruction = input.request_id ? ownerInstruction(host, input.request_id) : undefined;
  const decision = instruction?.source === "decision"
    ? host.decisions?.().find(row => row.waiting_id === instruction.id) : undefined;
  // 卡片的提问和选项来自 Agent，只有责任人实际提交的答复可以授权。
  const originals = decision?.decided_by === (host.summary.luban_account ?? "本地用户")
    ? [decision.decision, ...Object.values(decision.answers ?? {}), decision.notes ?? ""]
    : instruction && (instruction.source === "message" || instruction.id === "requirement") ? [instruction.text] : [];
  const lookup = input.repo.trim();
  const main = host.primaryRepository ?? host.summary.repo_url;
  const url = resolvePullRepository(host.dataDir, [main, ...(host.summary.repositories ?? [])]
    .filter((entry): entry is string => !!entry), lookup, originals.join("\n"));
  if (mode === "auxiliary" && !host.summary.auxiliary_repositories?.some(repo => repo.url === url)) {
    const names = decision ? [url] : [url, lookup];
    if (!originals.some(text => text.split(/\r?\n/).some(line =>
      names.some(name => line.trim() === `确认辅助交付仓 ${name}`)))) {
      throw new Error(`需要责任人明确确认。请引用包含「确认辅助交付仓 ${url}」的责任人消息或实际选择该选项的答复编号。`);
    }
  }
  const previous = ledger.read().operations.find(op => op.id === id);
  if (previous && JSON.stringify(previous.input) !== JSON.stringify(input)) {
    throw new Error("同一次工具调用不能更换操作参数");
  }
  inlinePulls.add(host.summary);
  try {
    const checkout = await host.pullRepository(url, mode, signal);
    signal?.throwIfAborted();
    host.assertActive();
    const result = { status: "ready", repo: url, mode, ...checkout };
    ledger.update({ id, input, state: "succeeded", at: new Date().toISOString(), result: JSON.stringify(result) });
    return result;
  } finally {
    inlinePulls.delete(host.summary);
  }
}

function auxiliaryHead(host: TaskHostRuntime, repo: AuxiliaryRepository): string {
  if (!host.cwd) throw new Error("任务没有代码工作区");
  const cwd = taskRepositoryPath(host.cwd, repo.url, "auxiliary");
  if (readCheckoutGit(cwd, ["symbolic-ref", "--quiet", "HEAD"]) !== `refs/heads/${repo.branch}`) {
    throw new Error(`只能发布辅助仓已绑定的工作分支 ${repo.branch}`);
  }
  return readCheckoutGit(cwd, ["rev-parse", "--verify", "HEAD^{commit}"]);
}

export async function queueTaskHostOperation(host: TaskHostRuntime, id: string, input: HostRequest, signal?: AbortSignal): Promise<HostOperation> {
  host.assertActive();
  if (host.analysisOnly) throw new Error("需求分析期间只读取候选代码仓，方案确认后才能执行交付操作");
  if (input.action !== "restore_delivery_paths" && !HOST_ACTIONS.includes(input.action)) throw new Error("未知的宿主操作");
  const ledger = new TaskHostLedger(host.summary);
  const existing = ledger.read().operations.find(op => op.id === id);
  if (existing) {
    if (JSON.stringify(existing.input) !== JSON.stringify(input)) throw new Error("同一次工具调用不能更换操作参数");
    return existing;
  }
  if (!input.reason.trim()) throw new Error("请说明本次操作的目的");
  if (input.action === "stop_verification" && !host.stopVerification) throw new Error("当前部署未提供验证停止接口");
  if (input.action === "sync_branch" && !host.syncBranch) throw new Error("当前部署未提供分支同步能力");
  if (input.action === "pull_repo") throw new Error("拉仓直接返回结果，无需排队");
  if (input.repo && input.action !== "push" && input.action !== "create_mr") {
    throw new Error("只有拉仓、推送和创建 MR 支持指定代码仓");
  }
  if (["set_target", "defer_feedback"].includes(input.action)) {
    ownerInstruction(host, input.request_id);
    if (!input.target?.trim()) throw new Error("请明确调整后的目标");
    if (!host.kernel || !host.cwd) throw new Error("当前任务尚无可登记目标调整的内核现场");
    if (input.action === "defer_feedback" && !input.feedback_id) throw new Error("请指定一条反馈的完整 ID，不能批量忽略");
  }
  const operation: HostOperation = { id, input, state: "queued", at: new Date().toISOString() };
  if (input.repo) {
    const repo = resolveAuxiliaryRepository(host.summary, input.repo.trim());
    operation.repo_url = repo.url;
    operation.branch = repo.branch;
    operation.target_branch = repo.target_branch;
    operation.sha = auxiliaryHead(host, repo);
  } else if (input.action === "push" || input.action === "create_mr" || input.action === "sync_branch") {
    const state = kernelState(host);
    const branch = String(state.config?.["分支名"] ?? ""), baseline = String(host.summary.delivery?.target_branch ?? host.summary.baseline ?? state.config?.["基线分支"] ?? "");
    const current = String(runSafeWorktreeGit(host.cwd!, ["branch", "--show-current"], { timeoutMs: 10000 }).stdout ?? "").trim();
    const boundBranch = host.summary.delivery?.source_branch
      ?? ledger.read().operations.find(op => op.branch && !op.repo_url)?.branch;
    const baselines = new Set([baseline, host.summary.baseline, host.summary.delivery?.target_branch].filter(Boolean));
    if (!branch || !baseline || baselines.has(branch) || current !== branch
      || (boundBranch && boundBranch !== branch)) throw new Error("只能发布当前任务已绑定的工作分支");
    const snapshot = await deliveryChangeSnapshot(host.cwd!);
    if (!snapshot) throw new Error("无法确定本次提交 SHA");
    operation.sha = snapshot.head;
    operation.branch = branch;
    operation.target_branch = baseline;
  }
  if (input.action === "trigger_pipeline") {
    operation.pipeline_scope = publicationScope(host.summary);
    operation.sha = operation.pipeline_scope.sha;
    if (!operation.sha || !host.platformUrl) throw new Error("尚无已推送提交或未配置流水线平台");
  }
  // Snapshot reading yields. A tool can be canceled without changing the task owner.
  signal?.throwIfAborted();
  host.assertActive();
  if (ledger.pending() || inlinePulls.has(host.summary)) throw new Error("已有宿主操作正在执行或等待执行");
  ledger.update(operation);
  return operation;
}

/** 成功收据只结束旧推送调整指令；其他目标、失败与会话重建仍保留原使命。 */
export function goalAfterHostOperation(mission: string | undefined, target?: string, operation?: HostOperation): string | undefined {
  if (target) return `[责任人调整后的目标]\n${target}\n不再执行已暂缓事项。`;
  if (mission?.startsWith(LEGACY_HOST_PUSH_REPAIR) && operation?.input.action === "push"
      && !operation.repo_url && operation.state === "succeeded" && operation.push_receipt) {
    return mission.slice(LEGACY_HOST_PUSH_REPAIR.length).trim() || undefined;
  }
  return mission;
}

export async function finishTaskHostOperation(host: TaskHostRuntime): Promise<boolean> {
  try { return await executeTaskHostOperation(host); }
  catch (error) {
    // The handoff can change controlEpoch. Never return errors to the caller's
    // obsolete epoch, where they would be discarded and leave an orphan task.
    try { host.assertActive(); host.fail?.(`宿主操作未完成：${safeMessage(host, error)}`); } catch { /* Cancellation wins. */ }
    return true;
  }
}

async function executeTaskHostOperation(host: TaskHostRuntime): Promise<boolean> {
  const ledger = new TaskHostLedger(host.summary), operation = ledger.pending();
  if (host.analysisOnly) {
    if (operation) ledger.update({ ...operation, state: "failed", result: "需求分析期间不执行交付操作" });
    return false;
  }
  if (operation && supersededPush(host.summary, operation)) {
    ledger.update({ ...operation, state: "succeeded", result: "该推送已完成，收据已作为历史记录保留。" });
    return false;
  }
  if (!operation || liveTriggers.get(host.summary)?.id === operation.id) return false;
  host.assertActive();
  try {
    if (operation.input.action === "stop_verification") await host.stopVerification?.();
    await host.release(operation.input.action);
    host.assertActive();
  } catch (error) {
    operation.result = safeMessage(host, error);
    ledger.update(operation);
    try { host.assertActive(); host.fail?.(`宿主交接未完成：${operation.result}`); } catch { /* New owner owns recovery. */ }
    return true;
  }
  operation.state = "running";
  ledger.update(operation);
  let target: string | undefined;
  try {
    const input = operation.input;
    if (input.action === "set_target" || input.action === "defer_feedback") {
      const instruction = ownerInstruction(host, input.request_id);
      const feedback = input.feedback_id ? new FeedbackStore(join(host.summary.workspace, "feedback", "index.jsonl")).list().find(row => row.id === input.feedback_id) : undefined;
      if (feedback?.source === "workspace") {
        const annotation = host.annotations().find(row => row.id === feedback.source_id);
        if (!annotation || (annotation.rework ?? 0) !== feedback.source_revision) throw new Error("意见已换版本，请读取当前反馈后再决定");
      }
      controlKernelFeedback({ host: host.kernel!, cwd: host.cwd!, workspace: host.summary.workspace,
        taskId: host.summary.id, operationId: operation.id, target: input.target!,
        actor: instruction.actor, requestId: instruction.id,
        reason: `${input.reason.slice(0, 1000)}\n责任人原话摘要（完整消息见指令 ${instruction.id}）：${instruction.text.slice(0, 2800)}`,
        ...(input.action === "defer_feedback" ? { feedbackId: input.feedback_id } : {}) });
      if (input.action === "set_target") target = input.target;
      host.syncFeedback();
      if (feedback?.source === "workspace") host.deferAnnotation?.(feedback.source_id, feedback.source_revision, instruction.actor, input.reason);
      operation.result = `当前目标：${input.target}。${input.feedback_id ? `已暂缓 ${input.feedback_id} 的自动修复；原失败和意见仍保留。` : "未取消其他反馈。"}`;
    } else if (input.action === "restore_delivery_paths") {
      operation.result = "文件勾选机制已取消，无需恢复清单，可直接继续修复和提交。";
    } else if (operation.repo_url && (input.action === "push" || input.action === "create_mr")) {
      const repo = resolveAuxiliaryRepository(host.summary, operation.repo_url);
      if (repo.branch !== operation.branch || repo.target_branch !== operation.target_branch) {
        throw new Error("辅助交付仓的分支绑定已变化，请重新发起操作");
      }
      if (input.action === "push") {
        if (!operation.push_receipt) {
          if (auxiliaryHead(host, repo) !== operation.sha) throw new Error("辅助仓 HEAD 已变化，请重新发起推送");
          host.assertActive();
          operation.push_receipt = await host.push(repo.branch, operation.sha!, repo);
          ledger.update(operation);
        }
        operation.result = `辅助仓 ${repo.url} 已推送 ${operation.push_receipt.sha} 到 ${operation.push_receipt.ref}。`;
      } else {
        const lastMr = ledger.read().operations.findLast(op => op.repo_url === repo.url && op.mr_receipt);
        if (lastMr?.mr_receipt) {
          operation.result = `辅助仓 ${repo.url} 已有 MR：${lastMr.mr_receipt.url}。`;
        } else {
          if (!host.platformUrl) throw new Error("未配置 MR 平台");
          const pushed = ledger.read().operations.findLast(op => op.repo_url === repo.url && op.push_receipt);
          if (pushed?.push_receipt?.sha !== operation.sha) throw new Error("请先推送该辅助仓的当前提交");
          const title = host.mrTitle?.(operation);
          if (!title) {
            if (!host.mrTitle) throw new Error("缺少 AR 描述确认入口");
            return true;
          }
          host.assertActive();
          const receipt = await createMergeRequest({ platformUrl: host.platformUrl, repo: repo.url,
            sourceBranch: repo.branch, targetBranch: repo.target_branch, title,
            dtsNo: host.summary.ticket, credential: host.credential, participants: host.mrParticipants?.(repo.url) });
          operation.mr_receipt = { url: receipt.url, id: receipt.id, participants: receipt.participants };
          ledger.update(operation);
          operation.result = `辅助仓 ${repo.url} 已创建 MR：${receipt.url}。`;
        }
      }
    } else if (input.action === "push") {
      const allowed = async () => {
        if (await host.allowPush()) return true;
        operation.state = "failed";
        operation.result = host.summary.delivery?.waiting_on ?? host.summary.delivery?.stalled
          ?? host.summary.detail ?? "远端交付状态尚未确认，未推送";
        ledger.update(operation);
        // MR 关闭、人工等待或网络恢复已有明确去处，不能再唤醒 Agent 猜原因。
        return false;
      };
      const prepare = async () => {
        if (!await allowed()) return false;
        if (host.preparePush) { await host.preparePush(operation); host.assertActive(); ledger.update(operation); }
        return true;
      };
      if (!operation.push_receipt && !await prepare()) return true;
      const receipt = operation.push_receipt ?? await pushWithFreshBranch(async () => {
        if (!await allowed()) return undefined;
        host.assertActive(); return host.push(operation.branch!, operation.sha!);
      }, prepare);
      if (!receipt) return true;
      // Save the remote fact before updating the task projection. A retry of a
      // partially persisted result must not repeat a transport operation.
      operation.push_receipt = receipt;
      operation.sha = receipt.sha;
      try { host.assertActive(); }
      catch {
        operation.state = "succeeded";
        operation.result = `提交 ${receipt.sha} 已推送到 ${receipt.ref}；执行权已交接，收据保留在操作记录中。`;
        ledger.update(operation);
        return true;
      }
      ledger.update(operation);
      projectPushReceipt(host.summary, receipt);
      host.persist();
      scopePipelineArtifacts(join(host.summary.workspace, "pipeline"), receipt.sha);
      host.recordPublishedPush?.(receipt);
      operation.result = `提交 ${receipt.sha} 已发布到远端 ${receipt.ref}。当前验证目标已同步到本次提交；旧失败保留在历史，不能用于判定新提交，推送本身不表示验证通过或反馈闭环；未提交改动不包含在内。`;
      host.assertActive();
      if (host.watchPush?.()) {
        operation.state = "succeeded"; ledger.update(operation);
        return true;
      }
    } else if (input.action === "create_mr") {
      if (host.deliverMainMr) {
        await host.deliverMainMr();
        if (host.summary.delivery?.mr_url) {
          operation.state = "succeeded";
          operation.result = `MR 已关联：${host.summary.delivery.mr_url}`;
          ledger.update(operation);
        }
        return true;
      }
      if (!host.platformUrl) throw new Error("未配置 MR 平台");
      const createdMr = !host.summary.delivery?.mr_url && !operation.mr_receipt;
      if (host.summary.delivery?.mr_url) {
        operation.result = `已存在 MR：${host.summary.delivery.mr_url}。${mrParticipantsMessage(host.summary.delivery.mr_participants)}`;
      } else {
        const pushed = host.summary.delivery?.git_push;
        if (pushed?.sha !== operation.sha) throw new Error("当前提交尚未取得真实推送收据，请先推送");
        if (!operation.target_branch) throw new Error("旧操作缺少固定的 MR 目标分支，请重新发起创建 MR");
        if (host.tsFlow && !operation.mr_receipt) {
          const ref = `refs/heads/${operation.branch}`;
          if (!host.cwd || !validPushReceipt(pushed) || pushed.ref !== ref
              || readCheckoutGit(host.cwd, ["symbolic-ref", "--quiet", "HEAD"]) !== ref
              || readCheckoutGit(host.cwd, ["rev-parse", "--verify", "HEAD^{commit}"]) !== pushed.sha) {
            throw new Error("工作分支或当前提交已变化，请核对推送后重新发起创建 MR");
          }
        }
        const title = operation.mr_receipt ? undefined : host.mrTitle?.(operation);
        if (!operation.mr_receipt && !title) {
          if (!host.mrTitle) throw new Error("缺少 AR 描述确认入口，不能以任务标题代替");
          return true;
        }
        const receipt = operation.mr_receipt ?? await (host.createMainMr ?? createMergeRequest)({ platformUrl: host.platformUrl,
          repo: host.summary.repo_url, sourceBranch: operation.branch!, targetBranch: operation.target_branch,
          title: title!, dtsNo: host.summary.ticket, credential: host.credential, participants: host.mrParticipants?.() });
        operation.mr_receipt = { url: receipt.url, id: receipt.id, participants: receipt.participants };
        ledger.update(operation);
        const initial = captureOriginalMr(host.summary, receipt.url, operation.sha!);
        host.assertActive();
        host.summary.delivery = { ...host.summary.delivery, initial_mr: initial, mr_url: receipt.url, mr_id: receipt.id, mr_participants: receipt.participants,
          source_branch: operation.branch, target_branch: operation.target_branch };
        host.persist();
        operation.result = `已创建 MR：${receipt.url}；${mrParticipantsMessage(receipt.participants)}未宣告验证通过或任务完成。`;
      }
      host.watch(createdMr);
    } else if (input.action === "sync_branch") {
      operation.result = await host.syncBranch!(operation.branch!, operation.target_branch!);
    } else if (input.action === "pull_repo") {
      // 兼容升级前已入队的参考仓操作。
      if (!host.pullRepository || !input.repo) throw new Error("缺少已登记的代码仓地址或拉仓能力");
      const checkout = await host.pullRepository(input.repo, "reference");
      operation.result = `参考仓已就绪：${checkout.path}（HEAD ${checkout.head}）`;
    } else if (input.action === "trigger_pipeline") {
      // 升级前的待执行请求及进程中断的工具调用，由原交接入口恢复。
      const handedOff = await runPipelineOperation(host, ledger, operation, "tool");
      if (!handedOff) host.resume(operation.result!, undefined, operation);
      return true;
    } else if (input.action === "stop_verification") {
      operation.result = "验证已停止；未跳过测试、未推送，按当前要求继续。";
    } else if (input.action === "restart_session") {
      operation.result = "旧会话和容器已释放，使用原仓库、当前目标和历史记录重建会话；未重置代码或重新初始化流程。";
    } else {
      operation.result = `验证执行结果：${JSON.stringify(await host.verify())}`;
    }
    operation.state = "succeeded";
  } catch (error) {
    if (error instanceof StaleTaskPublicationError) {
      operation.state = "failed"; operation.result = error.message; ledger.update(operation);
      // 同一轮还在工作时，把版本变化告知原会话。接手或开启新交付后由新负责人继续。
      if (host.summary.status === "running"
          && operation.pipeline_scope?.generation === publicationScope(host.summary).generation) {
        try { host.assertActive(); } catch { return true; }
        host.resume(operation.result, undefined, operation);
      }
      return true;
    }
    if (operation.push_receipt || operation.mr_receipt || operation.trigger_started) {
      operation.result = operation.push_receipt || operation.mr_receipt || operation.pipeline_receipt
        ? `远端操作已有收据，本地状态更新未完成：${safeMessage(host, error)}`
        : `流水线触发或状态核对未完成，重试将先查询本次 SHA，不重开旧修复：${safeMessage(host, error)}`;
      ledger.update(operation);
      try { host.assertActive(); host.fail?.(operation.result); } catch { /* Do not revive a canceled task. */ }
      return true;
    }
    operation.state = "failed";
    operation.result = safeMessage(host, error);
    if (error instanceof MergeWorktreeBlockedError) { ledger.update(operation); return true; }
    if (error instanceof RemoteBranchBusyError) {
      ledger.update(operation); host.fail?.(operation.result); return true;
    }
  }
  ledger.update(operation);
  // 范围整理已明确停下时保留诊断，不再派 Agent 重试同一次推送。
  if (operation.input.action === "push" && operation.state === "failed"
      && host.summary.status === "failed") return true;
  // A canceled/taken-over task retains receipts but must never resume itself.
  if (operation.input.action === "pull_repo" && host.summary.status !== "running") return true;
  try { host.assertActive(); } catch { return true; }
  try { host.resume(`[宿主操作 ${operation.id} ${operation.state}]\n${operation.result}\n按当前目标继续；失败不代表旧问题已通过。`, target, operation); }
  catch (error) { host.fail?.(`宿主操作已记账，但会话续接失败：${safeMessage(host, error)}`); }
  return true;
}

/** 启动请求和重启恢复共用提交身份与远端记录。正常工具调用只观察，Agent 继续持有会话。 */
async function runPipelineOperation(host: TaskHostRuntime, ledger: TaskHostLedger, operation: HostOperation,
  mode: "observe" | "tool", signal?: AbortSignal): Promise<boolean> {
  const scope = operation.pipeline_scope ?? publicationScope(host.summary);
  const sha = operation.sha;
  const assertCurrent = () => {
    host.assertActive();
    signal?.throwIfAborted();
    if (!sha || sha !== scope.sha || !samePublication(scope, publicationScope(host.summary))) throw new StaleTaskPublicationError();
  };
  assertCurrent();
  operation.pipeline_scope = scope;
  operation.state = "running";
  ledger.update(operation);
  const call = { platformUrl: host.platformUrl!, sha: scope.sha, repo: host.summary.repo_url,
    mr: deliveryMrIid(host.summary.delivery), credential: host.credential, signal };
  let run: PipelineRun | undefined;
  let failure: string | undefined;
  try {
    run = await requestPublishedPipeline({ summary: host.summary, call,
      mode: operation.trigger_started || operation.pipeline_receipt ? "observe" : "start",
      recoveredReceipt: operation.pipeline_receipt, assertActive: assertCurrent, persist: host.persist });
  } catch (error) {
    assertCurrent();
    if (error instanceof StaleTaskPublicationError) throw error;
    failure = `流水线请求结果尚未核实：${safeMessage(host, error)}。宿主继续查询该 SHA，不重复触发。`;
  }
  assertCurrent();
  if (!failure) operation.pipeline_receipt = run;
  operation.result = failure ?? (run ? `流水线结果（${sha}）：${safeMessage(host, JSON.stringify(run))}`
    : `已查询提交 ${sha}，尚未发现有效流水线；宿主将继续监听。`);
  ledger.update(operation);
  const handedOff = (await host.acceptPipeline(scope.sha, failure ? "unavailable" : run, mode)) !== false;
  if (!samePublication(scope, publicationScope(host.summary))) throw new StaleTaskPublicationError();
  if (!handedOff || mode === "observe") assertCurrent();
  if (!handedOff) operation.result += " " + pipelineContinuation(host);
  operation.state = failure ? "failed" : "succeeded";
  ledger.update(operation);
  return handedOff;
}

function pipelineToolResult(host: TaskHostRuntime, sha: string, run: PipelineRun | undefined) {
  return { sha, status: run?.status ?? "not_found", run, message: pipelineContinuation(host) };
}

async function observePublishedRun(host: TaskHostRuntime, sha: string, signal?: AbortSignal, receipt?: PipelineRun) {
  const run = await requestPublishedPipeline({ summary: host.summary,
    call: { platformUrl: host.platformUrl!, sha, repo: host.summary.repo_url,
      mr: deliveryMrIid(host.summary.delivery), credential: host.credential, signal },
    mode: "observe", recoveredReceipt: receipt, assertActive: host.assertActive, persist: host.persist });
  signal?.throwIfAborted();
  return run;
}

// The SDK can replay a tool call. Join a live call, or query its publication
// after a restart: the historical receipt may belong to a superseded run.
const liveTriggers = new WeakMap<TaskSummary, { id: string; result: Promise<ReturnType<typeof pipelineToolResult>> }>();

async function requestHostAction(host: TaskHostRuntime, id: string, input: HostRequest, signal?: AbortSignal) {
  if (input.action === "pull_repo") return pullTaskRepository(host, id, input, signal);
  signal?.throwIfAborted();
  const op = await queueTaskHostOperation(host, id, input, signal);
  if (input.action !== "trigger_pipeline") {
    if (op.state === "failed") throw new Error(op.result);
    return op.state === "succeeded" ? op : { ...op, next: "请结束本轮，由宿主执行后带回结果。" };
  }
  const active = liveTriggers.get(host.summary);
  if (active?.id === id) {
    const response = await active.result;
    host.assertActive();
    signal?.throwIfAborted();
    return response;
  }
  if (op.state === "succeeded" || op.state === "failed") {
    const scope = publicationScope(host.summary);
    if (!op.sha || op.sha !== scope.sha || (op.pipeline_scope && !samePublication(op.pipeline_scope, scope))) {
      throw new StaleTaskPublicationError();
    }
    if (op.state === "failed" && !op.trigger_started && !op.pipeline_receipt
        && !(host.summary.delivery?.pipeline_trigger && samePublication(host.summary.delivery.pipeline_trigger, scope))) {
      throw new Error(op.result);
    }
    return pipelineToolResult(host, op.sha, await observePublishedRun(host, op.sha, signal, op.pipeline_receipt));
  }
  const ledger = new TaskHostLedger(host.summary);
  const result = runPipelineOperation(host, ledger, op, "observe", signal).then(() => {
    if (op.state === "failed") throw new Error(op.result);
    return pipelineToolResult(host, op.sha!, op.pipeline_receipt);
  }).catch(error => {
    host.assertActive(); // A replacement executor may already have recorded the actual remote result.
    if (ledger.pending()?.id === op.id) ledger.update({ ...op, state: "failed", result: safeMessage(host, error) });
    throw error;
  });
  liveTriggers.set(host.summary, { id, result });
  try { return await result; }
  finally { if (liveTriggers.get(host.summary)?.result === result) liveTriggers.delete(host.summary); }
}

function feedback(host: TaskHostRuntime) {
  const deferred = taskDeferredFeedback(host);
  return { feedback: new FeedbackStore(join(host.summary.workspace, "feedback", "index.jsonl")).list()
    .map(row => ({ ...row, scheduling: row.status === "closed" ? "closed"
      : ["superseded", "superseded_by_merge"].includes(row.status) ? "historical"
      : deferred[row.id] ? "deferred" : historicalPipelineFeedback(host.summary, row) ? "historical" : "active", defer_reason: deferred[row.id]?.reason })),
  annotations: host.annotations() };
}

export function deferredAnnotationIds(host: Pick<TaskHostRuntime, "cwd" | "kernel" | "summary">): Set<string> {
  const deferred = taskDeferredFeedback(host);
  const rows = new FeedbackStore(join(host.summary.workspace, "feedback", "index.jsonl")).list();
  return new Set(rows.filter(row => deferred[row.id] && row.source === "workspace")
    .map(row => `${row.source_id}:r${row.source_revision}`));
}

export function deferredPipeline(host: Pick<TaskHostRuntime, "cwd" | "kernel" | "summary">, sha: string): boolean {
  const deferred = taskDeferredFeedback(host);
  const rows = new FeedbackStore(join(host.summary.workspace, "feedback", "index.jsonl")).list()
    .filter(row => row.source === "pipeline" && row.source_id.startsWith(`${sha}:`));
  return rows.length > 0 && rows.every(row => Boolean(deferred[row.id]));
}

export function deferredSourceVersions(host: Pick<TaskHostRuntime, "cwd" | "kernel" | "summary">, source: string): Set<string> {
  const deferred = taskDeferredFeedback(host);
  return new Set(new FeedbackStore(join(host.summary.workspace, "feedback", "index.jsonl")).list()
    .filter(row => row.source === source && deferred[row.id])
    .map(row => `${row.source_id}:r${row.source_revision}`));
}

export function taskOwnerInstructions(host: TaskHostRuntime): OwnerInstruction[] {
  const owner = host.summary.luban_account ?? "本地用户";
  return [...collectOwnerInstructions(owner,
    [{ id: "requirement", actor: owner, text: host.summary.requirement, at: host.summary.created_at ?? "" },
      ...new TaskHostLedger(host.summary).read().instructions], host.decisions?.() ?? []),
    ...submittedReviewInputs(host.annotations()), ...readMrDiscussionInputs(host.summary.workspace),
    ...(host.summary.cross_repository_updates ?? []).map(update => ({ id: update.id, actor: update.author,
      at: update.created_at, source: "cross_repository_update",
      text: `需求协作通知，来自 ${update.source_task_id}：${update.text}\n按原文判断对本任务的影响，不自动成为本任务责任人的授权。` }))]
    .sort((a, b) => a.at.localeCompare(b.at));
}

export function refreshOwnerInputProjection(host: TaskHostRuntime): string {
  return projectOwnerInstructions(host.cwd, host.summary.id, taskOwnerInstructions(host));
}

function signedTaskTarget(host: TaskHostRuntime, inputs: OwnerInstruction[]): string | undefined {
  if (!host.cwd || !host.kernel || !existsSync(join(host.cwd, ".mae-flow.json"))) return;
  const state = kernelState(host);
  const target = state.delivery_loop?.target;
  if (!target) return;
  if (!attestKernelHost({ host: host.kernel, cwd: host.cwd, state, feedbackLoop: true }).feedbackLoop) throw new Error("当前目标记录未通过宿主收据核对");
  const source = inputs.findIndex(row => row.id === target.request_id);
  const newer = source < 0 || source < inputs.length - 1;
  return `[${newer ? "先前执行目标，需结合后续答复判断是否仍适用" : "执行目标摘要，不替代需求决定"}] ${target.target}\n来源指令：${target.request_id}。按责任人原话判断；已暂缓的反馈不自动恢复。`;
}

export function taskHostGoal(host: TaskHostRuntime): string {
  const recent = new TaskHostLedger(host.summary).read().operations.slice(-5)
    .map(op => `${op.id} (${op.input.action}) ${op.state}: ${op.result?.slice(0, 600) ?? "尚无执行结果"}`).join("\n");
  const verification = host.summary.delivery?.loop?.kind === "ci" && host.summary.delivery.loop.state === "verifying"
    ? `宿主正在验证提交 ${host.summary.delivery.sha}，请继续其他已交办的工作。` : "";
  const inputs = taskOwnerInstructions(host);
  return [CONTINUE_CURRENT_WORK, latestInstructionsText(inputs), projectOwnerInstructions(host.cwd, host.summary.id, inputs),
    signedTaskTarget(host, inputs), verification, recent && `[最近宿主操作，可用 task_context(view=operations) 查全文]\n${recent}`]
    .filter(Boolean).join("\n");
}

const GUIDANCE = "原始答复可用 task_context(view=instructions, keyword=来源编号) 查询。" + "任务内已有授权贯穿宿主操作，不因工作阶段重复确认。需要核对任务现场时可查 task_context；代码编辑、提交、编译和 UT 继续使用任务容器的文件/Bash 工具。基线预热保留，但最终交付不自动补跑 Build-Fix；过程中可以自主编译和执行 UT，无需等待审批；按改动影响选择验证范围，记录命令、范围、版本和结果。独立 Build-Fix 仅在需要时用 retry_verification 主动请求，预热成功不代表改动验证通过。需要平台能力时直接调用宿主工具。代码到交付点后由平台自动推送；按云端指引登记交付清单，无需请求人工确认推送。文件勾选机制已取消，旧清单不限制当前任务，不需要恢复路径或扩大范围。只有责任人明确替换原目标才用 task_control 的 set_target 登记。新交办与原要求结合处理，自主选择顺序；需要单独展示临时修改的差异时，可用 task_context 的 work 视图标记开始与返回；只有明确放弃或延期的条目才 defer_feedback。拉仓和流水线直接返回当前结果，可继续工作；只有工具返回 queued 才结束本轮，让平台执行；普通操作完成后沿用原会话，只需处理返回结果和受影响的内容，不要重新熟悉整个任务；queued 不等于成功。不要读取令牌或修改平台控制文件。";

const EARLY_PIPELINE_CONTINUATION = "提前验证由宿主在后台监听，继续按 current 完成当前步骤；build 的实现、自检和提交完成后执行 done，流水线通过不是 build done 的前提。到 current 明确的宿主等待点再结束回合等待。";

function pipelineContinuation(host: TaskHostRuntime): string {
  return host.tsFlow ? '编码、自测、提交后调用 advance_stage(target="external_verify")，由责任人在 Web 核对推送。'
    : EARLY_PIPELINE_CONTINUATION;
}

export function createTaskHostTools(host: TaskHostRuntime) {
  const reply = (value: unknown, error = false) => ({ content: [{ type: "text" as const,
    text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }], details: {}, isError: error });
  const guarded = async (run: () => unknown | Promise<unknown>) => {
    try {
      host.assertActive();
      const value = await run();
      return reply(safeMessage(host, typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? "暂无记录", 128000));
    }
    catch (error) { return reply(safeMessage(host, error), true); }
  };
  return [
    defineTool({ name: "task_context", label: "任务现场", description: host.tsFlow ? "查询任务进度、反馈、责任人要求和平台状态。" : "查询任务现场。view=work 用于标记即将开始的检视批次（review）或临时修改（request_id），临时修改完成用 resume=true 接回原工作。", promptGuidelines: host.tsFlow ? undefined : host.analysisOnly ? [DECISION_SYNC_GUIDANCE] : [DECISION_SYNC_GUIDANCE, GUIDANCE],
      parameters: Type.Unsafe<{ view: string; keyword?: string; review?: { id: string; revision: number }; request_id?: string; resume?: boolean }>(Type.Object({
        view: Type.Union(["overview", "instructions", "feedback", "related", "operations", ...(host.tsFlow ? [] : ["platform", "reviews", "knowledge", "work"])].map(value => Type.Literal(value))),
        keyword: Type.Optional(Type.String()),
        ...(host.tsFlow ? {} : {
          review: Type.Optional(Type.Object({ id: Type.String(), revision: Type.Integer({ minimum: 0 }) })),
          request_id: Type.Optional(Type.String()), resume: Type.Optional(Type.Boolean()),
        }),
      })),
      execute: async (_id: string, input: { view: string; keyword?: string; review?: { id: string; revision: number }; request_id?: string; resume?: boolean }) => guarded(async () => {
        const ledger = new TaskHostLedger(host.summary).read();
        if (host.tsFlow && (input.view === "work" || input.review !== undefined || input.request_id !== undefined || input.resume !== undefined)) {
          throw new Error("需求交付会话通过 iCode 记录改动，当前查询不接受轮次标记参数");
        }
        if (input.view === "work") {
          if (!host.reviewWork) throw new Error("当前会话无法记录改动轮次");
          if ([input.review, input.request_id, input.resume].filter(Boolean).length !== 1) throw new Error("请选择一项：开始处理检视意见、处理独立插话，或接回原工作");
          if (input.review) await host.reviewWork.takeReview(input.review.id, input.review.revision);
          if (input.request_id) {
            if (!ledger.instructions.some(row => row.id === input.request_id)) throw new Error("未找到本任务的这条插话");
            await host.reviewWork.takeMessage(input.request_id);
          }
          if (input.resume) await host.reviewWork.resume();
          return "已记录当前工作";
        }
        if (input.view === "instructions") return taskOwnerInstructions(host).filter(row => !input.keyword || `${row.id} ${row.text}`.includes(input.keyword));
        if (input.view === "feedback") return feedback(host);
        if (input.view === "platform") return host.gates();
        if (input.view === "reviews") return host.reviews ? host.reviews() : { unavailable: "未配置 MR 讨论读取接口" };
        if (input.view === "related") return host.related();
        if (input.view === "operations") return ledger.operations.slice(-30);
        if (input.view === "knowledge") return listBusinessModules(host.dataDir).modules
          .filter(module => module.status === "active" && (!input.keyword || `${module.name} ${module.description}`.toLowerCase().includes(input.keyword.toLowerCase())))
          .map(module => ({ id: module.id, name: module.name, description: module.description, repositories: module.repositories, assets: module.assets.filter(a => a.status === "published") }));
        if (input.view !== "overview") throw new Error("未知任务视图");
        const instructions = taskOwnerInstructions(host);
        return { task: host.summary.id, status: host.summary.status, detail: host.summary.detail,
          owner: host.summary.luban_account, delivery: { sha: host.summary.delivery?.sha, push: host.summary.delivery?.git_push,
            mr: host.summary.delivery?.mr_url, pipeline: host.summary.delivery?.pipeline, prepush: host.summary.delivery?.prepush?.state },
          instructions: instructions.slice(-15),
          auxiliary_repositories: host.summary.auxiliary_repositories,
          target: signedTaskTarget(host, instructions) ?? host.summary.requirement, operations: ledger.operations.slice(-5),
          capabilities: host.tsFlow && !host.analysisOnly ? { delivery: "本地编码和自测，Web 确认后由宿主推送 Git 工作分支" } : host.analysisOnly ? { scope: "只读分析候选代码仓，写入需求方案与检视回执" } : { read: ["task_context", "task_pipeline", "task_knowledge", ...(host.document ? ["task_document"] : []), ...(host.diagramDocument ? ["task_diagram_check"] : []), ...(host.diagnostics ? ["task_diagnostics"] : [])], control: HOST_ACTIONS,
            code_and_ut: "通过任务容器的文件/Bash 工具执行；Story、Spec、架构图均可按授权修订", feedback: ["task_feedback_reply", ...(!host.tsFlow && host.activeFeedback ? ["task_feedback_result"] : [])],
            collaboration: host.collaborate ? "task_collaborate" : "未配置", acceptance: "责任人最终验收不由 Agent 代签",
            kernel_configured: Boolean(host.kernel), platform_configured: Boolean(host.platformUrl) } };
      }) }),
    defineTool({ name: "task_control", label: "任务宿主操作", description: host.tsFlow
      ? "执行已授权的任务操作。返回 queued 后结束本轮，由平台接手。推送工作分支无需另行确认。"
      : "执行任务内已授权的操作。返回 queued 后结束本轮，宿主接手操作并带回结果。"
      + "主仓 push 会自动同步远端任务分支和目标分支，发布本地已提交的改动。开发中需要提前取得上游变更或处理 MR 已报告的冲突时，可调用 sync_branch。"
      + "解决冲突时保留双方必要改动，业务取舍不明确才问责任人。按实际影响选择编译和 UT。MR 净改动以与目标分支的共同祖先为准，只提交有意交付的文件，保留原有未提交修改。"
      + "pull_repo 返回仓库路径和提交 SHA。用 reference 阅读代码。辅助交付须引用责任人明确确认的原始消息或答复，用 auxiliary 加仓；在返回的目录和工作分支修改、验证并提交，push 和 create_mr 都指定该仓。",
      parameters: Type.Object({ action: Type.Union(HOST_ACTIONS.map(value => Type.Literal(value))),
        reason: Type.String(), request_id: Type.Optional(Type.String({ description: "目标变更或辅助交付仓确认所依据的责任人原始指令编号，来自 task_context" })),
        target: Type.Optional(Type.String()),
        repo: Type.Optional(Type.String({ description: "拉仓可用仓名、模块/仓名或已知克隆地址。推送或创建 MR 时用它指定已登记的辅助交付仓。" })),
        mode: Type.Optional(Type.Union([Type.Literal("reference"), Type.Literal("auxiliary")], {
          description: "仅用于 pull_repo，默认 reference。auxiliary 首次登记时须引用责任人明确同意该仓交付的消息或答复。",
        })),
        feedback_id: Type.Optional(Type.String({ description: "暂缓时指定一条完整反馈 ID，原样复制" })) }),
      execute: async (id: string, input: HostRequest, signal) => guarded(() => requestHostAction(host, id, input, signal)) }),
    defineTool({ name: "task_pipeline", label: "流水线查询与触发", description: "status 查询当前提交的验证结果。artifacts 获取原始日志，返回只读目录和文件名，按需读取。trigger 在已有交付授权下触发验证。" + pipelineContinuation(host) + "尚无运行记录不等于验证失败，不要反复触发或修复旧 SHA 告警。",
      parameters: Type.Object({ action: Type.Union([Type.Literal("status"), Type.Literal("artifacts"), Type.Literal("trigger")]) }),
      execute: async (id: string, input: { action: string }, signal) => guarded(async () => {
        const sha = host.summary.delivery?.git_push?.sha ?? host.summary.delivery?.sha;
        if (!sha || !host.platformUrl) throw new Error("尚无已推送提交或未配置流水线平台");
        if (input.action === "artifacts") {
          if (!host.pipelineArtifacts) throw new Error("当前任务没有可用的流水线材料目录");
          return host.pipelineArtifacts(signal);
        }
        if (input.action === "status") {
          const run = await observePublishedRun(host, sha, signal);
          return run ? { ...run, message: pipelineContinuation(host) }
            : { sha, status: "not_found", message: "尚未发现本次提交的有效流水线；不代表运行中或失败。" + pipelineContinuation(host) };
        }
        if (input.action !== "trigger") throw new Error("未知流水线操作");
        return requestHostAction(host, id, { action: "trigger_pipeline", reason: "触发当前已推送提交的流水线" }, signal);
      }) }),
    ...(host.diagramDocument ? [taskDiagramTool(artifact => { host.assertActive(); return host.diagramDocument!(artifact); }, join(host.dataDir, "diagram-cache"))] : []),
    defineTool({ name: "task_feedback_reply", label: "逐条反馈回执", description: host.tsFlow
      ? "逐条记录实际处理情况，再继续当前阶段。annotation_id 可填工作台意见、MR 讨论或当前反馈编号。返工意见请保留编号中的 @rN，或在 revision 参数填写实际处理的版本号。"
      : "每条检视意见处理完即刻登记答复（填 annotation_id、outcome 和 summary；fixed 可附改动位置）。调用后继续手头主线工作。",
      parameters: Type.Object({ annotation_id: Type.String(), revision: Type.Optional(Type.Integer({ minimum: 0 })),
        outcome: Type.Union([Type.Literal("fixed"), Type.Literal("not_fixed"), Type.Literal("needs_clarification")]),
        summary: Type.String(), evidence: Type.Optional(Type.Array(Type.String({ description: "改动位置 path:line" }))) }),
      execute: async (_id: string, input: { annotation_id: string; revision?: number; outcome: "fixed" | "not_fixed" | "needs_clarification"; summary: string; evidence?: string[] }) => guarded(async () => {
        await host.reply(input.annotation_id, input.revision, input.outcome, input.summary, input.evidence ?? []);
        return "本条已登记，继续手头工作。";
      }) }),
    ...(host.document ? [defineTool({ name: "task_document", label: "读取任务设计材料",
      description: "读取当前任务或关联任务的设计材料。填工作台材料名或批注给出的工作文件路径；读父任务发布稿时填父 task_id。返回行号，有 next 时把其中的参数用于下一页。",
      parameters: Type.Object({ task_id: Type.Optional(Type.String()), artifact: Type.String(), start_line: Type.Optional(Type.Integer({ minimum: 1 })),
        start_column: Type.Optional(Type.Integer({ minimum: 1 })) }),
      execute: async (_id: string, input: { task_id?: string; artifact: string; start_line?: number; start_column?: number }) => guarded(async () => {
        const body = await host.document!(input.task_id ?? host.summary.id, input.artifact);
        if (body === undefined) throw new Error("未找到该设计材料，可先查 task_context related 或使用 story.md、spec.md");
        return taskDocumentPage(safeMessage(host, body, Infinity), input.start_line ?? 1, input.start_column ?? 1);
      }) })] : []),
    defineTool({ name: "task_knowledge", label: "读取模块知识",
      description: "读取 task_context knowledge 中发布的模块知识正文及版本，不要求重新圈选技能或退回分析阶段。",
      parameters: Type.Object({ module_id: Type.String(), asset_id: Type.String(), start_line: Type.Optional(Type.Integer({ minimum: 1 })) }),
      execute: async (_id: string, input: { module_id: string; asset_id: string; start_line?: number }) => guarded(() => {
        const module = listBusinessModules(host.dataDir).modules.find(m => m.id === input.module_id && m.status === "active");
        if (!module?.assets.some(a => a.id === input.asset_id && a.status === "published")) throw new Error("知识未发布或已归档");
        const doc = readBusinessKnowledgeAsset(host.dataDir, input.module_id, input.asset_id);
        const lines = doc.content.split("\n"), start = input.start_line ?? 1;
        return { module: doc.module_name, asset: doc.asset, total_lines: lines.length, start_line: start, content: lines.slice(start - 1, start + 159).join("\n") };
      }) }),
    ...(host.diagnostics ? [defineTool({ name: "task_diagnostics", label: "任务诊断",
      description: "采集当前任务的 Git、内核、容器及事件日志，供排查执行故障。只读取本任务，按字符分页；不开放任意宿主 Shell。",
      parameters: Type.Object({ offset: Type.Optional(Type.Integer({ minimum: 0 })) }),
      execute: async (_id: string, input: { offset?: number }) => guarded(async () => {
        const content = safeMessage(host, await host.diagnostics!(), 512000), offset = input.offset ?? 0;
        return { offset, total: content.length, content: content.slice(offset, offset + 20000) };
      }) })] : []),
    ...(!host.tsFlow && host.activeFeedback ? [defineTool({ name: "task_feedback_result", label: "记录一条验证反馈的处理结果",
      description: "按批次指引用完整 ID 登记一条处理结果，平台保留其他条目，并返回还需登记的 ID。纯工作台批注批次用 task_feedback_reply，纯 MR 回复批次按提示写 review_replies.md。",
      parameters: Type.Object({ feedback_id: Type.String(), status: Type.Union(FEEDBACK_RESULT_STATUSES.map(value => Type.Literal(value))), summary: Type.String(), evidence: Type.Optional(Type.String()) }),
      execute: async (_id: string, input: { feedback_id: string; status: string; summary: string; evidence?: string }) => guarded(() => {
        const active = host.activeFeedback?.();
        if (!active) throw new Error("当前没有可用此工具登记的批次，请用 task_context 的 feedback 视图核对，并按当前批次指引操作");
        return writeTaskFeedbackResult(active, input);
      }) })] : []),
    ...(host.collaborate ? [defineTool({ name: "task_collaborate", label: "同步模块协作信息",
      description: "根据责任人已有的协作要求，将接口约定或设计变更同步给关联模块任务；使用同一任务的协作通道，不修改别人的分工或替其确认。",
      parameters: Type.Object({ text: Type.String(), request_id: Type.String() }),
      execute: async (_id: string, input: { text: string; request_id: string }) => guarded(async () => {
        ownerInstruction(host, input.request_id);
        if (!input.text.trim()) throw new Error("协作消息不能为空");
        return host.collaborate!(input.text);
      }) })] : []),
  ].filter(tool => !(host.tsFlow && ["task_control", "task_pipeline", "task_knowledge"].includes(tool.name)))
    .filter(tool => !host.analysisOnly || !["task_control", "task_pipeline", "task_feedback_result", "task_collaborate"].includes(tool.name));
}


/** Pure task-family check, shared by summary discovery and document access. */
export function relatedHostTask(task: TaskSummary, other: TaskSummary): boolean {
  return other.id === task.id || other.id === task.parent_task_id || other.parent_task_id === task.id
    || Boolean(task.parent_task_id && other.parent_task_id === task.parent_task_id);
}

export async function settleVerificationStop(active: Promise<unknown>, abort: () => void): Promise<void> {
  const closed = active.then(() => true, () => true), deadline = Date.now() + 60000;
  for (;;) {
    abort();
    if (await Promise.race([closed, new Promise<false>(resolve => setTimeout(() => resolve(false), 200))])) return;
    if (Date.now() >= deadline) throw new Error("验证执行未在 60 秒内确认停止；保留现场，请诊断后重试");
  }
}
