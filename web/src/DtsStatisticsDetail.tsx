import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { DtsStatisticsDetailPage, DtsStatisticsMeasure, DtsStatisticsMember, DtsStatisticsModule } from "../../src/dtsStatisticsTypes";
import { dtsColumns, dtsPlatformSessionColumn, DtsMetricValue, dtsRequest, isUnsolvedDtsSession, type DtsSessionReport, type DtsSessionRow, type DtsSessionTableProps } from "./dtsStatisticsView";
import { PlGroupScopeExpand, PlGroupScopeSidebar, usePlGroupScope } from "./PlGroupScopeSidebar";

const categories = [["all", "全部"], ["platform", "平台会话"], ["unsolved", "未一次解决"], ["outside", "平台外问题单"]] as const;
type BreakdownRow = DtsStatisticsMember | DtsStatisticsModule;
const [totalMetric, usageMetric, solvedMetric] = dtsColumns;
const outsidePageSize = 100;

const isMember = (row: BreakdownRow): row is DtsStatisticsMember => "account" in row;
const rowKey = (row: BreakdownRow) => isMember(row) ? row.account : row.key;

function useOutsideTickets(query: string, snapshotAt: string | undefined, revision: number, enabled: boolean) {
  const [result, setResult] = useState<{ key: string; tickets?: DtsStatisticsDetailPage["tickets"]; error?: string }>();
  const key = JSON.stringify([query, snapshotAt, revision]);
  const current = result?.key === key ? result : undefined;
  const loading = enabled && !current;
  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const params = new URLSearchParams(query);
    params.set("category", "outside");
    params.set("limit", String(outsidePageSize));
    if (snapshotAt) params.set("snapshot_at", snapshotAt);
    async function load() {
      const tickets: DtsStatisticsDetailPage["tickets"] = [];
      while (!controller.signal.aborted) {
        params.set("offset", String(tickets.length));
        const page = await dtsRequest<DtsStatisticsDetailPage>(`/details?${params}`, { signal: controller.signal });
        tickets.push(...page.tickets);
        if (!page.tickets.length || tickets.length >= page.total) return tickets;
      }
    }
    void load().then(tickets => {
      if (!controller.signal.aborted) setResult({ key, tickets });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, error: error.message });
    });
    return () => controller.abort();
  }, [key, loading, query, snapshotAt]);
  return { loading, tickets: enabled ? current?.tickets : undefined, error: enabled ? current?.error : undefined };
}

function scopeMetrics(counts: DtsStatisticsMeasure, warning?: string) {
  return {
    count: <><DtsMetricValue column={totalMetric} row={counts} />{counts.total !== undefined && "单"}</>,
    detail: counts.total === undefined && warning ? warning : <>
      <span title={usageMetric.title}>使用 <DtsMetricValue column={usageMetric} row={counts} compact /></span>
      <span aria-hidden>·</span>
      <span title={solvedMetric.title}>解决 <DtsMetricValue column={solvedMetric} row={counts} compact /></span>
      {warning && <span className="dts-coverage" title="本次采集失败，统计沿用上次结果">{warning}</span>}
    </>,
  };
}

function moduleMetrics(counts: DtsStatisticsModule) {
  return {
    count: <><DtsMetricValue column={dtsPlatformSessionColumn} row={counts} /> 会话</>,
    detail: <span title={solvedMetric.title}>解决 <DtsMetricValue column={solvedMetric} row={counts} compact /></span>,
  };
}

