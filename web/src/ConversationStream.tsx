import { TaskAttachmentMessage } from "./TaskAttachmentMessage";
import { feedbackStatusLabel } from "./feedbackPresentation";
/**
 * 会话流:右栏只回答"谁对谁说了什么、现在轮到谁"。
 *
 * 边界(2026-09-05 用户拍板):流里只有回合——Agent 说的话、举的卡、人的决定、
 * 插话、批注与回执、外部检视意见、会话起止。工具记录从顶部「工作过程」查看。
 * 定位靠 id 双向跳,不靠搜:批注抽屉
 * 里的一条意见 → 这里只看它的往来(线程视图);这里的一条意见 → 左侧
 * 材料原位 / 抽屉那条卡。
 *
 * 所有事实来自 /conversation 投影:这里不推断状态,只排版。
 */

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ClampedText } from "./ClampedText";
import { Markdown } from "./markdown";
import { atBottom } from "./follow";
import { displayPersonName } from "./AnnotationPanel";
import { formatLocalClock, formatLocalDate, formatLocalDateTime } from "./time";
import {
  TASK_REQUIREMENT_ARTIFACT,
  type Annotation,
  type ConversationItem,
  type DeveloperAssistantToolRun,
  type FeedbackSource,
  type TaskSummary,
} from "./api";
import { Empty, EmptyDescription } from "@/components/Empty";
import { ConversationMessage, ReviewThreadEntry, annotationThreadItems, isReviewThreadEntry } from "./ReviewThread";
export { itemAnnotationIds } from "./ReviewThread";
import { cn } from "cn";
import { requirementRevisionActive } from "../../src/requirementRevisionState";
import { currentTaskWaiting } from "./taskWaiting";


/** 本页气泡词典(#232 换装):会话流气泡原白拿 conversation.css 的
 * conv-* 皮,改本页令牌工具类直译——同尺寸同色板,明暗自适应。与
 * 问题侧 #231 的 CONV 词典各自独立不合并:问题域只有六类成员,本侧
 * 多出线程视图/批注引用/回执/外部意见/跨仓通知/助手终端等整组条目,
 * 共享词典会是错位抽象;两侧真正共用的是 ClampedText(照旧走
 * conversation.css 的 conv-text 族)。conv-* CSS 只留三块:conv-text
 * 族(ClampedText 两域共用)、conv-card.current 停靠段(等待卡收进
 * 气泡的机构样式,类名被 conversationStream 契约钉住)、以及 ws-* 壳
 * (两域共用的栏架,不在本票范围)。 */
const CONV = {
  tag: "inline-flex h-[18px] items-center rounded-[5px] px-1.5 text-xs font-medium not-italic",
  tagTone: {
    neutral: "bg-surface-3 text-muted-foreground",
    ok: "bg-success-soft text-success",
    att: "bg-attention-soft text-attention",
    ink: "bg-(--ink-soft) text-ink",
    src: "bg-active-soft text-active",
  } as const,
  earlier: "border-l-2 border-line pl-2.5",
  earlierSummary: "cursor-pointer text-xs text-muted-foreground",
  earlierSummaryFaint: "cursor-pointer text-xs text-faint",
  earlierText: "mt-2 text-sm text-muted-foreground [&_.md>*:first-child]:mt-0 [overflow-wrap:anywhere]",
  act: "block w-full cursor-pointer truncate text-left text-xs text-muted-foreground hover:text-ink",
  lead: "m-0 text-sm text-text",
  answer: "m-0 whitespace-pre-wrap text-base text-text [overflow-wrap:anywhere]",
  notes: "m-0 whitespace-pre-wrap text-sm text-muted-foreground",
  questionEcho: "m-0 text-sm text-muted-foreground",
  refs: "flex flex-wrap gap-1.5",
  refChip: "rounded-full border border-line px-2 py-px text-[11px] font-semibold text-muted-foreground",
  cli: "whitespace-pre-wrap rounded-md border border-line bg-surface-2 px-2.5 py-2 font-mono text-xs leading-relaxed text-text [overflow-wrap:anywhere]",
  quote: "grid w-full cursor-pointer gap-0.5 border-l-[3px] border-line-strong px-2.5 py-1 text-left text-sm leading-normal text-muted-foreground hover:border-ink hover:text-text",
  quoteCode: "font-mono text-[11px] font-medium text-faint",
  quoteNote: "[-webkit-box-orient:vertical] [-webkit-line-clamp:3] [display:-webkit-box] overflow-hidden",
  external: "m-0 grid list-none gap-1.5 p-0",
  externalRow: "flex flex-wrap items-baseline gap-1.5 border-l-[3px] border-line-strong pl-2.5 text-sm text-text",
  externalCode: "font-mono text-[11px] font-medium text-faint",
  externalNote: "flex-basis-full text-xs text-muted-foreground",
  date: "-mb-1 mt-1 flex items-center gap-2.5 text-[11px] text-faint before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line",
  more: "cursor-pointer rounded-md border border-dashed border-line-strong bg-transparent px-2.5 py-2 text-xs text-muted-foreground hover:border-text-strong hover:text-text-strong",
  problem: "rounded-md bg-attention-soft px-2.5 py-2 text-left text-xs text-attention",
  empty: "px-3 py-6 text-center text-xs text-muted-foreground",
  card: "overflow-hidden rounded-lg border",
  cardHead: "border-b border-line px-3.5 pb-2 pt-2.5",
  cardTitle: "mt-0.5 text-base font-semibold leading-snug text-text-strong",
  questionText: "m-0 mb-1.5 text-sm text-text",
  cardFoot: "flex items-center gap-2 border-t border-line px-3.5 pb-2.5 pt-1.5 text-xs text-muted-foreground",
  cardFootAct: "cursor-pointer text-xs text-ink",
  sync: "grid gap-1",
  syncText: "m-0 whitespace-pre-wrap text-sm leading-normal text-text [overflow-wrap:anywhere]",
  syncNote: "text-xs leading-normal text-muted-foreground",
  tools: "rounded-md border border-dashed border-line-strong px-2.5 py-1.5",
  toolsSummary: "cursor-pointer text-xs text-muted-foreground",
  tool: "mt-1.5 grid grid-cols-[8px_auto_auto] items-center gap-1.5 text-xs text-muted-foreground",
  toolPre: "col-span-full m-0 max-h-24 overflow-auto rounded-md bg-surface-2 px-2 py-1.5 font-mono text-[11px] leading-normal whitespace-pre-wrap [overflow-wrap:anywhere]",
  tail: "grid gap-2.5",
} as const;

