/**
 * 纯 TypeScript 需求交付阶段引擎（对齐问题流 stageRegistry 思路，替代本地 CLI 插件的 Python 状态机壳）。
 *
 * 设计原则：
 * 1. 保质量、拆壳子：保留调研勘察、8 维 Grill+Critic、Spec 确认、Story+实施设计+联合检视、
 *    编码/单测/设计一致性检视、MR/流水线/持续检视、交付报告与改进分析；
 * 2. 人的决策权一个不减：Agent 只有建议权、没有决定权；Spec、Story、MR 标题与合入仍由责任人拍板；
 * 3. 宿主机械活全收归 Cloud：单号（统一支持 AR/REQ/DTS）、工号、基线、分支创建、diff 清单、推送与流水线
 *    由 Cloud 机械完成，取消 config_confirm / workflow_select / branch_create / manifest / 空跑归档；
 * 4. 单一工作目录 `.mae-flow-work/<真实单号>/` + 单一真相文档链 + 结构化检视证据落盘；
 * 5. 向下兼容写入精简 `.mae-flow.json` 与 `.mae-flow-work/panel-pulse.js`，Web UI 7 段进度条、
 *    artifacts、terminalAttestation、deliverySummary 与 deliveryImprovement 零改动即兼容。
 */

import { appendFileSync, closeSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { assertRegularMaterial, assertSafeTicketSegment, atomicWrite, ensureTicketWorkDir, readTaskMaterial, writeTaskMaterial } from "./taskWorkMaterials.ts";
import { feedbackRequiresSourceAcceptance } from "./feedbackStore.ts";
export { assertSafeTicketSegment, ensureContainedWorkSubdir } from "./taskWorkMaterials.ts";
import type { TaskSummary } from "./taskSummary.ts";
import { clearTsProofs, readTsProof, tsHostProofDirectory, writeTsProof, type TsProofContext, type TsAttestationTrust, type FlowEngine } from "./tsDeliveryProof.ts";
import { createHash, randomUUID } from "node:crypto";
import { Type } from "typebox";
import { isICodeEngineEnabled } from "./icodeSessionDriver.ts";
import { healPlatformToolGitignoreDirt } from "./codecheckArtifacts.ts";
import { mapCorrectionReferences } from "./ticketCorrection.ts";
import { createSafeGitView, runSafeWorktreeGit, runSafeWorktreeGitAsync, safeGitArguments, safeGitEnvironment } from "./safeGit.ts";
import type { TaskProgress } from "./taskSummary.ts";
import type { StepChoiceEffect } from "./kernelChoices.ts";
import type { WaitingRecord } from "./humanGate.ts";
import type { DecisionSubmission } from "./taskDecisionSubmission.ts";
import type { KernelDeliveryRecord, KernelFeedbackBatch, KernelFeedbackItem, KernelFeedbackResultItem } from "./kernelDelivery.ts";

export interface TsPipelineCheck {
  dimension?: string;
  name?: string;
  status: string;
  job?: string;
  detail?: string;
  url?: string;
}

export type TsRequirementStep =
  | "grill"
  | "open"
  | "story"
  | "build"
  | "external_verify"
  | "delivery_watch"
  | "feedback_triage"
  | "end";

export interface TsStepSpec {
  readonly id: TsRequirementStep;
  readonly title: string;
  readonly phase: string;
  readonly terminal?: boolean;
  readonly humanDecision?: boolean;
  readonly allowedNext: readonly TsRequirementStep[];
}

/** 阶段注册表：与 kernel/flow/phases.json 的 7 段展示词表完全同源。 */
export const TS_REQUIREMENT_STAGES: Record<TsRequirementStep, TsStepSpec> = {
  grill: {
    id: "grill",
    title: "代码勘察与需求澄清",
    phase: "澄清需求",
    allowedNext: ["open"],
  },
  open: {
    id: "open",
    title: "Spec定义与业务确认",
    phase: "定规格",
    humanDecision: true,
    allowedNext: ["story"],
  },
  story: {
    id: "story",
    title: "Story架构与实施设计确认",
    phase: "写设计",
    humanDecision: true,
    allowedNext: ["build", "open"],
  },
  build: {
    id: "build",
    title: "编码、单测与设计一致性检视",
    phase: "写代码",
    allowedNext: ["external_verify", "story", "open"],
  },
  external_verify: {
    id: "external_verify",
    title: "MR创建与权威流水线验证",
    phase: "检视与验证",
    allowedNext: ["delivery_watch", "feedback_triage", "story", "open", "end"],
  },
  delivery_watch: {
    id: "delivery_watch",
    title: "持续检视与等待合入",
    phase: "检视与验证",
    allowedNext: ["external_verify", "feedback_triage", "story", "open", "end"],
  },
  feedback_triage: {
    id: "feedback_triage",
    title: "反馈修复与回执闭环",
    phase: "检视与验证",
    allowedNext: ["external_verify", "delivery_watch", "story", "open"],
  },
  end: {
    id: "end",
    title: "交付完成",
    phase: "已合入",
    terminal: true,
    allowedNext: [],
  },
};

export const TS_REQUIREMENT_PHASE_NAMES = ["启动", "澄清需求", "定规格", "写设计", "写代码", "检视与验证", "已合入"] as const;

export function projectTsRequirementProgress(state: TsRequirementFlowState, milestone?: TaskProgress["milestone"]): TaskProgress {
  const stage = TS_REQUIREMENT_STAGES[state.current];
  const phases: string[] = [...TS_REQUIREMENT_PHASE_NAMES];
  return {
    phases, current_index: phases.indexOf(stage.phase), current_phase: stage.phase,
    step_id: stage.id, step: stage.title, revision: state.revision,
    ...(stage.id === "build" && milestone ? { milestone } : {}),
  };
}

export type TsConfirmationStep = "open" | "story";

const STAGE_CONFIRMATION_OPTIONS = {
  open: ["Spec定义无需再调整，确认进入写设计", "Spec定义仍需调整（按当前检视意见修改）"],
  story: ["Story 与实施设计无需再调整，确认进入写代码", "Story 或实施设计仍需调整（按当前检视意见修改）"],
} as const;

export function requirementQuestionForDisplay(question: Record<string, unknown>): Record<string, unknown> {
  const { host_context: _hostContext, ...visible } = question;
  return visible;
}

export function tsStageConfirmationContext(question: Record<string, unknown>) {
  const context = question.host_context as { kind?: string; step_id?: TsRequirementStep; rework_generation?: number } | undefined;
  if (context?.kind === "stage_confirmation" && (context.step_id === "open" || context.step_id === "story")) {
    return { step: context.step_id, generation: context.rework_generation };
  }
}

function looksLikeStageConfirmationOptions(options: unknown): options is string[] {
  if (!Array.isArray(options) || options.length !== 2 || !options.every(item => typeof item === "string")) return false;
  const hasConfirm = options.some(opt => /(?:确认|通过|同意).*(?:进入|写设计|写代码|下一阶段)|无需(?:再)?调整/.test(opt));
  const hasAdjust = options.some(opt => /仍需(?:调整|修改)|需要.*(?:调整|修改)|按(?:当前)?检视意见|先调整|返工/.test(opt));
  return hasConfirm && hasAdjust;
}

export function prepareTsStageQuestion(state: TsRequirementFlowState, input: Record<string, unknown>): Record<string, unknown> {
  const { host_context: _ignored, ...question } = input;
  const step = state.current;
  if ((step !== "open" && step !== "story") || question.purpose === "clarification") return question;
  const items = question.questions as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(items) || items.length !== 1) return question;
  const item = items[0];
  const options = item?.options;
  const exact = Array.isArray(options) && STAGE_CONFIRMATION_OPTIONS[step].every(option => options.includes(option));
  const fuzzyConfirm = exact || question.purpose === "confirmation" || looksLikeStageConfirmationOptions(options);
  if (!fuzzyConfirm) return question;
  const canonical = [...STAGE_CONFIRMATION_OPTIONS[step]];
  const normalizedItem = exact ? item : {
    ...item,
    options: canonical,
    ...(item?.recommended !== undefined ? { recommended: canonical[0] } : {}),
  };
  return {
    ...question,
    questions: [normalizedItem],
    host_context: {
      kind: "stage_confirmation", step_id: step, rework_generation: state.rework_history?.length ?? 0,
    },
  };
}

