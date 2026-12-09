import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { IssueTokenUsage } from "../api";
import { aggregateIssueTokenUsage, type IssueTokenTotals } from "./issueTokenTotals";

const amount = (value: number | undefined) => value === undefined ? "—" : value.toLocaleString();
const shortNumber = new Intl.NumberFormat("en", { maximumSignificantDigits: 3 });

function shortAmount(value?: number) {
  if (value === undefined) return "—";
  if (value >= 999_500) return `${shortNumber.format(value / 1_000_000)}M`;
  if (value >= 1_000) return `${shortNumber.format(value / 1_000)}K`;
  return amount(value);
}

function CompactTokenUsage({ total, input, output, summary = false, pending = false, details }: {
  total?: number; input?: number; output?: number; summary?: boolean; pending?: boolean; details?: ReactNode;
}) {
  const headline = total === undefined && pending ? "计算中…" : shortAmount(total);
  if (total === undefined && !details) return headline;
  return <Tooltip>
    <TooltipTrigger render={<span tabIndex={0} />} className="issue-token-compact" title="" delay={250}>
      <strong>{!summary && "合计 "}{headline}</strong>
      {total !== undefined && <small>{summary ? "输入" : "入"} {shortAmount(input)} / {summary ? "输出" : "出"} {shortAmount(output)}</small>}
    </TooltipTrigger>
    <TooltipContent>
      <div className="grid gap-1">
        {total !== undefined && <p>合计 {amount(total)} · 输入 {amount(input)} · 输出 {amount(output)}</p>}
        {details}
      </div>
    </TooltipContent>
  </Tooltip>;
}

function usageLabel(usage: IssueTokenUsage): string | undefined {
  if (usage.estimated) return usage.estimated.comparable ? "含估算" : "含粗估";
  if (usage.missing_reports) return "部分记录";
  if (usage.history_status === "pending") return "历史处理中";
  if (usage.history_status === "partial" || usage.history_status === "unavailable") return "部分记录";
  return undefined;
}

function estimateTitle(usage: IssueTokenUsage): string | undefined {
  const estimate = usage.estimated;
  if (!estimate) return undefined;
  return estimate.calibration
    ? `${estimate.method}；校准 ${estimate.calibration.samples} 个会话，平均相对误差 ${(estimate.calibration.mape * 100).toFixed(1)}%`
    : `${estimate.method}，不可与真实用量比较`;
}

export function IssueTokenCell({ usage, compact = false }: { usage?: IssueTokenUsage; compact?: boolean }) {
  if (!usage?.total) return usage?.history_status === "pending" ? "计算中…" : "—";
  const input = usage.missing_input && !usage.total.input_tokens ? undefined : usage.total.input_tokens;
  const output = usage.missing_output && !usage.total.output_tokens ? undefined : usage.total.output_tokens;
  if (compact) return <CompactTokenUsage total={usage.total.total_tokens} input={input} output={output} />;
  return <span className="inline-flex flex-col items-start gap-0.5 whitespace-nowrap tabular-nums">
    <span>合计 <strong>{amount(usage.total.total_tokens)}</strong></span>
    <span>输入 {amount(input)}</span>
    <span>输出 {amount(output)}</span>
  </span>;
}

