import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, GitCompareArrows, ChevronLeft, ChevronRight, History, Search, GitBranch, MessageSquareText } from "lucide-react";
import { listChangePeriods, readChangePeriod, readRoundTitle, type ChangePeriod, type ReviewChangeFile } from "./api";
import { GitDiff } from "./GitDiff";
import { archivedFilePatch, fileKind, type ChangedFile } from "./gitDiffTree";
import { formatLocalClock, formatLocalDateTime } from "./time";
import "./ReviewRoundDiff.css";

export const ReviewRoundNavigation = createContext<((scope: ChangePeriod) => void) | undefined>(undefined);
export function ReviewRoundLink(props: Omit<ChangePeriod, "kind">) {
  const open = useContext(ReviewRoundNavigation);
  return open && <button type="button" className="rr-link" onClick={() => open({ ...props, kind: "review" })}>
    <GitCompareArrows size={14} aria-hidden />查看本轮改动</button>;
}

const keyOf = (scope: ChangePeriod) => JSON.stringify([scope.kind, scope.id, scope.kind === "agent" ? "" : scope.at]);
const fileKey = (file: ReviewChangeFile) => JSON.stringify([file.kind, file.path]);

function ChangeHistory({ periods, selected, choose }: {
  periods: ChangePeriod[]; selected?: ChangePeriod; choose(period: ChangePeriod): void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<ChangePeriod["kind"] | "all">("all");
  const [page, setPage] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function close() { setOpen(false); trigger.current?.focus(); }
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const ordinal = /^(?:第\s*|#)?(\d+)\s*轮?$/.exec(needle)?.[1];
    return periods.filter(p => {
      if (kind !== "all" && p.kind !== kind) return false;
      if (!needle) return true;
      if (ordinal) return p.kind === "agent" && p.label === `第 ${Number(ordinal)} 轮`;
      const date = formatLocalDateTime(p.at, { year: true }).replaceAll("/", "-");
      return [p.label, p.title, ...(p.files ?? []), date, formatLocalDateTime(p.at)]
        .join(" ").toLowerCase().includes(needle);
    });
  }, [periods, query, kind]);
  const size = 8;
  const last = Math.max(0, Math.ceil(matches.length / size) - 1);
  const index = Math.min(page, last);
  return <div className="change-history" ref={root}
    onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    onKeyDown={e => { if (open && e.key === "Escape") { e.stopPropagation(); close(); } }}>
    <button type="button" ref={trigger} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => { setOpen(!open); setPage(0); setQuery(""); setKind("all"); }}>
      <History size={14}/>全部记录 <span>{periods.length}</span></button>
    {open && <div className="change-history-popup" role="dialog" aria-label="改动历史">
      <label className="change-history-search"><Search size={15}/><input ref={search} value={query}
        aria-label="搜索改动记录" placeholder="搜编号、文件名、意见或日期"
        onChange={e => { setQuery(e.target.value); setPage(0); }}/></label>
      <div className="change-history-kinds" role="group" aria-label="记录类型">
        {(["all","agent","review"] as const).map(k => <button type="button" key={k} aria-pressed={kind === k}
          onClick={() => { setKind(k); setPage(0); }}>{k === "all" ? "全部" : k === "agent" ? "任务轮次" : "检视答复"}</button>)}
      </div>
      <div className="change-history-list">
        {matches.slice(index * size, (index + 1) * size).map(p => <button type="button" key={keyOf(p)}
          aria-current={selected && keyOf(selected) === keyOf(p) ? "true" : undefined}
          onClick={() => { choose(p); close(); }}>
          {p.kind === "agent" ? <GitBranch size={15}/> : <MessageSquareText size={15}/>}
          <span><strong>{p.label}</strong>{p.title && <small>{p.title}</small>}</span>
          <time dateTime={p.at}>{formatLocalDateTime(p.at)}</time>
        </button>)}
        {!matches.length && <p role="status">没有匹配的记录</p>}
      </div>
      {!!matches.length && <footer><span>{index * size + 1}–{Math.min(matches.length, (index + 1) * size)} / {matches.length}</span>
        <button type="button" aria-label="上一页" disabled={!index} onClick={() => setPage(index - 1)}><ChevronLeft size={16}/></button>
        <button type="button" aria-label="下一页" disabled={index === last} onClick={() => setPage(index + 1)}><ChevronRight size={16}/></button>
      </footer>}
    </div>}
  </div>;
}

