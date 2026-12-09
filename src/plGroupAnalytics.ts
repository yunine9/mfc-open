import { aggregateDelivery } from "./deliveryAnalyticsSummary.ts";
import { completedInRange, validateCompletionRange, type CompletionRange } from "./completionRange.ts";
import type { DeliveryAnalysisRow } from "./deliveryAnalyticsTypes.ts";
import type { BusinessModule } from "./businessModuleLibrary.ts";
import type { ConfigurationPerson } from "./teamConfiguration.ts";
import { effectivePlGroups, modulesForPlGroup, type PlGroup } from "./teamConfigurationTypes.ts";
import type { KnowledgeTaskRow } from "./knowledgeTaskCenterTypes.ts";
import type { DomainKnowledgeJob } from "./domainKnowledgeTypes.ts";
import type { IssueOnceGeneratedSession } from "./issueFlow/codeOrigin.ts";
import type { PlGroupAnalyticsReport, PlKnowledgePublication, PlRequirementResult, PlIssueResult } from "./plGroupAnalyticsTypes.ts";
import { createXlsxWorkbook } from "./xlsxWorkbook.ts";

export type PlDeliveryFact = DeliveryAnalysisRow & { account?: string };
export type PlIssueFact = IssueOnceGeneratedSession & { account?: string; module_id?: string };

const safeUrl = (value?: string) => {
  try { const url = new URL(value ?? ""); return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : undefined; }
  catch { return undefined; }
};

/** 同一 MR 的同一文档按首次提交批次归属，最终已删除的文档排除；只计已确认合入的 MR。 */
export function plKnowledgePublications(jobs: Iterable<DomainKnowledgeJob>): PlKnowledgePublication[] {
  const rows = new Map<string, { first?: PlKnowledgePublication; latestAt: number; deleted: boolean }>();
  for (const job of jobs) {
    for (const batch of job.archive_batches ?? []) {
      if (!Number.isFinite(Date.parse(batch.created_at))) continue;
      for (const publication of batch.publications) {
        const href = safeUrl(publication.url);
        if (publication.mr_state !== "merged" || !href) continue;
        const updated = Date.parse(publication.updated_at ?? "");
        const latestAt = Number.isFinite(updated) ? updated : Date.parse(batch.created_at);
        for (const document of publication.documents) {
          const id = `${href}:${document.path}`;
          const row = rows.get(id) ?? { latestAt, deleted: !!document.deleted };
          if (latestAt >= row.latestAt) { row.latestAt = latestAt; row.deleted = !!document.deleted; }
          if (!document.deleted && batch.operator && (!row.first || Date.parse(row.first.at!) > Date.parse(batch.created_at))) {
            row.first = { id, title: batch.documents.find(item => item.id === document.id)?.title ?? document.path,
              href, account: batch.operator, module_id: job.module_id, at: batch.created_at };
          }
          rows.set(id, row);
        }
      }
    }
  }
  return [...rows.values()].flatMap(row => !row.deleted && row.first ? [row.first] : [])
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "") || a.id.localeCompare(b.id));
}

