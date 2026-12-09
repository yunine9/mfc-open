import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "./components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription } from "@/components/Empty";
import { KnowledgeSource } from "./KnowledgeSource";
import { knowledgeOrigin } from "./knowledgeOrigin";
import { cn } from "cn";
import {
  syncTaskSkills,
  type MemoryUsageRow,
  type MemoryRecord,
  interruptTask,
  type KnowledgeAction,
  type KnowledgeKind,
  type TaskKnowledgeUsage,
  type TaskKnowledgeResource,
} from "./api";

const KIND = { rules: "规则", document: "文档", skill: "Skill" } as const;
const ACTION: Record<KnowledgeAction, string> = {
  available: "进入能力目录", loaded: "已加载到上下文",
  read: "读取正文", searched: "检索定位",
};
const ROLE = { main: "主 Agent", subagent: "子 Agent", prepush: "Build-Fix",
  warmup: "预热编译", "developer-assistant": "开发助手" } as const;

/** 知识种类→色:资源卡左侧色条、事件时间轴圆点同一份词典
 * (原硬编码 #efaa4b/#36a88b/#7a6de2 收编进状态/合并令牌)。 */
const KIND_ACCENT: Record<KnowledgeKind, string> = {
  rules: "bg-attention",
  document: "bg-success",
  skill: "bg-merge",
};
const KIND_BAR: Record<KnowledgeKind, string> = {
  rules: "shadow-[inset_3px_0_0_var(--attention)]",
  document: "shadow-[inset_3px_0_0_var(--success)]",
  skill: "shadow-[inset_3px_0_0_var(--merge)]",
};

function time(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString([], {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    second: "2-digit", hour12: false,
  });
}

/** 原文链接(原 .knowledge-source-link):正文色链接,悬停下划线。 */
function SourceLink({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cn("cursor-pointer overflow-hidden",
    "text-left text-primary underline-offset-2 hover:underline",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    className)} {...props} />;
}

/** 平台回执(原 .knowledge-workbench-feedback:紫底浅字提示条)。 */
function Feedback({ children }: { children: ReactNode }) {
  return <p role="status" className="m-0 rounded-md bg-merge-soft px-2.5 py-2
    text-sm/relaxed text-merge">{children}</p>;
}

/** 记忆行左侧的字章(原 .knowledge-memory-row > i,按来源/时机分色)。 */
function MemoryMark({ tone, children }: {
  tone: "default" | "success" | "attention" | "plain";
  children: ReactNode;
}) {
  return <i aria-hidden className={cn("grid size-[26px] flex-none",
    "place-items-center rounded-[7px] text-xs font-extrabold not-italic",
    tone === "success" ? "bg-success-soft text-success"
      : tone === "attention" ? "bg-attention-soft text-attention"
      : tone === "plain" ? "border border-line bg-surface text-muted-foreground"
        : "bg-merge-soft text-merge")}>{children}</i>;
}

