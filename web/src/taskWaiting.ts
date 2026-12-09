import { taskAwaitingDecision } from "../../src/requirementRevisionState";
import { explicitlyRequestsReviewFeedback } from "../../src/reviewDecisionContract";
import { isAdjustmentAnswer, isPushConfirmation } from "./decisionSelection";
import type { TaskSummary } from "./api";

/** 返回现在可以展示的决定卡；需求文档正在修改时暂时收起。 */
export function currentTaskWaiting(task: TaskSummary) {
  return taskAwaitingDecision(task) ? task.waiting : undefined;
}

export function waitingAnswerMode(waiting: TaskSummary["waiting"]) {
  if (isPushConfirmation(waiting)) return "push";
  const step = waiting?.step;
  if (step === "cloud_split_proposal" || step === "cloud_analysis_repository") return "choice";
  if (step === "cloud_mr_description") return "mrTitle";
  const questions = waiting?.question?.questions;
  if ((step === "config_confirm" || step === "配置确认") && waiting?.question?.purpose !== "clarification"
      && questions?.some(item => item.options?.some(isAdjustmentAnswer)
        && item.options.some(answer => !isAdjustmentAnswer(answer)))) return "config";
  return "general";
}

export { isFinalCodeReview } from "../../src/reviewDecisionContract";

/** 检视返工由看板交办。旧卡没有选项定义时，只识别明确要求处理检视意见的答复。 */
export function isBoardReviewAnswer(waiting: TaskSummary["waiting"], answer: string): boolean {
  if (!waiting || waitingAnswerMode(waiting) !== "general" || waiting.question?.purpose === "clarification"
      || waiting.question?.questions?.length !== 1) return false;
  const effects = waiting.choice_effects;
  if (effects?.length) {
    return effects.some(effect => effect.closes_feedback)
      && effects.some(effect => effect.handles_feedback && effect.answers.includes(answer));
  }
  return explicitlyRequestsReviewFeedback(answer);
}

export function visibleDecisionOptions(waiting: TaskSummary["waiting"], options: string[] = []): string[] {
  return options.filter(answer => !isBoardReviewAnswer(waiting, answer));
}
