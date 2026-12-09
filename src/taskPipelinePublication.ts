import { triggerPipeline, type PipelineCallBase, type PipelineRun, type PipelineStatus } from "./pipelineClient.ts";
import { observedPipelineRun, readTaskPipelineRun, recordedPipelineRun, unchangedPipelineFacts } from "./pipelineHandoff.ts";
import type { TaskSummary } from "./taskSummary.ts";
import type { TaskDeliverySummary } from "./taskDeliverySummary.ts";
import { publicationScope, receiptTargetsRepository, reconcilePublicationRun, sameBranchCommit, samePublication } from "./taskPublicationScope.ts";
import { TaskControlError } from "./errors.ts";

export class StaleTaskPublicationError extends TaskControlError {
  constructor() { super("已推送提交或 MR 已变化，请按当前版本继续验证"); }
}

export async function requestPublishedPipeline(input: {
  summary: TaskSummary;
  call: PipelineCallBase & { sha: string };
  mode: "start" | "ensure" | "observe" | "rerun";
  recoveredReceipt?: PipelineRun;
  assertActive(): void;
  persist(): void;
  beforeTrigger?(): void;
  onTriggered?(response: PipelineStatus): void;
}): Promise<PipelineRun | undefined> {
  const { summary, call, mode } = input;
  const scope = publicationScope(summary, call);
  function assertCurrent(): TaskDeliverySummary {
    input.assertActive();
    const current = publicationScope(summary, call);
    if (!summary.delivery || scope.sha !== call.sha || !samePublication(scope, current)
        || (call.mr !== undefined && call.mr !== scope.mr)
        || (call.repo !== undefined && !receiptTargetsRepository(scope.repo, call.repo))) {
      throw new StaleTaskPublicationError();
    }
    return summary.delivery;
  }
  function reconcile(run: PipelineRun | undefined, observeOnly: boolean) {
    const delivery = assertCurrent();
    const previousTrigger = delivery.pipeline_trigger;
    const result = reconcilePublicationRun(summary, run, observeOnly);
    if (previousTrigger !== delivery.pipeline_trigger) {
      try { input.persist(); }
      catch (error) { delivery.pipeline_trigger = previousTrigger; throw error; }
    }
    return result;
  }
  async function latestObservation() {
    const recorded = recordedPipelineRun(assertCurrent(), call.sha);
    if (recorded) return recorded;
    // 旧平台没有运行编号，当前页面文字不足以重建权威结果。重新查询同一提交，避免按旧响应推进正式交付。
    const latest = await guarded(() => readTaskPipelineRun(call));
    if (!latest.superseded) return reconcile(latest.response.run, latest.response.observeOnly);
    const confirmed = recordedPipelineRun(assertCurrent(), call.sha);
    if (confirmed) return confirmed;
    throw new Error("流水线事实在核对期间再次变化，需要继续查询");
  }

  // 不同入口会同时查询一个提交。返回期间现场已经更新，旧响应和旧异常都不能覆盖它。
  async function guarded<T>(request: () => Promise<T>) {
    assertCurrent();
    const unchanged = unchangedPipelineFacts(summary);
    let response: T;
    try { response = await request(); }
    catch (error) {
      assertCurrent();
      if (!unchanged()) return { superseded: true as const };
      throw error;
    }
    assertCurrent();
    return unchanged() ? { superseded: false as const, response } : { superseded: true as const };
  }
  const requested = () => {
    const delivery = assertCurrent();
    const attempt = delivery.pipeline_trigger;
    if (!attempt || !sameBranchCommit(attempt, scope)) return false;
    // Bind an early validation once its first MR is known. A replacement MR
    // for the same branch/SHA can then start its own validation.
    if (attempt.mr === undefined && scope.mr !== undefined) {
      delivery.pipeline_trigger = { ...attempt, ...scope };
      try { input.persist(); }
      catch (error) { delivery.pipeline_trigger = attempt; throw error; }
    }
    return delivery.pipeline_trigger?.mr === scope.mr;
  };
  // Manual rerun is consumed by the same durable write as the new intent.
  const manual = mode === "rerun" && assertCurrent().pipeline === "人工重跑,待重新验证";
  const inProgress = mode !== "observe" && requested();
  const receipt = input.recoveredReceipt;
  if (!manual && (receipt || mode === "observe" || mode === "ensure" || inProgress)) {
    const current = assertCurrent();
    const staleReceipt = receipt && current.pipeline_run_id && receipt.pipeline_id !== current.pipeline_run_id;
    const result = await guarded(() => readTaskPipelineRun(call).catch(error => {
      const known = staleReceipt ? recordedPipelineRun(current, call.sha) : undefined;
      if (known) return { run: known, observeOnly: false };
      throw error;
    }));
    if (result.superseded) return latestObservation();
    const run = reconcile(result.response.run, result.response.observeOnly);
    if (staleReceipt && (!run?.pipeline_id || run.pipeline_id === receipt.pipeline_id)) return recordedPipelineRun(assertCurrent(), call.sha);
    if (run || receipt || mode === "observe" || inProgress || requested()) return run;
  }
  const previous = assertCurrent();
  const observeOnly = inProgress && previous.pipeline_trigger?.observe_only;
  const previousRunId = manual && !observeOnly && (!previous.pipeline_trigger || inProgress)
    ? previous.pipeline_run_id ?? previous.pipeline_trigger?.previous_run_id : undefined;
  const trigger = observeOnly ? { ...scope, observe_only: true as const }
    : previousRunId ? { ...scope, previous_run_id: previousRunId } : scope;
  summary.delivery = { ...previous, pipeline_trigger: trigger, ...(manual ? {
    pipeline: "not_found", pipeline_run_id: undefined, evidence_gap: undefined, attested: undefined, checks: undefined,
  } : {}) };
  try { input.persist(); }
  catch (error) { summary.delivery = previous; throw error; }
  input.beforeTrigger?.();
  const result = await guarded(() => triggerPipeline(call));
  if (result.superseded) return latestObservation();
  input.onTriggered?.(result.response);
  return reconcile(observedPipelineRun(call.sha, result.response), result.response.observe_only === true);
}
