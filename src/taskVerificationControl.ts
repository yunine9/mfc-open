import { unchangedPipelineFacts } from "./pipelineHandoff.ts";
import type { TaskState } from "./taskService.ts";
import { hasSendableIntervention } from "./taskInterventionRuntime.ts";
import { publicationScope, samePublication } from "./taskPublicationScope.ts";

/** 人工接管、等待决定或正在编码时，流水线只更新远端事实。 */
export function verificationIsObservationOnly(task: TaskState): boolean {
  return Boolean(task.driver || task.mission || task.assistantActive || task.pendingMainSteers?.length || hasSendableIntervention(task) || task.pendingOwnerMessages?.length
    || task.summary.delivery?.takeover_remote_end
    || ["paused", "pausing", "waiting_for_human", "canceled", "completed", "failed"].includes(task.summary.status));
}

/** 等待远端响应后，只有原提交和原流水线仍有效，才可以登记结果或启动修复。 */
export function verificationOwner(task: TaskState, sha: string): () => boolean {
  const scope = publicationScope(task.summary);
  const unchanged = unchangedPipelineFacts(task.summary);
  const epoch = task.controlEpoch;
  return () => task.controlEpoch === epoch && task.summary.delivery?.sha === sha && scope.sha === sha
    && samePublication(scope, publicationScope(task.summary)) && unchanged()
    && ["verifying", "await_merge"].includes(task.summary.status) && !verificationIsObservationOnly(task);
}
