import { completedInRange, validateCompletionRange, type CompletionRange } from "./completionRange.ts";
import { aggregateDelivery } from "./deliveryAnalyticsSummary.ts";
import type { DeliveryAnalysisReport, DeliveryAnalysisRow, DeliveryTaskTokens, PlRequirementCounts, PlRequirementReport, PlRequirementTask } from "./deliveryAnalyticsTypes.ts";
import type { ConfigurationPerson } from "./teamConfiguration.ts";
import { effectivePlGroups, modulesForPlGroup, type PlGroup, type PlGroupModule } from "./teamConfigurationTypes.ts";

const isOngoing = (row: DeliveryAnalysisRow) => row.task_state === "in_progress";

function summarize(rows: DeliveryAnalysisRow[]): PlRequirementCounts {
  const { codeAvailable, codeLines } = aggregateDelivery(rows);
  return {
    tasks: new Set(rows.map(row => row.id)).size,
    ongoing: new Set(rows.filter(isOngoing).map(row => row.id)).size,
    code_lines: codeAvailable ? codeLines : undefined,
  };
}

function taskList(rows: DeliveryAnalysisRow[]): PlRequirementTask[] {
  const tasks = new Map<string, PlRequirementTask>();
  for (const row of rows) {
    // 进行中的交付优先于同一任务的历史完结轮次。
    if (!tasks.has(row.id) || isOngoing(row)) {
      tasks.set(row.id, { id: row.id, title: row.title, account: row.account,
        module: row.business_module?.name, state: isOngoing(row) ? "in_progress" : "completed" });
    }
  }
  return [...tasks.values()].sort((a, b) =>
    Number(b.state === "in_progress") - Number(a.state === "in_progress") || a.title.localeCompare(b.title, "zh-CN"));
}

function taskTokens(rows: DeliveryAnalysisRow[], ledger: readonly DeliveryTaskTokens[] = []) {
  const byId = new Map(ledger.map(entry => [entry.id, entry]));
  const ids = new Set<string>();
  for (const row of rows) {
    ids.add(row.id);
    if (row.parent_id) ids.add(row.parent_id);
  }
  // 主任务汇总包含子任务和相关上级任务的用量。
  for (const id of ids) {
    const parent = byId.get(id)?.parent_id;
    if (parent) ids.add(parent);
  }
  return ledger.filter(entry => ids.has(entry.id));
}

export function readPlRequirementStatistics(input: {
  groups: PlGroup[];
  modules: PlGroupModule[];
  groupId?: string;
  people: ConfigurationPerson[];
  range: CompletionRange;
  readDelivery: () => Pick<DeliveryAnalysisReport, "generated_at" | "rows" | "task_tokens">;
}): PlRequirementReport {
  const { modules, groupId, people, range, readDelivery } = input;
  validateCompletionRange(range);
  const groups = effectivePlGroups(input.groups);
  const group = groups.find(item => item.id === groupId);
  if (groupId && !group) {
    throw new Error("PL 组已不存在，请刷新后重新选择");
  }
  const delivery = readDelivery();
  const now = Date.parse(delivery.generated_at);
  const from = range.from ? Date.parse(range.from) : -Infinity;
  const before = range.before ? Date.parse(range.before) : Infinity;
  const groupByAccount = new Map(groups.flatMap(group => group.members.map(account => [account, group.id] as const)));
  const rows = delivery.rows.filter(row => {
    if (!row.account || !groupByAccount.has(row.account)) return false;
    if (!isOngoing(row)) {
      return (row.task_state === "completed" || row.completed_at !== undefined) && completedInRange(row.completed_at, range);
    }
    const start = Date.parse(row.started_at ?? "");
    return start <= now && start < before && now >= from;
  });
  const groupRows = (id: string) => rows.filter(row => groupByAccount.get(row.account ?? "") === id);
  const scoped = group ? groupRows(group.id) : rows;
  const names = new Map(people.map(person => [person.username, person.display_name || person.username]));
  const moduleNames = new Map(modules.map(module => [module.id, module.name]));
  const byAccount = new Map<string, DeliveryAnalysisRow[]>();
  const byModule = new Map<string, DeliveryAnalysisRow[]>();
  if (group) {
    for (const account of group.members) byAccount.set(account, []);
    for (const { id } of modulesForPlGroup(group, modules)) byModule.set(id, []);
    for (const row of scoped) {
      const account = row.account ?? "";
      byAccount.get(account)?.push(row);
      const moduleId = row.business_module?.id;
      if (!moduleId) continue;
      const moduleRows = byModule.get(moduleId) ?? [];
      moduleRows.push(row);
      byModule.set(moduleId, moduleRows);
    }
  }
  return {
    summary: summarize(scoped),
    groups: group ? [] : groups.map(({ id, name }) => ({ id, name, ...summarize(groupRows(id)) })),
    members: [...byAccount].map(([account, records]) => ({
      account, name: names.get(account) ?? (account || "未分配"), ...summarize(records), task_list: taskList(records),
    })),
    modules: [...byModule].map(([id, records]) => ({
      id, name: moduleNames.get(id) ?? records[0]?.business_module?.name ?? id,
      ...summarize(records), task_list: taskList(records),
    })),
    tasks: group ? taskList(scoped) : [],
    delivery: group ? { rows: scoped, task_tokens: taskTokens(scoped, delivery.task_tokens) } : undefined,
  };
}
