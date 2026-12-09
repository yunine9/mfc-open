import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { completionDateRange, periodDates, StatisticsDateFilter } from "./CompletionDateFilter";
import type { DtsStatisticsCounts, DtsStatisticsGroup, DtsStatisticsMeasure, DtsStatisticsStatus } from "../../src/dtsStatisticsTypes";
import type { PlRequirementCounts, PlRequirementReport } from "../../src/deliveryAnalyticsTypes";
import { DtsStatisticsDetail } from "./DtsStatisticsDetail";
import { coverage, dtsColumns, dtsPlatformSessionColumn, DtsMetricValue, dtsRequest, type DtsSessionReport, type DtsSessionRow, type DtsSessionTableProps } from "./dtsStatisticsView";
import { PlRequirementStatistics, requirementColumns, requirementValue, type RequirementTaskDetailsProps, type StatisticsGroup } from "./PlRequirementStatistics";
import { IssueTokenSummary } from "./issues/IssueTokenUsage";

const views = [["dts", "问题单"], ["requirements", "需求任务"]] as const;

const dateTimeFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short", hour12: false });
const incomplete = (counts: DtsStatisticsCounts) => counts.collected_members < counts.member_count || counts.stale_members > 0;

function StatisticsSummary({ metrics, cards }: { metrics: Array<{ label: string; value: ReactNode; title?: string }>; cards: boolean }) {
  return <dl className={cards ? "pl-detail-kpis" : "dts-statistics-summary"}>
    {metrics.map(({ label, value, title }) => <div key={label} title={title}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function GroupOverview({ report, onOpen }: { report: DtsSessionReport; onOpen: (group: DtsStatisticsGroup) => void }) {
  const columns = dtsColumns;
  const firstValue = columns[0].value;
  const groups = [...report.by_group].sort((a, b) => (firstValue(b) ?? -1) - (firstValue(a) ?? -1) || a.name.localeCompare(b.name, "zh-CN"));
  if (!groups.length) return <p className="dts-state">尚未配置 PL 组。<a href="/configuration?tab=pl-groups">前往配置中心</a></p>;
  return <div className="dts-overview-table">
    <table aria-label="PL 组问题单统计">
      <colgroup><col className="dts-group-col" /><col span={columns.length} /><col className="dts-arrow-col" /></colgroup>
      <thead><tr>
        <th scope="col">PL 组</th>
        {columns.map((column, index) => <th key={column.key} scope="col" title={column.title} aria-sort={index === 0 ? "descending" : undefined}>
          <span className="dts-sort-label">{column.label}{index === 0 && <ArrowDown size={14} aria-hidden />}</span>
        </th>)}
        <th scope="col"><span className="sr-only">明细</span></th>
      </tr></thead>
      <tbody>{groups.map(group => <tr key={group.id} onClick={() => onOpen(group)}>
        <th scope="row"><button type="button" className="dts-row-button" aria-label={`查看 ${group.name} 的明细`} onClick={event => {
          event.stopPropagation(); onOpen(group);
        }}>{group.name}</button>
          {incomplete(group) && <small className="dts-coverage">{coverage(group)}</small>}
        </th>
        {columns.map(column => <td key={column.key}><DtsMetricValue column={column} row={group} /></td>)}
        <td><ChevronRight size={17} aria-hidden /></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function PlGroupDeliveryStatistics({ SessionTable, RequirementTaskDetails }: {
  SessionTable: ComponentType<DtsSessionTableProps>;
  RequirementTaskDetails: ComponentType<RequirementTaskDetailsProps>;
}) {
  const [view, setView] = useState<typeof views[number][0]>("dts");
  const [dates, setDates] = useState(() => periodDates(30));
  const [group, setGroup] = useState<StatisticsGroup>();
  const [result, setResult] = useState<{ query: string; revision: number; report: DtsSessionReport }>();
  const [requirementResult, setRequirementResult] = useState<{ query: string; report: PlRequirementReport }>();
  const [requirementRevision, setRequirementRevision] = useState(0);
  const [requirementBusy, setRequirementBusy] = useState(true);
  const [requirementError, setRequirementError] = useState("");
  const [collection, setCollection] = useState<DtsStatisticsStatus>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const collecting = collection?.collecting ?? false;
  const params = new URLSearchParams();
  if (group) params.set("group_id", group.id);
  const { from, before } = completionDateRange(dates);
  if (from && before) { params.set("from", from); params.set("before", before); }
  const query = params.toString();
  const report = result?.query === query ? result.report : undefined;
  const requirementReport = requirementResult?.query === query ? requirementResult.report : undefined;
  const inDts = view === "dts";
  const dtsQuery = group ? query + "&sessions=1" : query;
  const canRefresh = result?.report.can_refresh ?? false;
  const reloadRequirements = () => setRequirementRevision(value => value + 1);

  useEffect(() => {
    if (!inDts) return;
    setError("");
    setBusy(true);
    const controller = new AbortController();
    void dtsRequest<DtsSessionReport>(`?${dtsQuery}`, { signal: controller.signal }).then(next => {
      if (controller.signal.aborted) return;
      setResult({ query, revision, report: next });
      setCollection(next);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [inDts, query, dtsQuery, revision]);

  useEffect(() => {
    if (inDts) return;
    setRequirementBusy(true);
    setRequirementError("");
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/delivery-analytics/pl-groups/requirements?${query}`, { signal: controller.signal });
        if (!response.ok) {
          const { error } = await response.json().catch(() => ({}));
          throw new Error(error || "无法读取需求任务统计，请重试");
        }
        const report: PlRequirementReport = await response.json();
        if (!controller.signal.aborted) setRequirementResult({ query, report });
      } catch (error) {
        if (!controller.signal.aborted) setRequirementError((error as Error).message);
      } finally {
        if (!controller.signal.aborted) setRequirementBusy(false);
      }
    })();
    return () => controller.abort();
  }, [inDts, query, requirementRevision]);

  useEffect(() => {
    if (!collecting) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const status = await dtsRequest<DtsStatisticsStatus>("/status", { signal: controller.signal });
        if (controller.signal.aborted) return;
        setCollection(status);
        if (status.collecting) timer = setTimeout(poll, 4000);
        else setRevision(value => value + 1);
      } catch (error) {
        if (controller.signal.aborted) return;
        setCollection(current => current && { ...current, collecting: false });
        setError((error as Error).message);
      }
    }
    timer = setTimeout(poll, 4000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [collecting]);

  async function refresh() {
    setStarting(true);
    setError("");
    try {
      const status = await dtsRequest<DtsStatisticsStatus>("/refresh", { method: "POST" });
      setCollection(status);
      if (!status.collecting) setRevision(value => value + 1);
    } catch (error) { setError((error as Error).message); }
    finally { setStarting(false); }
  }

  function openGroup(next?: StatisticsGroup) {
    setGroup(next);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }

  const summary = report?.summary;
  const collectionBusy = collecting || starting;
  function renderDtsSummary(scope: DtsStatisticsMeasure | undefined = summary, tokenRows: readonly DtsSessionRow[] = [], platformOnly = false) {
    const columns = platformOnly ? [dtsPlatformSessionColumn, dtsColumns[2]] : dtsColumns;
    const metrics = columns.map(column => ({ label: column.label, title: column.title, value: <DtsMetricValue column={column} row={scope} /> }));
    const displayed = group
      ? [...metrics, { label: "Token 总用量", value: <IssueTokenSummary rows={tokenRows} compact /> }]
      : metrics;
    return <>
      <StatisticsSummary metrics={displayed} cards={!!group} />
      {summary && incomplete(summary) && <p className="dts-coverage dts-summary-coverage" role="status">{coverage(summary)}</p>}
    </>;
  }
  function renderRequirementSummary(counts: PlRequirementCounts | undefined = requirementReport?.summary) {
    const metrics = requirementColumns.map(({ label, key, title }) => ({ label, title, value: requirementValue(counts, key) }));
    return <StatisticsSummary metrics={metrics} cards={!!group} />;
  }
  const refreshRequirements = !inDts && <button type="button" className="dts-collect" disabled={requirementBusy} onClick={reloadRequirements}>
    <RefreshCw size={16} className={requirementBusy ? "animate-spin" : undefined} aria-hidden />刷新数据
  </button>;
  return <section className="dts-statistics" data-view={group ? "group" : "overview"} data-statistics={view} aria-labelledby="dts-statistics-title" aria-busy={inDts ? busy : requirementBusy}>
    <header className="dts-header">
      <div className="dts-title-row">
        <div className="dts-heading">
          {group && <Button type="button" variant="outline" size="icon" aria-label="返回 PL 组总览"
            title="返回 PL 组总览" onClick={() => openGroup()}><ArrowLeft aria-hidden /></Button>}
          <h2 id="dts-statistics-title" ref={heading} tabIndex={-1} title={group?.name}>{group?.name ?? (inDts ? "问题单处理统计" : "需求任务统计")}</h2>
          <div className="pl-delivery-switch" role="group" aria-label="PL 组统计类型">
            {views.map(([value, label]) => <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>)}
          </div>
        </div>
        <div className="dts-actions">
          {group && refreshRequirements}
          <StatisticsDateFilter value={dates} onChange={setDates} label={inDts ? "创建日期" : "统计区间"}
            dateLabel={inDts ? "创建" : "统计"} allowAll={false}
            title={inDts ? undefined : "已完成任务按完成日期，进行中任务按是否与区间重叠统计"} />
          {inDts && !group && canRefresh && <button type="button" className="dts-collect" disabled={collectionBusy} onClick={() => void refresh()}>
            <RefreshCw size={16} className={collectionBusy ? "animate-spin" : undefined} aria-hidden />{collectionBusy ? "正在采集…" : "采集 DTS 数据"}
          </button>}
          {!group && refreshRequirements}
        </div>
      </div>
      {!group && (inDts ? renderDtsSummary() : renderRequirementSummary())}
    </header>
    {group && (inDts ? !report && renderDtsSummary() : !requirementReport && renderRequirementSummary())}
    {inDts ? <>
    {error && <div role="alert" className="dts-state delivery-error">{error} <Button variant="ghost" size="sm" onClick={() => setRevision(value => value + 1)}>重新加载</Button></div>}
    {collection?.warning && <p role="alert" className="dts-state delivery-error">{collection.warning}</p>}
    {!report && !error && <p className="dts-state" role="status">正在读取问题单统计…</p>}
    {report && (group
      ? <DtsStatisticsDetail key={group.id} report={report} query={query} busy={busy} SessionTable={SessionTable}
        revision={result?.revision ?? revision} renderSummary={renderDtsSummary} onReload={() => setRevision(value => value + 1)} />
      : <GroupOverview report={report} onOpen={openGroup} />)}
    {!group && <footer className="dts-overview-footer">
      <span role="status">{collectionBusy ? "正在采集 DTS 数据…" : collection?.collected_at
        ? <time dateTime={collection.collected_at}>最近采集 {dateTimeFormat.format(new Date(collection.collected_at))}</time>
        : collection && (collection.available ? "等待首次采集" : "DTS 统计网关未配置")}</span>
    </footer>}
    </> : <>
      {requirementError && <p className="dts-state" role="alert">{requirementError}</p>}
      {!requirementReport && !requirementError && <p className="dts-state" role="status">正在读取需求任务统计…</p>}
      {requirementReport && <PlRequirementStatistics report={requirementReport} group={group} onOpen={openGroup}
        renderSummary={renderRequirementSummary} TaskDetails={RequirementTaskDetails} />}
    </>}
  </section>;
}