function RoundRail({ periods, selected, onSelect }: {
  periods: ChangePeriod[]; selected?: ChangePeriod; onSelect(scope?: ChangePeriod): void;
}) {
  const pages = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ earlier: false, later: false });
  const overflowing = edges.earlier || edges.later;
  const selectedKey = selected && keyOf(selected);
  const rounds = useMemo(() => {
    const items = periods.filter(p => p.kind === "agent");
    if (selected?.kind === "agent" && !items.some(p => p.id === selected.id)) items.push(selected);
    items.sort((a, b) => Number(a.id.startsWith("r")) - Number(b.id.startsWith("r"))
      || Number(a.id.replace(/^r/, "")) - Number(b.id.replace(/^r/, "")));
    if (selected?.kind === "review") {
      const parent = items.findIndex(p => p.id === selected.responseTurn);
      items.splice(parent < 0 ? items.length : parent + 1, 0, selected);
    }
    return items;
  }, [periods, selected]);

  useLayoutEffect(() => {
    const view = viewport.current!, track = strip.current!, frame = pages.current!;
    function measure() {
      const clipped = track.scrollWidth > frame.clientWidth + 1;
      const earlier = clipped && view.scrollLeft > 1;
      const later = clipped && view.scrollLeft + view.clientWidth < view.scrollWidth - 1;
      setEdges(prev => prev.earlier === earlier && prev.later === later ? prev : { earlier, later });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    observer.observe(track);
    view.addEventListener("scroll", measure);
    measure();
    return () => { view.removeEventListener("scroll", measure); observer.disconnect(); };
  }, []);

  const loaded = periods.length > 0;
  useLayoutEffect(() => {
    const view = viewport.current!;
    const active = strip.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!active) { view.scrollLeft = view.scrollWidth; return; }
    const box = view.getBoundingClientRect(), item = active.getBoundingClientRect();
    if (item.left < box.left || item.right > box.right) {
      view.scrollLeft += item.left - box.left - (box.width - item.width) / 2;
    }
  }, [selectedKey, selected?.responseTurn, loaded, overflowing]);

  function scrollPage(direction: number) {
    const view = viewport.current!;
    view.scrollBy({ left: direction * Math.max(1, view.clientWidth - 80),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return <div className="round-rail" role="group" aria-label="选择改动记录">
    <button type="button" className="round-workspace" aria-pressed={!selected} onClick={() => onSelect()}>
      <GitBranch size={14}/>工作区</button>
    <div className="round-pages" ref={pages}>
      {overflowing && <button type="button" className="round-page" aria-label="向左翻看较早轮次" title="向左翻看较早轮次"
        disabled={!edges.earlier} onClick={() => scrollPage(-1)}><ChevronLeft size={18}/></button>}
      <div className="round-viewport" ref={viewport}>
        <div className="round-strip" ref={strip}>{rounds.map((p, i) => {
          const key = keyOf(p), active = key === selectedKey;
          return <button key={key} type="button" data-scope={p.kind} aria-pressed={active}
            tabIndex={active || (!selected && i === rounds.length - 1) ? 0 : -1}
            aria-label={p.kind === "review" ? `检视答复 · ${p.label}` : p.label}
            title={[p.title, p.label, p.at !== "all" && formatLocalDateTime(p.at, { seconds: true })].filter(Boolean).join(" · ")}
            onKeyDown={e => {
              const target = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: rounds.length - 1 }[e.key];
              if (target === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
              e.preventDefault();
              if (!rounds[target] || target === i) return;
              (strip.current?.children[target] as HTMLButtonElement)?.focus({ preventScroll: true });
              onSelect(rounds[target]);
            }} onClick={() => onSelect(p)}>
            {p.kind === "review" && <MessageSquareText size={13}/>}
            {p.kind === "review" && p.label === "首次处理" ? "首次答复" : p.label}
          </button>;
        })}</div>
      </div>
      {overflowing && <button type="button" className="round-page" aria-label="向右翻看较新轮次" title="向右翻看较新轮次"
        disabled={!edges.later} onClick={() => scrollPage(1)}><ChevronRight size={18}/></button>}
    </div>
  </div>;
}

export function ChangeScopeBar({ task, refresh, selected, onSelect, onReturn, readerBack }: {
  task: string; refresh: string; selected?: ChangePeriod; onSelect(scope?: ChangePeriod): void; onReturn(id: string): void;
  readerBack?: { note?: string; close(): void };
}) {
  const [periods, setPeriods] = useState<ChangePeriod[]>([]);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    listChangePeriods(task, abort.signal).then(rows => { if (!abort.signal.aborted) { setPeriods(rows); setError(false); } })
      .catch(() => { if (!abort.signal.aborted) setError(true); });
    return () => abort.abort();
  }, [task, refresh, retry]);
  useEffect(() => {
    if (!selected) return;
    const saved = periods.find(p => keyOf(p) === keyOf(selected));
    const batch = saved?.kind === "review" && saved.responseTurn?.startsWith("r")
      ? periods.find(p => p.kind === "agent" && p.id === saved.responseTurn) : undefined;
    if (batch) { onSelect(batch); return; }
    if (saved && (saved.at !== selected.at || saved.label !== selected.label || saved.title !== selected.title || saved.responseTurn !== selected.responseTurn)) onSelect(saved);
  }, [periods, selected, onSelect]);
  const responseTurn = selected?.kind === "review" && selected.responseTurn
    ? periods.find(p => p.kind === "agent" && p.id === selected.responseTurn) : undefined;
  const receipt = readerBack?.note && selected?.kind === "agent"
    ? periods.find(p => p.kind === "review" && p.id === readerBack.note && p.earlierTurns?.length
      && (p.responseTurn === selected.id || p.earlierTurns.includes(selected.id))) : undefined;
  const relatedRounds = receipt ? periods.filter(p => p.kind === "agent" && p.id !== selected?.id
    && (p.id === receipt.responseTurn || receipt.earlierTurns?.includes(p.id))) : [];
  return <section className="change-scope-bar" aria-label="任务改动">
    <div className="round-rail-head">
      {readerBack ? <button type="button" className="diff-reader-back" autoFocus onClick={readerBack.close} title="返回（Esc）">
        <ArrowLeft size={16}/>{readerBack.note ? "返回检视意见" : "返回工作台"}</button>
        : <strong><GitCompareArrows size={16}/>任务改动</strong>}
      <div className="change-scope-actions">
        {relatedRounds.map(p => <button key={p.id} type="button" onClick={() => onSelect(p)}>这条意见也在{p.label}修改</button>)}
        {responseTurn && <button type="button" onClick={() => onSelect(responseTurn)}>查看{responseTurn.label}<ArrowRight size={13}/></button>}
        {error && <button type="button" onClick={() => setRetry(n => n + 1)}>重试加载记录</button>}
        {selected?.kind === "review" && <>
          {selected.at !== "all" && periods.filter(p => p.kind === "review" && p.id === selected.id).length > 1 &&
            <button type="button" onClick={() => onSelect({ kind: "review", id: selected.id, title: selected.title, at: "all", label: "历次合计" })}>历次合计</button>}
          {readerBack?.note !== selected.id && <button type="button" onClick={() => onReturn(selected.id)}><ArrowLeft size={13}/>返回这条意见</button>}
        </>}
        {!!periods.length && <ChangeHistory periods={periods} selected={selected} choose={onSelect}/>}
      </div>
    </div>
    <RoundRail periods={periods} selected={selected} onSelect={onSelect}/>
  </section>;
}