export function tsStageChoiceEffects(question: Record<string, unknown>): StepChoiceEffect[] {
  const context = tsStageConfirmationContext(question);
  if (!context) return [];
  const [approve, rework] = STAGE_CONFIRMATION_OPTIONS[context.step];
  return [
    { key: "confirm", answers: [approve], nextStep: context.step === "open" ? "story" : "build",
      allowsSourceEdit: false, handlesFeedback: false, closesFeedback: true },
    { key: "rework", answers: [rework], nextStep: context.step,
      allowsSourceEdit: true, handlesFeedback: true, closesFeedback: false },
  ];
}

export function tsStageDecision(waiting: WaitingRecord, input: DecisionSubmission): "approve" | "rework" | "instruction" | undefined {
  const context = tsStageConfirmationContext(waiting.question);
  if (!context) return undefined;
  const item = (waiting.question.questions as Array<{ question: string; options: string[] }>)[0];
  const structured = input.selected_options !== undefined || input.free_responses !== undefined || input.comment !== undefined;
  const selected = (structured ? input.selected_options?.[item.question] : (input.answers?.[item.question] ?? input.decision))?.trim();
  const [approve, rework] = STAGE_CONFIRMATION_OPTIONS[context.step];
  if (selected && item.options.includes(selected)) {
    if (selected === approve) return "approve";
    if (selected === rework) return "rework";
  }
  return "instruction";
}

export function checkTsStageConfirmation(records: WaitingRecord[], step: TsConfirmationStep, generation: number,
  isOwner: (actor: string | undefined) => boolean): { ok: true } | { ok: false; reason: string } {
  const latest = records.findLast(record => {
    const context = tsStageConfirmationContext(record.question);
    return context?.step === step && context.generation === generation;
  });
  if (latest?.status === "resolved" && latest.continuation?.stage_decision === "approve"
      && latest.continuation.decision_source !== "automatic" && latest.decided_by && isOwner(latest.decided_by)) return { ok: true };
  const [approve, rework] = STAGE_CONFIRMATION_OPTIONS[step];
  return { ok: false, reason: `请用 AskUserQuestion 发起${TS_REQUIREMENT_STAGES[step].title}，提供「${approve}」（推荐）和「${rework}」两个选项，等待责任人明确确认后再推进。` };
}

const STAGE_RANK: Record<TsRequirementStep, number> = {
  grill: 0,
  open: 1,
  story: 2,
  build: 3,
  external_verify: 4,
  delivery_watch: 4,
  feedback_triage: 4,
  end: 5,
};

const ADVANCE_TARGETS: readonly TsRequirementStep[] = ["open", "story", "build", "external_verify", "delivery_watch"];

interface TsRequirementRework {
  from: TsRequirementStep;
  to: TsRequirementStep;
  reason: string;
  at: string;
}

interface TsFeedbackBatch {
  batch_id: string;
  base_sha?: string;
  opened_at: string;
  from_step?: TsRequirementStep;
  status?: string;
  closed_at?: string;
  items: KernelFeedbackItem[];
  results?: KernelFeedbackResultItem[];
  resolution?: { status: string; summary: string; changed: boolean; commit_sha?: string; results: KernelFeedbackResultItem[] };
  deferred?: Array<{ feedback_id: string; reason: string; actor: string; request_id: string; at: string }>;
}

export interface TsRequirementFlowState {
  schema: "mae-flow-ts/1";
  engine: "ts";
  workflow: "full";
  current: TsRequirementStep;
  terminal: boolean;
  revision: number;
  updated_at: string;
  ticket?: string;
  last_rework?: TsRequirementRework;
  rework_history?: TsRequirementRework[];
  config: {
    工号: string;
    基线分支: string;
    单号: string;
    单号类型: "feat" | "fix";
    分支名: string;
    需求文档: string;
    UT生成方式: string;
  };
  execution_contract: Record<string, unknown>;
  quality: {
    external_verification?: {
      verdict: "PASS" | "RED" | "INCOMPLETE";
      sha: string;
      required: string[];
      checks: Record<string, { status: string; sha: string; name?: string; detail?: string; url?: string }>;
      source?: string;
      url?: string;
      recorded_at: string;
      reason?: string;
    };
  };
  delivery_loop: {
    active_batch?: TsFeedbackBatch;
    history: TsFeedbackBatch[];
    batches?: TsFeedbackBatch[];
    published?: { sha: string };
    published_pushes: Array<{ sha: string; ref: string; remote: string; recorded_at: string }>;
    close_events: Array<{ reason: string; sha: string; event_id: string; closed_at: string }>;
    target?: { target: string; actor: string; request_id: string; reason: string; at: string };
  };
}

export interface ReviewEvidenceRecord {
  id: string;
  at: string;
  step: string;
  kind: "grill_critic" | "story_review" | "design_consistency_review";
  verdict: "clear" | "issues_fixed" | "gaps_noted";
  summary: string;
  findings: string[];
  head_sha?: string;
}

/**
 * 开关判定：
 * - 显式 `MFC_TS_FLOW=0|false|off` 关闭；
 * - 显式 `MFC_TS_FLOW=1|true|on` 开启；
 * - 默认随 `MFC_AGENT_ENGINE=icode` 自动开启，老的 `pi` 路径保持原 Python 内核不变。
 */
export function isTsRequirementFlowEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = String(env.MFC_TS_FLOW ?? "").trim().toLowerCase();
  if (raw === "0" || raw === "false" || raw === "off") return false;
  if (raw === "1" || raw === "true" || raw === "on") return true;
  return isICodeEngineEnabled(env);
}

export function tsFlowStatePath(cwd: string): string {
  return join(cwd, ".mae-flow.json");
}

export function readTsFlowState(cwd: string | undefined): TsRequirementFlowState | undefined {
  if (!cwd) return undefined;
  try {
    const parsed = JSON.parse(readTaskMaterial(cwd, [".mae-flow.json"])) as Record<string, unknown>;
    if (parsed?.schema === "mae-flow-ts/1" && parsed.engine === "ts" && parsed.config && parsed.quality
        && Array.isArray((parsed.delivery_loop as TsRequirementFlowState["delivery_loop"] | undefined)?.history) && typeof parsed.current === "string" && Object.hasOwn(TS_REQUIREMENT_STAGES, parsed.current)) {
      return parsed as unknown as TsRequirementFlowState;
    }
  } catch {
    // ignore malformed state
  }
  return undefined;
}

export function isTsRequirementFlowWorkspace(cwd: string | undefined): boolean {
  return Boolean(readTsFlowState(cwd));
}

/** Existing tasks keep their original engine when deployment defaults change. */
export function usesTsRequirementFlow(cwd?: string): boolean {
  return cwd && existsSync(tsFlowStatePath(cwd)) ? isTsRequirementFlowWorkspace(cwd) : isTsRequirementFlowEnabled();
}

export function inferTaskFlowEngine(summary: TaskSummary, cwd?: string): FlowEngine {
  const paths = [join(summary.workspace, "host-ledger"), join(summary.workspace, "host-receipts"),
    join(dirname(summary.workspace), ".host-capabilities", `${createHash("sha256").update(summary.id).digest("hex")}.json`)];
  if (paths.some(path => existsSync(path))) return "python";
  if (readTsFlowState(cwd)) return "ts";
  if (summary.status === "queued" && !summary.delivery
      && !(cwd && existsSync(tsFlowStatePath(cwd))) && !(lstatSync(join(summary.workspace, "events.jsonl"), { throwIfNoEntry: false })?.size)) {
    return isTsRequirementFlowEnabled() ? "ts" : "python";
  }
  return "python";
}

export function tsContinuationHasStarted(cwd: string, branch: string): boolean {
  return readTsFlowState(cwd)?.current === "grill" && currentGitBranch(cwd) === branch;
}

