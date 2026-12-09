/**
 * 合入监控的决策部分——从 taskService 绞杀式抽出的第二块(2026-09-06)。
 *
 * 这里是门禁怎么分类、监控环每一拍看到平台事实后往哪走、合入/关闭/等人
 * 时台账和通知写什么。没有轮询、没有派单、没有内核调用——那些留在
 * TaskService.watchMerge/settleMergeState 中。决策表见 tests/mergeWatch.test.ts。
 */

/** 门禁项(适配层契约形状,宿主只读这些字段)。 */
export interface GateItem {
  name: string;
  passed: boolean;
  detail?: string;
}

export interface GateView {
  mrState: "opened" | "merged" | "closed";
  gates: GateItem[];
  /** 平台报告的 MR 源提交。未合入时核对版本；已合入时登记实际版本，
   * 以平台人工合入收口，不要求它等于本任务旧验证 SHA。 */
  sourceSha?: string;
}

/** 平台上能由当前开发任务处理的技术问题。人工审批和检视意见另行展示。 */
const REPAIRABLE_GATES: Record<string, "ci" | "conflict"> = {
  conflict_passed: "conflict",
  ci_state_passed: "ci",
  codequality_passed: "ci",
};

/** 等人门禁的人话。名字缺席不影响判定(认不出=等人),只影响文案:
 * 界面上"等 approval_reviewers_required_passed"没人看得懂,而这些
 * 名字来自私有网络真实 MR(2026-08-18 selftest 实测的 19 项)。 */
export const HUMAN_GATE_TEXT: Record<string, string> = {
  resolve_discussion_passed: "等责任人处理 MR 检视意见",
  approvers_passed: "等审批",
  vote_passed: "等投票",
  work_in_progress_passed: "等摘除 WIP 标记",
  e2e_check_passed: "等 e2e 检查",
  custom_ctrl_items_passed: "等自定义门禁",
  evaluation_passed: "等评估",
  approval_approvers_required_passed: "等必需审批人审批",
  approval_reviewers_required_passed: "等必需检视人检视",
  committer_must_cast_two_votes_passed: "等提交人以外的两票",
  merge_by_self_passed: "等他人代为合入(不允许自己合自己的单)",
  merged_by_user_passed: "等有权限的人点合入(目标分支受保护)",
  mr_state_passed: "等 MR 回到可合入状态",
  no_commits_passed: "等分支上出现提交",
  branch_missing_passed: "等分支恢复(远端分支不见了)",
  // 非快进:平台要求线性历史。宿主的冲突修复走 merge(会产生合并
  // 提交),对"必须快进"的仓解不了;真解法是变基后强推,而强推是
  // 内核明令禁止的不可逆动作——所以这一项如实挂等人,交给人裁决。
  non_ff_passed: "等处理非快进(需变基,自动修复不做强推)",
};

export interface GateRepair {
  kind: "ci" | "conflict";
  gate: GateItem;
}

/** 保留平台同时报告的失败；修复顺序由处理它们的 Agent 判断。 */
export function classifyGates(gates: GateItem[]): {
  repairs: GateRepair[];
  waiting: string[];
} {
  const repairs: GateRepair[] = [];
  const waiting: string[] = [];
  for (const gate of gates) {
    if (gate.passed) continue;
    const known = REPAIRABLE_GATES[gate.name];
    if (Object.hasOwn(REPAIRABLE_GATES, gate.name)) repairs.push({ kind: known, gate });
    else waiting.push(Object.hasOwn(HUMAN_GATE_TEXT, gate.name) ? HUMAN_GATE_TEXT[gate.name] : `等 ${gate.name}`);
  }
  return { repairs, waiting };
}

export function gateRepairFacts(repairs: GateRepair[]): string {
  return repairs.map(({ gate }) => `${gate.name} 未通过${gate.detail ? `：${gate.detail}` : ""}`).join("\n");
}

/** MFC-038:平台报告的源提交与本任务验证过的 SHA 不一致就是漂移——
 * 旧绿灯、prepush 收据与人工检视全绑旧 SHA,不能背书别的代码。任一侧
 * 缺席(旧平台契约没这个字段)无法核对,按未漂移处理并由调用方留痕。 */
export function sourceShaDrift(
  verifiedSha: string | undefined,
  observedSha: string | undefined,
): { verified: string; observed: string; drifted: boolean } {
  const verified = String(verifiedSha ?? "").trim();
  const observed = String(observedSha ?? "").trim();
  return { verified, observed,
    drifted: Boolean(verified && observed && verified !== observed) };
}


export function openMrDriftReason(observed: string, verified: string): string {
  return `MR 源分支已指向未经本任务验证的提交 ${observed.slice(0, 7)}`
    + `(任务记录的是 ${verified.slice(0, 7)});已暂停自动交付`
    + "，继续监听平台合入结果。";
}

