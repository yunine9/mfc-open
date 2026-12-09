import { useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const dimensions = [["account", "按人"], ["module", "按模块"]] as const;
type Dimension = typeof dimensions[number][0];

export function usePlGroupScope() {
  const [dimension, setDimension] = useState<Dimension>("account");
  const [selection, setSelection] = useState<Partial<Record<Dimension, string>>>({});
  const [collapsed, setCollapsed] = useState(false);
  return { dimension, setDimension, selectedKey: selection[dimension], collapsed, setCollapsed,
    select: (key?: string) => setSelection(current => ({ ...current, [dimension]: key })) };
}

type ScopeState = ReturnType<typeof usePlGroupScope>;
type ScopeMetrics = { count: ReactNode; detail: ReactNode };

function ScopeEntry({ name, metrics, countTitle, selected, resultId, onSelect }: {
  name: string; metrics: ScopeMetrics; countTitle: string; selected: boolean; resultId: string; onSelect: () => void;
}) {
  return <button type="button" className="dts-scope-entry" aria-label={name} aria-pressed={selected}
    aria-controls={resultId} onClick={onSelect}>
    <span className="dts-scope-entry-main">
      <strong title={name}>{name}</strong>
      <span title={countTitle}>{metrics.count}</span>
    </span>
    <small className="dts-scope-rates">{metrics.detail}</small>
  </button>;
}

export function PlGroupScopeSidebar<Row extends { name: string }>({
  scope, rows, summary, resultId, label, accountLabel, countTitle, rowKey, rowCount, metrics,
}: {
  scope: ScopeState;
  rows: Record<Dimension, readonly Row[]>;
  summary: ScopeMetrics;
  resultId: string;
  label: string;
  accountLabel: string;
  countTitle: string;
  rowKey: (row: Row) => string;
  rowCount: (row: Row) => number | undefined;
  metrics: (row: Row) => ScopeMetrics;
}) {
  const [search, setSearch] = useState("");
  if (scope.collapsed) return null;
  const current = rows[scope.dimension];
  const selectedKey = current.some(row => rowKey(row) === scope.selectedKey) ? scope.selectedKey : undefined;
  const keyword = search.trim().toLowerCase();
  const visible = current.filter(row => row.name.toLowerCase().includes(keyword) || rowKey(row).toLowerCase().includes(keyword))
    .sort((a, b) => (rowCount(b) ?? -1) - (rowCount(a) ?? -1) || a.name.localeCompare(b.name, "zh-CN"));
  const searchLabel = scope.dimension === "account" ? "搜索人员" : "搜索模块";

  return <aside className="pl-detail-card dts-scope-panel" aria-label={label}>
    <div className="dts-scope-controls">
      <div className="dts-scope-switch">
        <div className="delivery-issue-views dts-scope-dimensions" role="group" aria-label="范围维度">
          {dimensions.map(([key, title]) => <button type="button" key={key} aria-pressed={key === scope.dimension}
            onClick={() => { if (key !== scope.dimension) setSearch(""); scope.setDimension(key); }}>
            {title} <small>({rows[key].length})</small></button>)}
        </div>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="收起维度栏" title="收起维度栏"
          onClick={() => scope.setCollapsed(true)}><PanelLeftClose aria-hidden /></Button>
      </div>
      <div className="dts-scope-search">
        <Search size={14} aria-hidden />
        <Input type="search" aria-label={searchLabel} placeholder={searchLabel} value={search}
          onChange={event => setSearch(event.target.value)} />
      </div>
      <ScopeEntry name="全组汇总" metrics={summary} countTitle={countTitle} resultId={resultId}
        selected={selectedKey === undefined} onSelect={() => scope.select()} />
    </div>
    <ul key={scope.dimension} className="dts-scope-list" aria-label={scope.dimension === "account" ? accountLabel : "业务模块"}>
      {visible.map(row => {
        const key = rowKey(row);
        return <li key={key}><ScopeEntry name={row.name} metrics={metrics(row)} countTitle={countTitle}
          selected={selectedKey === key} resultId={resultId} onSelect={() => scope.select(key)} /></li>;
      })}
      {!visible.length && <li className="dts-state">{keyword ? "没有匹配结果" : "当前范围暂无数据"}</li>}
    </ul>
  </aside>;
}

export function PlGroupScopeExpand({ scope }: { scope: ScopeState }) {
  return scope.collapsed && <Button type="button" variant="ghost" size="icon-sm" aria-label="展开维度栏" title="展开维度栏"
    onClick={() => scope.setCollapsed(false)}><PanelLeftOpen aria-hidden /></Button>;
}
