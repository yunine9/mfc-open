import { isOverallReviewNote, type StageReviewReply } from "../../src/reviewDecisionContract";
import { reviewSubmissionOptions } from "./reviewSubmission";
import { BoardOpinionHistory } from "./ReviewThread";
import { ReviewBody } from "./ReviewBody";
import { supplementAnnotation } from "./api";
/**
 * 批注清单:记录批注内容、提交状态和原位置变化。
 *
 * 进展这一栏只报**事实**,不下"已采纳"这种结论:
 * - 锚定的原文还在(不论挪没挪行)→ 它还没改这里
 * - 原文已不在 → 这处已经被改动
 * 是不是照你说的改的,你看了再说——系统替你判断"采纳了"就是推断,
 * 而推断错了比不显示更坏(你会以为提过的都落实了)。
 *
 * 踩过的坑(2026-08-19 私有网络实锤):moved(原文还在,只是行号变了)
 * 一度也被当"已被改动·请你确认"。agent 在跑,别处任何改动都会让
 * 行号漂移——批注打在工作区变更(diff)上时更是全文重排,刚送出的
 * 批注秒变"已修改请检视",而批的那处一个字没动。位置漂移只是定位
 * 信息(脚注里如实标),"被改动"的判据只有一个:原文没了。
 *
 * 没有"批注管理页":这块面板就长在工作台里,跟材料和决定同屏。
 */

import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon, FileTextIcon } from "lucide-react";
import { Button } from "./components/ui/button";
import { Textarea } from "./components/ui/textarea";
import { Alert } from "./components/Alert";
import { annotationReviewProgress, ReviewStatus } from "./ReviewLifecycle";
import { resolvedAnnotationRange } from "./annotateTargets";
import {
  addAnnotation,
  dropAnnotation,
  editAnnotation,
  judgeAnnotation,
  replyToAnnotation,
  sendAnnotations,
  TASK_REQUIREMENT_ARTIFACT,
  type AnnotationSubmissionView,
  type ConversationItem,
  type Annotation,
  type AnchorCheck,
  type AnnotationClosure,
  type TaskStatus,
  annotationAssetUrl,
} from "./api";
import { shortPath } from "./paths";
import { relativeTime } from "./time";
import "./ReviewBoard.css";

type AnnotationRoute = NonNullable<Annotation["route"]>;

function routeOf(item: Annotation): AnnotationRoute {
  return item.route ?? "agent";
}



export type AdminOverrideAction = "drop" | "verify";

export interface AdminOverrideArm {
  annotationId: string;
  action: AdminOverrideAction;
}

/** 首次点击只武装；只有同一条意见上的同一动作再次点击才真正执行。 */
export function advanceAdminOverrideArm(
  current: AdminOverrideArm | undefined,
  annotationId: string,
  action: AdminOverrideAction,
): { execute: boolean; arm: AdminOverrideArm | undefined } {
  if (current?.annotationId === annotationId && current.action === action) {
    return { execute: true, arm: undefined };
  }
  return { execute: false, arm: { annotationId, action } };
}

/** 批注与检视抽屉顶部筛选条的三档:等我确认 / 处理与验证 / 已闭环。
 * 批注、CodeHub 意见、机器告警三节共用,人一眼看到"此刻压在我这的有几条"。 */
export type ReviewFilter = "all" | "mine" | "agent" | "closed";

const REVIEW_TODO_GROUPS = [
  ["clarify", "回应 Agent 的追问"],
  ["verify", "核对处理结果"],
  ["dispatch", "交办或自行答复"],
  ["ungrouped", undefined],
] as const;

function reviewTodoGroup(closure: AnnotationClosure): typeof REVIEW_TODO_GROUPS[number][0] {
  if (closure.needs_clarification) return "clarify";
  if (closure.can_resolve || closure.can_verify || closure.can_override_verify) return "verify";
  if (closure.can_route) return "dispatch";
  return "ungrouped";
}

/** 说话人头像里的那一个字:中文名取姓(首字),英文名取首字母大写。 */
function initialOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  return /^[A-Za-z]/.test(trimmed) ? trimmed[0].toUpperCase() : trimmed[0];
}

function annotationLocation(item: Annotation, range?: ReturnType<typeof resolvedAnnotationRange>, short = false): string {
  if (isOverallReviewNote(item)) return "整体意见";
  const file = item.file === TASK_REQUIREMENT_ARTIFACT ? "需求原文"
    : short ? item.file.split("/").at(-1) || item.file : shortPath(item.file);
  if (range && range.line > 0) {
    return `${file}:${range.line}${range.lineEnd > range.line ? `–${range.lineEnd}` : ""}`;
  }
  return item.line > 0 ? `${file}:原 ${item.line}` : file;
}

/** 账号是权限主键，不是给人看的称呼；没有配置姓名时才退回账号。 */
export function displayPersonName(
  username: string,
  people: readonly { username: string; display_name?: string }[] = [],
): string {
  return people.find((person) => person.username === username)
    ?.display_name?.trim() || username;
}

function ClarificationReply({ busy, canSend, hint, onReply }: {
  busy: boolean; canSend: boolean; hint?: string; onReply(answer: string): void;
}) {
  const [answer, setAnswer] = useState("");
  return <div className="tw-root annot-clarification-reply">
    <Textarea rows={3} maxLength={4000} aria-label="回复 Agent" placeholder="回复 Agent 的追问…"
      value={answer} disabled={busy} onChange={event => setAnswer(event.target.value)} />
    <Button type="button" size="sm" disabled={busy || !answer.trim()} onClick={() => onReply(answer.trim())}>
      {busy ? "正在保存回复…" : canSend ? "回复并交办" : "保存回复"}
    </Button>
    {hint && <small>{hint}</small>}
  </div>;
}

export function ConfirmReviewClosure({ onConfirm, disabled, label = "确认闭环" }: {
  onConfirm(): void; disabled: boolean; label?: string;
}) {
  return <Button type="button" size="sm" className="gap-1.5 rounded-md px-3" disabled={disabled} onClick={onConfirm}><CheckIcon size={14} aria-hidden />{label}</Button>;
}