export function initializeNextTsDelivery(input: TsProofContext & {
  ticket: string; branch: string; baseline: string; badge: string;
}): void {
  const previous = readTsFlowState(input.cwd);
  if (previous?.current === "grill" && currentGitBranch(input.cwd) === input.branch) {
    writeTsPanelPulse(input.cwd, previous);
    return;
  }
  if (previous ? previous.current !== "end" : existsSync(tsFlowStatePath(input.cwd))) {
    throw new Error("当前交付尚未结束，不能开始下一次修改");
  }
  if (currentGitBranch(input.cwd) !== input.branch) throw new Error("继续修改的工作分支尚未准备好");
  const ticket = assertSafeTicketSegment(input.ticket);
  ensureTicketWorkDir(input.cwd, ticket);
  const state = previous ?? newTsRequirementFlow({
    requirementDoc: join(input.cwd, ".mae-flow-requirement.md"), utGenerationMethod: "", executionContract: {},
  }, ticket, input.badge, input.baseline, input.branch);
  clearTsProofs(input);
  state.current = "grill";
  state.ticket = state.config.单号 = ticket;
  state.config.基线分支 = input.baseline;
  state.config.分支名 = input.branch;
  state.quality = {};
  state.delivery_loop = { history: [], published_pushes: [], close_events: [] };
  delete state.last_rework;
  delete state.rework_history;
  writeTsFlowState(input.cwd, state);
}

export function writeTsFlowState(cwd: string, state: TsRequirementFlowState): void {
  const loop = state.delivery_loop;
  const batches = [...loop.history, ...(loop.active_batch ? [loop.active_batch] : [])];
  loop.batches = [...new Map([...(loop.batches ?? []), ...batches].map(batch => [batch.batch_id, batch])).values()];
  const spec = TS_REQUIREMENT_STAGES[state.current] ?? TS_REQUIREMENT_STAGES.grill;
  state.terminal = Boolean(spec.terminal);
  state.updated_at = new Date().toISOString();
  state.revision = (Number.isFinite(state.revision) ? state.revision : 0) + 1;

  writeTaskMaterial(cwd, [".mae-flow.json"], JSON.stringify(state, null, 2) + "\n");
  writeTsPanelPulse(cwd, state);
}

function writeTsPanelPulse(cwd: string, state: TsRequirementFlowState): void {
  const spec = TS_REQUIREMENT_STAGES[state.current];
  const pulse = {
    step: spec.id,
    step_title: spec.title,
    phase: spec.phase,
    revision: state.revision,
    updated_at: state.updated_at,
  };
  writeTaskMaterial(cwd, [".mae-flow-work", "panel-pulse.js"],
    `window.__MAE_FLOW_PULSE__ = ${JSON.stringify(pulse)};\n`,
  );
}

