import { deliveryMrIid } from "./mrImportTypes.ts";
import { resolve } from "node:path";
import type { PipelineRun } from "./pipelineClient.ts";
import type { TaskSummary } from "./taskSummary.ts";

/** Identifies the remote publication to which a task observation belongs. */
export interface PublicationScope {
  generation: string;
  repo: string;
  ref: string;
  sha: string;
  mr?: string;
}

export function publicationScope(summary: TaskSummary, call?: { repo?: string }): PublicationScope {
  const delivery = summary.delivery;
  return {
    generation: summary.delivery_generation ?? "initial",
    repo: summary.repo_url ?? delivery?.git_push?.url ?? call?.repo ?? "",
    ref: delivery?.git_push?.ref ?? delivery?.source_branch ?? "",
    sha: delivery?.git_push?.sha ?? delivery?.sha ?? "",
    mr: deliveryMrIid(delivery) ?? delivery?.mr_url,
  };
}

export function sameBranchCommit(first: PublicationScope, current: PublicationScope): boolean {
  return first.sha === current.sha && first.ref === current.ref
    && first.generation === current.generation && first.repo === current.repo;
}

export function samePublication(first: PublicationScope, current: PublicationScope): boolean {
  return sameBranchCommit(first, current) && first.mr === current.mr;
}

/** Git stores local destinations as absolute paths and strips credentials from URLs. */
export function receiptTargetsRepository(url: string | undefined, configured: string | undefined): boolean {
  if (!url || !configured || url === configured) return true; // Older receipts may have no URL.
  if (!/^(?:https?|file):\/\//i.test(configured)) return url === resolve(configured);
  try {
    const remote = new URL(configured);
    remote.username = "";
    remote.password = "";
    return url === remote.toString();
  } catch { return false; }
}

export function previousPublicationRunId(summary: TaskSummary): string | undefined {
  const trigger = summary.delivery?.pipeline_trigger;
  return trigger && samePublication(trigger, publicationScope(summary, trigger))
    ? trigger.previous_run_id : undefined;
}

/** Reconcile the pending rerun with what the adapter actually did for this publication. */
export function reconcilePublicationRun(summary: TaskSummary, run: PipelineRun | undefined,
  observeOnly = false): PipelineRun | undefined {
  const delivery = summary.delivery;
  const trigger = delivery?.pipeline_trigger;
  const scope = publicationScope(summary, trigger);
  if (run && (run.is_valid === false || (run.sha && run.sha !== scope.sha))) run = undefined;
  if (!delivery || !(trigger && samePublication(trigger, scope) || observeOnly)) return run;
  if (observeOnly) {
    if (!trigger?.observe_only || trigger.previous_run_id || !samePublication(trigger, scope)) {
      delivery.pipeline_trigger = { ...scope, observe_only: true };
    }
    return run;
  }
  if (trigger?.observe_only) return run;
  return trigger?.previous_run_id && run?.pipeline_id === trigger.previous_run_id ? undefined : run;
}
