import { isDeepStrictEqual } from "node:util";
import { getPipelineStatus, type PipelineCallBase, type PipelineRun, type PipelineStatus } from "./pipelineClient.ts";
import type { TaskSummary } from "./taskService.ts";
import { CLOSED_MR_WRITE } from "./mergeWatch.ts";
import { previousPublicationRunId, reconcilePublicationRun } from "./taskPublicationScope.ts";

export function validPushReceipt(value: unknown): value is NonNullable<NonNullable<TaskSummary["delivery"]>["git_push"]> {
  const row = value as { sha?: unknown; ref?: unknown; remote?: unknown } | undefined;
  return !!row && typeof row.sha === "string" && /^[a-f0-9]{40,64}$/i.test(row.sha)
    && typeof row.ref === "string" && row.ref.startsWith("refs/heads/") && typeof row.remote === "string" && !!row.remote;
}

/** 两条推送入口共用投影：新 SHA 只代表已推送，不继承旧运行的红绿灯。
 * last_sha 是上次派发修复锚，必须保留；在实际派出下一轮修复时才更新。 */
export function projectPushReceipt(summary: TaskSummary, receipt: NonNullable<NonNullable<TaskSummary["delivery"]>["git_push"]>): void {
  const previous = summary.delivery;
  const lastPush = previous?.git_push;
  const targetChanged = lastPush && (lastPush.ref !== receipt.ref || (
    lastPush.url && receipt.url ? lastPush.url !== receipt.url : lastPush.remote !== receipt.remote));
  summary.delivery = { ...previous, git_push: receipt, sha: receipt.sha,
    last_push_base_sha: targetChanged ? undefined
      : lastPush && lastPush.sha !== receipt.sha ? lastPush.sha : previous?.last_push_base_sha,
    ...(targetChanged || previous?.sha !== receipt.sha || (lastPush && lastPush.sha !== receipt.sha) ? {
      pipeline: undefined, pipeline_run_id: undefined, pipeline_trigger: undefined,
      pipeline_background: undefined, checks: undefined, attested: undefined,
      evidence_gap: undefined, verify_deadline: undefined,
      waiting_on: previous?.mr_state === CLOSED_MR_WRITE.mr_state ? previous.waiting_on : undefined,
    } : {}) };
}

/** A request for a new SHA must not adopt an old run returned by the adapter. */
export function observedPipelineRun(sha: string, result: PipelineRun | PipelineStatus): PipelineRun | undefined {
  const runs = "runs" in result ? result.runs : [result];
  // 同 SHA 的最近一次运行优先；后一次仍在跑或被判无效时，不能回退拿旧绿灯。
  const run = runs.filter(run => !run.sha || run.sha === sha).at(-1);
  return run && run.is_valid !== false ? { ...run, sha } : undefined;
}

/** 空结果也要保留适配层的运行方式，以便恢复旧任务的观察状态。 */
export async function readTaskPipelineRun(call: PipelineCallBase & { sha: string }) {
  const response = await getPipelineStatus(call);
  return { run: observedPipelineRun(call.sha, response), observeOnly: response.observe_only === true };
}