export function DtsStatisticsDetail({ report, query, revision, busy, SessionTable, renderSummary, onReload }: {
  report: DtsSessionReport; query: string; revision: number; busy: boolean;
  SessionTable: ComponentType<DtsSessionTableProps>;
  renderSummary: (counts: DtsStatisticsMeasure, rows: readonly DtsSessionRow[], platformOnly: boolean) => ReactNode;
  onReload: () => void;
}) {
  const { members, modules, collected_at: snapshotAt, sessions } = report;
  const scope = usePlGroupScope();
  const { dimension, collapsed } = scope;
  const [category, setCategory] = useState<typeof categories[number][0]>("all");
  const rowsByDimension = { account: members, module: modules };
  const rows = rowsByDimension[dimension];
  const selected = rows.find(row => rowKey(row) === scope.selectedKey);
  const selectedKey = selected && rowKey(selected);
  const platformOnly = !!selected && !isMember(selected);
  const activeCategory = platformOnly && (category === "all" || category === "outside") ? "platform" : category;
  const scopedSessions = useMemo(() => sessions && selected ? { ...sessions, rows: sessions.rows.filter(row =>
    isMember(selected) ? row.implementation_account === selected.account : row.module_key === selected.key) } : sessions, [sessions, selected]);
  const unsolvedScopedSessions = useMemo(() => scopedSessions
    ? { ...scopedSessions, rows: scopedSessions.rows.filter(isUnsolvedDtsSession) }
    : undefined, [scopedSessions]);
  const counts = selected ?? report.summary;
  const outside = counts.total !== undefined && counts.platform !== undefined ? counts.total - counts.platform : undefined;
  const categoryCounts = {
    all: counts.total,
    platform: counts.platform,
    unsolved: scopedSessions ? unsolvedScopedSessions?.rows.length : undefined,
    outside,
  };
  const visibleCategories = platformOnly
    ? categories.filter(([key]) => key === "platform" || key === "unsolved")
    : categories;
  const params = new URLSearchParams(query);
  if (selected && isMember(selected)) params.set("account", selected.account);
  const tickets = useOutsideTickets(params.toString(), snapshotAt, revision, (activeCategory === "all" || activeCategory === "outside") && !!outside);
  const sessionScope = selectedKey ? `${dimension}:${selectedKey}` : "all";
  const scopeName = selected?.name ?? "全组";

  return <>
    {renderSummary(counts, scopedSessions?.rows ?? [], platformOnly)}
    <div className="dts-master-detail" data-collapsed={collapsed}>
      <PlGroupScopeSidebar<BreakdownRow> scope={scope} rows={rowsByDimension} summary={scopeMetrics(report.summary)}
        resultId="dts-session-results" label="问题单范围" accountLabel="实施修改人" countTitle="数量" rowKey={rowKey}
        rowCount={row => isMember(row) ? row.total : row.platform} metrics={row => {
          if (!isMember(row)) return moduleMetrics(row);
          const warning = row.stale_members ? "沿用旧数据" : !row.collected_members ? "未采集" : undefined;
          return scopeMetrics(row, warning);
        }} />
      <section id="dts-session-results" className="pl-detail-card dts-session-panel" aria-labelledby="dts-sessions-title" aria-busy={busy || tickets.loading}>
        <div className="dts-results-toolbar">
          <PlGroupScopeExpand scope={scope} />
          <h3 id="dts-sessions-title" title={scopeName}>{scopeName}</h3>
          <div className="dts-ticket-tabs" role="group" aria-label="问题单类别">
            {visibleCategories.map(([key, label]) => <button type="button" key={key} aria-pressed={activeCategory === key}
              onClick={() => setCategory(key)}>{label} <strong>{categoryCounts[key] ?? "—"}</strong></button>)}
          </div>
        </div>
        {tickets.error && <div className="dts-state delivery-error" role="alert">{tickets.error} <Button type="button"
          variant="ghost" size="sm" onClick={onReload}>重新加载</Button></div>}
        {!platformOnly && counts.total === undefined ? <p className="dts-state">当前范围的 DTS 创建单尚未采集</p>
          : <SessionTable key={activeCategory === "outside" || activeCategory === "unsolved" ? `${sessionScope}:${activeCategory}` : sessionScope}
              sessions={activeCategory === "outside" ? undefined : activeCategory === "unsolved" ? unsolvedScopedSessions : scopedSessions}
              outsideTickets={activeCategory === "unsolved" ? undefined : tickets.tickets} busy={busy || tickets.loading}
              emptyMessage={activeCategory === "outside" ? "当前范围暂无平台外问题单" : activeCategory === "unsolved" ? "当前范围暂无未一次解决的问题单" : undefined} />}
      </section>
    </div>
  </>;
}