function requirements(rows: PlDeliveryFact[]): PlRequirementResult {
  const unique = [...new Map(rows.map(row => [`${row.id}:${row.delivery_id ?? "initial"}`, row])).values()];
  const stats = aggregateDelivery(rows);
  return { completed: stats.tasks, measured: stats.available, first_percent: stats.firstPercent,
    records: unique.map(row => ({ id: `${row.id}:${row.delivery_id ?? "initial"}`, title: row.title,
      at: row.completed_at, href: safeUrl(row.mr_url) ?? `/work/${encodeURIComponent(row.id)}` })) };
}
function issues(rows: PlIssueFact[], available: boolean): PlIssueResult {
  const unique = [...new Map(rows.map(row => [row.id, row])).values()];
  const solved = unique.filter(row => row.solved_pass === true).length;
  return { available, completed: unique.filter(row => row.state !== "canceled").length, solved, total: unique.length,
    rate: unique.length ? solved / unique.length * 100 : null,
    records: unique.map(row => ({ id: row.id, title: row.title, at: row.concluded_at,
      href: `/issues/${encodeURIComponent(row.id)}`, ...(row.state === "canceled" ? { terminated: true } : {}) })) };
}
export interface PlAnalyticsInput {
  groups: PlGroup[]; groupId?: string; modules: BusinessModule[]; people: ConfigurationPerson[];
  deliveries: PlDeliveryFact[]; issues: PlIssueFact[]; issuesAvailable: boolean;
  formalModuleIds: string[]; knowledgeTasks: KnowledgeTaskRow[]; publications: PlKnowledgePublication[];
  range: CompletionRange; warnings?: string[];
}
export function buildPlGroupAnalytics(input: PlAnalyticsInput): PlGroupAnalyticsReport {
  validateCompletionRange(input.range);
  const groups = effectivePlGroups(input.groups);
  const group = input.groupId ? groups.find(row => row.id === input.groupId) : groups[0];
  if (input.groupId && !group) throw new Error("PL 组已不存在，请刷新后重新选择");
  const names = new Map(input.people.map(person => [person.username, person.display_name || person.username]));
  const accounts = new Set(group?.members);
  const groupDeliveries = input.deliveries.filter(row => row.account && accounts.has(row.account)
    && row.merged && completedInRange(row.completed_at, input.range));
  const groupIssues = input.issues.filter(row => row.account && accounts.has(row.account) && completedInRange(row.concluded_at, input.range));
  const publicationRows = input.publications.filter(row => completedInRange(row.at, input.range));
  const modulesForGroup = (selected?: PlGroup) => selected ? modulesForPlGroup(selected, input.modules) : [];
  const moduleIds = new Set(modulesForGroup(group).map(module => module.id));
  const formal = new Set(input.formalModuleIds);
  const moduleRows = [...moduleIds].map(id => {
    const module = input.modules.find(row => row.id === id);
    const tasks = input.knowledgeTasks.filter(task => task.module_id === id &&
      (task.group !== "completed" || task.production?.archive.state === "opened"))
      .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
    return { id, name: module?.name ?? `已不存在：${id}`, owner: module?.owner ?? "", owner_name: names.get(module?.owner ?? "") ?? module?.owner ?? "未配置",
      archived: module?.status === "archived", knowledge: { formal: formal.has(id),
        href: `/?kbPage=module&kbModule=${encodeURIComponent(`business:${id}`)}`,
        tasks: tasks.map(task => ({ id: task.id, title: task.title, status: task.status_label, attention: task.group === "attention",
          href: `/?kbPage=task&kbKind=${encodeURIComponent(task.kind)}&kbTask=${encodeURIComponent(task.id)}` })) },
      requirements: requirements(groupDeliveries.filter(row => row.business_module?.id === id)),
      issues: issues(groupIssues.filter(row => row.module_id === id), input.issuesAvailable) };
  });
  const members = [...accounts].map(account => ({ account, name: names.get(account) ?? account,
    requirements: requirements(groupDeliveries.filter(row => row.account === account)),
    issues: issues(groupIssues.filter(row => row.account === account), input.issuesAvailable),
    publications: publicationRows.filter(row => row.account === account) }));
  return { generated_at: new Date().toISOString(), range: input.range,
    groups: groups.map(row => ({ id: row.id, name: row.name, module_count: modulesForGroup(row).length, member_count: row.members.length })),
    group_id: group?.id, group_name: group?.name, modules: moduleRows, members,
    summary: { formal_modules: moduleRows.filter(row => row.knowledge.formal).length,
      requirements: requirements(groupDeliveries),
      issues: issues(groupIssues, input.issuesAvailable) },
    warnings: [...new Set(input.warnings ?? [])] };
}

export function exportPlGroupAnalytics(report: PlGroupAnalyticsReport): Buffer {
  const percent = (value: number | null) => value === null ? "暂无统计" : `${value.toFixed(1)}%`;
  return createXlsxWorkbook([
    { name: "特性建设与结果", headers: ["PL 组", "特性", "责任人", "正式知识", "当前建设任务", "需求已合入", "首次实现占比", "来源统计覆盖", "DTS 修复完成", "一次解决率", "一次解决分子/分母"], widths: [24, 26, 20, 20, 50, 16, 20, 20, 18, 18, 24],
      rows: report.modules.map(row => [report.group_name ?? "", row.name, row.owner_name, row.knowledge.formal ? "已有正式知识" : "暂无正式知识",
        row.knowledge.tasks.map(task => `${task.title}（${task.status}）`).join("；"), row.requirements.completed, percent(row.requirements.first_percent), `${row.requirements.measured}/${row.requirements.completed}`,
        row.issues.available ? row.issues.completed : "未接入", percent(row.issues.rate), `${row.issues.solved}/${row.issues.total}`]) },
    { name: "成员作业成果", headers: ["PL 组", "成员", "账号", "负责的需求合入", "负责的 DTS 修复完成", "本期知识发布"], widths: [24, 20, 24, 24, 26, 60],
      rows: report.members.map(row => [report.group_name ?? "", row.name, row.account, row.requirements.completed, row.issues.available ? row.issues.completed : "未接入", row.publications.map(item => item.title).join("；")]) },
    { name: "统计口径", headers: ["项目", "口径"], widths: [26, 110], rows: [
      ["开始时间（含）", report.range.from ?? "不限"], ["结束时间（不含）", report.range.before ?? "不限"],
      ["组织归属", "按配置中心的 PL 组成员统计。需求归当前责任人，DTS 归最近一次采集记录的最后实施修改人。"],
      ["需求", "只计已合入交付单元；父任务不重复计数，每轮交付单独计数。首次实现占比沿用交付分析，按可追溯行数加权。"],
      ["DTS", "沿用交付分析：一次解决分母包含修复完成和负面原因终止；修复完成不等于 MR 已合入。"],
      ["知识", "当前正式知识与建设状态不受日期过滤。本期发布按首次提交批次时间，只计已确认合入的知识 MR，归属首次提交批次的操作者；同一 MR 的同一文档不重复计数，最终删除的文档不计入。同步人不作为发布人。"],
      ...report.warnings.map(warning => ["数据提示", warning]),
    ] },
  ]);
}
