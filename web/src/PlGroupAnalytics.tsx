import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, CalendarDays, ChevronDown, Download, FileText, RefreshCw, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { completionDateRange, type CompletionDates } from "./CompletionDateFilter";
import type { PlGroupAnalyticsReport, PlMemberResult, PlModuleResult, PlResultLink } from "../../src/plGroupAnalyticsTypes";

type Period = "7" | "30" | "quarter" | "custom";
const dateText = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
function periodDates(period: Exclude<Period, "custom">): CompletionDates {
  const end = new Date(), start = new Date(end);
  if (period === "quarter") { start.setMonth(Math.floor(start.getMonth() / 3) * 3, 1); }
  else start.setDate(start.getDate() - Number(period) + 1);
  return { from: dateText(start), to: dateText(end) };
}
const percent = (value: number | null) => value === null ? "—" : `${Number(value.toFixed(1))}%`;
function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "green" | "amber" | "purple" }) {
  return <span className={`pl-tag pl-tag-${tone}`}><i aria-hidden />{children}</span>;
}
function Count({ value, unit }: { value: number | null; unit: string }) {
  return <span className={`pl-result-count${value === 0 || value === null ? " pl-zero" : ""}`}><b>{value ?? "—"}</b><span>{unit}</span></span>;
}
function ResultLinks({ title, records, empty }: { title: string; records: Array<PlResultLink & { terminated?: boolean }>; empty: string }) {
  return <section className="pl-detail-section"><h3>{title}<span>{records.length}</span></h3>
    {records.length ? <ul>{records.map(record => <li key={record.id}><a href={record.href} target="_blank" rel="noreferrer">{record.title}<ArrowRight size={14} /></a>
      {(record.at || record.terminated) && <small>{record.at ? new Date(record.at).toLocaleDateString("zh-CN") : ""}{record.terminated ? " · 负面原因终止，计入一次解决分母" : ""}</small>}</li>)}</ul> : <p>{empty}</p>}
  </section>;
}

