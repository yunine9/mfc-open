import { ReviewRoundLink } from "./ReviewRoundDiff";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { atBottom } from "./follow";
import type { Annotation, ConversationItem, ConversationAnnotationRef } from "./api";
import { Avatar, AvatarFallback } from "./components/ui/avatar";
import { formatLocalClock, formatLocalDateTime } from "./time";

type ReviewEntry = Extract<ConversationItem, { kind: "receipts" | "reopened" | "annotations_sent" | "owner_reply" | "clarified" }>;

export function isReviewThreadEntry(item: ConversationItem): item is ReviewEntry {
  return item.kind === "receipts" || item.kind === "reopened" || item.kind === "annotations_sent"
    || item.kind === "owner_reply" || item.kind === "clarified";
}

const avatarTone = {
  agent: "bg-(--ink)", you: "bg-(--text-strong)", person: "bg-(--muted)",
  system: "border border-dashed border-(--line-strong) bg-transparent text-(--faint)",
  external: "bg-(--active)", assistant: "bg-(--success)",
};
export function ConversationMessage({ who, name, ts, tag, children, domId, ids, className = "", caption }: {
  who: keyof typeof avatarTone; name: string; ts: string; tag?: ReactNode; children: ReactNode;
  domId?: string; ids?: string[]; className?: string; caption?: string;
}) {
  const avatar = who === "agent" ? "A" : who === "assistant" ? "助" : who === "system" ? "⚙"
    : who === "you" ? "你" : [...name.trim()][0]?.toUpperCase() || "?";
  return <article className={`grid grid-cols-[24px_minmax(0,1fr)] gap-2.5 [scroll-margin-top:12px] ${className}`}
    id={domId} data-annotation-ids={ids?.join(" ")}>
    <Avatar size="sm" aria-hidden className="after:hidden">
      <AvatarFallback className={`rounded-[7px] text-[11px] font-bold text-white ${avatarTone[who]}`}>{avatar}</AvatarFallback>
    </Avatar>
    <div className="grid min-w-0 content-start gap-1.5">
      {caption && <strong className="task-demo-message-tag">{caption}</strong>}
      <div className="flex flex-wrap items-baseline gap-2 text-xs text-muted-foreground">
        <b className="font-semibold text-text-strong">{name}</b>{tag}
        <time className="text-faint" dateTime={ts} title={formatLocalDateTime(ts, { seconds: true, year: true })}>{formatLocalClock(ts)}</time>
      </div>
      {children}
    </div>
  </article>;
}

const body = "m-0 whitespace-pre-wrap text-base text-text [overflow-wrap:anywhere]";
const meta = "text-xs text-muted-foreground [overflow-wrap:anywhere]";
const badge = "inline-flex h-[18px] items-center rounded-[5px] px-1.5 text-xs font-medium not-italic";
const outcomes: Record<string, string> = { fixed: "已处理", not_fixed: "未处理", needs_clarification: "需要补充信息" };

