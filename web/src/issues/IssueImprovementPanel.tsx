import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "cn";
import {
  getIssueImprovement,
  getIssueImprovementEvidence,
  getIssueImprovementPolicy,
  putIssueImprovementPolicy,
  startIssueImprovement,
  type IssueImprovementPolicy,
  type IssueImprovementReport,
  type IssueImprovementSummary,
} from "../api";
import { copyText } from "../copyText";
import { Markdown } from "../markdown";

export function IssueImprovementBadge({
  unsolved,
  summary,
}: {
  unsolved: boolean;
  summary?: IssueImprovementSummary;
}) {
  if (!unsolved) return null;
  if (summary?.status === "queued" || summary?.status === "running") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-attention/35 bg-attention-soft px-1.5 py-0.5 text-[11px] font-medium text-attention">
        <LoaderCircle size={10} className="animate-spin" aria-hidden />
        分析中
      </span>
    );
  }
  if (summary?.available) {
    return (
      <span className="inline-flex items-center rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
        已分析
      </span>
    );
  }
  if (summary?.status === "failed") {
    return (
      <span className="inline-flex items-center rounded border border-danger/35 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger"
        title={summary.message}>
        分析失败
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">
      待分析
    </span>
  );
}

function formatEvidencePayload(payload: unknown): { source?: string; text: string } {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    const source = typeof record.citation === "string"
      ? record.citation
      : typeof record.source_citation === "string"
        ? record.source_citation
        : undefined;
    if (typeof record.text === "string") {
      return { source, text: record.text };
    }
    return { source, text: JSON.stringify(payload, null, 2) };
  }
  return { text: String(payload ?? "") };
}

