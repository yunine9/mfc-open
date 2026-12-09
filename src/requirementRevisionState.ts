/** 需求确认卡仍保留时，Agent 可能正在处理需求文档的检视意见。 */
type TaskDecisionState = {
  status: string;
  waiting?: { step?: string } | null;
  requirement_revision?: { state?: string } | null;
};

export function requirementRevisionActive(task: TaskDecisionState): boolean {
  return task.status === "waiting_for_human"
    && task.waiting?.step === "cloud_requirement_analysis_confirm"
    && task.requirement_revision?.state === "running";
}

/** 修改完成前仍保留确认事项，但此时没有需要人作答的决定。 */
export function taskAwaitingDecision(task: TaskDecisionState): boolean {
  return task.status === "waiting_for_human" && !requirementRevisionActive(task);
}