export function ReviewThreadEntry({ item, viewer, personName, quote, domId, caption, className }: {
  item: ReviewEntry; viewer: string; personName: (account: string) => string;
  quote?: (entry: ConversationAnnotationRef) => ReactNode; domId?: string; caption?: string; className?: string;
}) {
  const entry = item.kind === "annotations_sent" || item.kind === "receipts" ? item.items[0] : item.annotation;
  const by = ("by" in item && item.by) || entry.author;
  const agent = item.kind === "receipts";
  let label: string | undefined;
  let content: ReactNode;
  switch (item.kind) {
    case "annotations_sent": {
      const sent = item.items[0];
      const delivery = item.via === "queued_decision" ? "已排队，等当前决定" : item.via === "owner_pending" ? "已交给责任人" : "已交办";
      if (!sent.context && (sent.returned || !quote)) return <p id={domId} data-annotation-ids={entry.id}
        className={`m-0 pl-9 ${meta}`} title={formatLocalDateTime(item.ts, { seconds: true, year: true })}>
        {delivery} · {formatLocalClock(item.ts)}
      </p>;
      content = <><p className="m-0 text-sm text-text">{delivery}</p>{!sent.returned && quote?.(entry)}
        {sent.context && <p className={body}>{sent.context}</p>}</>;
      break;
    }
    case "reopened":
      label = `第 ${item.returned} 次返工`;
      content = <p className={body}>{item.request || item.note || "按原意见继续修改"}</p>;
      break;
    case "receipts": {
      const reply = item.items[0];
      label = reply.returned ? `第 ${reply.returned} 次返工答复` : reply.revision === 0 ? "首次答复" : "处理答复";
      content = <><p className={body}>{reply.summary || outcomes[reply.outcome]}</p>
        {reply.outcome !== "fixed" && reply.summary && <small className={meta}>{outcomes[reply.outcome]}</small>}
        {reply.evidence?.length ? <small className={meta}>依据 · {reply.evidence.join("、")}</small> : null}
        <ReviewRoundLink id={reply.id} at={reply.responded_at ?? item.ts} title={reply.file || reply.note}
          label={reply.returned ? `第 ${reply.returned} 次返工` : "首次处理"} />
        {reply.fixed_sha && <code className="font-mono text-[11px]">{reply.fixed_sha.slice(0, 8)}</code>}
        {!reply.current && <small className="text-xs text-attention">迟到的旧版本答复</small>}</>;
      break;
    }
    case "owner_reply":
      label = "答复了意见";
      content = <>{quote?.(entry)}<p className={body}>{item.text}</p></>;
      break;
    case "clarified":
      label = "答复了追问";
      content = <>{quote?.(entry)}{item.question && <p className={meta}>Agent 问：{item.question}</p>}
        <p className={body}>{item.answer}</p></>;
      break;
  }
  return <ConversationMessage domId={domId} ids={[entry.id]} className={className} caption={caption}
    who={agent ? "agent" : by === viewer ? "you" : "person"} name={agent ? "Agent" : by === viewer ? "你" : personName(by)}
    ts={item.ts} tag={label && <em className={`${badge} ${item.kind === "reopened" ? "bg-attention-soft text-attention" : "bg-surface-3 text-muted-foreground"}`}>{label}</em>}>
    {content}
  </ConversationMessage>;
}

/** 一条流条目牵涉到哪些批注(线程视图与双向跳转都靠它)。 */
export function itemAnnotationIds(item: ConversationItem): string[] {
  switch (item.kind) {
    case "card":
    case "decision":
      return item.annotation_ids;
    case "annotations_sent":
    case "receipts":
      return item.items.map((entry) => entry.id);
    case "owner_reply":
    case "clarified":
    case "withdrawal_requested":
    case "verified":
    case "reopened":
    case "delivery_reset":
    case "revised":
      return [item.annotation.id];
    default:
      return [];
  }
}

export function annotationThreadItems(items: readonly ConversationItem[], thread: string): ConversationItem[] {
  const rows: ConversationItem[] = [];
  type Sent = Extract<ConversationItem, { kind: "annotations_sent" }>;
  let previous: { destination: string; entry: Sent["items"][number] } | undefined;
  for (const item of items) {
    if (item.kind === "receipts") {
      const entry = item.items.find(row => row.id === thread);
      if (entry) rows.push({ ...item, ts: entry.responded_at ?? item.ts, items: [entry] });
    } else if (item.kind === "annotations_sent") {
      const entry = item.items.find(row => row.id === thread);
      if (!entry) continue;
      // 一次交办在排队、开始修改和保存答复时都可能登记送达。只显示第一次交办。
      const destination = item.via === "owner_pending" || item.via === "queued_decision" ? item.via : "agent";
      if (previous?.destination === destination && previous.entry.note === entry.note
          && previous.entry.context === entry.context && previous.entry.returned === entry.returned) continue;
      previous = { destination, entry };
      rows.push({ ...item, items: [entry] });
    } else if (itemAnnotationIds(item).includes(thread)) {
      if (item.kind === "reopened" || item.kind === "revised" || item.kind === "clarified"
          || item.kind === "delivery_reset") previous = undefined;
      rows.push(item);
    }
  }
  return rows.sort((a, b) => a.ts.localeCompare(b.ts));
}

