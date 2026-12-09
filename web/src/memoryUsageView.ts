import type { MemoryUsageRow } from "./api";

/**
 * 知识使用记录只留真正取到内容的行。
 *
 * 每轮检索没命中、记忆检索不可用、正文读取被拒绝这类记录只是运行噪声：
 * 它们既不代表 Agent 用了知识，也不代表平台出了问题需要人处理，堆在面板里
 * 会盖住真正命中的记录。组件计划与代码检查行保留——它们本身报告结果，
 * 不是一次空的检索。
 */
export function visibleMemoryUsage(rows: MemoryUsageRow[]): MemoryUsageRow[] {
  return rows.filter((row) => {
    if (row.moment === "component_plan") {
      return (row.plan?.errors ?? 0) > 0 || (row.plan?.warnings ?? 0) > 0;
    }
    // 只有真正产生命中/需核对的组件检查才算使用记录；0 结果与未完成都不展示。
    if (row.moment === "component_check") {
      return row.status === "ready"
        && ((row.check?.findings ?? 0) > 0 || (row.check?.hints ?? 0) > 0);
    }
    // 第一次改某目录时推送的目录摘要：有内容，不靠逐条 id 表达。
    if (row.digest) return true;
    if (row.status && row.status !== "ready") return false;
    return row.ids.length > 0;
  });
}