export function PlGroupAnalytics() {
  const [groupId, setGroupId] = useState("");
  const [defaultGroupId, setDefaultGroupId] = useState("");
  const [period, setPeriod] = useState<Period>("30"), [dates, setDates] = useState(() => periodDates("30"));
  const [report, setReport] = useState<PlGroupAnalyticsReport>();
  const [groups, setGroups] = useState<PlGroupAnalyticsReport["groups"]>([]);
  const [busy, setBusy] = useState(true), [error, setError] = useState("");
  const [revision, setRevision] = useState(0), [exporting, setExporting] = useState(false);
  const [query, setQuery] = useState(""), [page, setPage] = useState(0);
  const [detail, setDetail] = useState<{ kind: "module"; row: PlModuleResult } | { kind: "member"; row: PlMemberResult }>();
  const [actionsTarget, setActionsTarget] = useState<HTMLElement | null>(null);
  const datePicker = useRef<HTMLDetailsElement>(null);
  const lastRefresh = useRef(0);
  const validDates = !!dates.from && !!dates.to && dates.from <= dates.to;
  const params = new URLSearchParams(groupId ? { group_id: groupId } : {});
  if (validDates) for (const [key, value] of Object.entries(completionDateRange(dates))) if (value) params.set(key, value);
  const requestQuery = params.toString();
  useEffect(() => { setActionsTarget(document.getElementById("delivery-analysis-actions")); }, []);
  useEffect(() => {
    setDetail(undefined); setReport(undefined);
    if (!validDates) { setBusy(false); return; }
    const controller = new AbortController();
    const refresh = revision !== lastRefresh.current;
    lastRefresh.current = revision;
    setBusy(true); setError("");
    void (async () => {
      try {
        const response = await fetch(`/delivery-analytics/pl-groups?${requestQuery}${refresh ? "&refresh=1" : ""}`, { signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 401 ? "请先登录后查看交付分析" : (await response.json()).error || "PL 组成果加载失败");
        const data: PlGroupAnalyticsReport = await response.json();
        if (!controller.signal.aborted) { setReport(data); setGroups(data.groups); setDefaultGroupId(data.group_id ?? ""); }
      } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "加载失败，请重试"); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    })();
    return () => controller.abort();
  }, [requestQuery, revision, validDates]);
  useEffect(() => { setPage(0); }, [query, groupId]);
  const members = (report?.members ?? []).filter(row => `${row.name} ${row.account}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const pages = Math.max(1, Math.ceil(members.length / 6)), currentPage = Math.min(page, pages - 1);
  const selectedGroup = groups.find(group => group.id === (groupId || defaultGroupId));
  async function download() {
    if (!report?.group_id) return;
    setExporting(true); setError("");
    try {
      const exportParams = new URLSearchParams({ group_id: report.group_id });
      for (const [key, value] of Object.entries(report.range)) if (value) exportParams.set(key, value);
      const response = await fetch(`/delivery-analytics/pl-groups/export?${exportParams}`);
      if (!response.ok) throw new Error(response.status === 401 ? "请先登录后导出" : (await response.json()).error || "导出失败，请重试");
      const href = URL.createObjectURL(await response.blob()), anchor = document.createElement("a");
      anchor.href = href; anchor.download = "PL组建设与结果.xlsx"; anchor.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "导出失败，请重试"); }
    finally { setExporting(false); }
  }
  const actions = <div className="pl-actions"><Button variant="outline" size="sm" onClick={() => setRevision(value => value + 1)} disabled={busy || !validDates}><RefreshCw className={busy ? "animate-spin" : ""} />刷新</Button>
    <Button variant="outline" size="sm" onClick={() => void download()} disabled={busy || exporting || !report?.group_id || !validDates}><Download />{exporting ? "导出中…" : "导出概览"}</Button></div>;
  return <div className="pl-overview" aria-busy={busy}>
    {actionsTarget ? createPortal(actions, actionsTarget) : actions}
    <div className="pl-toolbar">
      <Select value={groupId || defaultGroupId} onValueChange={value => { if (value) setGroupId(value); }} disabled={!groups.length}>
        <SelectTrigger className="pl-group-select" aria-label="选择 PL 组"><Users size={18} /><SelectValue>{selectedGroup?.name ?? (busy ? "正在读取 PL 组…" : "暂无 PL 组")}</SelectValue></SelectTrigger>
        <SelectContent>{groups.map(group => <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>)}</SelectContent>
      </Select>
      {selectedGroup && <div className="pl-group-meta"><span><b>{selectedGroup.module_count}</b> 个特性</span><span><b>{selectedGroup.member_count}</b> 名成员</span></div>}
      <div className="pl-toolbar-right"><div className="pl-period" aria-label="成果日期快捷选择">{([["7", "近 7 天"], ["30", "近 30 天"], ["quarter", "本季度"]] as const).map(([key, label]) =>
        <button key={key} aria-pressed={period === key} onClick={() => { setPeriod(key); setDates(periodDates(key)); if (datePicker.current) datePicker.current.open = false; }}>{label}</button>)}</div>
        <details ref={datePicker} className="pl-date-picker"><summary aria-label="选择成果日期"><span>成果日期　{dates.from.replaceAll("-", ".")} — {dates.to.replaceAll("-", ".")}</span><CalendarDays size={16} /></summary>
          <div className="pl-date-fields"><label>开始日期<Input type="date" aria-label="成果开始日期" value={dates.from} max={dates.to || undefined} onChange={event => { setPeriod("custom"); setDates({ ...dates, from: event.target.value }); }} /></label>
            <label>结束日期<Input type="date" aria-label="成果结束日期" value={dates.to} min={dates.from || undefined} onChange={event => { setPeriod("custom"); setDates({ ...dates, to: event.target.value }); }} /></label>
            <Button variant="outline" size="sm" onClick={() => { if (datePicker.current) datePicker.current.open = false; }}>收起</Button></div>
        </details>
      </div>
    </div>
    {!validDates && <p role="alert" className="delivery-error">请选择有效的开始和结束日期，开始日期不能晚于结束日期。</p>}
    {error && <p role="alert" className="delivery-error">{error}</p>}
    {!!report?.warnings.length && <div role="alert" className="pl-warning">部分数据未能读取，请修复后刷新。{report.warnings.map(warning => <p key={warning}>{warning}</p>)}</div>}
    {busy && <p className="pl-empty" role="status">正在读取建设与交付结果…</p>}
    {report && !report.group_id && <div className="pl-empty">尚未配置 PL 组。<a href="/configuration?tab=pl-groups">前往配置中心</a></div>}
    {report?.group_id && <>
      <section className="pl-card pl-modules"><div className="pl-card-heading"><h2>特性建设与结果</h2><span className="pl-count">{report.modules.length} 个特性</span><span className="pl-scope">知识建设：当前状态　·　交付结果：所选期间</span></div>
        <div className="pl-table-scroll"><table><colgroup>{[14, 33, 23, 22, 8].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
          <thead><tr><th>特性 / 责任人</th><th>知识建设</th><th>需求交付 / 首次实现占比</th><th>DTS 修复完成 / 一次解决率</th><th><span className="sr-only">明细</span></th></tr></thead>
          <tbody>{report.modules.map(row => <tr key={row.id}><td><div className="pl-module-name" title={row.name}>{row.name}{row.archived && <span className="pl-archived">已归档</span>}</div><div className="pl-owner">{row.owner_name}</div></td>
            <td><div className="pl-knowledge"><a href={row.knowledge.href} target="_blank" rel="noreferrer"><Tag tone={row.knowledge.formal ? "green" : "neutral"}>{row.knowledge.formal ? "已有正式知识" : "暂无正式知识"}</Tag></a>
              {row.knowledge.tasks[0] ? <div className="pl-knowledge-task"><a title={row.knowledge.tasks[0].title} href={row.knowledge.tasks[0].href} target="_blank" rel="noreferrer">{row.knowledge.tasks[0].title}</a><Tag tone={row.knowledge.tasks[0].attention ? "amber" : "purple"}>{row.knowledge.tasks[0].status}</Tag>{row.knowledge.tasks.length > 1 && <button className="pl-more" onClick={() => setDetail({ kind: "module", row })}>+{row.knowledge.tasks.length - 1}</button>}</div>
                : <span className="pl-no-result">{row.knowledge.formal ? "当前无建设任务" : "暂无建设任务"}</span>}</div></td>
            <td><div className="pl-result-pair"><Count value={row.requirements.completed} unit="次合入" />{row.requirements.completed > 0 && <div className="pl-result-quality"><strong>{percent(row.requirements.first_percent)}</strong><small>{row.requirements.measured} / {row.requirements.completed} 次有统计</small></div>}</div></td>
            <td><div className="pl-result-pair"><Count value={row.issues.available ? row.issues.completed : null} unit={row.issues.available ? "个完成" : "未接入"} />{row.issues.available && row.issues.total > 0 && <div className="pl-result-quality"><strong>{percent(row.issues.rate)}</strong><small>{row.issues.solved} / {row.issues.total} 个一次解决</small></div>}</div></td>
            <td><button className="pl-detail-link" aria-label={`查看 ${row.name} 的明细`} onClick={() => setDetail({ kind: "module", row })}>明细<ArrowRight size={14} /></button></td></tr>)}</tbody>
        </table></div>
        {!report.modules.length && <p className="pl-empty">当前 PL 组尚未关联特性</p>}
        <div className="pl-module-footer"><span className="pl-summary-label">组内汇总</span><span><b>{report.summary.formal_modules} / {report.modules.length}</b> 个特性已有正式知识</span><i /><span>需求合入 <b>{report.summary.requirements.completed}</b> 次</span><i /><span>DTS 修复完成 <b>{report.summary.issues.available ? report.summary.issues.completed : "—"}</b> 个</span><i /><span>DTS 一次解决 <b>{report.summary.issues.available ? `${report.summary.issues.solved} / ${report.summary.issues.total}` : "—"}</b></span></div>
      </section>
      <section className="pl-card pl-members"><div className="pl-card-heading"><h2>成员作业成果</h2><span className="pl-count">全部 {report.members.length} 人</span><label className="pl-member-search"><Search size={15} /><input aria-label="搜索成员" placeholder="搜索成员" value={query} onChange={event => setQuery(event.target.value)} /></label></div>
        <div className="pl-table-scroll"><table><colgroup>{[14, 18, 18, 42, 8].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup><thead><tr><th>成员</th><th>负责的需求合入</th><th>负责的 DTS 修复完成</th><th>本期知识发布</th><th><span className="sr-only">明细</span></th></tr></thead>
          <tbody>{members.slice(currentPage * 6, currentPage * 6 + 6).map(row => <tr key={row.account}><td><div className="pl-person" title={`${row.name} · ${row.account}`}><span className="pl-avatar">{row.name.slice(0, 1)}</span><b>{row.name}</b></div></td>
            <td><Count value={row.requirements.completed} unit="次" /></td><td><Count value={row.issues.available ? row.issues.completed : null} unit={row.issues.available ? "个" : "未接入"} /></td>
            <td>{row.publications[0] ? <div className="pl-published"><FileText size={15} /><a href={row.publications[0].href} title={row.publications[0].title} target="_blank" rel="noreferrer">{row.publications[0].title}</a><Tag tone="green">已发布</Tag>{row.publications.length > 1 && <button className="pl-more" onClick={() => setDetail({ kind: "member", row })}>+{row.publications.length - 1}</button>}</div> : <span className="pl-no-result">暂无本期发布</span>}</td>
            <td><button className="pl-detail-link" aria-label={`查看 ${row.name} 的明细`} onClick={() => setDetail({ kind: "member", row })}>明细<ArrowRight size={14} /></button></td></tr>)}</tbody>
        </table></div>
        {!members.length && <p className="pl-empty">{query.trim() ? "未找到匹配的成员" : "当前 PL 组尚未配置成员"}</p>}
        <div className="pl-table-footer"><span>{query.trim() ? `匹配 ${members.length} 名成员` : `共 ${report.members.length} 名成员 · 保留本期无成果记录的成员`}</span><div className="pl-pager"><button disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>上一页</button><span>{currentPage + 1} / {pages}</span><button disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>下一页</button></div></div>
      </section>
      <div className="pl-footnote"><span>按当前 PL 组归属展示 · 人员交付按任务责任人归属</span><details className="pl-method"><summary>统计口径<ChevronDown size={13} /></summary><div>
        <p>知识建设按模块 Owner 所在的 PL 组查看。交付结果按配置中心成员统计，需求归当前责任人，DTS 归采集记录中的最后实施修改人。</p>
        <p>需求只计已合入的交付单元，主任务不重复计数，同一任务每轮交付单独计数。首次实现占比沿用交付分析，按可追溯代码行数加权，缺少统计显示“—”。</p>
        <p>DTS 修复完成沿用交付分析的已交付口径，不等于 MR 已合入。一次解决分母包含修复完成与负面原因终止。</p>
        <p>知识建设显示当前正式知识和建设任务，不受日期过滤。本期知识发布按首次提交批次的日期筛选，只计已确认合入的知识 MR，归属首次提交批次的操作者；同一 MR 的同一文档不重复计数，最终删除的文档不计入。缺少发布批次的历史记录不估算，知识同步人不算发布人。</p>
      </div></details></div>
    </>}
    <Sheet open={!!detail} onOpenChange={open => { if (!open) setDetail(undefined); }}><SheetContent className="pl-detail-sheet data-[side=right]:w-[600px] data-[side=right]:sm:max-w-[600px]">
      <SheetHeader><SheetTitle>{detail?.row.name} · 成果明细</SheetTitle><SheetDescription>{detail?.kind === "module" ? `责任人：${detail.row.owner_name}` : detail?.row.account} · {dates.from} 至 {dates.to}</SheetDescription></SheetHeader>
      {detail && <div className="pl-detail-body">
        {detail.kind === "module" && <><section className="pl-detail-section"><h3>当前正式知识</h3><a href={detail.row.knowledge.href} target="_blank" rel="noreferrer">{detail.row.knowledge.formal ? "查看正式知识" : "查看模块知识目录"}<ArrowRight size={14} /></a></section><ResultLinks title="当前建设任务" records={detail.row.knowledge.tasks.map(task => ({ ...task, title: `${task.title} · ${task.status}` }))} empty="当前无建设任务" /></>}
        <ResultLinks title="负责的需求合入" records={detail.row.requirements.records} empty="本期无需求合入记录" />
        <ResultLinks title="DTS 交付与终止记录" records={detail.row.issues.records} empty={detail.row.issues.available ? "本期无 DTS 结果记录" : "DTS 未接入"} />
        {detail.kind === "member" && <ResultLinks title="本期知识发布" records={detail.row.publications} empty="暂无本期发布记录" />}
      </div>}
    </SheetContent></Sheet>
  </div>;
}
