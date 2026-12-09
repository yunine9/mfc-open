import { annotationSubmissionView } from "../../src/annotationSubmissionView";
import type { TaskStatus, ConversationItem } from "../../web/src/api";
import React, { useState } from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { AnnotationPanel, type ReviewFilter } from "../../web/src/AnnotationPanel";
import { annotationClosures } from "../../src/feedbackPolicy";
import type { Annotation } from "../../src/annotations";

let rows: Annotation[] = [{ id: "one", author: "reviewer", created_at: new Date().toISOString(), artifact: "design.md",
  file: "design.md", line: 1, anchor: "订单同步", note: "请明确上游超时后的处理方式", kind: "doc", route: "owner_reply", assignee: "owner", status: "draft" }];
let refresh = () => {};
let viewer = "owner";
let status: TaskStatus = "running";
let reviewDecision = true;
let submissionCount = 0;
let lastReceipt = "";
let filter: ReviewFilter = "all";
let board = false;
let conversationItems: ConversationItem[] = [];
let boardFocus: { ids: string[]; request: number } | undefined;
let located = "";
let questionIds: string[] = [], openedQuestion = false;
let clarificationAnswer = "";
const view = () => annotationSubmissionView({ status, openMr: false, evidenceAwaiting: false,
  publishedStory: false, reviewDecision, requirementReview: false });
