import { useMemo, type ComponentType, type ReactNode } from "react";
import { ArrowDown, ChevronRight } from "lucide-react";
import type { DeliveryAnalysisRow, DeliveryTaskTokens, PlRequirementCounts, PlRequirementReport } from "../../src/deliveryAnalyticsTypes";
import { PlGroupScopeExpand, PlGroupScopeSidebar, usePlGroupScope } from "./PlGroupScopeSidebar";
import { usePersonName } from "./People";

export interface StatisticsGroup { id: string; name: string }

export interface RequirementTaskDetailsProps {
  rows: DeliveryAnalysisRow[];
  ledger?: DeliveryTaskTokens[];
  people: ReadonlyMap<string, string>;
}

const number = new Intl.NumberFormat("zh-CN");
export const requirementColumns: ReadonlyArray<{ key: keyof PlRequirementCounts; label: string; title?: string }> = [
  { key: "tasks", label: "任务数" },
  { key: "ongoing", label: "其中进行中" },
  { key: "code_lines", label: "代码行数", title: "新增或修改的交付代码行，含进行中任务最近一次推送的统计" },
];

export function requirementValue(row: PlRequirementCounts | undefined, key: typeof requirementColumns[number]["key"]): string {
  const value = row?.[key] ?? (row?.tasks === 0 ? 0 : undefined);
  return value === undefined ? "—" : number.format(value);
}

type RequirementScope = PlRequirementReport["members"][number] | PlRequirementReport["modules"][number];
const scopeKey = (row: RequirementScope) => "account" in row ? row.account : row.id;

function scopeMetrics(counts: PlRequirementCounts) {
  const lines = requirementValue(counts, "code_lines");
  return {
    count: `${requirementValue(counts, "tasks")}项`,
    detail: <>
      <span>进行中 {requirementValue(counts, "ongoing")}</span><span aria-hidden>·</span>
      <span>{lines === "—" ? "代码 —" : `${lines} 行`}</span>
    </>,
  };
}

function GroupTaskList({ report, renderSummary, TaskDetails }: {
  report: PlRequirementReport;
  renderSummary: (counts: PlRequirementCounts) => ReactNode;
  TaskDetails: ComponentType<RequirementTaskDetailsProps>;
}) {
  const scope = usePlGroupScope();
  const nameOf = usePersonName();
  const rows = { account: report.members, module: report.modules };
  const selected = rows[scope.dimension].find(row => scopeKey(row) === scope.selectedKey);
  const counts = selected ?? report.summary;
  const taskRows = useMemo(() => {
    const records = report.delivery?.rows ?? [];
    if (!selected) return records;
    return "account" in selected ? records.filter(row => (row.account ?? "") === selected.account)
      : records.filter(row => (row.business_module?.id ?? "") === selected.id);
  }, [report.delivery, selected]);
  const people = useMemo(() => {
    const names = new Map(report.members.map(row => [row.account, row.name]));
    for (const { account } of report.delivery?.rows ?? []) {
      if (account && !names.has(account)) names.set(account, nameOf(account));
    }
    return names;
  }, [report.members, report.delivery, nameOf]);
  const title = selected?.name ?? "全组";
  return <>
    {renderSummary(counts)}
    <div className="dts-master-detail" data-collapsed={scope.collapsed}>
      <PlGroupScopeSidebar<RequirementScope> scope={scope} rows={rows} summary={scopeMetrics(report.summary)}
        resultId="pl-requirement-results" label="需求任务范围" accountLabel="责任人" countTitle="任务数"
        rowKey={scopeKey} rowCount={row => row.tasks} metrics={scopeMetrics} />
      <section id="pl-requirement-results" className="dts-overview-table pl-detail-card pl-requirement-task-list" aria-label="组内需求任务">
        <div className="dts-results-toolbar">
          <PlGroupScopeExpand scope={scope} />
          <h3 title={title}>{title}</h3>
        </div>
        <TaskDetails key={selected ? `${scope.dimension}:${scopeKey(selected)}` : "all"}
          rows={taskRows} ledger={report.delivery?.task_tokens} people={people} />
      </section>
    </div>
  </>;
}

export function PlRequirementStatistics({ report, group, onOpen, renderSummary, TaskDetails }: {
  report: PlRequirementReport; group?: StatisticsGroup; onOpen: (group: StatisticsGroup) => void;
  renderSummary: (counts: PlRequirementCounts) => ReactNode;
  TaskDetails: ComponentType<RequirementTaskDetailsProps>;
}) {
  if (group) return <GroupTaskList key={group.id} report={report} renderSummary={renderSummary} TaskDetails={TaskDetails} />;
  const rows = [...report.groups].sort((a, b) =>
    b.tasks - a.tasks || (b.code_lines ?? -1) - (a.code_lines ?? -1) || a.name.localeCompare(b.name, "zh-CN"));
  if (!rows.length) return <p className="dts-state">尚未配置 PL 组。<a href="/configuration?tab=pl-groups">前往配置中心</a></p>;
  return <div className="dts-overview-table pl-requirement-table">
    <table aria-label="PL 组需求任务统计">
      <colgroup><col className="dts-group-col" /><col span={requirementColumns.length} /><col className="dts-arrow-col" /></colgroup>
      <thead><tr>
        <th scope="col">PL 组</th>
        {requirementColumns.map(({ key, label, title }, index) => <th key={key} scope="col" title={title}
          aria-sort={index === 0 ? "descending" : undefined}>
          <span className="dts-sort-label">{label}{index === 0 && <ArrowDown size={14} aria-hidden />}</span>
        </th>)}
        <th scope="col"><span className="sr-only">明细</span></th>
      </tr></thead>
      <tbody>{rows.map(row => {
        return <tr key={row.id} onClick={() => onOpen(row)}>
          <th scope="row"><button type="button" className="dts-row-button" aria-label={`查看 ${row.name} 的需求明细`} onClick={event => {
            event.stopPropagation(); onOpen(row);
          }}>{row.name}</button></th>
          {requirementColumns.map(({ key }) => <td key={key}>{requirementValue(row, key)}</td>)}
          <td><ChevronRight size={17} aria-hidden /></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
