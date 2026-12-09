import type { RequirementRepository, TaskSummary } from "./taskSummary.ts";
import { AGENT_REQUIREMENT_DOCUMENT } from "./requirementDocument.ts";
import { DELIVERY_CHAIN, DELIVERY_UNIT } from "./deliveryUnitDocuments.ts";

/** 为已确认的单元生成开发任务说明。 */
export function deliveryUnitBrief(
  parent: TaskSummary,
  repository: RequirementRepository,
  order: string[],
  incoming: Map<string, string[]>,
): string {
  const graph = parent.requirement_graph!;
  const id = repository.id;
  const label = repository.scope?.name ?? repository.name;
  const position = `${order.indexOf(id) + 1}/${order.length}`;
  const describe = (otherId: string): string => {
    const other = graph.repositories.find((item) => item.id === otherId);
    return other ? (other.scope?.name ?? other.name) : otherId;
  };
  const reasonFor = (dependent: string, prerequisite: string): string =>
    graph.dependencies.find((edge) =>
      edge.from === dependent && edge.to === prerequisite)?.reason?.trim() ?? "";
  const upstream = (incoming.get(id) ?? []).map((otherId) => {
    const reason = reasonFor(id, otherId);
    return `- ${describe(otherId)}${reason ? `：${reason}` : ""}`;
  });
  const downstream = order
    .filter((otherId) => (incoming.get(otherId) ?? []).includes(id))
    .map((otherId) => {
      const reason = reasonFor(otherId, id);
      return `- ${describe(otherId)}${reason ? `：${reason}` : ""}`;
    });
  return [
    `# 开发任务说明：${label}`,
    "",
    "> **这是当前任务的执行入口和范围边界。** 需求设计用于"
      + "核对上下游，原始需求用于按需核对背景、约束和验收来源；不得仅因"
      + "参考材料涉及其他模块，就擅自扩大本任务范围。",
    "",
    "## 材料优先级",
    "",
    `1. \`${DELIVERY_UNIT.working}\`：先读本说明，明确自己要交付什么。`,
    `2. \`${DELIVERY_CHAIN.working}\`：再读需求设计，核对 4+1、接口与上下游。`,
    `3. \`${AGENT_REQUIREMENT_DOCUMENT}\`：按需查阅用户原始需求，核对业务背景、约束和验收来源。`,
    "",
    "## 本任务交付",
    "",
    `- 位置：第 ${position} 项开发任务`,
    `- 任务：${label}`,
    `- 代码仓：${repository.name}`,
    `- 责任人：${repository.assignee ?? parent.luban_account ?? "未指定"}`,
    `- AR 单号：${repository.ticket ?? parent.ticket ?? "未填写"}`,
    `- 核心职责：${repository.responsibility ?? "以需求设计中对应本任务的章节为准"}`,
    "",
    "## 预计涉及的代码位置（仅供参考）",
    "",
    ...(repository.scope?.paths.length
      ? repository.scope.paths.map((path) => `- \`${path}\``)
      : ["- 未限定目录；可在当前代码仓内完成上述职责所需的最小改动。"]),
    "",
    "## 上下游关系",
    "",
    ...(upstream.length ? ["### 依赖的上游", "", ...upstream, ""]
      : ["- 无前置开发任务。", ""]),
    ...(downstream.length ? ["### 依赖本任务的下游", "", ...downstream, ""]
      : ["- 无后续开发任务。", ""]),
    "## 执行边界",
    "",
    "- 按职责完成模块实现与验证；公共骨架按契约、装配和编译验收，不冒充业务可用。参考路径不是修改白名单。",
    "- 需求设计定义模块职责、关键类与接口、4+1 和验收依据；开发阶段的 Spec 细化模块测试设计，Story 细化实现。",
    "- 上游已合入时，核对当前代码接口与需求设计；设计修订时同步核对变化及影响，不把旧快照当作最新约定。",
    "- 局部兼容调整自主完成并说明；影响验收、兼容性或其他模块的变化优先交责任人判断，不因文件变化机械阻断。",
    "- 不得重新询问主任务已经确认的事项，也不得把其他任务的工作收进本任务。",
    "",
  ].join("\n");
}