export function KnowledgeFootprint({ usage, utMethod, taskId, taskStatus, canSyncSkills, onChanged, memories, shownUsage }: {
  memories: MemoryRecord[]; shownUsage: MemoryUsageRow[];
  usage?: TaskKnowledgeUsage;
  utMethod?: string;
  taskId: string;
  taskStatus: string;
  canSyncSkills?: boolean;
  onChanged?: () => void;
}) {
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState("");
  async function supplementSkills() {
    setSyncBusy(true); setSyncFeedback("");
    try {
      const result = await syncTaskSkills(taskId);
      setSyncFeedback([result.added.length ? `已补充：${result.added.join("、")}` : "", result.receipt, ...result.warnings].filter(Boolean).join("；"));
      onChanged?.();
    } catch (error) { setSyncFeedback(error instanceof Error ? error.message : "补充失败，请重试"); }
    finally { setSyncBusy(false); }
  }
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState<TaskKnowledgeResource>();
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const consumed = usage?.resources.filter((item) =>
    item.loaded_count > 0 || item.read_count > 0) ?? [];
  const resources = usage?.resources ?? [];
  const catalog = [
    { title: "平台", note: "平台提供的知识，包含工作流自带的规则与 Skill",
      items: resources.filter((item) => knowledgeOrigin(item) === "平台") },
    { title: "代码仓", note: "代码仓中的项目规则、文档与 Skill",
      items: resources.filter((item) => knowledgeOrigin(item) === "代码仓") },
    { title: "来源未记录", note: "早期记录未保留来源，仍可查看原文和使用情况",
      items: resources.filter((item) => knowledgeOrigin(item) === "来源未记录") },
  ].filter((group) => group.items.length > 0);
  async function remind(resource: typeof resources[number]) {
    setBusy(true); setFeedback("");
    try {
      await interruptTask(taskId,
        `用户在「本任务知识」中补充指定：请在当前工作相关时优先读取并采用这项知识；若不适用，请明确说明，不要假装使用。\n知识：${resource.name}\n路径：${resource.path}\n说明：${resource.description ?? "无"}`);
      setFeedback(`已提醒 Agent 关注「${resource.name}」；会在当前工具调用结束后送达。`);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "补充知识未送达");
    } finally { setBusy(false); }
  }


  if (sourceOpen) return <KnowledgeSource taskId={taskId} resource={sourceOpen} onClose={() => setSourceOpen(undefined)} />;
  if (catalogOpen) return <section aria-label="本任务可用知识">
      <Button type="button" variant="ghost" size="sm" onClick={() => setCatalogOpen(false)}>← 返回知识记录</Button>
      {feedback && <Feedback>{feedback}</Feedback>}
      <div className="max-h-[50vh] overflow-auto">
        {catalog.map((group) => <div key={group.title} className="py-1.5 pb-2">
          <strong className="flex items-center gap-1.5 text-xs font-bold
            text-muted-foreground">{group.title}<i className="font-medium
            not-italic">{group.items.length}</i></strong>
          <small className="mb-1 block text-xs text-faint">{group.note}</small>
          {group.items.slice(0, 30).map((item) => <article key={item.id}
            className="flex items-baseline gap-2.5 py-1 text-sm">
            <SourceLink className="flex-none max-w-[40%] truncate text-[13px]"
              title={`查看原文：${item.path}`}
              onClick={() => { setCatalogOpen(false); setSourceOpen(item); }}>{item.name}</SourceLink>
            <span className="min-w-0 flex-1 truncate text-muted-foreground"
              title={item.description ?? ""}>{item.description || item.path}</span>
            <small className={cn("flex-none", item.read_count > 0
              ? "font-bold text-primary" : item.loaded_count > 0
                ? "text-text" : "text-faint")}>
              {item.read_count > 0 ? `读取 ${item.read_count} 次`
                : item.loaded_count > 0 ? "开局已加载" : "可用未读"}
              {(item.search_count ?? 0) > 0 && ` · 检索 ${item.search_count} 次`}</small>
            <Button type="button" variant="outline" size="xs" className="flex-none"
              disabled={busy || taskStatus !== "running"}
              title={taskStatus === "running" ? "送达当前 Agent"
                : "任务不在运行中，当前不能向 Agent 补充"}
              onClick={() => void remind(item)}>提醒 Agent 使用</Button>
          </article>)}
        </div>)}
        {!catalog.length && <Empty className="mb-3.5 border p-3">
          <EmptyDescription>本任务还没有可提醒的平台知识；下次发起时关联业务模块并确认技术画像即可。</EmptyDescription></Empty>}
      </div>
    </section>;
  return <section className="grid gap-3" aria-label="知识记录">
    <div className="flex gap-2 empty:hidden">
      {resources.length > 0 && <Button type="button" variant="outline" size="sm"
        onClick={() => { setCatalogOpen(true); setFeedback(""); }}>查看可用知识</Button>}
      {canSyncSkills && !["completed", "canceled"].includes(taskStatus) && <Button type="button" variant="outline" size="sm"
        disabled={syncBusy} onClick={() => void supplementSkills()}>{syncBusy ? "正在补充…" : "补充新技能"}</Button>}
    </div>
    {syncFeedback && <Feedback>{syncFeedback}</Feedback>}
    {memories.length > 0 && <section aria-labelledby="knowledge-memories-title" className="flex items-center justify-between rounded-lg border border-line p-3">
      <strong id="knowledge-memories-title" className="text-sm">经验沉淀 · {memories.length} 条</strong>
      <a className="text-sm text-primary" href={`/?kbPage=experience&kbReview=all&source_task=${encodeURIComponent(taskId)}`}>查看经验沉淀</a>
    </section>}
    {shownUsage.length > 0 && <section aria-labelledby="knowledge-memory-usage-title"
      className="mx-3.5 mb-3.5 rounded-lg border border-line bg-surface p-3.5">
      <header className="flex items-start justify-between gap-3">
        <div className="grid gap-0.5"><strong id="knowledge-memory-usage-title"
          className="text-base font-semibold text-foreground">知识使用记录</strong>
          <small className="text-sm/relaxed text-muted-foreground">检索命中、正文读取与代码检查的实际记录。</small></div>
        <Badge variant="merge">{shownUsage.length} 次</Badge>
      </header>
      <ol className="mt-2.5 grid list-none gap-1.5 p-0">
        {shownUsage.slice(-12).reverse().map((row, index) => <li
          key={`${row.ts}-${index}`}
          className="relative rounded-[9px] border border-line bg-muted">
          <div className="grid grid-cols-[26px_minmax(0,1fr)] gap-2.5 p-2.5
            text-left">
            <MemoryMark tone={row.moment === "search" || row.moment === "expand"
              ? "plain" : "default"}>
              {row.moment === "component_plan" ? "计" : row.moment === "component_check" ? "检" : row.moment === "context" ? "忆" : row.moment === "launch" ? "启" : row.moment === "phase" ? "阶"
                : row.moment === "edit" ? "改" : row.moment === "search" ? "查" : "展"}
            </MemoryMark>
            <span className="grid min-w-0 gap-0.5">
              <strong className="flex flex-wrap items-center gap-1.5
                text-[13.5px] text-foreground">{row.moment === "component_plan" ? `组件计划${row.plan?.operation === "check_impl" ? "对照实现" : "校验"}：${row.plan?.errors ?? 0} 处问题，${row.plan?.warnings ?? 0} 条提示 · ${row.plan?.path ?? ""}` : row.moment === "component_check" ? `组件检查：${row.status === "unavailable" ? "未完成" : `${row.check?.findings ?? 0} 处命中，${row.check?.hints ?? 0} 处需核对`}` : row.moment === "context" ? (row.plan ? "组件检索卡片" : row.status === "unavailable" ? "记忆检索暂不可用，任务继续" : "本轮相关记忆") : row.moment === "launch" ? "开局推送"
                : row.moment === "phase" ? `进入「${row.phase ?? "新阶段"}」时推送`
                  : row.moment === "edit" ? `首次改 ${row.dir || "某目录"} 时${row.digest ? "推送目录摘要" : "提醒"}`
                    : row.moment === "search" ? `Agent 检索${row.plan?.capability ? `（${row.plan.capability}）` : ""}：${row.query ?? ""}`
                      : row.status === "rejected" ? "知识读取被拒绝" : row.status === "unavailable" ? "知识读取未完成" : "Agent 读取知识正文"}</strong>
              {row.moment !== "component_plan" && row.moment !== "component_check" && row.ids.length > 0 && <em className="font-mono text-xs text-muted-foreground">{row.ids.join("、")}</em>}
              {row.assets?.map((asset, i) => <a key={`${asset.id}-${i}`} className="break-all text-sm text-primary" href={`/?kbPage=module&kbModule=unassigned&knowledgeDocument=${encodeURIComponent(asset.id)}`}>{asset.heading || asset.id} · {asset.start_line ? `第 ${asset.start_line}${asset.end_line ? `–${asset.end_line}` : ""} 行 · ` : ""}{asset.revision.slice(0, 12)}</a>)}
              <small className="text-sm text-faint">{time(row.ts)}</small>
            </span>
          </div>
        </li>)}
      </ol>
    </section>}
    {utMethod && <p className={cn("mx-3.5 mb-3 rounded-[9px] border px-2.5 py-2",
      "text-sm", utMethod === "仓内既有写法"
        ? "border-dashed border-line bg-muted text-muted-foreground"
        : "border-line bg-muted text-text")}>
      UT 生成方式:<strong className={utMethod === "仓内既有写法"
        ? "text-foreground" : "text-merge"}>「{utMethod}」</strong>
      {utMethod === "仓内既有写法"
        ? "——本单未指向团队 UT Skill，Agent 不读 UT skill 属正确行为。"
        : "——写测试前 Agent 会先读取该 Skill 正文。"}</p>}
    {consumed.length > 0 && <div className="grid grid-cols-[repeat(4,minmax(0,1fr))]
      gap-1.5 px-3.5 pb-3.5">
      {consumed.slice(0, 8).map((item) => <article key={item.id}
        className={cn("grid min-w-0 gap-0.5 rounded-[9px] border border-line",
          "bg-muted p-2.5", KIND_BAR[item.kind])}>
        <span className="text-sm font-bold text-muted-foreground">{
          knowledgeOrigin(item)} · {KIND[item.kind]}</span>
        <strong title={item.name} className="truncate text-sm
          text-foreground">{item.name}</strong>
        <SourceLink className="font-mono text-[13px]" aria-label={`查看原文：${item.name}`}
          title={`查看原文：${item.path}`}
          onClick={() => setSourceOpen(item)}>{item.path} ↗</SourceLink>
        <small className="text-sm text-muted-foreground">{item.read_count > 0 ? `读取 ${item.read_count} 次`
          : "开局已加载"}{(item.search_count ?? 0) > 0 && ` · 检索 ${item.search_count} 次`}</small></article>)}</div>
    }
    {!!usage?.events.length && <details className="border-t border-line">
      <summary className="flex min-h-[38px] cursor-pointer items-center
        justify-between px-3.5 text-sm font-bold text-text">
        <span>查看消费明细</span><span className="font-medium
          text-muted-foreground">{usage.events.length} 条</span></summary>
      <div className="max-h-[260px] overflow-auto border-t border-line">
        {usage.events.slice(0, 24).map((event, index) =>
          <article key={`${event.ts}-${event.id}-${index}`}
            className="grid min-h-[34px] grid-cols-[7px_78px_minmax(110px,1fr)_auto_minmax(120px,auto)]
              items-center gap-2 border-b border-line px-3.5 py-1.5 text-sm">
            <i aria-hidden className={cn("size-1.5 rounded-full",
              KIND_ACCENT[event.kind])} />
            <time dateTime={event.ts} className="text-muted-foreground">{time(event.ts)}</time>
            <SourceLink className="truncate text-[13px]"
              title={`查看原文：${event.path}`}
              onClick={() => setSourceOpen(resources.find((item) => item.id === event.id))}>
              {event.name}</SourceLink>
            <span className="text-merge">{knowledgeOrigin(resources.find((item) => item.id === event.id) ?? event)} · {ACTION[event.action]}</span>
            <small className="text-right text-muted-foreground">{ROLE[event.session_role]}{event.step ? ` · ${event.step}` : ""}</small>
          </article>)}
      </div>
    </details>}
  </section>;
}