function useSnapshot(task: string, scope: ChangePeriod, file?: ReviewChangeFile) {
  const key = JSON.stringify([task, keyOf(scope), scope.at, file && fileKey(file)]);
  const [result, setResult] = useState<{key: string; data?: Awaited<ReturnType<typeof readChangePeriod>>; error?: string}>();
  useEffect(() => {
    const abort = new AbortController();
    readChangePeriod(task, scope, abort.signal, file).then(data => { if (!abort.signal.aborted) setResult({ key, data }); })
      .catch(() => { if (!abort.signal.aborted) setResult({ key, error: "读取归档失败，请重试。" }); });
    return () => abort.abort();
  }, [key]);
  return result?.key === key ? result : undefined;
}

const statusLabel = { added: "新增", deleted: "删除", modified: "修改", unavailable: "无法对比" };
export function ArchivedDiff({ task, scope, retry }: { task: string; scope: ChangePeriod; retry(): void }) {
  const index = useSnapshot(task, scope);
  const [title, setTitle] = useState<string>();
  useEffect(() => {
    if (scope.kind !== "agent") return;
    const abort = new AbortController();
    readRoundTitle(task, scope.id, abort.signal).then(value => {
      if (!abort.signal.aborted) setTitle(value);
    }).catch(() => {});
    return () => abort.abort();
  }, [task, scope.kind, scope.id, scope.at]);
  const files = index?.data?.files;
  const [selected, setSelected] = useState("");
  const file = files?.find(f => fileKey(f) === selected) ?? files?.[0];
  // 文件目录与正文分开读取，只对点开的文件生成差异。
  if (files?.length && file) return <ArchivedFileDiff task={task} scope={scope} files={files}
    file={file} title={title} partial={!!index?.data?.partial} onSelect={setSelected} retry={retry}/>;
  let notice = "正在读取改动…";
  if (index?.error) notice = index.error;
  else if (index?.data?.missingEnd) notice = "已记录这轮的起点。取得结束版本后可以核对改动。";
  else if (index?.data && !index.data.available) notice = scope.kind === "agent"
    ? "找不到这次任务执行的归档。" : "这次答复没有保留改动快照。";
  else if (index?.data) notice = index.data.partial ? "归档不完整，未找到可对比的文件。" : "这一范围内没有文件净变化。";
  return <div className="utility-note" role="status">{title && <strong>{title}</strong>}{notice}
    {index?.error && <button type="button" onClick={retry}>重试</button>}</div>;
}