window.fetch = async (input, init) => {
  const url = String(input), item = rows.find(row => url.includes(`/annotations/${row.id}/`)) ?? rows[0], body = JSON.parse(String(init?.body || "{}"));
  if (url.endsWith("/annotations/send")) {
    submissionCount++;
    const queued = status === "paused" || (status === "waiting_for_human" && !reviewDecision);
    const picked = rows.filter(row => body.ids.includes(row.id));
    if (!picked.length) throw Error("没有明确交办意见 ID");
    picked.forEach(row => { row.route = "agent"; row.status = "sent"; row.agent_assigned = true;
      row.sent_via = queued ? "queued_decision" : "interrupt"; });
    lastReceipt = queued ? "意见已排队，等待答复或恢复任务。" : "已接收修改意见，无需重复提交。";
    return new Response(JSON.stringify({ sent: picked.map(row => row.id), receipt: lastReceipt }));
  }
  if (init?.method === "DELETE") rows = [];
  else if (url.endsWith("/reply")) { item.owner_reply = { author: "owner", text: body.text, replied_at: new Date().toISOString() }; item.status = "sent"; item.sent_via = "owner_pending"; }
  else if (url.endsWith("/resolve")) { item.status = "verified"; item.resolution = { ...body, by: "owner", at: new Date().toISOString() }; }
  else if (url.endsWith("/reopen")) {
    if (body.clarification) {
      if (body.clarification.responded_at !== item.response?.responded_at) throw Error("回复未绑定原追问");
      clarificationAnswer = body.clarification.answer;
    }
    item.status = "draft"; item.resolution = undefined; item.response = undefined; item.agent_assigned = false; item.owner_reply = undefined; item.sent_via = undefined; item.rework = (item.rework || 0) + 1;
  }
  return new Response(JSON.stringify({ sent: ["one"] }));
};
function App() {
  const [, update] = useState(0); refresh = () => update((n) => n + 1);
  const closures = annotationClosures(rows, { task_status: status, task_owner: "owner", owner_controlled: true,
    review_ready: false, review_annotation_ids: [], archival: false }, { username: viewer, can_override: false, can_route_others: viewer === "owner" });
  return <AnnotationPanel taskId="task" filter={filter} viewerUsername={viewer} items={rows} checks={[]} closures={closures}
    board={board} conversationItems={conversationItems} focus={boardFocus} onLocate={item => { located = item.id; }}
    canOperate={viewer === "owner"} taskStatus={status} submission={view()} onChanged={refresh}
    clarificationCard={{ ids: questionIds, open: () => { openedQuestion = true; } }} />;
}
createRoot(document.getElementById("app")!).render(<App />);
const pause = () => new Promise((resolve) => setTimeout(resolve, 30));
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((element) => element.textContent === label);
async function run() {
  await pause();
  if (!button("删除") || !button("编辑意见原文") || !button("自行答复")
      || button("交给 Agent") || button("确认闭环")) throw Error("待处理按钮不正确");
  const more = document.querySelector<HTMLDetailsElement>(".annot-more")!;
  if (more.open) throw Error("次要操作默认展开");
  more.querySelector("summary")!.click(); await pause();
  if (!more.open || !more.closest("details.annot-panel")?.hasAttribute("open")) throw Error("展开更多操作关闭了面板");
  more.querySelector("summary")!.click(); await pause();
  button("自行答复")!.click(); await pause();
  const input = document.querySelector("textarea")!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "超时保持原数据，允许稍后重试");
  input.dispatchEvent(new Event("input", { bubbles: true })); await pause();
  button("保存答复")!.click(); await pause();
  if (button("确认闭环") || !button("确认答复并闭环")) throw Error("自行答复后的结论不正确");
  button("确认答复并闭环")!.click(); await pause();
  if (rows[0].resolution?.outcome !== "answered") throw Error("自行答复被记成修复");
  if (button("重新处理") || button("退回返工")) throw Error("已闭环意见仍有返工入口");
  viewer = "reviewer"; refresh(); await pause();
  if (button("删除") || button("自行答复") || button("交给 Agent")) throw Error("非责任人出现操作入口");
  viewer = "owner"; refresh(); await pause();
  // 批量提交与逐条处置保持同一入口；处理中的意见不重复提交。
  rows = [{ ...rows[0], route: "agent", status: "sent", sent_via: "interrupt",
    agent_assigned: true, owner_reply: undefined, resolution: undefined }]; refresh(); await pause();
  if (button("删除") || button("确认闭环")) throw Error("Agent 处理中仍可删除或闭环");
  rows = [{ ...rows[0], id: "two", status: "draft", agent_assigned: false, sent_via: undefined }]; refresh(); await pause();
  document.querySelector<HTMLElement>(".annot-more > summary")!.click(); await pause();
  button("删除")!.click(); await pause();
  if (document.querySelector(".annot-item")) throw Error("删除后意见仍留在列表");
  rows = [{ id: "preview", author: "reviewer", created_at: new Date().toISOString(), artifact: "design.md", file: "design.md",
    line: 12, anchor: "订单同步", note: "请明确上游超时后的处理方式", kind: "doc", route: "owner_reply", assignee: "owner",
    status: "sent", sent_via: "owner_pending", owner_reply: { author: "owner", text: "超时保持原数据，允许稍后重试。", replied_at: new Date().toISOString() } }];
  refresh(); await pause();
  for (const [nextStatus, canDecide, expected] of [
    ["running", true, "加入当前工作"],
    ["waiting_for_human", true, "逐条答复"],
    ["waiting_for_human", false, "请先回答当前问题"],
    ["paused", false, "不会自动恢复任务"],
  ] as const) {
    status = nextStatus; reviewDecision = canDecide;
    rows = [{ ...rows[0], id: `batch-${submissionCount}`, status: "draft", route: "owner_reply",
      owner_reply: undefined, resolution: undefined, sent_via: undefined, agent_assigned: false }];
    refresh(); await pause();
    if (!document.body.textContent?.includes(expected)) throw Error(`提交前说明缺失：${expected}`);
    const before = submissionCount;
    if (!button("交办所选 0 条")?.disabled) throw Error("未经选择就能交办");
    document.querySelector<HTMLInputElement>('.annot-item input[type="checkbox"]')!.click(); await pause();
    const submit = button("交办所选 1 条");
    if (!submit || submit.disabled) throw Error(`无法提交：${status}`);
    submit.click(); await pause();
    if (submissionCount !== before + 1) throw Error("一次点击重复提交");
    if (!document.body.textContent?.includes(lastReceipt)) throw Error("未显示服务端提交结果");
    if (button("交办所选 0 条")) throw Error("已提交意见仍要求重复提交");
  }
  viewer = "reviewer";
  rows = [{ ...rows[0], status: "draft", sent_via: undefined, agent_assigned: false }];
  refresh(); await pause();
  if (button("交办所选 0 条")) throw Error("检视人被错误授权提交");
  if (!document.body.textContent?.includes("统一由任务责任人")) throw Error("权限说明不明确");
  viewer = "owner"; status = "running";
  const draft: Annotation = { ...rows[0], route: "agent", id: "draft", author: "林悦", rework: 0,
    note: "上游超时后，补上订单重试次数和最终失败状态。", status: "draft", response: undefined };
  const mr: Annotation = { ...draft, id: "mr", file: "OrderSync.java", line: 48, author: "陈涛",
    note: "重复收到同一笔订单时，是否会触发二次扣款？", status: "sent", sent_via: "review_repair",
    external_review: { discussion_id: "32", scope: "mr-51", content_key: "example", mr_url: "https://example.test/mr/51" },
    response: { revision: 0, outcome: "not_fixed", summary: "入口按订单号校验幂等键，重复请求直接返回首次扣款结果。", evidence: ["OrderSync.java:48"], responded_at: new Date().toISOString() } };
  const otherDraft = { ...draft, id: "later", note: "核对批量同步的失败比例。" };
  rows = [draft, otherDraft, mr]; refresh(); await pause();
  const selectRow = (id: string) => document.querySelector<HTMLInputElement>(`[data-annotation-id="${id}"] input`)!;
  selectRow("draft").click(); await pause();
  filter = "closed"; refresh(); await pause();
  if (document.querySelector('.annot-panel input[type="checkbox"]') || button("交办所选 1 条")) throw Error("已完成视图仍可发送隐藏草稿");
  filter = "all"; refresh(); await pause();
  if (selectRow("draft").checked) throw Error("跨筛选保留了隐含选择");
  selectRow("later").click(); await pause();
  button("交办所选 1 条")!.click(); await pause();
  if (draft.status !== "draft" || otherDraft.status !== "sent") throw Error("交办范围与所选 ID 不一致");
  if (button("确认闭环")) throw Error("未修改答复仍可确认修复");
  button("接受说明并闭环")!.click(); await pause();
  if (mr.resolution?.outcome !== "answered") throw Error("接受说明没有按实际结论保存");
  const asking: Annotation = { ...mr, id: "asking", resolution: undefined, status: "sent",
    response: { ...mr.response!, outcome: "needs_clarification", summary: "超时后允许重试几次？" } };
  rows = [asking]; refresh(); await pause();
  if (button("确认闭环") || button("接受说明并闭环") || !button("回复并交办")?.disabled) throw Error("追问需要有效回复");
  questionIds = ["asking"]; refresh(); await pause();
  button("回答 Agent 的问题")!.click();
  if (!openedQuestion || button("回复并交办")) throw Error("存在当前澄清卡时应该直接答复");
  questionIds = []; refresh(); await pause();
  if (button("其他处理") || button("保存结论并闭环")) throw Error("当前意见不应显示其他处理入口");
  const answerInput = document.querySelector<HTMLTextAreaElement>('.annot-response [aria-label="回复 Agent"]')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(answerInput, "允许重试两次");
  answerInput.dispatchEvent(new Event("input", { bubbles: true })); await pause();
  const beforeReply = submissionCount;
  button("回复并交办")!.click(); await pause();
  if (clarificationAnswer !== "允许重试两次" || submissionCount !== beforeReply + 1 || asking.status !== "sent" || asking.response)
    throw Error("答复没有保存并交办指定的意见");
  const closed: Annotation = { ...mr, id: "closed", status: "verified" };
  rows = [closed, draft, { ...mr, status: "sent", resolution: undefined },
    { ...otherDraft, file: "OrderSyncTest.java", line: 82, status: "sent", sent_via: "interrupt" }];
  refresh(); await pause();
  // 工作台的当前详情和交办勾选互不影响。
  board = true; boardFocus = { ids: ["mr"], request: 1 }; refresh(); await pause();
  const active = () => document.querySelector(".review-row[aria-current=true]")
    ?.closest<HTMLElement>("[data-annotation-id]")?.dataset.annotationId;
  const boardOrder = () => [...document.querySelectorAll<HTMLElement>(".review-queue-items > li")]
    .map(element => element.dataset.annotationId);
  const assertStep = (label: string, tone: string) => {
    const lifecycle = document.querySelector<HTMLElement>('.review-queue-items > li[data-active] .review-status');
    if (lifecycle?.dataset.reviewTone !== tone || !lifecycle.querySelector(".review-lifecycle-status")?.textContent || lifecycle.querySelector("ol"))
      throw Error(`当前意见应在「${label}」`);
  };
  if (boardOrder().at(-1) !== "closed") throw Error("已闭环意见排在未闭环意见之前");
  filter = "closed"; refresh(); await pause();
  if (boardOrder().join() !== "closed") throw Error("已闭环筛选显示未闭环意见");
  assertStep("闭环", "closed");
  const queue = document.querySelector(".review-queue")!;
  const detail = queue.nextElementSibling;
  if (detail?.getAttribute("aria-label") !== "当前意见" || detail.textContent?.split(closed.note).length !== 2
      || queue.querySelector("[data-detail-id]"))
    throw Error("当前意见正文应在独立详情区完整显示一次");

  filter = "all"; boardFocus = { ids: ["mr"], request: 2 }; refresh(); await pause();
  if (active() !== "mr" || document.querySelectorAll("[data-detail-id]").length !== 1) throw Error("定位未展开唯一详情");
  assertStep("核对", "verify");
  selectRow("draft").click(); await pause();
  if (active() !== "mr" || button("交办所选 1 条")?.disabled !== false) throw Error("勾选改变正在看的意见");
  document.querySelector<HTMLButtonElement>('.review-row[aria-current="true"]')!
    .dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  await pause();
  if (active() === "mr" || !selectRow("draft").checked) throw Error("键盘核对破坏了交办范围");
  document.querySelector<HTMLButtonElement>('.review-inspector .review-material-link')!.click();
  if (active() !== located) throw Error("当前位置按钮没有定位活动意见");
  button("交办所选 1 条")!.click(); await pause();
  if (draft.status !== "sent") throw Error("看板未按勾选交办");

  const clarify: Annotation = { ...mr, id: "clarify", status: "sent", resolution: undefined,
    response: { ...mr.response!, outcome: "needs_clarification" } };
  const awaitingDecision: Annotation = { ...draft, id: "queued", sent_via: "queued_decision" };
  rows = [closed, { ...draft, status: "draft", sent_via: undefined, agent_assigned: false }, awaitingDecision,
    { ...mr, status: "sent", resolution: undefined }, clarify];
  filter = "mine"; refresh(); await pause();
  const groups = [...document.querySelectorAll<HTMLElement>(".review-queue-group-title")];
  const expected = ["回应 Agent 的追问1", "核对处理结果1", "交办或自行答复1"];
  if (groups.map(group => group.textContent).join() !== expected.join()) throw Error("待我处理分组或数量错误");
  if (boardOrder().join() !== "clarify,mr,draft,queued") throw Error("待我处理未按下一步动作归组");
  if (!document.querySelector('[data-annotation-id="queued"] .review-row-state')?.textContent?.includes("已排队"))
    throw Error("已排队的意见缺少等待原因");
  if (document.querySelectorAll(".review-queue-items input[type=checkbox]").length !== 1
      || !selectRow("draft")) throw Error("已排队或待核对的意见出现在交办范围内");
  const clarifyRow = document.querySelector<HTMLButtonElement>('.review-queue-items [data-annotation-id="clarify"] button')!;
  const openRow = async (id: string) => {
    document.querySelector<HTMLButtonElement>(`.review-queue-items [data-annotation-id="${id}"] .review-row`)!.click();
    await pause();
  };
  await openRow("draft"); assertStep("记录", "dispatch");
  await openRow("queued"); assertStep("处理", "queued");
  clarifyRow.click(); await pause();
  assertStep("处理", "clarify");
  clarifyRow.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  await pause();
  if (active() !== "mr" || document.activeElement?.closest<HTMLElement>('li')?.dataset.annotationId !== "mr") {
    throw Error("不能用方向键跨组切换并聚焦当前意见");
  }
  selectRow("draft").click(); await pause();
  if (active() !== "mr" || button("交办所选 1 条")?.disabled !== false) throw Error("分组后的勾选改变了当前意见");
  const reviewed = rows.find(row => row.id === "mr")!;
  const receipt = { ...reviewed.response!, revision: 2, summary: "全角输入也能通过", responded_at: "2026-11-20T03:04:00Z" };
  Object.assign(reviewed, { rework: 2, returned: 2, response: receipt });
  conversationItems = [
    { kind: "reopened", id: "r1", ts: "2026-11-20T03:01:00Z", annotation: reviewed, by: "owner", returned: 1, request: "先去空格" },
    { kind: "receipts", id: "reply1", ts: "2026-11-20T03:02:00Z", items: [
      { ...reviewed, revision: 1, returned: 1, current: true, outcome: "fixed", summary: "已去掉空格" },
      { ...draft, revision: 0, current: true, outcome: "fixed", summary: "另一条意见的答复" }] },
    { kind: "reopened", id: "r2", ts: "2026-11-20T03:03:00Z", annotation: reviewed, by: "owner", returned: 2, request: "再支持全角" },
    { kind: "receipts", id: "reply2", ts: receipt.responded_at, items: [{ ...reviewed, ...receipt, current: true }] },
  ];
  refresh(); await pause();
  const actual = document.querySelector('.review-inspector [aria-label="意见与逐轮答复"]')!.textContent!;
  if (!/第 1 次返工.*先去空格.*第 1 次返工答复.*已去掉空格.*第 2 次返工.*再支持全角.*第 2 次返工答复.*全角输入也能通过/s.test(actual)
    || actual.includes("另一条意见的答复") || actual.split(receipt.summary).length !== 2) throw Error("当前意见没有按轮次完整、唯一地显示本条返工");
  return "passed";
}
run().then((result) => document.getElementById("result")!.textContent = result)
  .catch((error) => document.getElementById("result")!.textContent = String(error));
