import { readFileSync } from "node:fs";
import { join } from "node:path";

export const REQUIREMENT_WORKFLOW_CURRENT_COMMAND = 'python3 ".mae-flow-work/bin/mae-flow.py" current';

/** 只读内核当前步骤；恢复提示不负责修复或初始化流程。 */
export function readRequirementWorkflowStep(workspace: string): string | undefined {
  try {
    const { current } = JSON.parse(readFileSync(join(workspace, ".mae-flow.json"), "utf8"));
    return typeof current === "string" && /^[a-z][a-z0-9_]*$/.test(current) && current !== "end"
      ? current : undefined;
  } catch {
    return undefined;
  }
}

export function requirementWorkflowRecoveryInstruction(step: string): string {
  return `【恢复需求交付】会话上下文已重建或压缩，工作区记录的当前步骤是 ${step}。恢复时必须先运行 ${REQUIREMENT_WORKFLOW_CURRENT_COMMAND}，再继续任务书里的工作。若本次恢复已取得 current 的结果，直接沿用，无需重复运行。任务书说明交付范围，不能替代当前步骤指引。沿用用户已给出的决定，只补当前步骤未完成的工作；满足该步骤的条件后，按指引调用 done，再按返回的下一步指引继续。命令报错时保留现有工作并说明错误；不要自行跳步或反复重试。`;
}
