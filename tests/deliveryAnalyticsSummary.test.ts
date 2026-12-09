import assert from "node:assert/strict";
import { test } from "node:test";
import { aggregateDelivery, aggregateDeliveryModules } from "../src/deliveryAnalyticsSummary.ts";
import { emptyOrigins, type DeliveryAnalysisRow, type DeliveryCodeMetric } from "../src/deliveryAnalyticsTypes.ts";
import { readPlRequirementStatistics } from "../src/plRequirementStatistics.ts";

function metric(first: number, review: number, deleted: number): DeliveryCodeMetric {
  return {
    version: 1, head: "source", base: "base", first: "first", collected_at: "2026-01-01",
    retained: { ...emptyOrigins(), first, review }, rework: emptyOrigins(), deleted, excluded_files: 0, commits: [],
  };
}

function row(id: string, module: string, data: Partial<DeliveryAnalysisRow> = {}): DeliveryAnalysisRow {
  return { id, title: id, repo: "repo", modules: [], business_module: { id: module, name: module },
    merged: true, at: "2026-01-01", ...data };
}

test("交付总量包含只能确认最终行数的 MR，首次实现占比只按已知来源的代码行加权", () => {
  const legacy = row("task-1", "A", { metric: metric(9, 1, 2) });
  const next = row("task-1", "A", { delivery_id: "second", metric: metric(0, 1, 1), final_code_lines: 1, final_deleted_lines: 1 });
  const rewritten = row("task-2", "B", { final_code_lines: 100, final_deleted_lines: 30 });
  const zero = row("task-3", "C", { final_code_lines: 0, final_deleted_lines: 8 });
  const unknown = row("task-4", "D");
  const rows = [row("task-1", "A"), legacy, next, rewritten, zero, unknown, { ...rewritten }];
  const summary = aggregateDelivery(rows);
  assert.deepEqual([summary.tasks, summary.codeAvailable, summary.codeLines, summary.deleted], [5, 4, 111, 41]);
  assert.deepEqual([summary.available, summary.total, summary.firstPercent], [2, 11, 9 / 11 * 100]);
  assert.deepEqual(summary.retained, { ...emptyOrigins(), first: 9, review: 2 });
  assert.deepEqual(aggregateDeliveryModules([...rows, row("unfinished", "E", { merged: false, final_code_lines: 42 })]), [
    { id: "B", name: "B", lines: 100, percent: 100 / 111 * 100 },
    { id: "A", name: "A", lines: 11, percent: 11 / 111 * 100 },
    { id: "C", name: "C", lines: 0, percent: 0 },
  ]);
});

test("只涉及删除的最终 MR 是已取到的零行，不产生首次实现占比", () => {
  const zero = row("task-1", "A", { final_code_lines: 0, final_deleted_lines: 5 });
  const summary = aggregateDelivery([zero, row("task-2", "B")]);
  assert.deepEqual([summary.codeAvailable, summary.codeLines, summary.deleted], [1, 0, 5]);
  assert.deepEqual([summary.available, summary.total, summary.firstPercent], [0, 0, null]);
  assert.deepEqual(aggregateDeliveryModules([zero]), [{ id: "A", name: "A", lines: 0, percent: 0 }]);
});

