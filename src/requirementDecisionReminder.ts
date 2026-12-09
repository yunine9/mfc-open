import type { HumanGate, WaitingRecord } from "./humanGate.ts";
import { readRequirementWorkflowStep } from "./requirementWorkflowState.ts";

const CLARIFICATION_STEPS = new Set(["grill", "grill_ask", "rf_triage"]);

const CLARIFICATION_DECISION_REMINDER = "当前步骤已发出的决定卡均已答复。"
  + "先整理用户的答复并按内核当前步骤的指引检查剩余事项。"
  + "还有需要用户决定的问题就继续澄清；达到本步完成条件后，执行内核的 done 并确认下一步再继续。";

export function clarificationDecisionReminder(
  workspace: string,
  humanGate: HumanGate,
  decision: WaitingRecord,
  stepLabel: (step: string) => string,
): string | undefined {
  const step = readRequirementWorkflowStep(workspace);
  if (!step || !CLARIFICATION_STEPS.has(step) || decision.status !== "resolved") return;
  const label = stepLabel(step);
  // 旧记录的 step 可能是展示标题，也可能是步骤 ID。
  const matchesStep = (card: WaitingRecord) => card.step === step
    || Boolean(label && card.step === label);
  if (!matchesStep(decision)) return;
  const cards = humanGate.all().filter(matchesStep);
  if (cards.some(card => card.status === "waiting")
      || !cards.some(card => card.waiting_id === decision.waiting_id && card.status === "resolved")) return;
  return CLARIFICATION_DECISION_REMINDER;
}