export function IssueImprovementPanel({
  id,
  summary,
  onSummaryChange,
}: {
  id: string;
  summary?: IssueImprovementSummary;
  onSummaryChange?: (next: IssueImprovementSummary) => void;
}) {
  const [report, setReport] = useState<IssueImprovementReport>();
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [evidenceRef, setEvidenceRef] = useState<string | null>(null);
  const [evidenceState, setEvidenceState] = useState<{ loading: boolean; source?: string; text?: string; error?: string }>({ loading: false });

  useEffect(() => {
    setReport(undefined);
    setError("");
    setCopied(false);
    setEvidenceRef(null);
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load(first: boolean) {
      if (first) setLoading(true);
      try {
        const next = await getIssueImprovement(id, controller.signal);
        if (controller.signal.aborted) return;
        setReport(prev => ({ ...next, markdown: next.markdown ?? prev?.markdown }));
        setError("");
        if (next.state) {
          onSummaryChange?.({
            status: next.state.status,
            available: next.state.available,
            finished_at: next.state.finished_at,
            code_reclaimed: next.state.code_reclaimed,
            message: next.state.message,
          });
        }
        if (next.state?.status === "queued" || next.state?.status === "running") {
          timer = setTimeout(() => void load(false), 2000);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "读取初步分析报告失败");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load(true);
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [id, reloadKey]);

  useEffect(() => {
    if (!evidenceRef) return;
    const controller = new AbortController();
    setEvidenceState({ loading: true });
    void getIssueImprovementEvidence(id, evidenceRef, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) return;
        const formatted = formatEvidencePayload(payload);
        setEvidenceState({ loading: false, source: formatted.source, text: formatted.text });
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setEvidenceState({ loading: false, error: cause instanceof Error ? cause.message : "读取证据失败" });
      });
    return () => controller.abort();
  }, [id, evidenceRef]);

  const effectiveStatus = report?.state?.status ?? summary?.status;
  const running = effectiveStatus === "queued" || effectiveStatus === "running" || triggering;
  const markdown = report?.markdown;

  async function triggerAnalysis() {
    setTriggering(true);
    setError("");
    try {
      const next = await startIssueImprovement(id);
      setReport(prev => ({ ...next, markdown: next.markdown ?? prev?.markdown }));
      if (next.state) {
        onSummaryChange?.({
          status: next.state.status,
          available: next.state.available,
          finished_at: next.state.finished_at,
          code_reclaimed: next.state.code_reclaimed,
          message: next.state.message,
        });
      }
      setReloadKey(k => k + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "启动分析失败");
    } finally {
      setTriggering(false);
    }
  }

  async function handleCopy() {
    if (!markdown) return;
    try {
      await copyText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "复制失败");
    }
  }

  function handleMarkdownClick(event: React.MouseEvent<HTMLDivElement>) {
    const anchor = (event.target as HTMLElement | null)?.closest("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";
    const match = /\/improvement\/evidence\?ref=([a-f0-9]{64})$/i.exec(href)
      ?? /^analysis:\/\/evidence\/([a-f0-9]{64})$/i.exec(href);
    if (!match) return;
    event.preventDefault();
    setEvidenceRef(match[1]);
  }

  const evidenceBase = `/issues/${encodeURIComponent(id)}/improvement/evidence?ref=`;
  const renderedMarkdown = markdown
    ? markdown.replace(/\(analysis:\/\/evidence\/([a-f0-9]{64})\)/gi, `(${evidenceBase}$1)`)
    : undefined;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {report?.state?.finished_at && !running && (
            <span>更新于 {new Date(report.state.finished_at).toLocaleString("zh-CN")}</span>
          )}
          {running && (
            <span role="status" className="inline-flex items-center gap-1.5 text-attention">
              <LoaderCircle size={14} className="animate-spin" aria-hidden />
              {effectiveStatus === "queued" ? "已排队等待分析" : "正在分析会话记录与代码现场"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {markdown && (
            <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy()}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "已复制" : "复制 Markdown"}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={running} onClick={() => void triggerAnalysis()}>
            <RefreshCw size={14} className={cn(running && "animate-spin")} />
            {effectiveStatus === "failed" || error ? "重试分析" : markdown ? "重新分析" : "开始分析"}
          </Button>
          <a
            href={`/issues/${encodeURIComponent(id)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-text-strong hover:bg-surface-2"
          >
            会话控制台
            <ExternalLink size={13} aria-hidden />
          </a>
        </div>
      </div>

      {report?.state?.code_reclaimed && (
        <p className="delivery-note m-0">代码目录已回收，本报告基于会话保留材料与提交清单生成。</p>
      )}
      {report?.state?.status === "failed" && (
        <p role="alert" className="delivery-error m-0">
          分析失败：{report.state.message ?? "请重试"}{markdown ? "（下方保留上次报告）" : ""}
        </p>
      )}
      {error && <p role="alert" className="delivery-error m-0">{error}</p>}

      {loading && !markdown && !running && (
        <p role="status" className="m-0 py-6 text-sm text-muted-foreground">正在读取初步分析报告…</p>
      )}

      {!loading && !running && !markdown && !error && report?.state?.status !== "failed" && (
        <div className="rounded-lg border border-line bg-canvas p-5 text-sm text-muted-foreground">
          暂未生成初步分析报告，点击右上角「开始分析」即可生成。
        </div>
      )}

      {renderedMarkdown && (
        <div
          className={cn(
            "min-w-0 overflow-x-auto rounded-lg border border-line bg-canvas p-5 text-sm leading-relaxed",
            "[&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-semibold",
            "[&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:border-b [&_h2]:border-line [&_h2]:pb-1.5 [&_h2]:text-base [&_h2]:font-semibold",
            "[&_h3]:mt-3.5 [&_h3]:mb-1.5 [&_h3]:text-sm [&_h3]:font-semibold",
            "[&_p]:my-2 [&_ul]:my-2 [&_ul]:space-y-1.5 [&_ol]:my-2 [&_ol]:space-y-1.5",
            "[&_a[href*='/improvement/evidence']]:mx-0.5 [&_a[href*='/improvement/evidence']]:inline-flex [&_a[href*='/improvement/evidence']]:items-center [&_a[href*='/improvement/evidence']]:rounded [&_a[href*='/improvement/evidence']]:border [&_a[href*='/improvement/evidence']]:border-primary/30 [&_a[href*='/improvement/evidence']]:bg-primary/10 [&_a[href*='/improvement/evidence']]:px-1.5 [&_a[href*='/improvement/evidence']]:py-0.5 [&_a[href*='/improvement/evidence']]:text-xs [&_a[href*='/improvement/evidence']]:font-medium [&_a[href*='/improvement/evidence']]:text-primary [&_a[href*='/improvement/evidence']]:no-underline hover:[&_a[href*='/improvement/evidence']]:bg-primary/15",
          )}
          onClick={handleMarkdownClick}
        >
          <Markdown text={renderedMarkdown} />
        </div>
      )}

      <Dialog open={evidenceRef !== null} onOpenChange={open => { if (!open) setEvidenceRef(null); }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>证据原文</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {evidenceState.source ?? (evidenceRef ? `ref:${evidenceRef.slice(0, 12)}` : "")}
            </DialogDescription>
          </DialogHeader>
          {evidenceState.loading && <p className="m-0 text-sm text-muted-foreground">正在读取证据…</p>}
          {evidenceState.error && <p role="alert" className="delivery-error m-0">{evidenceState.error}</p>}
          {evidenceState.text !== undefined && (
            <pre className="m-0 max-h-[60vh] overflow-auto rounded-md border border-line bg-surface-2 p-3 font-mono text-xs whitespace-pre-wrap">
              {evidenceState.text}
            </pre>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function IssueImprovementPolicyControl() {
  const [policy, setPolicy] = useState<IssueImprovementPolicy>();
  const [enabled, setEnabled] = useState(true);
  const [days, setDays] = useState("30");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void getIssueImprovementPolicy(controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setPolicy(next);
        setEnabled(next.enabled);
        setDays(String(next.backfill_days));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!policy?.can_configure) return null;

  async function save() {
    const parsedDays = Number(days);
    if (!days.trim() || !Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 180) {
      setError("补跑窗口须为 1 至 180 的整数天");
      return;
    }
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const next = await putIssueImprovementPolicy({ enabled, backfill_days: parsedDays });
      setPolicy(next);
      setEnabled(next.enabled);
      setDays(String(next.backfill_days));
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="delivery-method">
      <summary>未一次解决自动分析</summary>
      <div className="flex flex-wrap items-center gap-3 py-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
          自动分析未一次解决的问题单
        </label>
        <label className="flex items-center gap-2">
          历史补跑窗口
          <input
            className="w-20 rounded border border-line bg-surface px-2 py-1"
            type="number"
            min="1"
            max="180"
            aria-label="历史补跑窗口天数"
            value={days}
            onChange={event => setDays(event.target.value)}
          />
          天
        </label>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void save()}>
          {busy ? "保存中…" : saved ? "已保存" : "保存"}
        </Button>
      </div>
      {error && <p role="alert" className="delivery-error">{error}</p>}
    </details>
  );
}
