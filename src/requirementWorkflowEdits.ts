import { realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { isAgentPlatformPath } from "./agentPlatformPaths.ts";
import { readRequirementWorkflowStep, REQUIREMENT_WORKFLOW_CURRENT_COMMAND } from "./requirementWorkflowState.ts";
import { isTsRequirementFlowWorkspace } from "./requirementFlowEngine.ts";

const PRE_IMPLEMENTATION_STEPS = new Set([
  "grill_ask", "grill", "open", "design", "story_ask", "story", "hf_open", "tw_open",
]);

// 只对明确的源码路径提醒。文档、过程材料和任意 Bash 命令不作推断。
const CODE_FILE = /\.(?:c|cc|cpp|cxx|h|hh|hpp|hxx|inl|ipp|tpp|java|kt|kts|groovy|scala|py|pyi|go|rs|cs|[cm]?js|jsx|[cm]?ts|tsx|vue|svelte|html|css|scss|swift|m|mm|rb|php|proto|sql|asm|sh|bash|bat|cmd|ps1)$/i;

function isSourceEdit(workspace: string, path: unknown): boolean {
  if (typeof path !== "string" || !CODE_FILE.test(path)) return false;
  try {
    const absolute = realpathSync(resolve(workspace, path.replace(/^@/, "")));
    const scoped = relative(realpathSync(workspace), absolute);
    if (!scoped || isAbsolute(scoped) || scoped === ".." || scoped.startsWith(`..${sep}`)) return false;
    const normalized = scoped.split(sep).join("/");
    return CODE_FILE.test(normalized) && !isAgentPlatformPath(normalized)
      && !/(^|\/)(?:\.git|\.mae-flow|\.mae-flow-work|node_modules|\.venv|dist|target)\//.test(normalized);
  } catch {
    return false;
  }
}

/** 只在编辑已经成功后告知模型，同时让工具结果留在任务事件里。 */
export function createRequirementWorkflowEditNotice(workspace: string) {
  let lastObservedStep: string | undefined;
  return (tool: { name: string; path: unknown; isError: boolean }): string | undefined => {
    if (tool.isError || (tool.name !== "Edit" && tool.name !== "Write")
        || !isSourceEdit(workspace, tool.path)) return undefined;
    const step = readRequirementWorkflowStep(workspace);
    if (step === lastObservedStep) return undefined;
    lastObservedStep = step;
    if (!step || !PRE_IMPLEMENTATION_STEPS.has(step)) return undefined;
    return `【流程进度待对齐】源码编辑已执行，当前流程仍在 ${step}。`
      + (isTsRequirementFlowWorkspace(workspace)
        ? "继续实现前，请先完成当前阶段的必要产出与人工确认，并调用 advance_stage 推进到 build。"
        : `继续实现前，请运行 ${REQUIREMENT_WORKFLOW_CURRENT_COMMAND}，按指引完成当前步骤。`)
      + "沿用用户已给出的决定，只处理仍未完成的工作。";
  };
}
