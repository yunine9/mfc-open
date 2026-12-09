import type { WaitingRecord } from "./humanGate.ts";

export const HOST_PUSH_CHOICE_EFFECTS = [
  { key: "confirm", answers: ["确认推送"], allowsSourceEdit: false, handlesFeedback: false, closesFeedback: false },
  { key: "adjust", answers: ["先调整"], allowsSourceEdit: true, handlesFeedback: true, closesFeedback: false },
];
export const HOST_PUSH_CONFIRM_STEP = "host_push_confirm";
export const LEGACY_HOST_PUSH_REPAIR = "用户要求调整推送，请整理后重新发起：";

const adjustments = new Set(["先调整", "需要调整代码", "需要调整代码（按清单返工）"]);

export function legacyPushAdjustmentText(waiting: WaitingRecord): string {
  const notes = (waiting.notes ?? "").trim().replace(/^小协作平台手机审批(?:[：:]\s*|$)/, "");
  const answers = [...Object.values(waiting.answers ?? {}), waiting.decision]
    .flatMap(value => value.split("\n"))
    .map(value => value.trim()).filter(value => value && !adjustments.has(value));
  return [...new Set([...answers, notes].filter(Boolean))].join("\n");
}

export function legacyPushAdjustmentSelected(waiting: WaitingRecord): boolean {
  return waiting.status === "resolved"
    && [waiting.decision, ...Object.values(waiting.answers ?? {})].some(value => adjustments.has(value.trim()));
}
