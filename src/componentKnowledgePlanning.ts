import { readFileSync } from "node:fs";
import type { KnowledgeSearch } from "./knowledgeSearch.ts";

/** 编码前组件分析的方法正文随任务进入专门的子会话。 */
export const COMPONENT_ANALYST = "component-plan-agent";
export const componentAnalystMission = () => readFileSync(new URL("../skills/component-plan/SKILL.md", import.meta.url), "utf8").replace(/^---\n[\s\S]*?\n---\n/, "");
export const COMPONENT_PLANNING_GUIDANCE = [
  "实施时沿用已核实的调用和依赖，局部改动直接完成。已有调查且适用条件未变时复用结论，只补查受变化影响的部分。",
  "需要引入或替换组件、调整依赖，或遇到影响实现的复用取舍时，按需调用 Task(subagent_type=component-plan-agent, read_only=true)。提供受影响的工作项、已确认约束、相关代码和依赖路径、现有 implementation 路径及待判断问题。继续推进无需依赖选型结果的工作。",
  "将相关职责、适用条件、正式来源和待核实问题整合进现有 implementation。落地选型前查阅完整用法并核对当前依赖。资料不足时标明缺口，先完成已有依据的工作。",
].join("\n");

export type ComponentAnalysisContext = ReturnType<KnowledgeSearch["componentContext"]>;

export function componentAnalysisPrompt(task: string, directory?: ComponentAnalysisContext, error?: string): string {
  // 目录条目已有分页预算；失效资料的诊断也需限长，避免警告把启动上下文撑满。
  const warnings = directory?.warnings.slice(0, 3).map(warning => warning.length <= 300
    ? warning : warning.slice(0, 299).replace(/[\uD800-\uDBFF]$/, "") + "…（已省略）") ?? [];
  if (directory && directory.warnings.length > warnings.length) {
    warnings.push(`另有 ${directory.warnings.length - warnings.length} 条资料警告未展示，当前目录可能不完整。`);
  }
  const catalog = directory
    ? "【当前可查阅的组件能力目录】\n" + JSON.stringify({ ...directory, warnings })
      + "\n这是正式知识派生的候选目录，不代表本次需求需要其中任何组件。"
      + (directory.next_offset === null ? "当前目录已列完。" : `当前只展示一页；用 knowledge(action=component_context, offset=${directory.next_offset}) 继续浏览。`)
    : `【组件能力目录】${error ? "启动目录读取未完成。" : "启动目录未提供。"}用 knowledge(action=component_context) 获取；查阅不可用时如实说明知识缺口。`;
  return [componentAnalystMission(), "【本次实施任务】\n" + task, catalog].join("\n\n");
}

/** 子会话可以查知识、渲染当前任务的图。改变流程或登记修复结果只由主会话操作。 */
export function childReadTools(tools: unknown[] = []): unknown[] {
  return tools.filter(tool => !!tool && typeof tool === "object"
    && "name" in tool && (tool.name === "knowledge" || tool.name === "task_diagram_check"));
}