function sanitizeRefSegment(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

export function deriveTsDeliveryBranch(baseline: string, badge: string, ticket: string): string {
  const base = sanitizeRefSegment(baseline.replace(/^origin\//, ""), "main");
  const user = sanitizeRefSegment(badge, "dev");
  const id = sanitizeRefSegment(ticket, "task");
  return `${base}_${user}_${id}`;
}

function currentGitBranch(cwd: string): string {
  const res = runSafeWorktreeGit(cwd, ["branch", "--show-current"]);
  return res.status === 0 ? String(res.stdout ?? "").trim() : "";
}

function currentGitHead(cwd: string): string | undefined {
  const res = runSafeWorktreeGit(cwd, ["rev-parse", "HEAD"]);
  return res.status === 0 ? String(res.stdout ?? "").trim() || undefined : undefined;
}

export function tsBranchCheckoutArgs(branch: string, createFromHead: boolean): string[] {
  return ["checkout", "--no-recurse-submodules", ...(createFromHead ? ["-b"] : []), branch, "--"];
}

function localCheckout(cwd: string, branch: string, createFromHead: boolean): void {
  const home = mkdtempSync(join(tmpdir(), "mae-flow-checkout-"));
  try {
    const env = safeGitEnvironment({ HOME: home, XDG_CONFIG_HOME: home });
    const inspected = spawnSync("git", ["config", "--local", "--no-includes", "--name-only", "--list"], {
      cwd, env, encoding: "utf8",
    });
    const unsafe = inspected.stdout?.split("\n").some(key =>
      /^(?:include(?:if)?\.|extensions\.worktreeconfig$|core\.(?:fsmonitor|worktree)$|filter\.(?!lfs\.).+\.(?:clean|smudge|process)$|diff\..+\.textconv$)/i.test(key));
    if (inspected.status !== 0 || unsafe) throw new Error("仓库配置包含未经授权的 Git 处理程序，无法在宿主切换分支");
    const view = createSafeGitView(cwd);
    try {
      const result = spawnSync("git", safeGitArguments(cwd, tsBranchCheckoutArgs(branch, createFromHead), [
        ["filter.lfs.clean", ""], ["filter.lfs.smudge", ""], ["filter.lfs.process", ""],
        ["filter.lfs.required", "false"], ["core.attributesFile", "/dev/null"], ["core.sparseCheckout", "false"],
      ]), { cwd, env: view.environment({ HOME: home, XDG_CONFIG_HOME: home }), encoding: "utf8", timeout: 30_000 });
      if (result.status !== 0) throw new Error(`切换工作分支 ${branch} 失败：${result.stderr?.trim() || "Git 执行失败"}`);
      atomicWrite(join(view.repositoryGitDir, "HEAD"), readFileSync(join(view.proxyGitDir, "HEAD"), "utf8"));
    } finally { view.cleanup(); }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

async function ensureWorkingBranch(input: BootstrapTsFlowInput, branch: string, baseline: string): Promise<string> {
  const { cwd, gitCheckout, afterGitWrite } = input;
  if (currentGitBranch(cwd) === branch) return `已在工作分支 ${branch}`;
  const valid = runSafeWorktreeGit(cwd, ["check-ref-format", "--branch", branch]);
  if (valid.status !== 0 || valid.stdout.trim() !== branch) throw new Error("任务工作分支名称无效");
  const ref = `refs/heads/${branch}`;
  const existing = runSafeWorktreeGit(cwd, ["show-ref", "--verify", "--quiet", ref]).status === 0;
  const diff = existing && afterGitWrite && runSafeWorktreeGit(cwd,
    ["diff", "--name-only", "--no-renames", "-z", "HEAD", ref, "--"]);
  try {
    if (gitCheckout) await gitCheckout(branch, !existing);
    else localCheckout(cwd, branch, !existing);
  } finally {
    await afterGitWrite?.(diff && diff.status === 0 ? diff.stdout.split("\0").filter(Boolean) : []);
  }
  if (currentGitBranch(cwd) !== branch) throw new Error(`Git 未切换到任务工作分支 ${branch}`);
  return existing ? `已切换到工作分支 ${branch}` : `已基于 ${baseline} 创建工作分支 ${branch}`;
}

export interface BootstrapTsFlowInput {
  cwd: string;
  taskId: string;
  ticket?: string;
  badge: string;
  baseline: string;
  requirementDoc: string;
  utGenerationMethod: string;
  executionContract: Record<string, unknown>;
  gitCheckout?: (branch: string, createFromHead: boolean) => void | Promise<void>;
  afterGitWrite?: (paths: readonly string[]) => void | Promise<void>;
}

export interface BootstrapTsFlowResult {
  state: TsRequirementFlowState;
  branchNote: string;
  guidance: string;
  workDir: string;
}

/**
 * 宿主秒级开工：
 * - 统一接受 AR / REQ / DTS 任意真实单号，单一工作目录 `.mae-flow-work/<ticket>/`；
 * - 机械建工作分支；
 * - 直接进入 `grill` 阶段（已有状态时原样续跑），彻底消除 config_confirm / workflow_select / branch_create。
 */
function newTsRequirementFlow(input: Pick<BootstrapTsFlowInput, "requirementDoc" | "utGenerationMethod" | "executionContract">,
  ticket: string, badge: string, baseline: string, targetBranch: string): TsRequirementFlowState {
  return {
    schema: "mae-flow-ts/1",
    engine: "ts",
    workflow: "full",
    current: "grill",
    terminal: false,
    revision: 0,
    updated_at: new Date().toISOString(),
    ticket,
    config: {
      工号: badge,
      基线分支: baseline,
      单号: ticket,
      单号类型: /^DTS/i.test(ticket) ? "fix" : "feat",
      分支名: targetBranch,
      需求文档: input.requirementDoc,
      UT生成方式: input.utGenerationMethod,
    },
    execution_contract: { ...input.executionContract },
    quality: {},
    delivery_loop: {
      history: [],
      published_pushes: [],
      close_events: [],
    },
  };
}

export async function bootstrapTsRequirementFlow(input: BootstrapTsFlowInput): Promise<BootstrapTsFlowResult> {
  const ticket = assertSafeTicketSegment(input.ticket ?? input.taskId);
  const baseline = input.baseline.trim() || currentGitBranch(input.cwd) || "main";
  const badge = input.badge.trim() || "dev";
  const workDir = join(".mae-flow-work", ticket);
  ensureTicketWorkDir(input.cwd, ticket);

  const existing = readTsFlowState(input.cwd);
  if (existing) {
    const branch = existing.config.分支名 || deriveTsDeliveryBranch(baseline, badge, ticket);
    const branchNote = await ensureWorkingBranch(input, branch, baseline);
    existing.config.工号 = existing.config.工号 || badge;
    existing.config.基线分支 = existing.config.基线分支 || baseline;
    existing.config.单号 = ticket;
    existing.config.分支名 = branch;
    existing.config.需求文档 = input.requirementDoc || existing.config.需求文档;
    existing.config.UT生成方式 = input.utGenerationMethod || existing.config.UT生成方式;
    existing.execution_contract = { ...existing.execution_contract, ...input.executionContract };
    writeTsFlowState(input.cwd, existing);
    return {
      state: existing,
      branchNote,
      guidance: renderStageGuidance(existing),
      workDir,
    };
  }

  const targetBranch = deriveTsDeliveryBranch(baseline, badge, ticket);
  const branchNote = await ensureWorkingBranch(input, targetBranch, baseline);
  const state = newTsRequirementFlow(input, ticket, badge, baseline, targetBranch);
  writeTsFlowState(input.cwd, state);

  return {
    state,
    branchNote,
    guidance: renderStageGuidance(state),
    workDir,
  };
}

export function renderStageGuidance(state: TsRequirementFlowState, confirmed = false): string {
  const confirmedGuidance = (next: "story" | "build") =>
    `本阶段已由任务责任人确认。保留已有答复，调用 \`advance_stage(target="${next}", summary="...")\` 继续。`;
  const { 单号: ticket, 基线分支: baseline, 分支名: branch, 工号: badge, UT生成方式: utMethod } = state.config;
  const dir = `.mae-flow-work/${ticket}`;
  const spec = TS_REQUIREMENT_STAGES[state.current];
  const rework = state.last_rework;
  const header = [
    `【${spec.phase} · ${spec.title}（${state.current}）】`,
    `单号=${ticket}｜工号=${badge}｜基线=${baseline}｜工作分支=${branch}｜工作目录=${dir}｜UT策略=${utMethod}`,
    `用 \`advance_stage\` 推进。每阶段独立一轮 Turn，调用成功后用 1~2 句话总结并结束发言，下一阶段留到新一轮。若下游发现 Spec 或架构需要修改，带 \`rework_reason\` 回到 \`open\`（Spec定义）或 \`story\`（写设计）。`,
    `用 \`record_review_evidence\` 登记独立子代理的检视结论，需要责任人决定时用 \`AskUserQuestion\`。禁止运行 \`mae-flow.py\`。`,
    `编码或修复期间，在工作分支 ${branch} 干净提交后可随时用 \`task_control(action="push", reason="...")\` 推送，无需推送确认。禁止直接推受保护基线分支或提交 \`.mae-flow*\`。宿主仅在首次创建 MR 时要求填写 MR 标题。`,
    ...(rework?.to === state.current
      ? [`【上游返工背景】由 ${rework.from} 回退至 ${state.current}：${rework.reason}。请针对该原因修订本阶段产物并重新发起确认。`]
      : []),
  ].join("\n");

  switch (state.current) {
    case "grill":
      return [
        header,
        `1. 对照原始需求阅读代码，将涉及模块、核心调用链、数据结构、错误处理和现有单测跑法写入 \`${dir}/survey.md\`。能从代码查明的事实直接查。`,
        `2. 需求复杂或变更风险较高时，建议请独立子代理对照原始需求和 \`survey.md\`，检查业务边界、输入输出、异常恢复、并发幂等、存量兼容、性能约束、可测性与非目标。用 \`record_review_evidence(kind="grill_critic", ...)\` 选择性登记结论。`,
        `3. 如有代码无法回答且会影响业务范围或行为的歧义，用 \`AskUserQuestion\` 提清晰的多选题，附代码现状和推荐项。将答复写入 \`${dir}/decisions.md\`。没有这类歧义时，直接记录代码依据与边界结论。完成后调 \`advance_stage(target="open", summary="...")\`。`,
      ].join("\n");

    case "open":
      return [
        header,
        `1. 写 \`${dir}/spec.md\`。用平实自然的中文面向业务与验收编写（不写生硬的英文条件句模板，不堆砌类名与函数实现代码）。`,
        `   - 写清业务目标、本单范围与明确不做的事，以及核心业务规则和状态流转。复杂状态或交互用 \`\`\`plantuml\`\`\` 图说明。`,
        `   - 用表格对照「触发条件或输入 → 预期业务行为」，覆盖正常、边界和异常场景。逐条编写可观察、可验证的验收标准（\`AC-01\`、\`AC-02\` 等），对齐 \`decisions.md\` 的澄清结论。`,
        confirmed ? confirmedGuidance("story") : `2. 汇报业务范围和验收标准摘要，用 \`AskUserQuestion\` 发起确认。选项为「${STAGE_CONFIRMATION_OPTIONS.open[0]}」（推荐）和「${STAGE_CONFIRMATION_OPTIONS.open[1]}」。确认后调 \`advance_stage(target="story", summary="...")\`。`,
      ].join("\n");

    case "story":
      return [
        header,
        `1. 同时写 \`${dir}/story.md\` 与 \`${dir}/implementation.md\`。`,
        `   - Story 用 4+1 视图说明模块职责、接口和数据结构、异常处理与兼容性。关键拓扑、组件协作与调用时序在文档内用 \`\`\`plantuml\`\`\` 图表达（禁止在 \`story.md\` 内嵌旧版 \`\`\`archify\`\`\` 代码块；平台交互式架构图由宿主基于 \`story.md\` 自动派生到 \`overall-story/architecture.json\`）。测试设计矩阵逐条映射 \`spec.md\` 的 \`AC-xx\`，写明函数单测或模块测试的输入、断言和负向用例。`,
        `   - 实施设计列出拟新增或修改的精确文件路径、函数与类型签名变更、分步实施顺序。大段实现代码留到编码阶段。`,
        `2. 需求复杂或变更风险较高时，建议请独立子代理对照 \`decisions.md\`、\`spec.md\`、\`story.md\`、\`implementation.md\` 与存量源码，查验收标准漏项、接口签名冲突、职责越界和无法验证的测试设计。修正后可用 \`record_review_evidence(kind="story_review", ...)\` 登记。若业务定义需要修改，带 \`rework_reason\` 回到 \`open\`。`,
        confirmed ? confirmedGuidance("build") : `3. 汇报架构取舍和改动文件范围，用 \`AskUserQuestion\` 发起确认。选项为「${STAGE_CONFIRMATION_OPTIONS.story[0]}」（推荐）和「${STAGE_CONFIRMATION_OPTIONS.story[1]}」。确认后调 \`advance_stage(target="build", summary="...")\`。`,
      ].join("\n");

    case "build":
      return [
        header,
        `1. 按 \`story.md\` 与 \`implementation.md\` 实现生产代码及单测（UT策略=${utMethod}）。执行仓内编译或类型检查及单测，核对断言是否覆盖 \`AC-xx\`。若发现设计或业务规则不可行，带 \`rework_reason\` 回到 \`story\` 或 \`open\`。`,
        `2. 需求复杂或变更风险较高时，建议请独立子代理对照 \`spec.md\`（\`AC-xx\`）、\`story.md\`、真实 \`git diff\` 和测试结果，检查实现一致性及代码质量。发现偏差先修复并复测，可以用 \`record_review_evidence(kind="design_consistency_review", ...)\` 登记。`,
        `3. 只暂存并提交本单的业务代码和测试，提交信息带 \`[${ticket}][${state.config.单号类型}]\`。完成干净提交即可推送工作分支。全部完成后调 \`advance_stage(target="external_verify", summary="...")\` 并结束本轮。宿主确认推送后，首次创建 MR 时才请责任人填写标题。已有 MR 时宿主更新推送并触发流水线。`,
      ].join("\n");

    case "feedback_triage":
      return [
        header,
        `1. 用 \`task_context(view="feedback")\` 或 \`task_pipeline\` 核实流水线告警、工作台批注或 MR 检视意见，修复后实际复测，用 \`task_feedback_reply\` 逐条登记处理结果。`,
        `2. 如果反馈改变了业务验收条件或架构设计，带 \`rework_reason\` 回到 \`open\` 或 \`story\` 更新文档。`,
        `3. 有代码变更时干净提交，可按需推送，再调 \`advance_stage(target="external_verify", summary="...")\` 交宿主复验。若没有代码变更且反馈都已处理，调 \`advance_stage(target="delivery_watch", summary="...")\`。`,
      ].join("\n");

    case "external_verify":
    case "delivery_watch":
      return [
        header,
        "",
        "当前阶段由 Cloud 宿主执行推送、流水线验证与合入监控。收到修改意见时先处理并回复，有代码改动则提交后交给宿主复验；没有新改动时结束本轮。",
      ].join("\n");

    case "end":
      return `${header}\n\n本任务已交付完成并合入。`;
  }
}

const ANALYSIS_FILES = ["story.md", "architecture.semantic.json", "requirement-graph.json"] as const;

export function createTsAnalysisOutputTool(cwd: string, ticket: string, assertActive: () => void) {
  return {
    name: "save_requirement_analysis",
    label: "保存需求分析材料",
    description: "保存需求分析的 Story、架构图源或拆分清单。每次提交一个文件的完整正文。",
    parameters: Type.Object({ file: Type.Union(ANALYSIS_FILES.map(file => Type.Literal(file))),
      content: Type.String({ minLength: 1, maxLength: 512 * 1024 }) }),
    execute: async (_callId: string, args: { file: typeof ANALYSIS_FILES[number]; content: string }) => {
      assertActive();
      if (!ANALYSIS_FILES.includes(args.file) || !args.content.trim() || Buffer.byteLength(args.content) > 512 * 1024) {
        throw new Error("请提交允许保存的分析材料及完整正文，单个文件最多 512 KiB");
      }
      writeTaskMaterial(cwd, [".mae-flow-work", assertSafeTicketSegment(ticket), args.file], args.content);
      return { content: [{ type: "text" as const, text: `已保存 ${args.file}` }], isError: false };
    },
  };
}

export function reviewEvidenceFilePath(cwd: string, ticket: string): string {
  return join(cwd, ".mae-flow-work", assertSafeTicketSegment(ticket), "review-evidence.jsonl");
}

export function readReviewEvidenceRecords(cwd: string, ticket?: string, workspace?: string): ReviewEvidenceRecord[] {
  const records = new Map<string, ReviewEvidenceRecord>();
  const collect = (read: () => string) => {
    try {
      for (const line of read().split("\n")) {
        if (!line.trim()) continue;
        try {
          const record = JSON.parse(line) as ReviewEvidenceRecord;
          if (record && typeof record.id === "string" && typeof record.at === "string"
              && typeof record.kind === "string" && typeof record.summary === "string" && Array.isArray(record.findings)) {
            records.set(record.id, record);
          }
        } catch { /* 保留其他可读的检视记录。 */ }
      }
    } catch { /* 旧任务可能只保留其中一处记录。 */ }
  };
  const legacyTicket = ticket ?? readTsFlowState(cwd)?.config.单号;
  if (legacyTicket) collect(() => readTaskMaterial(cwd, [".mae-flow-work", assertSafeTicketSegment(legacyTicket), "review-evidence.jsonl"]));
  if (workspace && workspace !== cwd) {
    collect(() => readTaskMaterial(tsHostProofDirectory({ workspace, cwd }), ["review-evidence.jsonl"]));
  }
  return [...records.values()].sort((a, b) => a.at.localeCompare(b.at));
}

export interface RequirementFlowToolRuntime {
  cwd: string;
  workspace?: string;
  taskId: string;
  afterGitWrite?: (paths: readonly string[]) => void | Promise<void>;
  assertActive?: () => void;
  trackWrite?: <T>(work: () => Promise<T>) => Promise<T>;
  checkStageConfirmation?: (step: TsConfirmationStep, reworkGeneration: number) =>
    { ok: true } | { ok: false; reason: string };
  onStateChanged?: (state: TsRequirementFlowState) => void;
  onStageAdvanced?: (
    state: TsRequirementFlowState,
    from: TsRequirementStep,
    to: TsRequirementStep,
  ) => void;
}

function requiredStageMaterials(from: TsRequirementStep): string[] {
  switch (from) {
    case "grill": return ["survey.md", "decisions.md"];
    case "open": return ["spec.md"];
    case "story": return ["story.md", "implementation.md"];
    default: return [];
  }
}

function missingStageMaterials(cwd: string, state: TsRequirementFlowState): string[] {
  return requiredStageMaterials(state.current).flatMap(file => {
    const path = `.mae-flow-work/${state.config.单号}/${file}`;
    try {
      if (readFileSync(join(cwd, path), "utf8").trim()) return [];
    } catch {
      // 缺失或无法读取的文件均需补齐。
    }
    return [`非空的 ${path}`];
  });
}

async function deliveryGitGap(cwd: string, state: TsRequirementFlowState,
  afterGitWrite?: (paths: readonly string[]) => void | Promise<void>): Promise<string | undefined> {
  const run = (args: string[]) => runSafeWorktreeGitAsync(cwd, args, { timeoutMs: 15_000 });
  const git = async (args: string[]) => {
    const result = await run(args);
    if (result.status !== 0) throw new Error(`git ${args[0]}：${result.stderr.trim() || result.error?.message || "执行失败"}`);
    return result.stdout;
  };
  try {
    try { healPlatformToolGitignoreDirt(cwd); }
    finally { await afterGitWrite?.([".gitignore"]); }
    const baseline = state.config.基线分支;
    let baseSha: string | undefined;
    for (const ref of [baseline, `origin/${baseline}`]) {
      const resolved = await run(["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]);
      if (resolved.status === 1) continue;
      if (resolved.status !== 0) throw new Error(`无法读取基线 ${ref}：${resolved.stderr.trim() || resolved.error?.message || "git rev-parse 执行失败"}`);
      baseSha = resolved.stdout.trim();
      break;
    }

    const head = (await git(["rev-parse", "--verify", "HEAD"])).trim();
    const mergeBase = baseSha ? (await git(["merge-base", baseSha, head])).trim() : undefined;
    const [staged, committed, history, tracked] = await Promise.all([
      git(["diff", "--cached", "--name-only", "--no-renames", "-z", "--"]),
      mergeBase
        ? git(["diff", "--name-only", "--no-renames", "-z", `${mergeBase}..${head}`, "--"])
        : git(["show", "--format=", "--name-only", "--no-renames", "--first-parent", "-m", "-z", head, "--"]),
      // A later deletion does not remove earlier commits from a push.
      baseSha && mergeBase !== head
        ? git(["log", "--full-history", "-m", "--format=", "--name-only", "--no-renames", "-z",
          `${baseSha}..${head}`, "--", ".mae-flow*"])
        : "",
      git(["status", "--porcelain=v1", "--no-renames", "--untracked-files=no", "-z"]),
    ]);
    const isRuntimePath = (path: string) => path.startsWith(".mae-flow");
    const runtimePaths = [...new Set([staged, committed, history].flatMap(paths => paths.split("\0")).filter(isRuntimePath))];
    if (runtimePaths.length) {
      return `Git 暂存区或待交付提交包含运行文件：${runtimePaths.join("、")}。请用 git rm -r --cached -- '.mae-flow*' 取消跟踪并保留本地文件；已进入提交的文件须 amend 或整理相关提交后再推进。`;
    }
    const dirty = tracked.split("\0").filter(Boolean).map(entry => entry.slice(3)).filter(path => !isRuntimePath(path));
    if (dirty.length) {
      return `以下已跟踪或暂存的业务文件尚未提交：${dirty.join("、")}。请先 git commit 本单业务代码与单测。`;
    }
    // HEAD is the merge base exactly when the working branch has no commits ahead.
    if (state.current === "build" && mergeBase === head) {
      return `当前分支相对基线 ${baseline} 没有新增提交。请先提交本单业务代码与单测。`;
    }
  } catch (error) {
    return `无法完成交付前的 Git 检查，请核对仓库与基线后重试。${error instanceof Error ? error.message : String(error)}`;
  }
  return undefined;
}

/**
 * 为 iCode 暴露两个极简原生 MCP 工具：
 * 1. `advance_stage`：登记阶段变更并交接下一轮工作；
 * 2. `record_review_evidence`：结构化记录 Critic / Story 检视 / 设计一致性检视结论（替代 Claude Code 专属 Hook 嗅探）。
 */
export function createRequirementFlowTools(runtime: RequirementFlowToolRuntime) {
  const trackWrite = runtime.trackWrite ?? (work => work());
  const advanceStage = {
    name: "advance_stage",
    label: "推进交付阶段",
    description:
      "完成本阶段工作及必要确认后推进交付。需要修订上游 Spec 或 Story 时，带 rework_reason 回退。"
      + "处理反馈后，有代码改动进入 external_verify，无代码改动进入 delivery_watch。",
    parameters: Type.Object({
      target: Type.Union(ADVANCE_TARGETS.map(step => Type.Literal(step))),
      summary: Type.String({ description: "本阶段完成摘要（1~3 句，说明关键产出与验证事实）" }),
      rework_reason: Type.Optional(Type.String({ description: "回退到上游阶段（如 story->open、build->story/open、feedback_triage->story/open）时的具体返工原因" })),
    }),
    execute: async (_callId: string, args: { target: TsRequirementStep; summary: string; rework_reason?: string }) => trackWrite(async () => {
      runtime.assertActive?.();
      const reject = (text: string) => ({ content: [{ type: "text" as const, text }], isError: true });
      if (!ADVANCE_TARGETS.includes(args.target)) {
        return reject(`advance_stage 的 target 必须是 ${ADVANCE_TARGETS.join(" / ")}。`);
      }
      let state = readTsFlowState(runtime.cwd);
      if (!state) {
        return reject("未找到当前任务的 TS 流程状态（.mae-flow.json）。");
      }
      const from = state.current;
      const spec = TS_REQUIREMENT_STAGES[from];
      if (!spec.allowedNext.includes(args.target)) {
        return reject(`不能从当前阶段 ${from}（${spec.title}）直接跳到 ${args.target}。允许的下一步：${spec.allowedNext.join(" / ") || "无"}。`);
      }

      const rankChange = STAGE_RANK[args.target] - STAGE_RANK[from];
      if (rankChange < 0) {
        const reason = typeof args.rework_reason === "string" ? args.rework_reason.trim() : "";
        if (!reason) {
          return reject(`从 ${from} 回退到 ${args.target} 必须填写非空的 rework_reason，说明上游 Spec 或 Story 为什么需要修改。`);
        }
        const rework = { from, to: args.target, reason, at: new Date().toISOString() };
        state.last_rework = rework;
        (state.rework_history ??= []).push(rework);
      } else {
        const missing = missingStageMaterials(runtime.cwd, state);
        if (missing.length) return reject(`推进到 ${args.target} 前还缺少：\n- ${missing.join("\n- ")}`);
        if (from === "open" || from === "story") {
          const generation = state.rework_history?.length ?? 0;
          const confirmation = runtime.checkStageConfirmation?.(from, generation)
            ?? checkTsStageConfirmation([], from, generation, () => false);
          if (!confirmation.ok) return reject(confirmation.reason);
        }
        if (args.target === "external_verify") {
          const gap = await deliveryGitGap(runtime.cwd, state, async paths => {
            runtime.assertActive?.();
            await runtime.afterGitWrite?.(paths);
            runtime.assertActive?.();
          });
          runtime.assertActive?.();
          if (gap) return reject(gap);
          // Push and pipeline observations can add evidence while the Git checks run.
          const latest = readTsFlowState(runtime.cwd);
          if (!latest || latest.current !== from || latest.rework_history?.length !== state.rework_history?.length) {
            return reject("Git 检查期间交付阶段已变更。请核对当前阶段后重新推进。");
          }
          state = latest;
        }
        if (rankChange > 0) delete state.last_rework;
      }

      runtime.assertActive?.();
      state.current = args.target;
      writeTsFlowState(runtime.cwd, state);
      runtime.onStateChanged?.(state);
      runtime.assertActive?.();
      runtime.onStageAdvanced?.(state, from, args.target);

      const toTitle = TS_REQUIREMENT_STAGES[args.target].title;
      const next = args.target === "external_verify"
        ? "【交接宿主】由 Cloud 宿主接手续推和权威流水线验证，首次建 MR 时会要求填写标题。"
        : args.target === "delivery_watch"
          ? "【交接宿主】由 Cloud 宿主继续等待检视与合入。"
          : `【独立轮次交接】Cloud 宿主将在新一轮 Turn 注入「${toTitle}」阶段指引。`;
      return {
        content: [{
          type: "text" as const,
          text: `已从 ${from} ${rankChange < 0 ? "回退到" : "推进到"} ${args.target}（${toTitle}）。\n\n${next}请用 1~2 句话总结本轮并立即结束发言。`,
        }],
        isError: false,
      };
    }),
  };

  const recordReviewEvidence = {
    name: "record_review_evidence",
    label: "登记独立检视结论",
    description:
      "在完成 Grill Critic、Story 联合设计检视或编码后的设计与实现一致性检视后，将真实检视结论结构化落盘，供交付报告和交付改进分析直接读取。",
    parameters: Type.Object({
      kind: Type.Union([
        Type.Literal("grill_critic"),
        Type.Literal("story_review"),
        Type.Literal("design_consistency_review"),
      ]),
      verdict: Type.Union([
        Type.Literal("clear"),
        Type.Literal("issues_fixed"),
        Type.Literal("gaps_noted"),
      ]),
      summary: Type.String({ description: "本次独立检视的核心结论与核对范围" }),
      findings: Type.Optional(Type.Array(Type.String(), { description: "发现的具体问题及处置结果（无问题可省略）" })),
    }),
    execute: async (
      _callId: string,
      args: {
        kind: ReviewEvidenceRecord["kind"];
        verdict: ReviewEvidenceRecord["verdict"];
        summary: string;
        findings?: string[];
      },
    ) => trackWrite(async () => {
      runtime.assertActive?.();
      await runtime.afterGitWrite?.([]);
      runtime.assertActive?.();
      const state = readTsFlowState(runtime.cwd);
      if (!runtime.workspace) throw new Error("检视记录缺少独立的任务数据目录");
      const root = tsHostProofDirectory({ workspace: runtime.workspace, cwd: runtime.cwd }, true);
      const file = join(root, "review-evidence.jsonl");
      assertRegularMaterial(file);
      const headSha = currentGitHead(runtime.cwd);
      const record: ReviewEvidenceRecord = {
        id: `rev-${randomUUID().slice(0, 8)}`,
        at: new Date().toISOString(),
        step: state?.current ?? "unknown",
        kind: args.kind,
        verdict: args.verdict,
        summary: args.summary.trim(),
        findings: (args.findings ?? []).map((item) => item.trim()).filter(Boolean),
        ...(headSha ? { head_sha: headSha } : {}),
      };
      const fd = openSync(file, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o600);
      try { appendFileSync(fd, JSON.stringify(record) + "\n", "utf8"); }
      finally { closeSync(fd); }

      return {
        content: [{
          type: "text" as const,
          text: `已保存本次检视结论（${args.kind} · ${args.verdict}）。`,
        }],
        isError: false,
      };
    }),
  };

  return [advanceStage, recordReviewEvidence] as const;
}

// ---- 宿主交付与持续检视 TS 原生状态推进（替代 Python kernelDelivery CLI） ----

const PIPELINE_DIMENSIONS = { compile: "COMPILE", ut_run: "UT", codecheck: "CODECHECK" } as const;

export function requiredTsPipelineDimensions(contract: Record<string, unknown> = {}): string[] {
  const configured = Object.entries(PIPELINE_DIMENSIONS)
    .filter(([key]) => String(contract[key] ?? "").trim().toLowerCase() === "pipeline")
    .map(([, dimension]) => dimension);
  return contract.continuous_review === true || !configured.length ? Object.values(PIPELINE_DIMENSIONS) : configured;
}

function normalizeCheckDimension(name: string): string {
  const upper = name.trim().toUpperCase();
  if (/CODE[ _-]?CHECK|(?:^|[^A-Z])LINT(?:$|[^A-Z])/.test(upper)) return "CODECHECK";
  if (/(?:^|[^A-Z])(?:UT|UNIT[ _-]?TEST|TEST)(?:$|[^A-Z])/.test(upper)) return "UT";
  if (/(?:^|[^A-Z])(?:COMPILE|BUILD)(?:$|[^A-Z])/.test(upper)) return "COMPILE";
  return upper;
}

const CHECK_PRIORITY = { passed: 0, unknown: 1, running: 2, failed: 3 } as const;
type CheckStatus = keyof typeof CHECK_PRIORITY;

function normalizeCheckStatus(status: string): CheckStatus {
  const low = status.trim().toLowerCase();
  if (["success", "passed", "pass", "ok", "green"].includes(low)) return "passed";
  if (["failed", "fail", "error", "red", "canceled", "cancelled"].includes(low)) return "failed";
  if (low === "pending" || low === "running") return "running";
  return "unknown";
}

export function recordTsPipelineEvidence(input: {
  cwd: string;
  workspace?: string;
  taskId?: string;
  sha: string;
  status: "success" | "failed";
  checks?: TsPipelineCheck[];
  source?: string;
  url?: string;
}): {
  verdict: "PASS" | "RED" | "INCOMPLETE";
  sha: string;
  reason?: string;
  checks: Record<string, { status: string; sha: string; name?: string; detail?: string; url?: string }>;
} | undefined {
  const state = readTsFlowState(input.cwd);
  if (!state) return undefined;

  const required = input.workspace && input.taskId ? Object.values(PIPELINE_DIMENSIONS)
    : requiredTsPipelineDimensions(state.execution_contract);
  const checksMap: Record<string, { status: CheckStatus; sha: string; name?: string; detail?: string; url?: string }> = Object.create(null);
  for (const item of input.checks ?? []) {
    const label = item.dimension ?? item.name ?? item.job ?? "";
    if (!label) continue;
    const dim = normalizeCheckDimension(label);
    const status = normalizeCheckStatus(item.status);
    const previous = checksMap[dim];
    if (previous && CHECK_PRIORITY[previous.status] >= CHECK_PRIORITY[status]) continue;
    checksMap[dim] = {
      status,
      sha: input.sha,
      name: item.job ?? item.name ?? item.dimension,
      ...(item.detail ? { detail: item.detail } : {}),
      ...(item.url ? { url: item.url } : {}),
    };
  }
  const statuses = Object.values(checksMap).map(check => check.status);
  const verdict = input.status === "failed" || statuses.includes("failed") ? "RED"
    : !statuses.includes("running") && required.every(dim => checksMap[dim]?.status === "passed") ? "PASS"
    : "INCOMPLETE";
  const reason = `${{ PASS: "权威流水线已通过", RED: "权威流水线未通过", INCOMPLETE: "等待流水线检查结果" }[verdict]}@${input.sha.slice(0, 12)}`;

  state.quality.external_verification = {
    verdict,
    sha: input.sha,
    required,
    checks: checksMap,
    ...(input.source ? { source: input.source } : {}),
    ...(input.url ? { url: input.url } : {}),
    recorded_at: new Date().toISOString(),
    reason,
  };

  if (verdict === "PASS" && state.current === "external_verify") {
    state.current = "delivery_watch";
  }
  if (input.workspace && input.taskId) {
    writeTsProof({ cwd: input.cwd, workspace: input.workspace, taskId: input.taskId }, "pipeline", { sha: input.sha, verdict });
  }
  writeTsFlowState(input.cwd, state);
  return { verdict, sha: input.sha, reason, checks: { ...checksMap } };
}

export function recordTsPublishedPush(
  cwd: string,
  receipt: { sha: string; ref: string; remote: string },
): KernelDeliveryRecord | undefined {
  const state = readTsFlowState(cwd);
  if (!state) return undefined;
  const previous = state.delivery_loop.published_pushes.at(-1);
  const repeated = previous?.sha === receipt.sha && previous.ref === receipt.ref && previous.remote === receipt.remote;
  if (!repeated) state.delivery_loop.published_pushes.push({ ...receipt, recorded_at: new Date().toISOString() });
  if (!repeated || state.delivery_loop.published?.sha !== receipt.sha) {
    state.delivery_loop.published = { sha: receipt.sha };
    writeTsFlowState(cwd, state);
  }
  return {
    schema: "mae-flow-delivery-loop/1",
    idempotent: repeated,
    current: state.current,
    sha: receipt.sha,
    status: "published",
  };
}

export function openTsFeedbackBatch(cwd: string, batch: KernelFeedbackBatch): KernelDeliveryRecord | undefined {
  const state = readTsFlowState(cwd);
  if (!state) return undefined;
  if (state.delivery_loop.active_batch?.batch_id === batch.batch_id) {
    return {
      schema: "mae-flow-delivery-loop/1",
      idempotent: true,
      current: state.current,
      batch_id: batch.batch_id,
      status: "open",
    };
  }
  if (state.delivery_loop.active_batch) {
    state.delivery_loop.history.push(state.delivery_loop.active_batch);
  }
  state.delivery_loop.active_batch = {
    batch_id: batch.batch_id,
    base_sha: batch.base_sha,
    opened_at: batch.opened_at,
    items: batch.items,
    from_step: state.current === "feedback_triage" ? undefined : state.current,
    status: "repairing",
  };
  state.current = "feedback_triage";
  state.terminal = false;
  writeTsFlowState(cwd, state);
  return {
    schema: "mae-flow-delivery-loop/1",
    idempotent: false,
    current: state.current,
    batch_id: batch.batch_id,
    status: "open",
  };
}

export function recordTsFeedbackResult(input: {
  cwd: string;
  batchId: string;
  changed: boolean;
  results: KernelFeedbackResultItem[];
}): KernelDeliveryRecord | undefined {
  const state = readTsFlowState(input.cwd);
  if (!state) return undefined;
  const active = state.delivery_loop.active_batch;
  const previous = state.delivery_loop.history.find(batch => batch.batch_id === input.batchId);
  const feedbackStatus = (batch?: TsFeedbackBatch) => batch?.status === "addressed" ? "awaiting_verification" : batch?.status;
  if (active?.batch_id !== input.batchId) {
    if (!previous) throw new Error("未找到对应的反馈批次");
    return { schema: "mae-flow-delivery-loop/1", idempotent: true, current: state.current,
      batch_id: input.batchId, status: feedbackStatus(previous) };
  }
  {
    active.results = input.results;
    active.status = input.results.some(result => result.status === "needs_human") ? "needs_human"
      : input.changed || active.items.some(item => feedbackRequiresSourceAcceptance(item.source)) ? "addressed" : "closed";
    active.resolution = { status: feedbackStatus(active)!, changed: input.changed, results: input.results,
      summary: input.results.map(result => result.summary).filter(Boolean).join("；"),
      ...(input.changed ? { commit_sha: currentGitHead(input.cwd) } : {}) };
    state.delivery_loop.history.push(active);
    state.delivery_loop.active_batch = undefined;
  }
  if (!input.changed && state.current === "feedback_triage") {
    state.current = "delivery_watch";
  }
  writeTsFlowState(input.cwd, state);
  return {
    schema: "mae-flow-delivery-loop/1",
    idempotent: false,
    current: state.current,
    batch_id: input.batchId,
    status: feedbackStatus(active),
  };
}

export function tsWorkspaceReviewBatches(state: TsRequirementFlowState): TsFeedbackBatch[] {
  const { history, batches, active_batch } = state.delivery_loop;
  return [...new Map([...(batches ?? []), ...(history ?? []), ...(active_batch ? [active_batch] : [])]
    .map(batch => [batch.batch_id, batch])).values()].filter(batch =>
    !!batch.items?.length && batch.items.every(item => item.source === "workspace")
    && (!batch.status || ["queued", "repairing", "needs_human", "awaiting_verification", "addressed", "deferred"].includes(batch.status)));
}

export function closeTsWorkspaceFeedback(input: { cwd: string; batchIds: string[] }): KernelDeliveryRecord | undefined {
  const state = readTsFlowState(input.cwd);
  if (!state) return undefined;
  const loop = state.delivery_loop;
  const requested = new Set(input.batchIds);
  const batches = state.current === "end" ? [] : tsWorkspaceReviewBatches(state).filter(batch => requested.has(batch.batch_id));
  const closedAt = new Date().toISOString();
  for (const batch of batches) {
    batch.status = "closed";
    batch.closed_at = closedAt;
    const eventId = `feedback-owner-closed:${batch.batch_id}`;
    if (!loop.close_events.some(event => event.event_id === eventId)) {
      loop.close_events.push({ reason: "workspace-resolution", event_id: eventId,
        sha: batch.base_sha ?? "", closed_at: closedAt });
    }
  }
  if (loop.active_batch?.status === "closed") {
    const active = loop.active_batch;
    loop.history.push(active);
    delete loop.active_batch;
    if (state.current === "feedback_triage") {
      const head = currentGitHead(input.cwd);
      state.current = active.base_sha === head ? active.from_step ?? "delivery_watch" : "external_verify";
    }
  }
  if (batches.length) writeTsFlowState(input.cwd, state);
  return { schema: "mae-flow-delivery-loop/1", current: state.current, idempotent: !batches.length, status: "closed" };
}

export function correctTsTicket(input: { cwd: string; correction: Record<string, unknown> }): KernelDeliveryRecord | undefined {
  const state = readTsFlowState(input.cwd);
  if (!state) return undefined;
  const { old_ticket, ticket, branch, old_branch, sha_map } = input.correction;
  if (typeof ticket !== "string" || !ticket || (state.config.单号 !== old_ticket && state.config.单号 !== ticket)) {
    throw new Error("纠正单号与当前任务不一致");
  }
  assertSafeTicketSegment(ticket);
  const idempotent = state.config.单号 === ticket && state.ticket === ticket;
  if (!idempotent) {
    const replacements: Record<string, string> = { ...(sha_map as Record<string, string> | undefined) };
    if (typeof branch === "string" && typeof old_branch === "string") {
      replacements[old_branch] = branch;
      replacements[`refs/heads/${old_branch}`] = `refs/heads/${branch}`;
    }
    state.quality = mapCorrectionReferences(state.quality, replacements);
    const loop = state.delivery_loop;
    loop.active_batch = mapCorrectionReferences(loop.active_batch, replacements);
    loop.published_pushes = mapCorrectionReferences(loop.published_pushes, replacements);
    state.ticket = state.config.单号 = ticket;
    if (typeof branch === "string" && branch) state.config.分支名 = branch;
    writeTsFlowState(input.cwd, state);
  }
  return { schema: "mae-flow-delivery-loop/1", current: state.current, idempotent, status: "ticket-corrected" };
}

export function adoptTsDeliveryWatch(cwd: string, migrationId: string): KernelDeliveryRecord | undefined {
  const state = readTsFlowState(cwd);
  if (!state) return undefined;
  if (state.current !== "end") state.current = "delivery_watch";
  writeTsFlowState(cwd, state);
  return {
    schema: "mae-flow-delivery-loop/1",
    idempotent: true,
    current: state.current,
    migration_id: migrationId,
    status: "watching",
  };
}

export function controlTsFeedback(input: {
  cwd: string;
  target: string;
  actor: string;
  requestId: string;
  reason: string;
  feedbackId?: string;
}): KernelDeliveryRecord | undefined {
  const state = readTsFlowState(input.cwd);
  if (!state) return undefined;
  const at = new Date().toISOString();
  if (input.feedbackId && state.delivery_loop.active_batch) {
    state.delivery_loop.active_batch.deferred = [
      ...(state.delivery_loop.active_batch.deferred ?? []),
      { feedback_id: input.feedbackId, reason: input.reason, actor: input.actor, request_id: input.requestId, at },
    ];
  } else {
    state.delivery_loop.target = {
      target: input.target,
      actor: input.actor,
      request_id: input.requestId,
      reason: input.reason,
      at,
    };
  }
  writeTsFlowState(input.cwd, state);
  return {
    schema: "mae-flow-delivery-loop/1",
    idempotent: false,
    current: state.current,
    status: "controlled",
  };
}

export function closeTsDelivery(input: {
  cwd: string;
  sha: string;
  eventId: string;
  workspace?: string;
  taskId?: string;
  mrUrl?: string;
  mrId?: string | number;
}): KernelDeliveryRecord | undefined {
  const state = readTsFlowState(input.cwd);
  if (!state) return undefined;
  if (input.workspace && input.taskId) {
    if (!input.sha.trim() || !input.eventId.trim()) {
      throw new Error("平台合入记录缺少提交或事件编号");
    }
    writeTsProof({ cwd: input.cwd, workspace: input.workspace, taskId: input.taskId }, "close",
      { sha: input.sha, event_id: input.eventId, mr_url: input.mrUrl, mr_id: input.mrId });
  }
  const duplicate = state.delivery_loop.close_events.some((e) => e.event_id === input.eventId);
  if (!duplicate) {
    state.delivery_loop.close_events.push({
      reason: "merged",
      sha: input.sha,
      event_id: input.eventId,
      closed_at: new Date().toISOString(),
    });
  }
  state.current = "end";
  state.terminal = true;
  writeTsFlowState(input.cwd, state);
  return {
    schema: "mae-flow-delivery-loop/1",
    idempotent: duplicate,
    current: "end",
    sha: input.sha,
    event_id: input.eventId,
    status: "closed",
  };
}

/** TS 引擎状态核验（由宿主自身直接落盘，无需拉起 Python 验签进程）。 */
export function attestTsFlowState(state: Record<string, any> | undefined,
  context?: Partial<TsAttestationTrust> & { cwd?: string; lifecycle?: readonly string[] }): {
  lifecycle: boolean;
  activeBatch: boolean;
  feedbackLoop: boolean;
} | undefined {
  if (state?.engine !== "ts") return undefined;
  const close = Array.isArray(state.delivery_loop?.close_events)
    ? state.delivery_loop.close_events.at(-1) : undefined;
  const pipeline = state.quality?.external_verification;
  const hasClose = close?.reason === "merged" && typeof close.sha === "string" && Boolean(close.sha.trim());
  let lifecycle = state.current === "end" ? hasClose : state.current === "delivery_watch" ? pipeline?.verdict === "PASS" : true;
  if (context?.lifecycle?.length) {
    const proofContext = context.workspace && context.taskId
      ? { cwd: context.cwd, workspace: context.workspace, taskId: context.taskId } : undefined;
    if (context.lifecycle.includes("close")) {
      const proof = proofContext && readTsProof(proofContext, "close");
      const url = context.expectedMr?.url?.trim();
      const id = String(context.expectedMr?.id ?? "").trim();
      const conflict = (url && proof?.mr_url && url !== proof.mr_url)
        || (id && proof?.mr_id !== undefined && id !== String(proof.mr_id));
      const eventBindsMr = proof && [url, id].some(key => key
        && proof?.event_id === `mr-merged:${context.taskId}:${encodeURIComponent(key)}:${proof.sha}`);
      lifecycle = lifecycle && Boolean(hasClose && proof && proof.sha === close.sha && proof.event_id === close.event_id
        && !conflict && ((url && url === proof.mr_url) || (id && id === String(proof.mr_id ?? "")) || eventBindsMr));
    }
    if (context.lifecycle.includes("pipeline-record")) {
      const proof = proofContext && readTsProof(proofContext, "pipeline");
      lifecycle = lifecycle && Boolean(proof && proof.sha === pipeline?.sha && proof.verdict === pipeline?.verdict);
    }
  }
  return { lifecycle, activeBatch: Boolean(state.delivery_loop?.active_batch), feedbackLoop: Boolean(state.delivery_loop) };
}