function ArchivedFileDiff({ task, scope, files, file, title, partial, onSelect, retry }: {
  task: string; scope: ChangePeriod; files: ReviewChangeFile[]; file: ReviewChangeFile; title?: string; partial: boolean;
  onSelect(key: string): void; retry(): void;
}) {
  const body = useSnapshot(task, scope, file);
  const patch = useMemo(() => {
    const data = body?.data;
    if (data?.previous === undefined || data.current === undefined) return;
    return archivedFilePatch(file.path, data.previous, data.current);
  }, [body, file.path]);
  const manifest = useMemo<ChangedFile[]>(() => files.map(f => ({
    key: fileKey(f), path: f.path, kind: f.kind === "doc" ? "文档" : fileKind(f.path), stage: "snapshot",
    sourceLabel: `${f.kind === "doc" ? "任务文档" : "代码仓"} · ${statusLabel[f.status]}`,
    tool: f.tool, changeStatus: f.status,
    ...(f === file && patch ? patch : { lines: [], additions: 0, deletions: 0, stats_status: "unavailable" as const }),
  })), [files, file, patch]);
  const range = scope.kind === "agent" ? scope.label : scope.at === "all" ? "这条意见历次归档的净变化" : `交办至答复 · ${scope.label}`;
  const interval = scope.startedAt && scope.at !== "all" ? ` · ${formatLocalClock(scope.startedAt,true)} → ${formatLocalClock(scope.at,true)}` : "";
  return <GitDiff text="" embeddedBrowser archivedFiles={manifest} onArchiveFileSelect={onSelect}
    roundTitle={title || scope.title || scope.label} scopeLabel={range + interval + (partial ? " · 部分文件未能归档" : "")} activeFileLoading={!body} onRetry={retry}
    activeFileError={body?.error || (body && !patch ? "归档未保留完整文本，或差异过大。" : "")}/>;
}
