/** 问题分析只提示业务知识目录路径，目录与正文均按需检索。 */
import { BUSINESS_KNOWLEDGE_REFERENCE } from "../businessKnowledgeContext.ts";
import type { IssueSessionState } from "./state.ts";

export function businessKnowledgeLines(state: IssueSessionState): string[] {
  if (state.stage !== "analyze" || !state.business_knowledge?.entries.length) return [];
  return [
    BUSINESS_KNOWLEDGE_REFERENCE,
    "引用业务事实时把文件路径随文标注进报告。",
  ];
}
