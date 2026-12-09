import { isRequirementGraphConfirmation, requirementDecisionContract, REQUIREMENT_GRAPH_APPROVE } from "./requirementDecisionContract";
import type { StepChoiceEffect } from "./kernelChoices.ts";
export { pendingReviewAnnotation } from "./annotationPending";

export const REVIEW_ADJUST = "需要调整，按检视意见继续处理";
export const STAGE_REVIEW_PREFIX = "__stage_review__:";
export const REQUIREMENT_OVERALL_ANCHOR = "需求原文整体意见";
export function isOverallReviewNote(item: { artifact: string; line: number; anchor: string }): boolean {
  return item.line === 0 && (item.artifact.startsWith(STAGE_REVIEW_PREFIX)
    || (item.artifact === "__task_requirement__" && item.anchor === REQUIREMENT_OVERALL_ANCHOR));
}
export function isFinalCodeReview(waiting?: { step?: string; question?: { purpose?: unknown } | Record<string, unknown> }): boolean {
  return waiting?.question?.purpose !== "clarification"
    && (waiting?.step === "delivery_review" || waiting?.step === "最终代码增量检视");
}

export function hasCurrentReviewReport(
  report: { status: string; available: boolean; review_waiting_id?: string } | undefined, waitingId?: string,
): boolean {
  return !!waitingId && !!report?.available && report.review_waiting_id === waitingId
    && (report.status === "completed" || report.status === "partial");
}

export interface StageReviewReply {
  waiting_id: string;
  state_version: number;
  answer: string;
}

/** 识别明确要求继续修改的检视选项。内核可让 Agent 按材料生成具体文案；
 * 暂缓、核对和提问不算返工。服务端与网页共用此判据。 */
export function isReviewAdjustmentAnswer(answer: string): boolean {
  const value = answer.replace(/\s+/g, "");
  return /先调整|仍需(?:调整|修改)|需要.*(?:调整|修改)|按(?:当前)?检视意见.*(?:调整|修改|处理)|返工/.test(value);
}

/** 自由举卡可能没有内核步骤。责任人明确要求处理检视意见时仍须携带
 * 意见正文；普通“需要调整”和否定/暂缓回答不能擅自触发批量发送。 */
export function explicitlyRequestsReviewFeedback(answer: string): boolean {
  const value = answer.replace(/\s+/g, "");
  return /检视意见/.test(value)
    && /处理|修改|修复|调整/.test(value)
    && !/不|别|勿|暂缓|稍后|先核对|先看看|是否|要不要|[?？]/.test(value);
}

/** 没有内核选项的旧审批卡，只能复用一对含义明确的通过与退回选项。 */
export function simpleApprovalOption(options: string[]): string | undefined {
  const approvals = new Set(["通过", "确认", "同意", "接受", "批准", "继续"]);
  const declines = new Set(["打回", "退回", "拒绝", "取消", "不同意", "不通过", "需要修改", "需要调整"]);
  if (options.length !== 2 || !options.some(option => declines.has(option.trim()))) return;
  return options.find(option => approvals.has(option.trim()));
}

/** 正式单题检视由流程契约提供动作。澄清、多题和已有分支保持原样。
 * 只修正完全对不上契约的模型选项，绝不把历史回答翻译成“同意”。 */
