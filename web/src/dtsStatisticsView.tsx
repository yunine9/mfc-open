import type { DtsSessionProjection, DtsStatisticsCounts, DtsStatisticsMeasure, DtsStatisticsReport, DtsStatisticsTicket } from "../../src/dtsStatisticsTypes";

import type { IssueOnceGeneratedSessionRow } from "./api";

export type DtsSessionRow = DtsSessionProjection<IssueOnceGeneratedSessionRow>;

/** 与 DTS 一次解决率口径一致的未一次解决判定：负面原因终止，或已交付但未双一次。 */
export function isUnsolvedDtsSession(row?: Pick<DtsSessionRow, "state" | "solved_pass">): boolean {
  if (!row) return false;
  if (row.state === "canceled") return true;
  if (row.state === "unsettled") return false;
  return row.solved_pass === false;
}
export type DtsSessionReport = DtsStatisticsReport<IssueOnceGeneratedSessionRow>;
export type DtsSessionTableProps = {
  sessions?: DtsSessionReport["sessions"];
  busy: boolean;
  outsideTickets?: readonly DtsStatisticsTicket[];
  emptyMessage?: string;
};

const ENDPOINT = "/delivery-analytics/dts-statistics";

export async function dtsRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(ENDPOINT + path, options);
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(error || "无法读取问题单统计，请重试");
  }
  return response.json();
}

const number = new Intl.NumberFormat("zh-CN");
const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;
const ratio = (part?: number, whole?: number) => whole && part !== undefined ? part / whole : undefined;
const fraction = (part?: number, whole?: number) => whole && part !== undefined
  ? `${number.format(part)} / ${number.format(whole)}` : undefined;

interface DtsColumn {
  key: string;
  label: string;
  title?: string;
  value: (row: DtsStatisticsMeasure) => number | undefined;
  format?: (value: number) => string;
  detail?: (row: DtsStatisticsMeasure) => string | undefined;
}

export const dtsColumns: DtsColumn[] = [
  { key: "total", label: "DTS 创建单", value: row => row.total },
  { key: "platform", label: "平台使用率", value: row => ratio(row.platform, row.total), format: percent,
    title: "平台使用单数 / DTS 创建单数", detail: row => fraction(row.platform, row.total) },
  { key: "solved", label: "一次解决率", value: row => ratio(row.solved, row.platform), format: percent,
    title: "一次解决单数 / 平台使用单数，按每张单最近一次实际运行的结果统计",
    detail: row => fraction(row.solved, row.platform) },
];

export const dtsPlatformSessionColumn: DtsColumn = { key: "platform", label: "平台会话", value: row => row.platform };

export function DtsMetricValue({ column, row, compact = false }: { column: DtsColumn; row?: DtsStatisticsMeasure; compact?: boolean }) {
  const value = row && column.value(row);
  if (value === undefined) return "—";
  const detail = !compact && row && column.detail?.(row);
  const formatted = column.format?.(value) ?? number.format(value);
  return <span className="dts-metric-value">{compact ? formatted.replace(/\.0%$/, "%") : formatted}
    {detail && <span className="dts-metric-detail">（{detail}）</span>}
  </span>;
}

export function coverage(row: DtsStatisticsCounts): string {
  if (!row.member_count) return "—";
  const pending = row.member_count - row.collected_members;
  return [pending ? `${pending} 人未采集` : "", row.stale_members ? `${row.stale_members} 人沿用旧数据` : ""].filter(Boolean).join(" · ") || "齐全";
}