export function IssueTokenUsagePanel({ usage }: { usage?: IssueTokenUsage }) {
  const label = usage ? usageLabel(usage) : "暂无记录";
  return <Card className="border-line" aria-label="问题会话模型用量">
    <CardHeader className="pt-4"><CardTitle className="flex items-center gap-2">
      模型用量 {label && <Badge variant={usage ? "warning" : "outline"} title={usage ? estimateTitle(usage) : undefined}>{label}</Badge>}
    </CardTitle></CardHeader>
    <CardContent className="pb-4 pt-3">
      <dl className="grid grid-cols-5 gap-3 tabular-nums">
        <div><dt>合计</dt><dd className="font-semibold">{amount(usage?.total?.total_tokens)}</dd></div>
        <div><dt>{usage?.estimated && !usage.estimated.comparable ? "输入（含粗估）" : "输入（不含缓存）"}</dt><dd className="font-semibold">{amount(usage?.missing_input && !usage.total?.input_tokens ? undefined : usage?.total?.input_tokens)}</dd></div>
        <div><dt>输出</dt><dd className="font-semibold">{amount(usage?.missing_output && !usage.total?.output_tokens ? undefined : usage?.total?.output_tokens)}</dd></div>
        <div><dt>缓存读取（已上报）</dt><dd className="font-semibold">{amount(usage?.actual?.cache_read_tokens)}</dd></div>
        <div><dt>缓存写入（已上报）</dt><dd className="font-semibold">{amount(usage?.actual?.cache_write_tokens)}</dd></div>
      </dl>
    </CardContent>
  </Card>;
}

export function IssueTokenGroupCell({ totals }: { totals?: IssueTokenTotals }) {
  if (!totals?.available) return "—";
  return <span className="tabular-nums">
    {amount(totals.actual.input + totals.actual.output + totals.estimated.input + totals.estimated.output
      + totals.rough.input + totals.rough.output)}
  </span>;
}

export function IssueTokenSummary({ rows, compact = false }: {
  rows: ReadonlyArray<{ id: string; token_usage?: IssueTokenUsage }>; compact?: boolean;
}) {
  const totals = aggregateIssueTokenUsage(rows);
  const estimatedInput = totals.estimated.input + totals.rough.input;
  const estimatedOutput = totals.estimated.output + totals.rough.output;
  const estimatedSessions = totals.estimated.sessions + totals.rough.sessions;
  const input = totals.actual.input + estimatedInput;
  const output = totals.actual.output + estimatedOutput;
  const display = (value: number) => amount(totals.available ? value : undefined);
  const total = !totals.available && totals.pending ? "计算中…" : display(input + output);
  const details = (estimatedSessions > 0 || totals.unavailable > 0 || totals.pending > 0) && <>
    {estimatedSessions > 0 && <p>其中 {amount(estimatedInput + estimatedOutput)} Token 来自 {estimatedSessions} 个会话的历史估算。
      {totals.rough.sessions > 0 && "部分历史估算的输入可能含缓存。"}</p>}
    {totals.unavailable > 0 && <p>{totals.unavailable} 个会话暂无用量。模型未上报可用数值，留存记录也未能算出历史用量。可在按会话表查看显示为「—」的会话。</p>}
    {totals.pending > 0 && <p>{totals.pending} 个会话正在计算历史用量。</p>}
  </>;
  if (compact) return <CompactTokenUsage summary total={totals.available ? input + output : undefined}
    input={input} output={output} pending={totals.pending > 0} details={details} />;
  return <div role="group" aria-label="Token 用量汇总"
    className="inline-flex items-center gap-3 whitespace-nowrap text-sm">
    <span className="font-medium text-text-strong">Token 用量</span>
    <Separator orientation="vertical" />
    <dl className="flex items-baseline gap-4 tabular-nums text-muted-foreground">
      <div className="flex items-baseline gap-1.5"><dt>合计</dt><dd className="font-semibold text-text-strong">
        {details ? <Tooltip>
          <TooltipTrigger type="button" className="cursor-help rounded-sm focus-visible:ring-2 focus-visible:ring-ring">
            {total}
          </TooltipTrigger>
          <TooltipContent>
            <div className="grid gap-1">{details}</div>
          </TooltipContent>
        </Tooltip> : total}
      </dd></div>
      <div className="flex items-baseline gap-1.5"><dt>输入</dt><dd className="font-medium text-text-strong">{display(input)}</dd></div>
      <div className="flex items-baseline gap-1.5"><dt>输出</dt><dd className="font-medium text-text-strong">{display(output)}</dd></div>
    </dl>
  </div>;
}