export function reviewDecisionContract(
  question: Record<string, unknown>, effects: StepChoiceEffect[], analysis = false, preserveAgentOptions = false,
): { question: Record<string, unknown>; effects: StepChoiceEffect[] } {
  question = requirementDecisionContract(question, analysis);
  if (analysis && isRequirementGraphConfirmation(question)) {
    effects = [{ key: "confirm", answers: [REQUIREMENT_GRAPH_APPROVE], allowsSourceEdit: false,
      handlesFeedback: false, closesFeedback: true }];
  }
  const items = question.questions as Array<{ question: string; options?: string[]; recommended?: string }> | undefined;
  const confirmation = effects.find(effect => effect.key === "confirm"
    && effect.closesFeedback);
  if (!confirmation || question.purpose === "clarification") return { question, effects };
  if (!Array.isArray(items) || items.length !== 1 || !Array.isArray(items[0]?.options) || !items[0].options.length) {
    return question.purpose === "confirmation" ? { question, effects }
      : { question: { ...question, purpose: "clarification" }, effects: [] };
  }
  const item = items[0];
  const canonical = confirmation.answers[0];
  if (!canonical) return { question, effects };
  const matched = item.options!.some(option => confirmation.answers.includes(option));
  // 自定义业务问题保留原选项。只有明确发起阶段确认，才可以补上契约选项。
  if (!matched && (preserveAgentOptions || question.purpose !== "confirmation")) {
    return { question: question.purpose ? question : { ...question, purpose: "clarification" }, effects: [] };
  }
  const canRequestChanges = item.options!.some(option => isReviewAdjustmentAnswer(option)
    || effects.some(effect => effect.handlesFeedback && effect.answers.includes(option)));
  let normalized = question;
  if (!matched) normalized = { ...question, questions: [{
    ...item, options: [canonical, REVIEW_ADJUST], recommended: undefined,
  }] };
  else if (!canRequestChanges) normalized = { ...question, questions: [{
    ...item, options: [...item.options!, REVIEW_ADJUST],
  }] };
  const options = (normalized.questions as typeof items)[0].options!;
  const covered = new Set(effects.filter(effect => effect.handlesFeedback)
    .flatMap(effect => effect.answers));
  const adjustmentAnswers = options.filter(option =>
    isReviewAdjustmentAnswer(option) && !covered.has(option));
  return { question: normalized, effects: adjustmentAnswers.length
    ? [...effects, { key: "review_adjust", answers: adjustmentAnswers,
      allowsSourceEdit: true, handlesFeedback: true, closesFeedback: false }]
    : effects };
}

/** 统一提交只代填明确的单题检视返工选项；不回答澄清、多题或配置问题。 */
export function annotationReviewAnswer(question: Record<string, unknown>, effects: StepChoiceEffect[],
  pushConfirmation = false, requestedAnswer?: string): Record<string, string> | undefined {
  if (question.purpose === "clarification") return;
  const contract = reviewDecisionContract(question, effects);
  const items = contract.question.questions as Array<{ question: string; options?: string[] }>;
  if (!Array.isArray(items) || items.length !== 1) return;
  const item = items[0];
  const answer = item.options?.find(option => (!requestedAnswer || option === requestedAnswer) && (pushConfirmation
    ? isReviewAdjustmentAnswer(option)
    : contract.effects.length ? contract.effects.some(effect => effect.handlesFeedback && effect.answers.includes(option))
    : explicitlyRequestsReviewFeedback(option)));
  return answer ? { [item.question]: answer } : undefined;
}

export function annotationReviewSubmission(waiting: {
  question: Record<string, unknown>; waiting_id: string; state_version: number;
}, effects: StepChoiceEffect[], push: boolean, ids: string[], actor: string, context: string, requestedAnswer?: string) {
  const selected = annotationReviewAnswer(waiting.question, effects, push, requestedAnswer);
  return selected ? { waiting_id: waiting.waiting_id, state_version: waiting.state_version,
    selected_options: selected, annotation_ids: ids, actor,
    comment: ids.length ? ["责任人提交修改意见，请按本次检视意见修改并逐条答复。", context].filter(Boolean).join("\n") : context } : undefined;
}

export async function submitAnnotationReviewDecision(input: {
  status: string;
  waiting?: { step: string; question: Record<string, unknown>; waiting_id: string; state_version: number };
  ids: string[]; actor: string; context: string; requestedAnswer?: string;
  effects(): StepChoiceEffect[];
  decide(submission: NonNullable<ReturnType<typeof annotationReviewSubmission>>): Promise<unknown>;
}): Promise<boolean> {
  if (input.status !== "waiting_for_human" || !input.waiting) return false;
  const push = ["cloud_push_confirm", "host_push_confirm"].includes(input.waiting.step);
  const submission = annotationReviewSubmission(input.waiting, push ? [] : input.effects(),
    push, input.ids, input.actor, input.context, input.requestedAnswer);
  if (!submission) return false;
  await input.decide(submission);
  return true;
}
