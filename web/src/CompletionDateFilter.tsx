import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { CompletionRange } from "../../src/completionRange";

export interface CompletionDates { from: string; to: string }
export function completionDateRange(dates: CompletionDates): CompletionRange {
  const start = dates.from ? new Date(`${dates.from}T00:00:00`) : undefined;
  const end = dates.to ? new Date(`${dates.to}T00:00:00`) : undefined;
  // 用本地日历递增，跨夏令时的结束日也包含全天。
  if (end) end.setDate(end.getDate() + 1);
  return { from: start?.toISOString(), before: end?.toISOString() };
}

const periods = [[14, "近两周"], [30, "近一个月"]] as const;

function calendarDate(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function periodDates(days: number): CompletionDates {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - days + 1);
  return { from: calendarDate(start), to: calendarDate(end) };
}

export function StatisticsDateFilter({ value, onChange, label, dateLabel, title, allowAll = true }: {
  value: CompletionDates;
  onChange: (dates: CompletionDates) => void;
  label: string;
  dateLabel: string;
  title?: string;
  allowAll?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const preset = periods.find(([days]) => {
    const dates = periodDates(days);
    return dates.from === value.from && dates.to === value.to;
  })?.[0];
  const all = !value.from && !value.to;
  const sameYear = value.from.slice(0, 4) === value.to.slice(0, 4);
  const shortDate = (date: string) => (sameYear ? date.slice(5) : date).replaceAll("-", ".");
  const reversed = !!draft.from && !!draft.to && draft.from > draft.to;
  const valid = !reversed && (allowAll ? !!(draft.from || draft.to) : !!(draft.from && draft.to));
  const rangeLabel = value.from && value.to ? `${shortDate(value.from)}–${shortDate(value.to)}`
    : value.from ? `${shortDate(value.from)} 起` : value.to ? `截至 ${shortDate(value.to)}` : "";
  return <div className="dts-date-control" role="group" aria-label={label}>
    <div className="dts-date-range" title={rangeLabel || undefined}>
      <CalendarDays size={16} aria-hidden /><span title={title}>{label}</span>
      {rangeLabel && <strong>{rangeLabel}</strong>}
    </div>
    <div className="dts-period-options">
      {allowAll && <button type="button" aria-pressed={all} onClick={() => onChange({ from: "", to: "" })}>全部时间</button>}
      {periods.map(([days, name]) => <button key={days} type="button" aria-pressed={preset === days}
        onClick={() => onChange(periodDates(days))}>{name}</button>)}
      <Popover open={open} onOpenChange={next => { if (next) setDraft(value); setOpen(next); }}>
        <PopoverTrigger aria-pressed={!all && preset === undefined}>自定义</PopoverTrigger>
        <PopoverContent align="end" className="dts-date-menu">
          <div className="dts-custom-dates">
            <label>开始日期<Input type="date" aria-label={`${dateLabel}开始日期`} value={draft.from} max={draft.to || undefined}
              onChange={event => setDraft({ ...draft, from: event.target.value })} /></label>
            <label>结束日期<Input type="date" aria-label={`${dateLabel}结束日期`} value={draft.to} min={draft.from || undefined}
              onChange={event => setDraft({ ...draft, to: event.target.value })} /></label>
            {reversed && <span className="delivery-error" role="alert">开始日期不能晚于结束日期</span>}
            <Button type="button" size="sm" disabled={!valid} onClick={() => { onChange(draft); setOpen(false); }}>应用</Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  </div>;
}
