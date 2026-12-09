import { lstatSync, realpathSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { MaterializedBusinessModuleKnowledge } from "./businessModuleRuntime.ts";

export const BUSINESS_KNOWLEDGE_INDEX = ".mae-flow-work/business-modules/INDEX.md";

export const BUSINESS_KNOWLEDGE_REFERENCE = `业务知识目录：\`${BUSINESS_KNOWLEDGE_INDEX}\`。`
  + "需要业务事实时，先用 Grep 或 Bash 中的 rg/grep 按关键词检索目录，必要时带少量上下文，再按命中路径读取相关正文；"
  + "不要通读整份目录或批量加载正文。知识仅供参考，不能替代代码和验证证据。";

/** 只提供固定长度的检索入口，目录与正文留在工作区供按需读取。 */
export function businessKnowledgeContext(
  workspace: string,
  knowledge?: MaterializedBusinessModuleKnowledge,
): string | undefined {
  if (!knowledge?.entries.some(entry => entry.form !== "skill") || !knowledge.index_path) return undefined;
  try {
    const path = resolve(knowledge.index_path);
    if (path !== resolve(workspace, BUSINESS_KNOWLEDGE_INDEX)
        || !lstatSync(path).isFile()
        || !realpathSync(path).startsWith(`${realpathSync(workspace)}${sep}`)) return undefined;
    return BUSINESS_KNOWLEDGE_REFERENCE;
  } catch {
    return undefined;
  }
}