/** 监控环每一拍拿到平台事实之后往哪走。前面的退出检查(服务在停、任务已
 * 完成/取消、没有 MR)、发件箱刷新和"平台暂不可得等下一拍"是 I/O 顺序
 * 问题,留在环里。 */
export type WatchStep =
  | { kind: "wait" }
  | { kind: "settle_merged"; sourceSha?: string }
  | { kind: "settle_closed" }
  | { kind: "stall_drift"; reason: string }
  | { kind: "observe_repairs" }
  | { kind: "inspect_gates" };

export function nextWatchStep(input: {
  view: GateView;
  status: string;
  verifiedSha: string | undefined;
  pipeline?: string;
}): WatchStep {
  const { view } = input;
  if (view.mrState === "merged") {
    return { kind: "settle_merged", sourceSha: view.sourceSha };
  }
  if (view.mrState === "closed") return { kind: "settle_closed" };
  // 正在开发的任务接收同版诊断；还在等流水线时，只有冲突可能阻止运行创建。
  if (["running", "queued", "verifying"].includes(input.status)
      && !sourceShaDrift(input.verifiedSha, view.sourceSha).drifted
      && view.gates.some(gate => !gate.passed && (gate.name === "conflict_passed"
        || (input.status !== "verifying" && (gate.name === "codequality_passed"
          || (gate.name === "ci_state_passed" && input.pipeline?.startsWith("failed"))))))) {
    return { kind: "observe_repairs" };
  }
  if (input.status !== "await_merge") return { kind: "wait" };
  const drift = sourceShaDrift(input.verifiedSha, view.sourceSha);
  if (drift.drifted) {
    return { kind: "stall_drift",
      reason: openMrDriftReason(drift.observed, drift.verified) };
  }
  return { kind: "inspect_gates" };
}

/** 合入是最终抢占事件:停在途 Build-Fix / Agent / 容器,哪个没停住要
 * 点名——任务不能在"可能还有人在写"的情况下宣告完成。 */
export function stopFailures(
  cleanup: readonly PromiseSettledResult<unknown>[],
): string[] {
  return cleanup.flatMap((result, index) =>
    result.status === "rejected"
      ? [`${["Build-Fix", "Agent", "容器"][index]}停止失败:${String(result.reason)}`]
      : []);
}

/** 完成文案:合入时本地还有没推的东西要如实说,不冒充已交付。 */
export function mergedCompletionDetail(
  unpushedCommits: number,
  unpushedPaths: number,
): string {
  return unpushedCommits || unpushedPaths
    ? `MR 已合入，任务完成；合入时本地另有 ${unpushedCommits} 个未推送提交、`
      + `${unpushedPaths} 个未提交路径，已在内核 close 事件留痕，未冒充交付`
    : "MR 已合入,交付完成";
}

/** MR 被关只是需要人处理的等待态:可能误关后重开,不能替用户判死任务。 */
export const CLOSED_MR_WRITE = {
  mr_state: "已关闭",
  waiting_on: "MR 已关闭，请重新打开或由任务责任人主动停止任务",
  detail: "MR 已关闭，自动交付已停止；本地改动已保留，系统继续监听，重开后恢复未完成工作",
} as const;

export const REOPENED_MR_WRITE = {
  mr_state: "等待合入",
  waiting_on: undefined,
  detail: "MR 已重新打开，继续监听流水线与合入状态",
} as const;

/** 内核终态未对账时远端合入不能反向篡改流程真相:留在 verifying 等对账。 */
export function mergedPendingAttestationWrite(reason: string): {
  mr_state: string; waiting_on: string; detail: string;
} {
  return {
    mr_state: "已合入（内核终态待对账）",
    waiting_on: reason,
    detail: `MR 已合入，但不能标记完成：${reason}`,
  };
}

/** 关闭的是"自动修",不是"持续观察":红项如实交给人,环不退。 */
export function autoRepairDisabledText(repairs: readonly GateRepair[]): string {
  const names = repairs.map((candidate) =>
    candidate.kind === "conflict" ? "代码冲突" : candidate.gate.name === "codequality_passed" ? "代码质量门禁" : "流水线红灯");
  return `自动修复已关闭，请人工处理${[...new Set(names)].join("、")}`;
}

/** 等人名单落台账与通知的措辞。通知幂等键=门禁集合(排序后拼接):同一批
 * 等待只提醒一次,换了一批等待项才再响。 */
export function waitingWrite(waiting: readonly string[], mrUrl: string | undefined): {
  waiting_on: string | undefined;
  detail: string;
  notice?: { status: string; summary: string };
} {
  const waitingText = waiting.join("、");
  return {
    waiting_on: waitingText || undefined,
    detail: waitingText
      ? `MR 尚有待处理事项：${waitingText}` : "门禁全绿,等待合入",
    ...(waitingText ? { notice: {
      status: `waiting:${[...waiting].sort().join("+")}`,
      summary: `MR 在${waitingText},需要相关人处理`
        + (mrUrl ? `:${mrUrl}` : ""),
    } } : {}),
  };
}