/** 已由其他入口记录的新运行可以继续使用，超时信息等提示文字不能用作流水线结果。 */
export function recordedPipelineRun(delivery: TaskSummary["delivery"], sha: string): PipelineRun | undefined {
  const status = delivery?.pipeline?.replace(/^(failed|running)[(（].*$/u, "$1");
  if (delivery?.sha !== sha || !delivery.pipeline_run_id
      || (status !== "success" && status !== "running" && status !== "failed")) return undefined;
  return { sha, status, pipeline_id: delivery.pipeline_run_id, ...(delivery.checks ? { checks: delivery.checks } : {}) };
}

/** 同一运行也会从进行中变成终态，逐项结果还可能晚于总体结果到达。 */
export function unchangedPipelineFacts(summary: TaskSummary): () => boolean {
  const { pipeline, pipeline_run_id, pipeline_trigger, checks } = summary.delivery ?? {};
  const originalChecks = structuredClone(checks);
  return () => summary.delivery?.pipeline_run_id === pipeline_run_id && summary.delivery?.pipeline === pipeline
    && summary.delivery?.pipeline_trigger === pipeline_trigger
    && isDeepStrictEqual(summary.delivery?.checks, originalChecks);
}

export function confirmedPipelineRun(sha: string, result: PipelineRun | PipelineStatus): PipelineRun {
  const run = observedPipelineRun(sha, result);
  if (!run) throw new Error(`尚未查到提交 ${sha} 的有效流水线记录，旧 SHA 结果不能用于本次验证`);
  return run;
}

/** Scheduling projection only: keep the old failure/receipt intact for audit. */
export function historicalPipelineFeedback(summary: TaskSummary, item: {
  source?: unknown; observed_sha?: unknown; source_id?: unknown;
}): boolean {
  const delivery = summary.delivery;
  const sha = delivery?.sha;
  const sourceSha = String(item.observed_sha || String(item.source_id ?? "").split(":")[0]);
  return item.source === "pipeline" && !!sha && !!sourceSha && sourceSha !== sha
    && delivery?.git_push?.sha === sha;
}

/** undefined 表示平台已回答没有有效运行；unavailable 表示平台未能回答。 */
export type PipelineObservation = PipelineRun | undefined | "unavailable";

/** 平台运行记录和内核结论必须属于同一次运行。旧平台可能没有运行编号。 */
export function pipelineObservation(previous: TaskSummary["delivery"], run: PipelineObservation) {
  if (run === "unavailable") {
    const status = previous?.pipeline;
    return { pipeline: !status || status === "not_found" || status === "待查询" ? "查询失败，正在重试" : status };
  }
  const outcomes = (checks: PipelineRun["checks"]) => checks?.map(check => `${check.dimension}:${check.status}`).sort();
  const checksChanged = (previous?.attested?.startsWith("PASS@") || previous?.attested?.startsWith("RED@") || previous?.evidence_gap)
    && !isDeepStrictEqual(outcomes(previous.checks), outcomes(run?.checks));
  const replaced = checksChanged || !run || run.status === "running" || previous?.pipeline_run_id !== run.pipeline_id
    || (previous?.pipeline === "success" && run.status === "failed")
    || (previous?.pipeline === "failed" && run.status === "success");
  return {
    pipeline: run?.status ?? "not_found", pipeline_run_id: run?.pipeline_id, checks: run?.checks,
    ...(replaced ? { attested: undefined, evidence_gap: undefined } : {}),
  };
}

/** Project remote facts before handing control to the shared pipeline watcher. */
export function projectPipelineRun(task: { summary: TaskSummary }, sha: string, response: PipelineObservation, background = false): PipelineRun | undefined {
  if (task.summary.delivery?.git_push?.sha !== sha) throw new Error("流水线提交与当前已推送提交不一致");
  const observation = response && response !== "unavailable"
    ? reconcilePublicationRun(task.summary, confirmedPipelineRun(sha, response)) : response;
  const unavailable = observation === "unavailable";
  const run = unavailable ? undefined : observation;
  task.summary.delivery = { ...task.summary.delivery, sha, ...pipelineObservation(task.summary.delivery, observation),
    pipeline_background: background,
    ...(background || unavailable ? {} : { skipped: undefined, stalled: undefined, stall_class: undefined, waiting_on: undefined, evidence_gap: undefined }) };
  if (background) return run; // 提前验证只记远端事实，不接管当前目标或编码状态。
  const loop = task.summary.delivery.loop;
  if (loop?.kind === "ci") loop.state = "verifying";
  task.summary.status = "verifying";
  task.summary.detail = run ? `正在验证提交 ${sha.slice(0, 8)}，旧提交的告警保留为历史记录`
    : unavailable ? `提交 ${sha.slice(0, 8)} 的流水线暂时查不到，正在重试`
    : previousPublicationRunId(task.summary) ? `尚未查到提交 ${sha.slice(0, 8)} 本次重跑的新流水线，正在继续查询`
      : `已推送 ${sha.slice(0, 8)}，尚未发现该提交的流水线，正在继续查询`;
  return run;
}

/** 修复会话 → 修复结果验证的唯一状态交接。
 *
 * mission 仍在表示专职修复 Agent 尚未完成，绝不能提前切；没有 mission
 * 且任务仍在活动交付态时，repairing 已经是旧版遗留或刚收口的陈旧值。
 * 返回是否发生转换，由调用方在自己的原子边界持久化。 */
export function enterRepairVerification(task: { summary: TaskSummary; mission?: string; pendingMainSteers?: string[]; pendingAssistantHandoff?: string }): boolean {
  const loop = task.summary.delivery?.loop;
  if (loop?.state !== "repairing" || task.mission || task.pendingMainSteers?.length || task.pendingAssistantHandoff) return false;
  if (!["queued", "running", "pausing", "verifying"]
    .includes(task.summary.status)) return false;
  loop.state = "verifying";
  task.summary.detail = task.summary.delivery?.prepush
    ? "修复会话已完成，正在验证修复后的提交"
    : "修复会话已完成，等待验证修复后的提交";
  return true;
}