test("PL 组需求归责任人所在组，组内再按任务模块筛选", () => {
  const from = "2026-11-01T00:00:00Z", before = "2026-11-15T00:00:00Z", now = "2026-11-27T00:00:00Z";
  const groups = [
    { id: "a", name: "接入", members: ["dev1", "dev2", "dev3", "dev4"], updated_by: "admin", updated_at: now },
    { id: "b", name: "运维", members: ["other"], updated_by: "admin", updated_at: now },
  ];
  const history = row("child", "A", { account: "dev1", completed_at: from, task_state: "completed", final_code_lines: 80, parent_id: "parent" });
  const next = row("child", "A", { ...history, delivery_id: "next", started_at: "2026-11-10T00:00:00Z", completed_at: undefined,
    task_state: "in_progress", merged: false, final_code_lines: undefined, metric: metric(30, 10, 0) });
  const running = row("active", "A", { account: "dev2", started_at: "2026-10-01T00:00:00Z", task_state: "in_progress", merged: false });
  const rows = [history, next, { ...next }, running, { ...running, id: "paused", task_state: undefined },
    { ...running, id: "after", started_at: before },
    { ...history, id: "standalone", account: "dev3", parent_id: undefined, final_code_lines: 0 },
    { ...history, id: "too-late", completed_at: before }, { ...history, id: "external", account: "other" },
    { ...history, id: "unbound", business_module: undefined, account: "other", final_code_lines: 0 },
    { ...history, id: "outside", account: "no-group", final_code_lines: 900 }];
  const modules = [{ id: "A", name: "A", owner: "dev1" }];
  const input = { groups, modules, people: [{ username: "dev1", display_name: "陈明" }], range: { from, before },
    readDelivery: () => ({ generated_at: now, rows }) };
  const report = readPlRequirementStatistics(input);
  assert.deepEqual(report.summary, { tasks: 5, ongoing: 2, code_lines: 200 });
  assert.deepEqual(report.groups.map(group => [group.id, group.tasks, group.ongoing, group.code_lines]),
    [["a", 3, 2, 120], ["b", 2, 0, 80]]);
  const group = readPlRequirementStatistics({ ...input, groupId: "a" });
  assert.deepEqual(group.members.map(member =>
    [member.account, member.name, member.tasks, member.ongoing, member.code_lines]), [
    ["dev1", "陈明", 1, 1, 120], ["dev2", "dev2", 1, 1, undefined], ["dev3", "dev3", 1, 0, 0], ["dev4", "dev4", 0, 0, undefined],
  ]);
  assert.deepEqual(group.members.find(member => member.account === "dev4")?.task_list, []);
  assert.equal(group.tasks?.length, group.summary.tasks);
  assert.equal(group.tasks?.some(task => task.id === "external"), false);
  assert.equal(group.tasks?.find(task => task.id === "child")?.state, "in_progress");
  assert.equal(group.members[0].task_list[0].state, "in_progress");
  assert.deepEqual(group.modules.map(module => [module.id, module.tasks, module.ongoing, module.code_lines]), [["A", 3, 2, 120]]);
  const reassigned = readPlRequirementStatistics({ ...input, modules: [{ ...modules[0], owner: "other" }], groupId: "b" });
  assert.deepEqual(reassigned.summary, { tasks: 2, ongoing: 0, code_lines: 80 });
  assert.deepEqual(reassigned.members.map(member => [member.account, member.tasks]), [["other", 2]]);
  assert.deepEqual(reassigned.modules.map(module => [module.id, module.tasks]), [["A", 1]]);
  const legacyGroups = [groups[0], { ...groups[1], members: ["other", "dev1"], updated_at: "2026-11-29T00:00:00Z" }];
  assert.deepEqual(readPlRequirementStatistics({ ...input, groups: legacyGroups }).groups.map(group => [group.id, group.tasks]), [["a", 2], ["b", 3]]);
  const emptyRange = readPlRequirementStatistics({ ...input, groupId: "a", range: { from: "2026-11-29T00:00:00Z" } });
  assert.deepEqual(emptyRange.members.map(member => [member.account, member.tasks]), [["dev1", 0], ["dev2", 0], ["dev3", 0], ["dev4", 0]]);
  assert.throws(() => readPlRequirementStatistics({ ...input, groupId: "unclassified" }), /PL 组已不存在/);
  assert.equal(readPlRequirementStatistics({ ...input, range: { from: "2026-11-29T00:00:00Z" } }).summary.tasks, 0);
});

test("需求任务换人换模块后，各范围清单与该范围的交付轮次对齐", () => {
  const from = "2026-11-01T00:00:00Z", now = "2026-11-27T00:00:00Z";
  const groups = [{ id: "pl", name: "接入", members: ["dev1", "dev2"], updated_by: "admin", updated_at: now }];
  const modules = [{ id: "A", name: "网元接入", owner: "dev1" }, { id: "B", name: "告警管理", owner: "dev2" },
    { id: "C", name: "配置管理", owner: "dev2" }];
  const rows = [
    row("task-1", "A", { account: "dev1", parent_id: "root", completed_at: from, task_state: "completed", final_code_lines: 30 }),
    row("task-1", "B", { account: "dev2", parent_id: "root", delivery_id: "next", started_at: from, task_state: "in_progress", final_code_lines: 40 }),
  ];
  const task_tokens = [{ id: "task-1", parent_id: "intermediate" }, { id: "intermediate", parent_id: "root" },
    { id: "root" }, { id: "unrelated" }];
  const report = readPlRequirementStatistics({ groups, modules, groupId: "pl", people: [], range: { from },
    readDelivery: () => ({ generated_at: now, rows, task_tokens }) });
  assert.deepEqual(report.summary, { tasks: 1, ongoing: 1, code_lines: 70 });
  assert.deepEqual(report.tasks?.map(task => [task.account, task.module, task.state]), [["dev2", "B", "in_progress"]]);
  assert.deepEqual(report.delivery, { rows, task_tokens: task_tokens.slice(0, 3) });
  assert.deepEqual(report.members.map(member => [member.account, member.tasks, member.ongoing, member.code_lines,
    member.task_list.map(task => [task.account, task.module, task.state])]), [
    ["dev1", 1, 0, 30, [["dev1", "A", "completed"]]], ["dev2", 1, 1, 40, [["dev2", "B", "in_progress"]]],
  ]);
  assert.deepEqual(report.modules.map(module => [module.id, module.name, module.tasks, module.ongoing, module.code_lines,
    module.task_list.map(task => task.state)]), [
    ["A", "网元接入", 1, 0, 30, ["completed"]], ["B", "告警管理", 1, 1, 40, ["in_progress"]],
    ["C", "配置管理", 0, 0, undefined, []],
  ]);
});
