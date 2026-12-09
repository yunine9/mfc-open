import { listBusinessModules } from "./businessModuleLibrary.ts";
import { listFormalKnowledgeDocumentMetadata, listKnowledgeDocumentFacts } from "./knowledgeDocuments.ts";
import { listPlGroups, type ConfigurationPerson } from "./teamConfiguration.ts";
import { validateCompletionRange, type CompletionRange } from "./completionRange.ts";
import { buildPlGroupAnalytics } from "./plGroupAnalytics.ts";
import { dtsTicketsByHandler, ticketKey } from "./dtsStatistics.ts";
import type { DtsMemberSnapshot } from "./dtsStatisticsCollector.ts";
import type { TaskService } from "./taskService.ts";
import type { IssueFlowService } from "./issueFlow/service.ts";

export function readPlGroupAnalytics(service: TaskService, options: {
  groupId?: string; range: CompletionRange; refresh?: boolean;
  people: ConfigurationPerson[]; issueFlow?: Pick<IssueFlowService, "list" | "onceGeneratedStats">;
  dtsSnapshots?: Record<string, DtsMemberSnapshot>;
}) {
  validateCompletionRange(options.range);
  const dir = service.options.dataDir, groups = listPlGroups(dir);
  if (options.groupId && !groups.some(group => group.id === options.groupId)) throw new Error("PL 组已不存在，请刷新后重新选择");
  if (!groups.length) return buildPlGroupAnalytics({ groups, modules: [], people: options.people, deliveries: [], issues: [],
    issuesAvailable: Boolean(options.issueFlow && options.dtsSnapshots), formalModuleIds: [], knowledgeTasks: [], publications: [], range: options.range });
  const catalog = listBusinessModules(dir), warnings = [...catalog.warnings];
  const domain = service.getDomainKnowledgeExtraction();
  const knowledgeTasks = domain.taskRows();
  listKnowledgeDocumentFacts(dir, warnings);
  warnings.push(...domain.warnings());
  const formalModuleIds = listFormalKnowledgeDocumentMetadata(dir).filter(doc => doc.active).flatMap(doc => doc.module_ids);
  formalModuleIds.push(...catalog.modules.filter(module => module.assets.some(asset => asset.status === "published")).map(module => module.id));
  const handlers = dtsTicketsByHandler(options.dtsSnapshots);
  const issues = new Map(options.issueFlow?.list().map(row => [row.id, row]) ?? []);
  return buildPlGroupAnalytics({ groups, groupId: options.groupId, modules: catalog.modules, people: options.people,
    deliveries: service.deliveryAnalysis(options.refresh).rows,
    issues: (options.issueFlow?.onceGeneratedStats(undefined, options.range).per_session ?? []).flatMap(row => {
      const issue = issues.get(row.id);
      const handler = issue?.ticket && handlers.get(ticketKey(issue.ticket));
      return handler ? [{ ...row, account: handler.account, module_id: issue?.module_id }] : [];
    }),
    issuesAvailable: Boolean(options.issueFlow && options.dtsSnapshots), formalModuleIds, knowledgeTasks,
    publications: domain.publicationRecords(), range: options.range, warnings });
}