export function BoardOpinionHistory({ annotation, items, viewer, personName, children }: {
  annotation: Annotation; items: readonly ConversationItem[]; viewer: string;
  personName: (account: string) => string; children: ReactNode;
}) {
  const rows = annotationThreadItems(items, annotation.id).filter(isReviewThreadEntry)
    .filter(row => row.kind !== "annotations_sent" || !!row.items[0].context?.trim());
  const revision = annotation.rework ?? 0;
  const context = annotation.agent_context;
  const savedContext = context?.revision === revision && !rows.some(row =>
    (row.kind === "reopened" && row.returned === annotation.returned && row.request === context.text)
    || (row.kind === "annotations_sent" && (row.items[0].returned ?? 0) === (annotation.returned ?? 0)
      && row.items[0].context === context.text)) ? context : undefined;

  // 意见详情和会话记录分别刷新。先显示已经收到的答复，历史到达时按同一次答复去重。
  const response = annotation.response;
  if (response && !rows.some(row => row.kind === "receipts" && row.items[0].revision === response.revision
    && row.ts === response.responded_at && row.items[0].summary === response.summary)) {
    rows.push({ kind: "receipts", id: "current-receipt", ts: response.responded_at,
      items: [{ ...annotation, ...response, current: response.revision === revision, returned: annotation.returned }] });
  }
  const owner = annotation.owner_reply;
  if (owner && !rows.some(row => row.kind === "owner_reply" && row.ts === owner.replied_at && row.text === owner.text)) {
    rows.push({ kind: "owner_reply", id: "current-owner-reply", ts: owner.replied_at,
      annotation, by: owner.author, text: owner.text });
  }
  const messages = rows.map(row => ({ id: row.id, ts: row.ts, node: <ReviewThreadEntry key={row.id} item={row}
    viewer={viewer} personName={personName} /> }));
  if (savedContext) {
    const name = savedContext.by === viewer ? "你" : personName(savedContext.by);
    messages.push({ id: "context", ts: savedContext.at, node: <ConversationMessage key="context"
      who={savedContext.by === viewer ? "you" : "person"} name={name} ts={savedContext.at}
      tag={<em className={`${badge} bg-attention-soft text-attention`}>{annotation.returned ? `第 ${annotation.returned} 次返工` : "补充要求"}</em>}>
      <p className={body}>{savedContext.text}</p>
    </ConversationMessage> });
  }
  messages.sort((a, b) => a.ts.localeCompare(b.ts));
  const history = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const last = messages.at(-1);
  useLayoutEffect(() => {
    const scroll = history.current?.closest<HTMLElement>(".review-inspector-scroll");
    if (!scroll || !annotation.returned) return;
    function showLatest() {
      if (scroll && follow.current && scroll.clientHeight) scroll.scrollTop = scroll.scrollHeight;
    }
    const onScroll = () => { follow.current = atBottom(scroll); };
    showLatest();
    const resize = new ResizeObserver(showLatest);
    resize.observe(scroll);
    resize.observe(history.current!);
    scroll.addEventListener("scroll", onScroll);
    return () => { resize.disconnect(); scroll.removeEventListener("scroll", onScroll); };
  }, [annotation.returned, last?.id, last?.ts, messages.length]);
  return <div className="review-opinion-history" role="region" aria-label="意见与逐轮答复" ref={history}>
    {children}
    {messages.map(message => message.node)}
  </div>;
}