/** 流内卡的状态皮:等待中的卡描强线,历史卡(已决定/作废)收灰。 */
const convCardClass = (waiting: boolean) =>
  cn(CONV.card, waiting ? "border-line-strong" : "border-line");

/** 卡头词签:等待卡用琥珀,历史卡收灰。 */
const convKickerClass = (muted: boolean) =>
  muted ? "block text-xs font-medium text-faint" : "block text-xs font-medium text-attention";

/** 一屏先渲最近这些条;更早的按需展开(run7 真现场主会话 145 段话)。 */
const INITIAL_LIMIT = 50;


const SOURCE_LABEL: Record<FeedbackSource, string> = {
  workspace: "工作台批注",
  build_fix: "Build-Fix",
  pipeline: "流水线",
  mr_discussion: "CodeHub 检视",
  conflict: "合并冲突",
  scope: "越界改动",
  push_confirmation: "推送确认",
};

export function visibleConversationItems(
  items: readonly ConversationItem[],
  options: {
    thread?: string;
    /** 已闭环(确认通过 / 删除)的意见 id:它们的回执不再需要我。 */
    settled?: ReadonlySet<string>;
  },
): ConversationItem[] {
  if (options.thread) return annotationThreadItems(items, options.thread);
  const visible: ConversationItem[] = [];
  for (const item of items) {
    if (item.kind === "receipts") {
      const pending = item.items.filter(entry => entry.current && !options.settled?.has(entry.id) && entry.summary.trim());
      if (pending.length) visible.push({ ...item, items: pending });
      continue;
    }
    if (isReviewThreadEntry(item) && !(item.kind === "reopened" && item.request?.trim())) continue;
    if (item.kind === "push_file_list" || item.kind === "revised"
        || (item.kind === "turn" && !item.open && !item.texts.length)) continue;
    if (item.kind === "external" && (item.source === "mr_discussion" || item.source === "workspace"
        || !item.items.some(entry => entry.status === "needs_human"))) continue;
    visible.push(item);
  }
  return visible;
}

/** 卡的标题按卡类型说话,与 WaitingCard 的口径一致;认不出的类型用第一问。 */
export function conversationCardTitle(
  item: Extract<ConversationItem, { kind: "card" }>,
): string {
  if (item.step === "cloud_mr_description") return "填写 MR 标题";
  if (item.purpose === "clarification") return "需要补充信息";
  if (item.step === "cloud_requirement_analysis_confirm") return "确认需求";
  if (item.step === "cloud_push_confirm") return "最终检视：确认这版代码可直接推送";
  return item.questions[0]?.question || "需要你的决策";
}

function shortPath(path: string): string {
  if (path === TASK_REQUIREMENT_ARTIFACT) return "需求原文";
  const parts = path.split("/").filter(Boolean);
  return parts.length <= 2 ? path : parts.slice(-2).join("/");
}