function OwnerResolution({ item, canResolve, canMarkClosed, canReopen, restartsDelivery, busy, onResolve, onReopen }: {
  item: Annotation; canReopen: boolean; busy: boolean;
  canResolve: boolean; canMarkClosed: boolean;
  restartsDelivery: boolean;
  onResolve(outcome: string, reason: string): void; onReopen(request: string): void;
}) {
  const [reworkOpen, setReworkOpen] = useState(false);
  const [reworkRequest, setReworkRequest] = useState("");
  const response = item.response?.revision === (item.rework ?? 0) ? item.response : undefined;
  const repaired = response?.outcome === "fixed";
  const ownerAnswered = !!item.owner_reply && item.sent_via === "owner_pending";
  let confirmOutcome: "owner_confirmed" | "fixed" | "answered" | undefined;
  if (canMarkClosed) confirmOutcome = "owner_confirmed";
  else if (canResolve && repaired) confirmOutcome = "fixed";
  else if (canResolve && (ownerAnswered || response?.outcome === "not_fixed")) confirmOutcome = "answered";
  if (!confirmOutcome && !canReopen) return null;
  return <div className="annot-resolution-actions w-full">
    {reworkOpen && <Textarea className="w-full" rows={3} maxLength={4000} autoFocus disabled={busy}
      aria-label="返工意见" placeholder="还有哪里需要改？（选填）" value={reworkRequest}
      onChange={event => setReworkRequest(event.target.value)}
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setReworkOpen(false); } }} />}
    {reworkOpen && restartsDelivery && <p className="m-0 w-full text-xs text-muted-foreground">
      将从最新基线继续修改，原工作区未提交的改动会被放弃。
    </p>}
    <div className="review-resolution-toolbar">
      {canReopen && <Button type="button" size="sm" variant="tinted" disabled={busy}
        aria-expanded={reworkOpen} onClick={() => {
          if (reworkOpen) onReopen(reworkRequest.trim());
          else setReworkOpen(true);
        }}>{reworkOpen ? "提交返工" : "退回返工"}</Button>}
      {confirmOutcome && <ConfirmReviewClosure disabled={busy}
        label={confirmOutcome === "answered" ? (ownerAnswered ? "确认答复并闭环" : "接受说明并闭环") : undefined}
        onConfirm={() => onResolve(confirmOutcome, "")} />}
    </div>
  </div>;
}

export interface OverallReviewDraft {
  text: string;
  reply: StageReviewReply;
  onText(text: string): void;
  onSaved(id: string): void;
}