/** "等你 22 小时"——relativeTime 带"前",接在"等你"后面会读成"等你 22 小时前"。 */
function waitedFor(since: string | undefined, now = Date.now()): string {
  const then = since ? new Date(since).getTime() : NaN;
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 1) return "刚刚举卡";
  if (minutes < 60) return `等你 ${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `等你 ${hours} 小时${minutes % 60 ? ` ${minutes % 60} 分` : ""}`;
  return `等你 ${Math.floor(hours / 24)} 天`;
}

/** 长话按渲染高度折叠——组件本体抽到 ClampedText.tsx,问题侧协作流
 * 同用一份(2026-09-08 对齐拍板),这里只 import。 */

/** 举卡前那段话就是卡的"决策背景",两处同一段字只留卡里那份。投影把话
 * 裁到 1600 字,比较按较短的一方对齐。 */
function sameSpeech(left: string, right: string): boolean {
  const a = left.replace(/\s+/g, " ").trim().replace(/…$/, "");
  const b = right.replace(/\s+/g, " ").trim();
  if (!a || !b) return false;
  const span = Math.min(a.length, b.length, 1500);
  return span >= 24 && a.slice(0, span) === b.slice(0, span);
}

export function ConversationStream({
  task,
  items,
  problems,
  loaded,
  unavailable,
  viewerUsername,
  people,
  thread,
  followRequest,
  actionNotice,
  onThreadChange,
  annotations,
  decides,
  reviewFirst = false,
  awaitingYou,
  awaitingDeliveryFeedback = 0,
  fallbackHeadline,
  fallbackDetail,
  currentCard,
  tail,
  assistantTools,
  takeover,
  statusText,
  actor,
  onLocateAnnotation,
  onOpenReview,
  highlightId,
  highlightCaption,
  highlightCardId,
  highlightFocusKey,
}: {
  task: TaskSummary;
  items: readonly ConversationItem[];
  problems: readonly string[];
  loaded: boolean;
  unavailable?: string;
  viewerUsername: string;
  people: readonly { username: string; display_name?: string }[];
  /** 线程视图:只看这条批注的处理记录。 */
  thread?: string;
  followRequest?: { message: string };
  actionNotice?: string;
  onThreadChange: (id?: string) => void;
  annotations: readonly Annotation[];
  /** 当前卡由这位读者答(责任人/协作者/被追问的意见作者)。 */
  decides: boolean;
  reviewFirst?: boolean;
  /** 等这位读者逐条确认的意见数(服务端 closures 的 mine 档)。 */
  awaitingYou: number;
  awaitingDeliveryFeedback?: number;
  fallbackHeadline: string;
  fallbackDetail: string;
  /** 当前决定卡(WaitingCard)或只读说明;渲在流末尾的 Agent 气泡里。 */
  currentCard?: ReactNode;
  /** 非决定态的收口块(失败原因/重跑、验证中、等合入、子任务清单)。 */
  tail?: ReactNode;
  assistantTools?: readonly DeveloperAssistantToolRun[];
  takeover: boolean;
  /** 任务状态的人话(执行中/已暂停…)与责任("由你负责"):并进锚条那一行,
   * 不再单独占一行。 */
  statusText?: string;
  actor?: string;
  onLocateAnnotation: (id: string) => void;
  onOpenReview: (ids: string[]) => void;
  /** 只读演示定位，不改变会话内容或真实状态。 */
  highlightId?: string;
  highlightCaption?: string;
  /** 演示中把互动副本放回原确认卡的位置，与当时回复同时定位。 */
  highlightCardId?: string;
  highlightFocusKey?: number;
}) {
  const [limit, setLimit] = useState(INITIAL_LIMIT);
  const [hasNew, setHasNew] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lastKey = useRef("");

  useLayoutEffect(() => {
    setLimit(INITIAL_LIMIT);
    pinned.current = true;
    setHasNew(false);
  }, [task.id, thread]);

  const settled = useMemo(() => new Set(annotations
    .filter((item) => item.status === "verified" || item.status === "dropped")
    .map((item) => item.id)), [annotations]);
  const mrTitleCards = useMemo(() => new Set(items.flatMap(item =>
    item.kind === "card" && item.step === "cloud_mr_description" ? [item.waiting_id] : [])), [items]);
  const visible = useMemo(() => visibleConversationItems(items, { thread, settled }), [items, thread, settled]);
  const waiting = currentTaskWaiting(task);
  // 普通工作台把当前卡钉在流末尾:它举卡之后人还会提批注、插话,按时间排它会
  // 被埋在这些条目上面,人得往回翻才找得到选项(fixture 实测)。时间线上
  // 它原来的位置不重复渲。线程视图也钉:卡的提交区经 portal 挂在输入框里,
  // 卡不渲输入框就只剩一句"等你在上面点一个选项"——用户 2026-09-05 点了
  // 「看处理记录」后实锤"说给 Agent 栏没了"。
  // 演示例外：互动卡放回被选中的真实卡位置，避免原回复和卡相隔整段历史。
  const inlineDemoCard = !!currentCard && !!highlightCardId
    && visible.some(item => item.kind === "card" && item.id === highlightCardId);
  const pinnedCard = !!waiting && !!currentCard && !inlineDemoCard;
  const chronological = visible.filter((item) => {
    if (item.kind !== "card") return true;
    if (waiting && currentCard && item.waiting_id === waiting.waiting_id && item.id !== highlightCardId) return false;
    if (item.status !== "waiting" || waiting || item.id === highlightCardId) return true;
    return task.status === "paused" && item.waiting_id === task.waiting?.waiting_id;
  });
  const highlightedIndex = highlightId ? chronological.findIndex(item => item.id === highlightId) : -1;
  const highlightedCardIndex = highlightCardId ? chronological.findIndex(item => item.id === highlightCardId) : -1;
  const demoFocus = Boolean(highlightId || highlightCardId);
  const hidden = Math.max(0, Math.min(chronological.length - limit,
    highlightedIndex >= 0 ? highlightedIndex : Infinity,
    highlightedCardIndex >= 0 ? highlightedCardIndex : Infinity));
  const shown = hidden ? chronological.slice(hidden) : chronological;

  // 新条目到达:贴底就跟着滚,离开底部就亮"有新消息",不抢人正在读的位置。
  const latest = shown.at(-1);
  const latestText = latest?.kind === "turn" ? latest.texts.at(-1)?.text : undefined;
  const streamKey = `${latest?.id ?? ""}:${shown.length}:${waiting?.waiting_id ?? ""}:${latestText ?? ""}`;
  const previousRequest = useRef(followRequest);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const submitted = previousRequest.current !== followRequest && !!followRequest;
    previousRequest.current = followRequest;
    if (demoFocus) { pinned.current = false; lastKey.current = streamKey; setHasNew(false); return; }
    if (submitted || pinned.current || !lastKey.current) {
      node.scrollTop = node.scrollHeight;
      pinned.current = true;
      setHasNew(false);
    } else if (lastKey.current !== streamKey) {
      setHasNew(true);
    }
    lastKey.current = streamKey;
  }, [streamKey, loaded, demoFocus, followRequest, thread, task.status, task.progress?.step_id]);

  useLayoutEffect(() => {
    const container = box.current;
    if (!demoFocus || !loaded || !container) return;
    pinned.current = false;
    let active = true;
    let frame = 0;
    const align = () => {
      if (!active) return;
      const target = (highlightId && document.getElementById(`conv-${highlightId}`))
        || (highlightCardId && document.getElementById(`conv-${highlightCardId}`));
      if (target && container.contains(target)) container.scrollTo({ top: container.scrollTop
        + target.getBoundingClientRect().top - container.getBoundingClientRect().top - 14, behavior: "instant" });
    };
    const schedule = () => { align(); window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(align); };
    // Markdown、图片和确认卡异步展开时保持这一轮的位置；用户开始操作后就停止跟随。
    const release = () => { active = false; window.cancelAnimationFrame(frame); };
    const releaseOnKey = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) release();
    };
    container.addEventListener("wheel", release, { passive: true });
    container.addEventListener("touchstart", release, { passive: true });
    container.addEventListener("pointerdown", release, { passive: true });
    container.addEventListener("keydown", releaseOnKey);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule);
    observer?.observe(container);
    for (const child of container.children) observer?.observe(child);
    const mutations = new MutationObserver(schedule);
    mutations.observe(container, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["style", "class", "src"], characterData: true });
    schedule();
    return () => {
      release(); observer?.disconnect(); mutations.disconnect();
      container.removeEventListener("wheel", release);
      container.removeEventListener("touchstart", release);
      container.removeEventListener("pointerdown", release);
      container.removeEventListener("keydown", releaseOnKey);
    };
  }, [task.id, demoFocus, highlightId, highlightCardId, highlightFocusKey, loaded, highlightedIndex, highlightedCardIndex, hidden]);

  function scrollToEnd() {
    const node = box.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
    pinned.current = true;
    setHasNew(false);
  }

  const threadAnnotation = thread
    ? annotations.find((item) => item.id === thread) : undefined;
  const nameOf = (username?: string) => !username ? ""
    : username === viewerUsername ? "你" : displayPersonName(username, people);

  /* ---- 待你处理锚条:一句话说清现在轮到谁、点一下就到 ---- */
  const anchor = (() => {
    const join = (...parts: Array<string | undefined>) => parts.filter(Boolean).join(" · ");
    if (actionNotice) return { tone: "neutral" as const, text: actionNotice };
    if (requirementRevisionActive(task)) {
      return { tone: "neutral" as const, text: "Agent 正在修改需求文档",
        detail: join(statusText, actor) };
    }
    if (waiting && reviewFirst) return { tone: "attention" as const, text: "阶段检视", detail: actor };
    if (waiting && decides) {
      const clarification = waiting.question?.purpose === "clarification";
      return {
        tone: "attention" as const,
        text: waiting.step === "cloud_mr_description" ? "待填写 MR 标题" : clarification ? "Agent 在追问，等你补充信息"
          : "等你决定",
        detail: join(waitedFor(waiting.created_at), actor),
        action: { label: "跳到卡片", onClick: () => {
          const card = highlightCardId && document.getElementById(`conv-${highlightCardId}`);
          if (card && box.current) box.current.scrollTo({ top: box.current.scrollTop
            + card.getBoundingClientRect().top - box.current.getBoundingClientRect().top - 14, behavior: "instant" });
          else scrollToEnd();
        } },
      };
    }
    if (awaitingYou > 0 || awaitingDeliveryFeedback > 0) {
      return {
        tone: "attention" as const,
        text: join(awaitingYou > 0 ? `${awaitingYou} 条意见待你处理` : undefined,
          awaitingDeliveryFeedback > 0 ? `${awaitingDeliveryFeedback} 项交付反馈需处理` : undefined),
      };
    }
    if (waiting) {
      return {
        tone: "neutral" as const,
        text: `等待 ${nameOf(task.luban_account) || "责任人"} 决定`,
        detail: "你可以继续在材料上批注，意见会随卡送到 Agent",
      };
    }
    return {
      tone: "neutral" as const,
      text: task.status === "running" && task.progress?.step_id === "build" && !task.progress.milestone
        && (!task.focus || task.focus.kind === "machine")
        ? "Agent 正在写代码" : task.focus?.headline ?? fallbackHeadline,
      detail: join(statusText, actor, task.focus?.next_action ?? fallbackDetail),
    };
  })();

  /* ---- 单条渲染 ---- */
  function annotationChip(entry: { id: string; file: string; line: number; note: string }) {
    return (
      <button type="button" className={CONV.quote} key={entry.id}
        title="回到材料上圈的那一行"
        onClick={() => onLocateAnnotation(entry.id)}>
        <code className={CONV.quoteCode}>{shortPath(entry.file)}:{entry.line}</code>
        <span className={CONV.quoteNote}>{entry.note}</span>
      </button>
    );
  }

  function message(options: {
    key: string; who: "agent" | "you" | "person" | "system" | "external" | "assistant";
    name: string; ts: string; tag?: ReactNode; ids?: string[]; children: ReactNode;
  }) {
    const { key, ...props } = options;
    return <ConversationMessage key={key} domId={`conv-${key}`} {...props}
      className={highlightClass(key)} caption={key === highlightId ? highlightCaption : undefined} />;
  }

  function highlightClass(id: string) {
    return cn((id === highlightId || id === highlightCardId) && "task-demo-message-highlight",
      id === highlightId && id !== highlightCardId && "task-demo-reply-highlight");
  }

  function render(item: ConversationItem): ReactNode {
    if (thread && isReviewThreadEntry(item)) return <ReviewThreadEntry key={item.id} domId={`conv-${item.id}`}
      item={item} viewer={viewerUsername} personName={nameOf} quote={annotationChip} className={highlightClass(item.id)}
      caption={item.id === highlightId ? highlightCaption : undefined} />;
    switch (item.kind) {
      case "session":
        return (
          <div className={CONV.date} key={item.id} id={`conv-${item.id}`}>
            {item.phase === "started"
              ? (item.resume ? "会话从断点恢复" : "会话开始")
              : `会话结束${item.reason ? ` · ${item.reason}` : ""}${item.detail ? ` · ${item.detail}` : ""}`}
          </div>
        );
      case "turn": {
        // 交接语摊开(最后一段全文,此前的折叠);过程话默认折成一行;举卡前那段
        // 与当前卡的决策背景重复的不再渲。回合全是过程话时把最后一段当交接语。
        const cardContext = pinnedCard && item.id !== highlightId ? (waiting?.context ?? "") : "";
        const handoffs = item.texts.filter((text) => text.role !== "narration"
          && !(cardContext && sameSpeech(text.text, cardContext)));
        const echoedByCard = item.texts.some((text) => text.role !== "narration"
          && cardContext && sameSpeech(text.text, cardContext));
        const narrations = item.texts.filter((text) => text.role === "narration");
        const spoken = handoffs.length ? handoffs
          : (!echoedByCard && narrations.length ? [narrations[narrations.length - 1]] : []);
        const folded = narrations.filter((text) => !spoken.includes(text));
        if (!item.open && !spoken.length && !folded.length) return null;
        const last = spoken.at(-1);
        const earlier = spoken.slice(0, -1);
        return message({
          key: item.id, who: "agent", name: "Agent", ts: item.ts,
          tag: item.open ? <em className={cn(CONV.tag, CONV.tagTone.ink)}>正在进行</em> : undefined,
          children: <>
            {folded.length > 0 && (
              <details className={CONV.earlier}>
                <summary className={CONV.earlierSummaryFaint}>{folded.length} 段过程说明</summary>
                {folded.map((text, index) => (
                  <div className={CONV.earlierText} key={index}>
                    <Markdown text={text.text} />
                  </div>
                ))}
              </details>
            )}
            {earlier.length > 0 && (
              <details className={CONV.earlier}>
                <summary className={CONV.earlierSummary}>此前 {earlier.length} 段</summary>
                {earlier.map((text, index) => (
                  <div className={CONV.earlierText} key={index}>
                    <Markdown text={text.text} />
                  </div>
                ))}
              </details>
            )}
            {last && <ClampedText text={last.text} />}
          </>,
        });
      }
      case "card": {
        const isCurrent = !!waiting && waiting.waiting_id === item.waiting_id;
        if (currentCard && ((isCurrent && !pinnedCard) || (inlineDemoCard && item.id === highlightCardId))) {
          return message({
            key: item.id, who: "agent", name: "Agent", ts: item.ts, ids: item.annotation_ids,
            tag: <em className={cn(CONV.tag, CONV.tagTone.att)}>{reviewFirst ? "检视意见" : item.step === "cloud_mr_description" ? "待填写" : item.purpose === "clarification" ? "在追问" : "等你决定"}</em>,
            children: <div className="conv-card current">{currentCard}</div>,
          });
        }
        const waitingNow = item.status === "waiting";
        return message({
          key: item.id, who: "agent", name: "Agent", ts: item.ts, ids: item.annotation_ids,
          tag: <em className={cn(CONV.tag, waitingNow ? CONV.tagTone.att : CONV.tagTone.neutral)}>
            {item.status === "superseded" ? "已作废" : item.step === "cloud_mr_description" ? (waitingNow ? "待填写" : "已填写") : waitingNow ? "等待决定" : "已决定"}
          </em>,
          children: <div className={convCardClass(waitingNow)}>
            <div className={CONV.cardHead}>
              <span className={convKickerClass(!waitingNow)}>{item.step === "cloud_mr_description" ? "创建 MR" : item.purpose === "clarification" ? "追问" : "请你决定"}</span>
              <h4 className={CONV.cardTitle}>{conversationCardTitle(item)}</h4>
            </div>
            {item.questions.length > 1 && item.questions.map((question, index) => (
              <p className={CONV.questionText} key={index}>{question.question}</p>
            ))}
            {item.annotation_ids.length > 0 && (
              <div className={CONV.cardFoot}>
                针对 {item.annotation_ids.length} 条意见
                <button type="button" className={CONV.cardFootAct}
                  onClick={() => onOpenReview(item.annotation_ids)}>看这些意见</button>
              </div>
            )}
          </div>,
        });
      }
      case "decision": {
        const who = item.by ?? task.luban_account;
        const name = nameOf(who) || "责任人";
        const answers = item.answers ? Object.values(item.answers) : [item.decision];
        return message({
          key: item.id, who: who === viewerUsername ? "you" : "person", name, ts: item.ts,
          ids: item.annotation_ids,
          tag: <em className={cn(CONV.tag, CONV.tagTone.neutral)}>{mrTitleCards.has(item.waiting_id) ? "已填写 MR 标题" : item.purpose === "clarification" ? "答复了追问" : "作了决定"}</em>,
          children: <>
            {answers.filter(Boolean).map((answer, index) => (
              <p className={CONV.answer} key={index}>{answer}</p>
            ))}
            {item.notes && <p className={CONV.notes}>{item.notes}</p>}
          </>,
        });
      }
      case "steer":
        return message({
          key: item.id, who: "you", name: "补充给 Agent", ts: item.ts,
          tag: <em className={cn(CONV.tag, item.delivered ? CONV.tagTone.ok : CONV.tagTone.att)}>
            {item.delivered ? "已读取"
              : item.deferred === "decision" ? "随下一次决定送达"
              : item.deferred === "mission" ? "任务启动时送达" : "已接收 · 待读取"}
          </em>,
          children: <>
            <p className={CONV.answer}><TaskAttachmentMessage text={item.text} /></p>
            {!!item.references?.length && (
              <div className={CONV.refs}>{item.references.map((label) => (
                <span className={CONV.refChip} key={label}>@ {label}</span>
              ))}</div>
            )}
          </>,
        });
      case "receipts":
        return message({
          key: item.id, who: "agent", name: "Agent", ts: item.ts, ids: item.items.map(entry => entry.id),
          children: item.items.map(entry => <div key={entry.id}>
            <p className={CONV.answer}>{entry.summary}</p>
            <button type="button" className={CONV.act} onClick={() => onOpenReview([entry.id])}>
              {entry.outcome === "needs_clarification" ? "补充说明" : "核对答复"}
            </button>
          </div>),
        });
      case "withdrawal_requested":
        return message({
          key: item.id, who: item.by === viewerUsername ? "you" : "person",
          name: nameOf(item.by), ts: item.ts, ids: [item.annotation.id],
          children: <p className={CONV.answer}>申请撤回这条表达，等待责任人逐条处置。</p>,
        });
      case "verified": {
        const label = item.resolution ? ({ owner_confirmed: "已核对并闭环", fixed: "已确认修复", answered: "已接受说明",
          not_adopted: "不采纳", deferred: "已延期", accepted_risk: "已接受风险" })[item.resolution.outcome] : "确认通过";
        return <div key={item.id} id={`conv-${item.id}`} data-annotation-ids={item.annotation.id}
          className={cn("grid min-w-0 gap-1 text-xs text-muted-foreground", highlightClass(item.id))}>
          <div className="flex items-center gap-2">
            <span>{label}</span>
            <time dateTime={item.ts} title={formatLocalDateTime(item.ts, { seconds: true, year: true })}>{formatLocalClock(item.ts)}</time>
          </div>
          {annotationChip(item.annotation)}
        </div>;
      }
      case "delivery_reset":
        return message({
          key: item.id, who: "external", name: "系统", ts: item.ts, ids: [item.annotation.id],
          tag: <em className={cn(CONV.tag, CONV.tagTone.att)}>处理未完成 · 待重新提交</em>,
          children: <>
            <p className={CONV.answer}>系统已将这条意见恢复为待提交，不计入人工退回次数。</p>
            <p className={CONV.answer}>{item.reason}</p>
            {thread && annotationChip(item.annotation)}

          </>,
        });
      case "reopened": {
        const who = item.by ?? item.annotation.author;
        return message({
          key: item.id, who: who === viewerUsername ? "you" : "person",
          name: nameOf(who) || "意见作者", ts: item.ts, ids: [item.annotation.id],
          children: <p className={CONV.answer}>{item.request}</p>,
        });
      }
      case "revised": {
        const who = item.annotation.author;
        return message({
          key: item.id, who: who === viewerUsername ? "you" : "person",
          name: nameOf(who) || "意见作者", ts: item.ts, ids: [item.annotation.id],
          tag: <em className={cn(CONV.tag, CONV.tagTone.neutral)}>改了意见，待重新提交</em>,
          children: annotationChip(item.annotation),
        });
      }
      case "sync":
        // 跨仓通知:收到的按"谁 · 哪个仓"署名,发出的署名"你/某某"并说送到了几个仓
        return message({
          key: item.id, who: "external",
          name: item.direction === "received"
            ? `${nameOf(item.by)}${item.repository ? ` · ${item.repository} 仓` : ""}`
            : nameOf(item.by),
          ts: item.ts,
          tag: <em className={cn(CONV.tag, item.direction === "received" ? CONV.tagTone.att : CONV.tagTone.src)}>
            {item.direction === "received" ? "子任务通知" : "已通知所有子任务"}
          </em>,
          children: <div className={CONV.sync}>
            <p className={CONV.syncText}>{item.text}</p>
            <small className={CONV.syncNote}>{item.direction === "received"
              ? "同一需求的协作通知；Agent 运行或继续时核对影响，无关就继续，有歧义再提问。"
              : item.targets
                ? `已同步主任务和 ${item.targets} 个其他子任务；排队任务启动时读取`
                : "已同步主任务，后续创建的子任务也会收到"}</small>
          </div>,
        });
      case "external": {
        if (!thread) {
          const human = item.items.filter(entry => entry.status === "needs_human");
          return message({
            key: item.id, who: "external", name: item.author ?? SOURCE_LABEL[item.source] ?? item.source,
            ts: item.ts,
            tag: <em className={cn(CONV.tag, CONV.tagTone.src)}>{SOURCE_LABEL[item.source] ?? item.source}</em>,
            children: <section aria-label={item.source === "pipeline" || item.source === "build_fix" ? "流水线人工处理回执" : "交付反馈待处理"} className="grid min-w-0 gap-3">
              <p className={CONV.lead}>{SOURCE_LABEL[item.source]}有 {human.length} 项需要人工判断</p>
              {human.map(entry => <article key={entry.id} className="grid gap-2 text-sm">
                <p className="m-0 whitespace-pre-wrap break-words">{entry.summary}</p>
                {entry.resolution && <div className="grid gap-1"><strong className="text-xs">Agent 的原因说明与处理建议</strong><p className="m-0 whitespace-pre-wrap break-words">{entry.resolution}</p></div>}
              </article>)}
            </section>,
          });
        }
        return message({
          key: item.id, who: "external", name: item.author ?? SOURCE_LABEL[item.source] ?? item.source,
          ts: item.ts,
          tag: <em className={cn(CONV.tag, CONV.tagTone.src)}>{SOURCE_LABEL[item.source] ?? item.source}</em>,
          children: <ul className={CONV.external}>
            {item.items.map((entry) => (
              <li className={CONV.externalRow} key={entry.id}>
                {entry.file && <code className={CONV.externalCode}>{shortPath(entry.file)}{entry.line ? `:${entry.line}` : ""}</code>}
                <span>{entry.summary}</span>
                <em className={cn(CONV.tag, entry.status === "closed" ? CONV.tagTone.ok
                  : entry.status === "needs_human" ? CONV.tagTone.att : CONV.tagTone.neutral)}>
                  {feedbackStatusLabel({ source: item.source, status: entry.status })}
                </em>
                {entry.resolution && <small className={CONV.externalNote}>{entry.resolution}</small>}
              </li>
            ))}
          </ul>,
        });
      }
      case "assistant":
        return message({
          key: item.id, who: item.role === "user" ? "you" : "assistant",
          name: item.role === "user" ? "你" : "开发助手", ts: item.ts,
          tag: item.role === "user" ? <em className={cn(CONV.tag, CONV.tagTone.neutral)}>接管中</em> : undefined,
          children: <div className={item.role === "user" ? CONV.cli : "conv-text"}>
            {item.role === "user" ? item.text : <Markdown text={item.text} />}
          </div>,
        });
      default:
        return null;
    }
  }

  const rows: ReactNode[] = [];
  let lastDate = "";
  for (const item of shown) {
    const date = formatLocalDate(item.ts);
    if (date && date !== lastDate) {
      rows.push(<div className={CONV.date} key={`date-${date}-${item.id}`}>{date}</div>);
      lastDate = date;
    }
    rows.push(render(item));
  }

  const recentTools = takeover ? (assistantTools ?? []).slice(-8) : [];

  return (
    <div className="ws-stream-shell">
      <header className="ws-collaboration-head">
        <strong>与 Agent 协作</strong>
      </header>
      <div className={`ws-anchor ${anchor.tone}`} role="status">
        <i aria-hidden />
        <span className="ws-anchor-text" title={[anchor.text, anchor.detail].filter(Boolean).join(" · ")}>
          <strong>{anchor.text}</strong>
          {anchor.detail && <small>{anchor.detail}</small>}
        </span>
        {anchor.action && (
          <button type="button" onClick={anchor.action.onClick}>{anchor.action.label}</button>
        )}
      </div>
      {thread && (
        <div className="ws-thread-head" role="note" aria-label="单条意见处理记录">
          <strong>处理记录</strong>
          {threadAnnotation && <code title={`${threadAnnotation.file}:${threadAnnotation.line} · ${threadAnnotation.note}`}>
            {shortPath(threadAnnotation.file)}:{threadAnnotation.line}
          </code>}
          <button type="button" onClick={() => onThreadChange(undefined)} aria-label="关闭线程视图" title="查看全部记录">×</button>
        </div>
      )}
      <div className="ws-stream [&_.md>.md-block-code]:max-h-none" role="log" aria-live="polite" aria-relevant="additions"
        ref={box}
        onScroll={(event) => { pinned.current = atBottom(event.currentTarget); if (pinned.current) setHasNew(false); }}>
        {hidden > 0 && (
          <button type="button" className={CONV.more}
            onClick={() => setLimit((value) => value + INITIAL_LIMIT)}>
            显示更早的 {hidden} 条
          </button>
        )}
        {unavailable && <div className={CONV.problem} role="status">{unavailable}</div>}
        {problems.map((problem) => (
          <div className={CONV.problem} role="status" key={problem}>{problem}</div>
        ))}
        {!loaded && !unavailable && <div className={CONV.empty}>正在读取记录…</div>}
        {loaded && !shown.length && !currentCard && (thread || !tail) && (
          <Empty className="py-6" role="status">
            <EmptyDescription>{thread ? "这条意见还没有处理记录。"
              : "暂无协作消息。"}</EmptyDescription>
          </Empty>
        )}
        {rows}
        {pinnedCard && waiting && (
          message({
            key: `card-${waiting.waiting_id}`, who: "agent", name: "Agent",
            ts: waiting.created_at ?? new Date().toISOString(),
            tag: <em className={cn(CONV.tag, CONV.tagTone.att)}>{reviewFirst ? "检视意见" : waiting.step === "cloud_mr_description" ? "待填写" : waiting.question?.purpose === "clarification" ? "在追问" : decides ? "等你决定" : "等待答复"}</em>,
            children: <div className="conv-card current">{currentCard}</div>,
          })
        )}
        {recentTools.length > 0 && (
          <details className={CONV.tools}>
            <summary className={CONV.toolsSummary}>开发助手最近 {recentTools.length} 步</summary>
            {recentTools.map((tool) => (
              <div key={tool.call_id} className={CONV.tool}>
                <i aria-hidden className={cn("size-2 rounded-full",
                  tool.state === "passed" ? "bg-success"
                    : tool.state === "failed" ? "bg-danger" : "bg-faint")} />
                <b className="font-semibold text-text">{tool.name}</b>
                <span>{tool.state === "passed" ? "完成" : tool.state === "failed" ? "失败" : "执行中"}</span>
                {tool.input && <pre className={CONV.toolPre}>{tool.input}</pre>}
              </div>
            ))}
          </details>
        )}
        {tail && !thread && <div className={CONV.tail}>{tail}</div>}
      </div>
      {hasNew && (
        <button type="button" className="ws-stream-new" onClick={scrollToEnd}>有新消息 ↓</button>
      )}
    </div>
  );
}