export function OverallReviewForm({ taskId, draft, onClose }: { taskId: string; draft: OverallReviewDraft; onClose(): void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    if (busy || !draft.text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await addAnnotation(taskId, { overall_review: draft.reply, note: draft.text.trim() });
      if (result.error) setError(result.error);
      else if (result.annotation) draft.onSaved(result.annotation.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  return <form className="grid gap-2 border-t border-line bg-surface px-3 py-3" onSubmit={event => { event.preventDefault(); void submit(); }}
    onKeyDown={event => {
      if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
      event.stopPropagation();
      if (!busy) onClose();
    }}>
    <label className="grid gap-1.5 text-sm font-medium">整体意见
      <Textarea rows={2} maxLength={4000} value={draft.text} disabled={busy} aria-label="整体意见"
        placeholder="写下你希望怎么改…" onChange={event => draft.onText(event.target.value)} />
    </label>
    {error && <Alert variant="destructive" role="alert">{error}</Alert>}
    <div className="flex justify-end gap-2">
      <Button type="button" size="sm" variant="tinted" disabled={busy} onClick={onClose}>关闭</Button>
      <Button type="submit" size="sm" disabled={busy || !draft.text.trim()}>
        {busy ? "正在保存…" : "保存意见"}
      </Button>
    </div>
  </form>;
}

export function AnnotationPanel({
  taskId,
  viewerUsername,
  items,
  checks,
  closures,
  reply,
  canOperate,
  taskStatus,
  deliveryMerged = false,
  reviewReady = false,
  reviewAnnotationIds = [],
  overallStoryPublished = false,
  submission,
  filter = "all",
  focus,
  clarificationCard,
  people = [],
  board = false,
  conversationItems = [],
  onChanged,
  onLocate,
  onShowThread,
}: {
  /** 抽屉顶部筛选条选中的档;非 all 时只列该档的批注。 */
  filter?: ReviewFilter;
  /** 从文档/代码行反向定位过来；request 保证连续点同一行也会重新闪。 */
  focus?: { ids: readonly string[]; request: number };
  clarificationCard?: { ids: readonly string[]; open: () => void };
  /** 平台账号到显示姓名的窄视图；权限判断始终仍使用稳定账号。 */
  people?: readonly { username: string; display_name?: string }[];
  /** 工作台用清单和详情，材料上的原位意见仍内联展示。 */
  board?: boolean;
  conversationItems?: readonly ConversationItem[];
  taskId: string;
  viewerUsername: string;
  items: Annotation[];
  checks: AnchorCheck[];
  /** 每条意见此刻的处境:服务端 feedbackPolicy 算好的唯一结论。
   * 页面只渲染 text/hint、只按 can_* 开按钮,不再自己推。 */
  closures: readonly AnnotationClosure[];
  /** 旧任务的总体回复兼容展示；新检视以每条 response 为权威。 */
  reply?: { texts: string[]; truncated: boolean };
  canOperate: boolean;
  /** 点一条回到材料里那一行——改批注前人几乎总要再看一眼上下文。 */
  onLocate?: (item: Annotation) => void;
  /** 到右栏会话流里只看这条意见的处理记录(送出→回执→追问→确认)。 */
  onShowThread?: (id: string) => void;
  taskStatus: TaskStatus;
  deliveryMerged?: boolean;
  /** 人工意见修复与 Build-Fix 都已完成，当前真的轮到意见作者裁决。 */
  reviewReady?: boolean;
  /** 当前工作区复检仍待闭环的意见 ID；缺席时管理员旁路按关闭处理。 */
  reviewAnnotationIds?: readonly string[];
  /** 设计发布后才使用独立 Story 会话；分析草稿仍随分析确认卡返工。 */
  overallStoryPublished?: boolean;
  /** 与实际提交共用的服务端判断；页面不按任务状态另算一遍。 */
  submission?: AnnotationSubmissionView;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [contextId, setContextId] = useState("");
  const [contextText, setContextText] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editingNote, setEditingNote] = useState("");
  const [mutationBusy, setMutationBusy] = useState("");
  const [replyingId, setReplyingId] = useState("");
  const [ownerReply, setOwnerReply] = useState("");
  const [error, setError] = useState("");
  const [submissionNotice, setSubmissionNotice] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [overrideArm, setOverrideArm] = useState<AdminOverrideArm>();
  const [activeId, setActiveId] = useState("");
  const listRef = useRef<HTMLElement>(null);
  const detailId = useId();
  const personName = (username: string) => displayPersonName(username, people);
  // 结论按 id 取。服务端为每条可见意见都下发一条;真缺了就当"还在
  // 处理"(不可操作),绝不在这里补一套推断把不一致藏起来。
  const closureMap = new Map(closures.map((one) => [one.id, one]));
  const closureOf = (item: Annotation): AnnotationClosure =>
    closureMap.get(item.id) ?? {
      id: item.id, tone: "waiting", text: "处理中", bucket: "agent",
      delivery_text: "", verdict_ready: false, actionable: false,
      can_verify: false, can_override_verify: false,
      can_override_drop: false, can_route: false,
      needs_clarification: false, receipt_missing: false,
    };
  // 责任人统一提交仍待处理的意见；自行答复或闭环的条目不会夹带发送。
  const ownerControlled = closures.some(entry => entry.owner_controlled);
  const { drafts, actionFor, canSendItem, isPublishedStory } = reviewSubmissionOptions({
    items, closures, submission, overallStoryPublished, viewerUsername, canOperate,
  });
  const routedDrafts = items.filter((item) => closureOf(item).can_route);
  const overrideReviewCount = items.filter((item) =>
    closureOf(item).can_override_drop).length;
  const ordinaryReviewCount = items.filter((item) =>
    (closureOf(item).can_resolve || closureOf(item).can_verify)
    && routeOf(item) !== "owner_reply"
    && item.sent_via !== "review_repair").length;
  const ownerReplyReviewCount = items.filter((item) =>
    (closureOf(item).can_resolve || closureOf(item).can_verify) && routeOf(item) === "owner_reply").length;
  const authorActionable = (item: Annotation) => !!(closureOf(item).can_resolve || closureOf(item).can_verify);
  const overrideActionable = (item: Annotation) =>
    closureOf(item).can_override_verify;
  const authorActionableCount = items.filter(authorActionable).length;
  const overrideActionableCount = items.filter((item) =>
    !authorActionable(item) && overrideActionable(item)).length;
  const actionableReviewCount = authorActionableCount + overrideActionableCount
    + routedDrafts.length;
  const currentReviewIds = new Set(reviewAnnotationIds);
  const missingReceiptCount = items.filter((item) =>
    closureOf(item).receipt_missing && !closureOf(item).can_mark_closed).length;
  // 看板先列未闭环意见，优先展示当前可操作的意见；同一优先级保留原始顺序。
  // 过去提示在顶端、按钮却埋在历史记录中，用户会合理地认为按钮丢了。
  const orderedItems = items.map((item, index) => ({ item, index }))
    .sort((left, right) => {
      if (board) {
        const leftClosed = closureOf(left.item).bucket === "closed";
        const rightClosed = closureOf(right.item).bucket === "closed";
        if (leftClosed !== rightClosed) return leftClosed ? 1 : -1;
      }
      const leftActionable = authorActionable(left.item)
        || overrideActionable(left.item) || routedDrafts.includes(left.item);
      const rightActionable = authorActionable(right.item)
        || overrideActionable(right.item) || routedDrafts.includes(right.item);
      if (leftActionable !== rightActionable) return rightActionable ? 1 : -1;
      const leftCurrent = currentReviewIds.has(left.item.id);
      const rightCurrent = currentReviewIds.has(right.item.id);
      if (leftCurrent !== rightCurrent) return rightCurrent ? 1 : -1;
      return left.index - right.index;
    }).map(({ item }) => item);
  const filteredItems = filter === "all" ? orderedItems
    : orderedItems.filter((item) => closureOf(item).bucket === filter);
  const groupTodos = board && filter === "mine";
  const reviewSections = groupTodos
    ? REVIEW_TODO_GROUPS.map(([key, title]) => ({
        key, title: key === "dispatch" && !ownerControlled ? "处理未交办意见" : title,
        items: filteredItems.filter(item => reviewTodoGroup(closureOf(item)) === key),
      })).filter(section => section.items.length > 0)
    : [{ key: "all", title: undefined, items: filteredItems }];
  const visibleItems = groupTodos ? reviewSections.flatMap(section => section.items) : filteredItems;
  const activeIndex = Math.max(0, visibleItems.findIndex(item => item.id === activeId));
  const activeItem = visibleItems[activeIndex];
  // 默认展开。"只在有草稿/待办时才展开"是它还嵌在侧栏里时的省地方策略;
  // 现在它是「批注与检视」弹层的正文,人点开弹层就是来看批注的,再让人
  // 多点一下标题才见内容,用户实锤"为啥默认折叠"。
  const [open, setOpen] = useState(true);
  const visibleDrafts = visibleItems.filter(item => drafts.includes(item));
  const sendableDrafts = visibleDrafts.filter(canSendItem);
  const canSend = sendableDrafts.length > 0;
  const selectionKey = (item: Annotation) => JSON.stringify([taskId, filter, item.id, item.rework ?? 0]);
  const isSelected = (item: Annotation) => selected.includes(selectionKey(item));
  const selectedDrafts = sendableDrafts.filter(isSelected);
  const editingDraft = selectedDrafts.some(item => [editingId, contextId, replyingId].includes(item.id));
  useEffect(() => {
    setSelected([]);
    setSubmissionNotice("");
    setError("");
  }, [taskId, filter, viewerUsername]);
  const reviewScopeKey = (reviewReady ? "ready:" : "closed:")
    + reviewAnnotationIds.join("\u0000");

  useEffect(() => {
    if (drafts.length > 0 || actionableReviewCount > 0
        || missingReceiptCount > 0) {
      setOpen(true);
    }
  }, [drafts.length, actionableReviewCount, missingReceiptCount]);

  useEffect(() => {
    setOverrideArm(undefined);
  }, [taskId, reviewScopeKey]);

  useEffect(() => {
    if (!overrideArm) return;
    const timer = window.setTimeout(() => setOverrideArm(undefined), 6000);
    return () => window.clearTimeout(timer);
  }, [overrideArm]);

  useEffect(() => {
    if (!focus?.ids.length) return;
    setOpen(true);
    if (board) setActiveId(focus.ids[0]);
    let secondFrame = 0;
    let clearTimer = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        const wanted = new Set(focus.ids);
        const matches = [...(listRef.current
          ?.querySelectorAll<HTMLElement>("[data-annotation-id]") ?? [])]
          .filter((node) => wanted.has(node.dataset.annotationId ?? ""));
        if (!matches.length) return;
        matches.forEach((node) => node.classList.add("annot-panel-focus"));
        matches[0].scrollIntoView({ block: "center", behavior: "smooth" });
        const target = board ? matches[0].querySelector("button") : matches[0];
        target?.focus({ preventScroll: true });
        clearTimer = window.setTimeout(() => matches.forEach((node) =>
          node.classList.remove("annot-panel-focus")), 1800);
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
      if (clearTimer) window.clearTimeout(clearTimer);
    };
  }, [focus?.request, filter, board]);

  if (!items.length) return null;
  const checkOf = (id: string) => checks.find((check) => check.id === id);

  function selectForDispatch(items: Annotation[], checked: boolean) {
    const keys = items.map(selectionKey);
    setSubmissionNotice("");
    setSelected(previous => checked ? [...new Set([...previous, ...keys])] : previous.filter(entry => !keys.includes(entry)));
  }

  function openAt(index: number, focusList = false) {
    const item = visibleItems[index];
    if (!item) return;
    setActiveId(item.id);
    setOverrideArm(undefined);
    const row = listRef.current?.querySelectorAll(".review-queue-items > li")[index];
    row?.scrollIntoView({ block: "nearest" });
    if (focusList) row?.querySelector("button")?.focus({ preventScroll: true });
  }

  async function send() {
    if (busy || mutationBusy || editingDraft || !canOperate || !selectedDrafts.length) return;
    setBusy(true);
    setError("");
    setSubmissionNotice("");
    try {
      const groups = [selectedDrafts.filter(isPublishedStory), selectedDrafts.filter((item) => !isPublishedStory(item))];
      const notices: string[] = [];
      for (const group of groups) {
        if (!group.length) continue;
        const result = await sendAnnotations(taskId, group.map((item) => item.id));
        if (result.error) { setError(result.error); break; }
        selectForDispatch(group.filter(item => result.sent?.includes(item.id)), false);
        notices.push(result.receipt ?? `已提交 ${result.sent?.length ?? group.length} 条意见，请查看逐条处理状态。`);
        setSubmissionNotice(notices.join("；"));
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "批注提交失败，请重试");
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  async function mutateAnnotation(
    annotationId: string,
    operation: () => Promise<{ error?: string }>,
  ) {
    if (mutationBusy) return;
    setMutationBusy(annotationId);
    setError("");
    try {
      const result = await operation();
      if (result.error) setError(result.error);
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setMutationBusy("");
      setOverrideArm(undefined);
    }
  }


  async function replyToClarification(item: Annotation, answer: string, respondedAt: string, sendNow: boolean) {
    setSubmissionNotice("");
    await mutateAnnotation(item.id, async () => {
      const result = await judgeAnnotation(taskId, item.id, "reopen", {
        revision: item.rework ?? 0, clarification: { answer, responded_at: respondedAt },
      });
      if (result.error) return result;
      if (!sendNow) {
        setSubmissionNotice("回复已保存，待交办。");
        return {};
      }
      try {
        const delivery = await sendAnnotations(taskId, [item.id]);
        if (delivery.error) return { error: `回复已保存，交办失败。${delivery.error}` };
        if (!delivery.sent?.includes(item.id)) return { error: "回复已保存，交办结果未确认，请刷新后查看。" };
        setSubmissionNotice(delivery.receipt ?? "回复已交办，请查看这条意见的处理状态。");
        return {};
      } catch {
        return { error: "回复已保存，交办结果未确认，请刷新后查看。" };
      }
    });
  }

  async function requestAdminOverride(
    item: Annotation,
    action: AdminOverrideAction,
  ) {
    const access = closureOf(item);
    if (action === "drop"
      ? !access.can_override_drop : !access.can_override_verify) {
      setOverrideArm(undefined);
      setError("这条意见已不属于当前复检，管理员代办已取消；请刷新后再检查。");
      return;
    }
    const next = advanceAdminOverrideArm(overrideArm, item.id, action);
    setOverrideArm(next.arm);
    if (!next.execute) return;
    await mutateAnnotation(item.id, action === "drop"
      ? () => dropAnnotation(taskId, item.id)
      : () => judgeAnnotation(taskId, item.id, "verify", { revision: item.rework ?? 0 }));
  }

  async function submitOwnerReply(item: Annotation, retryText?: string) {
    const text = (retryText ?? ownerReply).trim();
    if (!text || mutationBusy) return;
    setMutationBusy(item.id);
    setError("");
    try {
      const result = await replyToAnnotation(taskId, item.id, text);
      if (result.error) setError(result.error);
      else {
        setReplyingId("");
        setOwnerReply("");
      }
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setMutationBusy("");
    }
  }

  const notices = <>
      {!ownerControlled && reviewReady && authorActionableCount > 0 && (
        <div className="annot-panel-note review-ready" role="status">
          本轮有 {authorActionableCount} 条意见待你逐条处置。
          请核对最新代码与回执，再逐条确认处置结果；最终推送不能代替这些决定。
        </div>
      )}
      {reviewReady && missingReceiptCount > 0 && (filter === "all" || filter === "agent") && (
        <div className="annot-panel-note receipt-pending" role="alert">
          另有 {missingReceiptCount} 条意见的当前轮逐条回执尚未就绪；请等待 Agent 答复后再确认闭环。
          这些意见会留在看板；详情可在工作过程查看。
        </div>
      )}
      {!ownerControlled && ordinaryReviewCount > 0 && (
        <div className="annot-panel-note review-ready" role="status">
          请核对处理结果后逐条确认闭环，
          也可以要求继续调整。
        </div>
      )}
      {ownerReplyReviewCount > 0 && !closures.some((entry) => entry.owner_controlled) && (
        <div className="annot-panel-note review-ready" role="status">
          有 {ownerReplyReviewCount} 条意见已有答复，请核对后确认闭环，或退回待处理。
        </div>
      )}
      {overrideReviewCount > 0 && (
        <div className="annot-panel-note admin-override" role="note">
          当前复检有 {overrideReviewCount} 条他人意见仍待作者闭环。
          仅在作者不在场时使用管理员代办；第一次点击只会进入确认，
          必须再次点击才会执行，结果会显示实际管理员。
        </div>
      )}
      {!ownerControlled && actionableReviewCount > 0 && (
        <div className="annot-review-queue" role="heading" aria-level={3}>
          <div><strong>{routedDrafts.length ? "待我处理" : "待我确认"}</strong>
            <span>先逐条核对，再做整体交付决定</span></div>
          <em>{actionableReviewCount} 项</em>
        </div>
      )}
      {editingDraft && <p className="annot-panel-note" role="status">所选意见正在编辑，请先保存或取消编辑。</p>}

      {visibleDrafts.some((item) => !isPublishedStory(item)) && taskStatus === "completed" && (
        <p className="annot-panel-note">
          任务已经交付；这些批注已保存在本任务档案中，不会自动触发修改。
          需要继续改代码时，请创建后续任务。
        </p>
      )}
      {visibleDrafts.length > 0 && taskStatus === "canceled" && (
        <p className="annot-panel-note">
          任务已由用户停止；已有批注仍保留，但不会再触发修改。
        </p>
      )}
      {!canOperate && visibleItems.some(item => item.status === "draft")
        && !["completed", "canceled"].includes(taskStatus) && (
        <p className="annot-panel-note">
          批注已保存，统一由任务责任人决定是否交给 Agent 处理。
        </p>
      )}
      {canOperate && visibleDrafts.length > 0 && !canSend
        && !["completed", "canceled"].includes(taskStatus) && (
        <p className="annot-panel-note">
          {submission ? [...new Set(visibleDrafts.map(item => actionFor(item)?.hint))].join("；")
            : "正在获取可提交状态，请稍后重试。"}
        </p>
      )}
      {submissionNotice && <p className="annot-panel-note" role="status">{submissionNotice}</p>}
      {error && <Alert variant="destructive" role="alert" className="mb-3">{error}</Alert>}

  </>;
  const batch = <>
      {canOperate && sendableDrafts.length > 0 && taskStatus !== "canceled" && (
        <div className="tw-root annot-batch">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" aria-label="选择全部可交办意见" disabled={busy}
                checked={selectedDrafts.length === sendableDrafts.length}
                ref={node => { if (node) node.indeterminate = selectedDrafts.length > 0 && selectedDrafts.length < sendableDrafts.length; }}
                onChange={event => selectForDispatch(sendableDrafts, event.target.checked)} />
              全选可交办的 {sendableDrafts.length} 条
            </label>
          <Button type="button" size="sm" disabled={busy || !!mutationBusy || editingDraft || !selectedDrafts.length} onClick={() => void send()}>
            {busy ? "正在交办…" : `交办所选 ${selectedDrafts.length} 条`}
          </Button>
            {[...new Set((selectedDrafts.length ? selectedDrafts : sendableDrafts).map(item => actionFor(item)?.hint))].map(hint =>
              <span key={hint} className="annot-batch-hint">{hint}</span>)}
        </div>
      )}
  </>;
  const renderItem = (item: Annotation) => {
    const check = checkOf(item.id);
    const location = resolvedAnnotationRange(item, check);
    const locationLabel = location ? annotationLocation(item, location)
      : item.artifact === TASK_REQUIREMENT_ARTIFACT ? "查看当前需求" : "查看当前材料";
    const archival = taskStatus === "completed"
      && !isPublishedStory(item) && item.status === "draft";
    const isAuthor = item.author === viewerUsername;
    const editing = editingId === item.id;
    const closure = closureOf(item);
    const verifyArmed = overrideArm?.annotationId === item.id
      && overrideArm.action === "verify";
    const authorCanJudge = !closure.owner_controlled && closure.can_verify;
    const actionable = closure.actionable;
    const progress = closure;
    const responseIsCurrent = item.response?.revision === (item.rework ?? 0);
    const needsReply = item.status === "sent" && responseIsCurrent && closure.needs_clarification;
    const liveQuestion = needsReply && clarificationCard?.ids.includes(item.id) ? clarificationCard : undefined;
    const canReplyHere = needsReply && closure.owner_controlled && closure.can_reopen && !liveQuestion;
    const replyCanSend = canSendItem(item);
    const deliveryDetails = [
      !item.resolution && (!board || !responseIsCurrent || item.status !== "sent") && (!closure.owner_controlled || item.status !== "draft" || item.agent_assigned)
        && closure.delivery_text,
      item.sent_by && item.sent_by !== item.author && `由 ${personName(item.sent_by)} 原样转交`,
      item.edited_at && "已编辑",
    ].filter(Boolean).join(" · ");
    const replyActions = item.response && <>
      {liveQuestion && <Button type="button" size="sm" onClick={liveQuestion.open}>回答 Agent 的问题</Button>}
      {canReplyHere && !editing && <ClarificationReply
        key={`${item.id}:${item.response.responded_at}`} busy={busy || !!mutationBusy}
        canSend={replyCanSend} hint={replyCanSend ? actionFor(item)?.hint : "回复会保存，等任务可继续处理时再交办。"}
        onReply={answer => void replyToClarification(item, answer, item.response!.responded_at, replyCanSend)} />}
    </>;
    const originalNote = <>
      <ReviewBody text={item.note || item.quote || item.anchor} />
      {item.images && item.images.length > 0 && (
        <div className="annot-images" aria-label="批注附图">
          {item.images.map((image) => (
            <a key={image.path} href={annotationAssetUrl(taskId, image.path)}
              target="_blank" rel="noreferrer" title={image.label ?? image.path}>
              <img src={annotationAssetUrl(taskId, image.path)} alt={image.label ?? "批注附图"} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {/* 追问留档:作者已经补充过什么问题,人和 Agent 看到的是同一份历史。
          在澄清卡上直接答的那种,连答复一起摆出来。 */}
      {item.clarifications?.length && (!board || !conversationItems.some(row => row.kind === "clarified" && row.annotation.id === item.id)) ? <small className="annot-clarified">
        {item.clarifications.at(-1)!.answer !== undefined
          ? `Agent 曾问：${item.clarifications.at(-1)!.question} · ${
            item.clarifications.at(-1)!.answered_by
              ? `${personName(item.clarifications.at(-1)!.answered_by!)} 答复` : "答复"
          }：${item.clarifications.at(-1)!.answer}`
          : `已答复 Agent 的追问：${item.clarifications.at(-1)!.question}`}
      </small> : null}
    </>;
    return (
      <li key={item.id} data-annotation-id={board ? undefined : item.id} data-detail-id={board ? item.id : undefined} tabIndex={-1}
          className={`annot-item ${progress.tone}${actionable
            ? " actionable" : ""}`}>
        {/* 头一行只回答两件事:指着哪儿、现在什么状态。谁提的 / 去向 / 时间
            搬进"意见"块的说话人行——用户 2026-09-06:"哪个是他的回复、哪个是
            我的原文、现在状态是什么,很混乱"。 */}
        {board && <div className="review-opinion-meta">
          <span>{item.author === viewerUsername ? "你" : personName(item.author)} · {relativeTime(item.created_at)}</span>
          {onLocate && !isOverallReviewNote(item) && <button type="button" className="review-material-link"
            disabled={busy || !!mutationBusy} onClick={() => onLocate(item)} title={locationLabel}>
            <FileTextIcon size={13} aria-hidden /><span>{locationLabel}</span>
          </button>}
        </div>}
        {!board && <div className="annot-item-head">
          {!board && canOperate && sendableDrafts.includes(item) && <input type="checkbox" disabled={busy}
            aria-label={`选择交办：${item.note || item.file}`} checked={isSelected(item)}
            onChange={event => selectForDispatch([item], event.target.checked)} />}
          {isOverallReviewNote(item) ? <span className="annot-where">整体意见</span> : <button type="button" className="annot-where"
                  onClick={() => onLocate?.(item)}
                  title={location ? `回到 ${locationLabel}` : locationLabel}>
            {/* 需求原文是虚拟产物,内部名 __task_requirement__ 不该露给人
                (2026-09-02 演示截图逮住)。 */}
            <code>{location ? locationLabel : annotationLocation(item)}</code>
          </button>}
          {!board && <span className={`annot-progress ${progress.tone}`}
                title={progress.hint}>
            {progress.text}
          </span>}
        </div>}
        {editing ? (
          <div className="annot-inline-editor">
            <Textarea className="min-h-[132px] max-h-[70vh] resize-y bg-surface" value={editingNote} autoFocus rows={5}
                      aria-label="修改批注意见"
                      onChange={(event) => setEditingNote(event.target.value)} />
            <div>
              <span>{item.status === "draft"
                ? archival
                  ? "保存后仍作为交付后记录保留。"
                  : "保存后仍在待提交清单中。"
                : taskStatus === "completed"
                  ? "修改后会成为交付后记录，不会再次送给 Agent。"
                : closure.needs_clarification
                  // 回答 Agent 的追问就是把答复写进意见正文:没有单独的
                  // 回复框(用户 2026-09-05:"没看到让我在哪回答这个问题")
                  ? "把答复写进意见正文里。保存后这条回到待提交，随下一次提交送给 Agent 重新处理。"
                  : "修改后会回到待提交，避免新内容被误认为已经送达。"}</span>
              <button type="button" className="ghost"
                      disabled={!!mutationBusy}
                      onClick={() => { setEditingId(""); setEditingNote(""); }}>
                取消
              </button>
              <button type="button" className="primary"
                      disabled={!editingNote.trim() || !!mutationBusy}
                      onClick={async () => {
                        setMutationBusy(item.id);
                        setError("");
                        const result = await editAnnotation(
                          taskId, item.id, editingNote);
                        setMutationBusy("");
                        if (result.error) setError(result.error);
                        else { setEditingId(""); setEditingNote(""); }
                        onChanged();
                      }}>
                {mutationBusy === item.id ? "保存中…" : "保存"}
              </button>
            </div>
          </div>
        ) : board ? (
          <BoardOpinionHistory key={item.id} annotation={item} items={conversationItems} viewer={viewerUsername}
            personName={personName}>{originalNote}</BoardOpinionHistory>
        ) : (
          <div className="annot-note">
            <div className="annot-speaker person">
              <i aria-hidden>{initialOf(isAuthor ? "你" : personName(item.author))}</i>
              <b>{isAuthor ? "你" : personName(item.author)}</b>
              <span>提的意见 · {relativeTime(item.created_at)}</span>

            </div>
            {originalNote}
          </div>
        )}
        {!board && item.agent_context?.revision === (item.rework ?? 0) && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
          <strong>{item.returned ? `第 ${item.returned} 次返工要求` : "责任人补充"}</strong> · {item.agent_context!.text}
        </p>}
        {!board && item.response && (
          <div className={`annot-response outcome-${item.response.outcome}`}>
            <div className="annot-speaker agent">
              <i aria-hidden>A</i>
              <b>Agent</b>
              <span>的回复 · {relativeTime(item.response.responded_at)}</span>
              <em>{item.response.outcome === "fixed"
                ? "已处理"
                : item.response.outcome === "not_fixed"
                  ? "没有修改"
                  : liveQuestion || canReplyHere ? "等你回复" : needsReply ? "等待补充说明" : "追问记录"}</em>
            </div>
            <p>{item.response.summary}</p>
            {/* 老账目里可能有没带位置的 fixed 回执:如实标出,不装作有依据 */}
            {item.response.outcome === "fixed" && !item.response.evidence.length && (
              <small className="annot-no-evidence">Agent 没有给出改动位置</small>
            )}
            {item.response.evidence.length > 0 && <small>依据 {item.response.evidence.join("；")}</small>}
            {item.response.fixed_sha && <small>答复时的本地版本 {item.response.fixed_sha.slice(0, 12)}</small>}
            {replyActions}
          </div>
        )}
        {board && replyActions}
        {item.external_review && <div className="annot-mr-link flex items-center gap-3 text-sm text-muted-foreground">
          <span>MR 讨论 #{item.external_review.discussion_id}</span>
          {item.external_review.mr_url && /^https?:\/\//.test(item.external_review.mr_url) && <a className="rounded-md border border-border px-2 py-1 font-medium text-ink hover:bg-primary/10" href={item.external_review.mr_url} target="_blank" rel="noreferrer">打开 MR</a>}
        </div>}
        {!board && item.owner_reply && (
          <div className="annot-owner-reply">
            <div className="annot-speaker owner">
              <i aria-hidden>{initialOf(personName(item.owner_reply.author))}</i>
              <b>{personName(item.owner_reply.author)}</b>
              <span>责任人的答复 · {relativeTime(item.owner_reply.replied_at)}</span>
            </div>
            <p>{item.owner_reply.text}</p>
          </div>
        )}
        <fieldset className="tw-root annot-item-actions m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0" disabled={busy || !!mutationBusy}>
        {closure.owner_controlled && closure.can_route && !item.owner_reply && !item.resolution && !item.agent_assigned && contextId === item.id && (
          <div className="w-full rounded-md border border-border bg-muted/30 p-3">
            <Textarea rows={3} value={contextText} placeholder="补充你希望怎么改；保留检视原文，保存后可勾选交办"
              onChange={event => setContextText(event.target.value)} />
            <Button variant="tinted" size="sm" onClick={() => setContextId("")}>取消</Button>
            <Button size="sm" disabled={!!mutationBusy} onClick={() => void mutateAnnotation(item.id, async () => {
              const result = await supplementAnnotation(taskId, item.id, contextText);
              if (!result.error) setContextId("");
              return result;
            })}>保存要求</Button>
          </div>
        )}
        {closure.owner_controlled && closure.can_route && !item.resolution && !item.owner_reply
          && (item.status === "draft" || item.sent_via === "owner_pending") && (
          replyingId === item.id ? <div className="annot-owner-reply-editor w-full rounded-md border border-border bg-muted/30 p-3">
            <Textarea className="min-h-17 resize-y bg-surface" rows={3} autoFocus value={ownerReply} placeholder="写下处理说明"
              onChange={(event) => setOwnerReply(event.target.value)} />
            <Button type="button" size="sm" variant="tinted" onClick={() => { setReplyingId(""); setOwnerReply(""); }}>取消</Button>
            <Button type="button" size="sm" disabled={!ownerReply.trim() || !!mutationBusy}
              onClick={() => void submitOwnerReply(item)}>{mutationBusy === item.id ? "保存中…" : "保存答复"}</Button>
          </div> : <Button type="button" size="sm" variant="tinted" disabled={!!mutationBusy}
            onClick={() => { setReplyingId(item.id); setOwnerReply(""); }}>自行答复</Button>
        )}
        {/* 已送出、但看的人此刻点不了:把"等谁、到哪步能点"写在卡上,
            不藏在状态词的悬停提示里(用户 2026-09-05:"检视意见在哪里点
            通过?没看到"——其实是等作者、等复检卡,卡上一个字没说)。 */}
        {item.status === "sent" && !actionable && !editing && closure.hint
          && (!closure.owner_controlled || taskStatus === "failed" || item.sent_via === "queued_decision" || closure.verdict_ready) && (
          <p className="annot-next"><b>下一步</b>{closure.hint}</p>
        )}
        {item.resolution && <p className="annot-next"><b>责任人处置</b>{closure.hint}</p>}
        {(closure.can_resolve || closure.can_mark_closed || (archival && closure.can_reopen)) && !editing && !liveQuestion && <OwnerResolution key={`${item.id}:${item.rework ?? 0}`}
          item={item} canResolve={!!closure.can_resolve} canMarkClosed={!!closure.can_mark_closed}
          canReopen={!!closure.can_reopen && !canReplyHere} busy={busy || !!mutationBusy}
          restartsDelivery={taskStatus === "completed" && deliveryMerged && !isPublishedStory(item)}
          onReopen={request => void mutateAnnotation(item.id, async () => {
            const result = await judgeAnnotation(taskId, item.id, "reopen", { revision: item.rework ?? 0, rework_request: request });
            if (!result.error) onShowThread?.(item.id);
            return result;
          })}
          onResolve={(outcome, reason) => void mutateAnnotation(item.id,
            () => judgeAnnotation(taskId, item.id, "resolve", { revision: item.rework ?? 0, outcome, reason }))} />}
          {!editing && (closure.can_delete || (closure.can_edit && !item.external_review)
            || (closure.owner_controlled && closure.can_route && !item.owner_reply && !item.resolution && !item.agent_assigned)) && (
            <details className="annot-more">
              <summary>更多操作</summary>
              <div className="annot-more-actions">
                {closure.owner_controlled && closure.can_route && !item.owner_reply && !item.resolution && !item.agent_assigned
                  && contextId !== item.id && <Button type="button" variant="tinted" size="sm"
                    onClick={() => { setContextId(item.id); setContextText(item.agent_context?.text ?? ""); }}>补充给 Agent 的要求</Button>}
                {closure.can_edit && !item.external_review && <Button type="button" size="sm" variant="tinted"
                  onClick={() => { setEditingId(item.id); setEditingNote(item.note); }}>编辑意见原文</Button>}
                {closure.can_delete && <Button type="button" size="sm" variant="destructive"
                  onClick={() => void mutateAnnotation(item.id, () => dropAnnotation(taskId, item.id))}>删除</Button>}
              </div>
            </details>
          )}
        </fieldset>
        <div className="annot-item-foot">
          {deliveryDetails && <small>{deliveryDetails}</small>}
          {/* 检视闭环的裁决:提过的意见不能停在"请你确认"没有下文。
              通过=收口;返工=退回待提交,下一次提交再送给 AI。 */}
          {!closure.owner_controlled && item.status === "sent" && isAuthor && !editing
            && authorCanJudge
            && closure.needs_clarification && (
            <span className="annot-verdict">
              <button type="button" className="ghost"
                      disabled={!!mutationBusy}
                      onClick={() => {
                        setEditingId(item.id);
                        setEditingNote(item.note);
                      }}>回答这个问题</button>
            </span>
          )}
          {!closure.owner_controlled && item.status === "sent"
            && (authorCanJudge || closure.can_override_verify) && !editing
            && !closure.needs_clarification && (
            <span className="annot-verdict">
              {isAuthor && <button type="button" className="ghost"
                      disabled={!!mutationBusy}
                      onClick={() => void mutateAnnotation(item.id,
                        () => judgeAnnotation(taskId, item.id, "reopen", { revision: item.rework ?? 0 }))}>
                {routeOf(item) === "owner_reply" ? "仍有疑问" : "仍需调整"}
              </button>}
              {isAuthor ? (
                <button type="button" className="approve"
                        disabled={!!mutationBusy}
                        onClick={() => void mutateAnnotation(item.id,
                          () => judgeAnnotation(taskId, item.id, "verify", { revision: item.rework ?? 0 }))}>
                  {routeOf(item) === "owner_reply" ? "确认已解答" : "确认已修复"}
                </button>
              ) : (
                <>
                  <button type="button" className="approve"
                          aria-pressed={verifyArmed}
                          title={verifyArmed
                            ? `再次点击后，将由 ${personName(viewerUsername)} 代 ${personName(item.author)} 确认`
                            : `先进入确认，再由 ${personName(viewerUsername)} 代 ${personName(item.author)} 确认`}
                          disabled={!!mutationBusy}
                          onClick={() => void requestAdminOverride(item, "verify")}>
                    {verifyArmed ? "再次点击确认代确认" : "管理员代确认"}
                  </button>
                  {verifyArmed && (
                    <button type="button" className="ghost"
                            disabled={!!mutationBusy}
                            onClick={() => setOverrideArm(undefined)}>
                      取消代办
                    </button>
                  )}
                </>
              )}
            </span>
          )}
        </div>

      </li>
    );
  };
  const legacyReply = <>
      {reply && reply.texts.length > 0 && (
        <details className="annot-reply">
          <summary>会话原话（{reply.texts.length} 段）</summary>
          {reply.texts.map((text, at) => (
            <blockquote key={at}>{text}</blockquote>
          ))}
          {reply.truncated && <p className="annot-reply-note">(太长截断,完整内容见“执行现场”)</p>}
        </details>
      )}
  </>;

  const renderReviewRow = (item: Annotation, index: number, showStatus: boolean) => {
    const closure = closureOf(item);
    const progress = annotationReviewProgress(item, closure, taskStatus);
    const range = resolvedAnnotationRange(item, checkOf(item.id));
    const location = annotationLocation(item, range, true);
    const sendable = canOperate && sendableDrafts.includes(item);
    const checked = sendable && isSelected(item);
    const active = index === activeIndex;
    const note = item.note || item.quote || item.anchor || "";
    const characters = Array.from(note);
    const preview = characters.length > 24 ? characters.slice(0, 24).join("") + "…" : note;
    return <li key={item.id} data-annotation-id={item.id}
      data-active={index === activeIndex || undefined} data-checked={checked || undefined} data-review-tone={progress.tone}>
      <div className="review-row-check">
        {sendable && <input type="checkbox" checked={checked} disabled={busy}
          aria-label={`选择交办：${item.note || item.file}`}
          onChange={event => selectForDispatch([item], event.target.checked)} />}
      </div>
      <button type="button" className="review-row"
        aria-current={active || undefined} aria-controls={detailId}
        aria-label={note || location}
        onClick={() => openAt(index)}
        onKeyDown={event => {
          const offset = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
          if (!offset) return;
          event.preventDefault();
          openAt(index + offset, true);
        }}>
        {active ? <span className="review-row-meta">
          <ReviewStatus progress={progress} source={location} />
        </span> : <span className="review-row-meta">
          <span title={annotationLocation(item, range)}>{location}</span>
          {item.external_review && <span className="review-source-tag">MR</span>}
        </span>}
        <span className="review-row-note">{preview}</span>
        {!active && showStatus && <span className="review-row-state">{closure.text}</span>}
      </button>
    </li>;
  };
  const visibleIndex = new Map(visibleItems.map((item, index) => [item.id, index]));

  if (board) return (
    <section className="annot-panel review-inbox" aria-label="意见列表和详情">
      {notices}
      {activeItem ? <div className="review-inbox-grid">
        <section className="review-queue" aria-label="意见列表">
          <div ref={node => { listRef.current = node; }} className="review-queue-scroll" data-grouped={groupTodos || undefined}>
            {reviewSections.map(section => {
              const titleId = reviewSections.length > 1 && section.title ? `${detailId}-${section.key}` : undefined;
              return <div key={section.key}>
                {titleId && <h3 id={titleId} className="review-queue-group-title" data-review-tone={section.key}>
                  {section.title}<span>{section.items.length}</span>
                </h3>}
                <ol className="review-queue-items" aria-labelledby={titleId}>
                  {section.items.map(item => renderReviewRow(item, visibleIndex.get(item.id)!, !titleId))}
                </ol>
              </div>;
            })}
          </div>
        </section>
        <section className="review-inspector" id={detailId} aria-label="当前意见">
          <div className="review-inspector-scroll" key={activeItem.id}>
            <ol className="annot-list">{renderItem(activeItem)}</ol>
            {!activeItem.response && !conversationItems.some(row => row.kind === "receipts"
              && row.items.some(entry => entry.id === activeItem.id)) && legacyReply}
          </div>
        </section>
      </div> : <p className="review-empty">{filter === "mine" ? "没有需要你处理的意见。" : "这一筛选下暂无意见。"}</p>}
      {batch}
    </section>
  );

  return (
    <details className="annot-panel" aria-label="批注" open={open}
             onToggle={(event) => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
      <summary className="annot-panel-head">
        <div>
          <span>工作台与 MR</span>
          <strong>检视批注</strong>
        </div>
        <div className="annot-panel-summary-side">
          <div className="annot-panel-counts">
            <span>{visibleItems.length} 条</span>
          </div>
          <i className="annot-panel-chevron" aria-hidden />
        </div>
      </summary>
      {notices}
      {batch}
      {filter !== "all" && !visibleItems.length && items.length > 0 && (
        <p className="annot-panel-note">这一档下没有批注；切回“全部”看完整清单。</p>
      )}
      <ol className="annot-list" ref={node => { listRef.current = node; }}>{visibleItems.map(renderItem)}</ol>
      {legacyReply}
    </details>
  );
}
