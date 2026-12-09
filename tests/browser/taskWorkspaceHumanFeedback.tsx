import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { ConfirmDialogHost } from "../../web/src/ConfirmDialog";
import { TaskWorkspace } from "../../web/src/TaskWorkspace";
import type { Annotation, ConversationItem, FeedbackRecord, TaskSummary } from "../../web/src/api";

const scenario = new URL(location.href).searchParams.get("scenario") ?? "pipeline";
const source = scenario === "build_fix" ? "build_fix" : "pipeline";
const assistantDiagram = scenario === "assistant_diagram";
const hasClarification = scenario === "clarification";
const deliveryOnly = scenario === "delivery_only";
const sourceReview = scenario === "source_review";
const directAdjustment = scenario === "stage_adjust_direct";
const overallOnly = scenario === "stage_adjust_with_notes";
const singleFromBoard = scenario === "stage_adjust_single";
const adjustmentFlow = singleFromBoard || scenario === "stage_adjust" || directAdjustment || overallOnly;
const reviewDocuments = scenario === "review_documents";
const reviewScroll = scenario === "review_scroll";
const followDecision = scenario === "follow_decision";
const verifiedReviews = scenario === "verified_reviews";
const stageReview = verifiedReviews || followDecision || reviewDocuments || reviewScroll || scenario === "stage_review" || sourceReview || adjustmentFlow;
const deliveryReview = scenario === "delivery_review_report";
const reportArtifact = "task-materials/交付报告.md";
const pushChoice = scenario === "push_choice";
const liveResult = scenario === "live_result";
const hasImportedMr = scenario === "imported" || liveResult;
const owner = scenario !== "readonly" && !hasClarification;
const hasPipelineHistory = scenario === "imported";
const pause = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const check = (ok: unknown, message: string) => { if (!ok) throw new Error(message); };
const errors: string[] = [];
const mutations: string[] = [];
let decision: { waiting_id?: string; comment?: string; selected_options?: Record<string, string>; free_responses?: Record<string, string> } | undefined;
window.addEventListener("error", event => errors.push(event.message));
window.addEventListener("unhandledrejection", event => errors.push(String(event.reason)));

const summary = "DT 覆盖率 0%，流水线验证未通过";
const rootCause = "DT增量覆盖率0.00%，UT未部署到流水线采集位置且需核对产品链接库。";
const plan = "方案A：调整UT部署位置及CMakeLists链接库配置，推送后使用绑定SHA的流水线验证。";
const evidence = "容器缺少DEVELOPENV_ROOT，无法本地编译，需要责任人确认该处理方案。";
const followUp = "核对过程：流水线报告显示用例收集数量为零，覆盖率阶段仍生成了一个空报告。构建配置中的源文件目录与当前仓库实际目录不一致，测试命令使用的工作目录也没有对应的 DT 用例，因此这次结果无法说明产品代码是否被测试。需要把报告中的源码路径、构建阶段工作目录、用例入口和产物上传目录一起核对，不能只调整报告展示方式。\n\n"
  + "具体处理：责任人提供可运行的 DT 用例入口及其依赖环境，确认本次需求涉及哪些产品模块，再明确这些模块在覆盖率工具中的统计范围。Agent 根据这些信息修改构建配置，检查编译产物是否开启插桩，运行用例后保留用例数量、执行结果、覆盖率原始文件和最终报告。若环境缺少数据或依赖，先说明缺少的内容，由责任人决定如何补齐，再恢复验证；当前任务的代码和已有 MR 均继续保留。\n\n"
  + "复核方式：重新运行后对比报告中的源码文件列表与本次修改范围，确认有效用例确实执行并产生覆盖率数据。对于没有被执行的分支，需要补充对应的输入和预期结果，不能使用修改阈值或排除产品目录来消除红灯。流水线仍使用原有验收门槛，CodeHub 中的检视意见由检视人另行确认。两种反馈应各自保留处理记录，处理了流水线问题不等于完成代码检视，代码检视回复也不能代替覆盖率验证。";
const endMarker = "恢复后验收：覆盖率报告包含本次产品代码与有效 DT 用例，流水线按原阈值重新核验。";
const resolution = [rootCause, plan, evidence, followUp, endMarker].join("\n\n");
const machineItem: FeedbackRecord = {
  id: "pipeline-dt-coverage", batch_id: "batch-dt", source,
  source_id: "pipeline-464", source_revision: 1, observed_sha: "1234567890abcdef",
  summary, resolution, verification: "pipeline", status: "needs_human",
  updated_at: "2026-10-10T10:00:00Z",
};
const closedMachineItem: FeedbackRecord = {
  ...machineItem, id: "closed-pipeline", source_id: "pipeline-463",
  summary: "上一轮编译问题已闭环", status: "closed", resolution: undefined,
};
const mrItem: FeedbackRecord = {
  id: "mr-discussion-one", batch_id: "batch-mr", source: "mr_discussion",
  source_id: "discussion-1", source_revision: 1, observed_sha: "1234567890abcdef",
  summary: "CodeHub 检视：请补充失败重试的边界说明", verification: "mr_discussion",
  status: "open", author: "reviewer", file: "src/retry.ts", line: 32,
  updated_at: "2026-10-10T09:58:00Z",
};
if (scenario === "pipeline") mrItem.summary = followUp.repeat(9);
const importedMr: Annotation = {
  id: "imported-mr-discussion", author: "reviewer", created_at: mrItem.updated_at,
  artifact: "__workspace_diff__", file: mrItem.file!, line: mrItem.line!, anchor: "retry", kind: "code",
  note: mrItem.summary, status: "sent", sent_via: "review_repair",
  external_review: { scope: "mr-464", discussion_id: mrItem.source_id,
    content_key: "review-one", mr_url: "https://codehub.example.test/merge_requests/464" },
};
const externalEvent: ConversationItem = {
  kind: "external", id: "pipeline-feedback-receipt", ts: machineItem.updated_at, source,
  items: [{ id: machineItem.id, summary, status: "needs_human", resolution }],
};
const task: TaskSummary = {
  id: "task-464", title: "DT 覆盖率验证", ticket: "REQ464",
  requirement: "修正覆盖率统计并保证流水线通过", status: "verifying",
  status_label: "交付验证中", luban_account: "owner", repair_stopped: true,
  created_at: "2026-10-10T08:00:00Z", updated_at: "2026-10-10T10:00:00Z",
  focus: { kind: "human_action", headline: "流水线需要人工处理",
    next_action: "补充 DT 用例目录和统计范围", owner: "responsible",
    needs_attention: true, priority: 1 },
  progress: { phases: [], current_index: -1, current_phase: "交付验证",
    step: "等待流水线验证结果" },
  feedback: hasPipelineHistory ? [closedMachineItem, machineItem, mrItem] : deliveryOnly ? [machineItem] : [machineItem, mrItem],
  delivery: { mr_url: "https://codehub.example.test/merge_requests/464", mr_state: "打开",
    component_knowledge: { mode: "observe", trigger: "mr", status: "completed", checked_at: "2026-10-10T09:00:00Z",
      rules_digest: "a".repeat(64), checked_files: 2, rules: 1, findings: [], warnings: [] },
    pipeline: "失败", waiting_on: "反馈中仍有需要人工判断的条目", stalled: "反馈中仍有需要人工判断的条目",
    loop: { round: 1, state: "halted", kind: "ci",
      failure: "DT coverage 0% is below the required threshold" } },
};
const asking: Annotation = { ...importedMr, response: {
  revision: 0, outcome: "needs_clarification", summary: "失败后最多重试几次？", evidence: [], responded_at: machineItem.updated_at,
} };
const fixed: NonNullable<Annotation["response"]> = { ...asking.response!, outcome: "fixed",
  summary: "已补充重试边界并加入测试" };
const resultEvent: ConversationItem = { kind: "receipts", id: "live-review-result", ts: fixed.responded_at,
  items: [{ ...importedMr, ...fixed, current: true }] };
let hasResult = false;
let rejectNextBatch = false;
let adjustmentSubmitted = false;
if (liveResult) task.status = "running";
if (hasClarification) {
  task.status = "waiting_for_human";
  task.feedback = [];
  task.waiting = { waiting_id: "review-question", step: "inspect", state_version: 1,
    question: { purpose: "clarification", annotation_ids: [asking.id], questions: [{ question: "失败后最多重试几次？" }] } };
}

const stageNotes: Annotation[] = (adjustmentFlow ? [] : ["review-a", "review-b"]).map((id, index) => ({
  ...importedMr, id, external_review: undefined, sent_via: "decision" as const, response: fixed,
  note: index ? "补充接口超时后的处理说明" : "核对重复请求的重试边界",
}));
if (reviewScroll) {
  stageNotes[0].note = `${followUp}\n\n`.repeat(6) + endMarker;
  for (let index = 3; index <= 32; index++) {
    stageNotes.push({ ...stageNotes[1], id: `scroll-note-${index}`, note: `需要核对的检视意见 ${index}` });
  }
}
const verifiedEvents: ConversationItem[] = [];
if (verifiedReviews) {
  stageNotes.length = 0;
  for (const [index, note] of ["重复请求应返回相同结果", "超时后最多重试两次", "记录最后一次失败原因", "补充重试耗尽的测试"].entries()) {
    const annotation: Annotation = { ...importedMr, external_review: undefined, id: `review-${index}`, note,
      line: 10 + index, status: "verified", response: fixed,
      resolution: { outcome: "fixed", revision: 0, reason: "已核对", by: "owner", at: task.updated_at } };
    stageNotes.push(annotation);
    verifiedEvents.push({ kind: "verified", id: `verified-${index}`, ts: task.updated_at, annotation, resolution: annotation.resolution });
  }
}
if (followDecision) stageNotes.length = 0;
function progressTurn(id: string, text: string, open = false): ConversationItem {
  const ts = task.updated_at;
  return { kind: "turn", id, ts, end_ts: ts, open,
    texts: [{ ts, role: "narration", text, truncated: false }],
    steps: { calls: 1, errors: 0, reads: 0, edits: 1, bash: 0, agents: 0, sample: [] } };
}
const progressHistory = Array.from({ length: 30 }, (_, i) => progressTurn("history-" + i, "之前的工作记录 " + i));
let rejectDecision = followDecision;
const confirmSpec = "Spec 无需再调整，确认生成 Story";
const adjustSpec = "Spec 仍需调整（按当前检视意见修改）";
if (stageReview) {
  task.title = "订单重试规则";
  task.requirement = adjustmentFlow ? "重复请求应返回相同结果。\n超时请求可以重试。" : "明确重复请求和超时场景的处理方式";
  task.progress = { phases: ["定规格", "写设计"], current_index: 0, current_phase: "定规格", step: "确认需求规格" };
  task.status = "waiting_for_human";
  task.status_label = "等待人工确认";
  task.focus = undefined;
  task.repair_stopped = false;
  task.feedback = [];
  task.delivery = undefined;
  task.waiting = { waiting_id: "spec-review", step: "open", state_version: 1,
    question: { questions: [{ question: "确认这版需求规格？", options: [confirmSpec, adjustSpec] }] },
    choice_effects: [{ key: "confirm", answers: [confirmSpec], closes_feedback: true, handles_feedback: false, allows_source_edit: false },
      { key: "review_adjust", answers: [adjustSpec], closes_feedback: false, handles_feedback: true, allows_source_edit: true }] };
  if (followDecision) task.waiting = { ...task.waiting, step: "story", waiting_id: "story-confirm",
    question: { questions: [{ question: "是否确认进入编码？", options: ["确认进入编码"] }] } };
  if (sourceReview) task.waiting = { waiting_id: "source-review", step: "cloud_requirement_analysis_confirm",
    state_version: 1, question: { questions: [{ question: "需求原文是否已经确认？", options: ["需求已确认，进入需求分析"] }] } };
}

if (deliveryReview) {
  task.status = "waiting_for_human";
  task.feedback = [];
  task.delivery = undefined;
  task.waiting = { waiting_id: "review-current", step: "最终代码增量检视", state_version: 1,
    question: { questions: [{ question: "核对本次交付？", options: ["代码检视通过", "需要调整，按检视意见继续处理"] }] } };
  task.delivery_report = { status: "completed", review_waiting_id: "review-old", available: true, message: "", head: "previous" };
}
const reviewFiles = ["OTHER/spec.md", "safe-464/legacy/spec.md", "safe-464/spec.md", "safe-464/story.md", "safe-464/implementation.md"];
if (pushChoice) {
  task.status = "waiting_for_human";
  task.feedback = [];
  task.delivery = undefined;
  task.waiting = { waiting_id: "push-choice", step: "host_push_confirm", state_version: 1,
    question: { questions: [{ question: "推送这个版本？", options: ["确认推送", "先调整"] }] } };
}

const failedRecovery = scenario === "failed_recovery";
if (failedRecovery) {
  task.status = "failed";
  task.status_label = "执行失败";
  task.detail = "交付前发现未提交的文件，请确认本次提交范围。";
  task.feedback = [];
  task.delivery = undefined;
  task.focus = undefined;
}

window.fetch = async (input, init) => {
  const path = String(input);
  if (init?.method && !["GET", "HEAD"].includes(init.method)) mutations.push(path);
  let value: unknown;
  if (stageReview && path.endsWith("/annotations") && init?.method === "POST") {
    const payload = JSON.parse(String(init.body));
    if (rejectNextBatch && payload.overall_review) {
      rejectNextBatch = false;
      return new Response(JSON.stringify({ error: "本次未提交，请重试" }), { status: 503 });
    }
    const note = { ...importedMr, response: undefined, external_review: undefined, sent_via: undefined, ...payload, author: "owner", id: "note-" + stageNotes.length, status: "draft" };
    if (payload.overall_review) {
      check(payload.overall_review.waiting_id === task.waiting?.waiting_id, "保存整体意见丢失了阶段信息");
      Object.assign(note, { route: "owner_reply", artifact: sourceReview ? "__task_requirement__" : "__stage_review__:spec-review",
        file: sourceReview ? "需求原文" : "阶段整体意见", anchor: sourceReview ? "需求原文整体意见" : "确认这版需求规格？", line: 0 });
    }
    stageNotes.push(note);
    value = note;
  } else if (adjustmentFlow && path.endsWith("/annotations/send")) {
    if (rejectNextBatch) {
      rejectNextBatch = false;
      return new Response(JSON.stringify({ error: "本次未提交，请重试" }), { status: 503 });
    }
    const payload = JSON.parse(String(init?.body));
    check(Object.keys(payload).length === 1 && Array.isArray(payload.ids), "交办批注只需要所选意见编号");
    const expected = singleFromBoard ? [stageNotes[1]] : stageNotes;
    check(payload.ids.length === expected.length && expected.every(note => payload.ids.includes(note.id)), "发送内容与勾选的批注不一致");
    for (const note of expected) { note.status = "sent"; note.sent_via = "decision"; }
    adjustmentSubmitted = true;
    value = { sent: payload.ids };
  } else if ((singleFromBoard || sourceReview) && path.endsWith("/reply")) {
    const note = stageNotes.find(note => path.includes("/" + note.id + "/"))!;
    note.status = "sent"; note.sent_via = "owner_pending";
    note.owner_reply = { author: "owner", text: JSON.parse(String(init?.body)).text, replied_at: fixed.responded_at };
    value = note;
  } else if (stageReview && path.endsWith("/resolve")) {
    const note = stageNotes.find(note => path.includes("/" + note.id + "/"))!;
    note.status = "verified";
    value = {};
  } else if ((hasClarification || stageReview || pushChoice) && path.endsWith("/decision")) {
    if (rejectDecision) {
      rejectDecision = false;
      return new Response(JSON.stringify({ error: "这次决定没有提交" }), { status: 409 });
    }
    decision = JSON.parse(String(init?.body));
    value = {};
  }
  else if (deliveryReview && path.endsWith("/artifacts/" + encodeURIComponent(reportArtifact)))
    value = { content: "# 交付报告\n\n本次检视对应的实现和验证", kind: "doc" };
  else if (deliveryReview && /\/artifacts(?:\?|$)/.test(path))
    value = [{ name: reportArtifact, kind: "doc", label: "交付报告.md", bytes: 64 }];
  else if (reviewDocuments && /\/artifacts(?:\?|$)/.test(path))
    value = reviewFiles.map(name => ({ name, kind: "doc", label: name.split("/").at(-1), bytes: 64,
      work_package_ticket: name.startsWith("safe-464/") ? task.ticket : undefined }));
  else if (reviewDocuments && path.includes("/artifacts/"))
    value = { content: "本轮文档 " + decodeURIComponent(path.split("/artifacts/")[1]), kind: "doc" };
  else if (/\/artifacts(?:\?|$)/.test(path)) value = [];
  else if (failedRecovery && path.endsWith("/retry") && init?.method === "POST") value = {};
  else if (path.endsWith("/timeline")) value = [];
  else if (assistantDiagram && path.endsWith("/conversation")) {
    const rows = Array.from({ length: 60 }, (_, i) => `  ├── 模块 ${i + 1} ──────────> 处理结果`);
    const text = ["修复后的模块分层架构图", "```text", ...rows, "```", "请确认模块边界。", "```ts", "return result;", "```"].join("\n");
    value = { items: [{ kind: "assistant", id: "architecture", ts: task.updated_at, role: "assistant", text }], problems: [] };
  }
  else if (path.endsWith("/conversation")) value = {
    items: followDecision || failedRecovery ? progressHistory : stageReview ? verifiedEvents : hasResult ? [externalEvent, resultEvent] : [externalEvent], problems: [], events_seen: hasResult ? 2 : 1,
  };
  else if (path.endsWith("/annotations")) value = stageReview ? {
    submission: { ordinary: { enabled: true, hint: "交办后 Agent 会按意见修改并逐条答复。" } },
    items: stageNotes, checks: [], closures: stageNotes.map(note => ({ id: note.id, bucket: note.status === "verified" ? "closed" : adjustmentFlow && note.status === "sent" && !note.owner_reply ? "agent" : "mine",
      text: note.status === "verified" ? "已闭环" : "待核对答复", owner_controlled: true, verdict_ready: true, can_route: note.status === "draft", can_resolve: note.status === "sent" && (!adjustmentFlow || !!note.owner_reply) })),
  } : hasClarification ? {
    items: [decision ? { ...asking, response: undefined } : asking], checks: [],
    closures: [{ id: asking.id, tone: decision ? "waiting" : "review", text: decision ? "等待 Agent 答复" : "需要补充信息", bucket: "agent",
      delivery_text: "", owner_controlled: true, verdict_ready: !decision, actionable: false, can_verify: false,
      can_override_verify: false, can_override_drop: false, can_route: false, needs_clarification: !decision, receipt_missing: false }],
  } : {
    items: hasImportedMr ? [hasResult ? { ...importedMr, response: fixed } : importedMr] : [], checks: [],
    closures: hasImportedMr ? [{ id: importedMr.id, tone: hasResult ? "review" : "waiting",
      text: hasResult ? "待核对答复" : "处理中", bucket: hasResult ? "mine" : "agent", delivery_text: "",
      verdict_ready: hasResult, actionable: hasResult, can_resolve: hasResult, owner_controlled: liveResult,
      can_verify: hasResult, can_override_verify: false, can_override_drop: false, can_route: false,
      needs_clarification: false, receipt_missing: false }] : [],
  };
  else if (path.endsWith("/reviews") || path === "/auth/committers") value = [];
  else if (path === "/auth/people") value = [
    { username: "owner", display_name: "任务责任人" },
    { username: "observer", display_name: "只读同事" },
    { username: "reviewer", display_name: "CodeHub 检视人" },
  ];
  else if (path.endsWith("/developer-assistant")) value = {
    state: "idle", messages: [], tools: [],
    availability: { available: false, code: "core_unavailable", mode: "unavailable",
      reason: "当前使用补充处理要求恢复主任务" },
  };
  else return new Response("{}", { status: 404 });
  return new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
};

const root = createRoot(document.getElementById("app")!);
const visible = (element: Element) => Boolean(element.getClientRects().length);
const button = (label: string, within: ParentNode = document) =>
  [...within.querySelectorAll<HTMLButtonElement>("button")]
    .find(element => visible(element) && element.textContent?.trim() === label);
async function until(test: () => unknown, message: string) {
  for (let i = 0; i < 70 && !test(); i++) await pause();
  check(test(), message);
}
async function click(label: string, within: ParentNode = document) {
  const target = button(label, within);
  check(target && !target.disabled, `missing enabled ${label}`);
  target!.click(); await pause();
}

async function run() {
  const render = () => root.render(<><TaskWorkspace task={{ ...task }} viewerUsername={hasClarification ? asking.author : owner ? "owner" : "observer"}
    canOperate={owner} canOverride={false} canCollaborate={owner}
    canRequestReview={false} onChanged={() => {
      if ((singleFromBoard || overallOnly) && adjustmentSubmitted) {
        task.status = "queued"; task.status_label = "排队中"; task.waiting = undefined;
        render();
      }
    }} onClose={() => {}} />{failedRecovery && <ConfirmDialogHost />}</>);
  render();
  if (reviewScroll) {
    await until(() => button("处理检视意见"), "缺少检视意见入口");
    await click("处理检视意见");
    const board = document.querySelector("#ws-review-canvas")!;
    await until(() => board.querySelector(".review-inspector-scroll"), "缺少检视意见详情");
    const queue = board.querySelector<HTMLElement>(".review-queue-scroll")!;
    queue.querySelector<HTMLButtonElement>('[data-annotation-id="review-a"] .review-row')!.click();
    await until(() => board.querySelector('[data-detail-id="review-a"] .review-report-body'), "未显示长意见");
    const inspector = board.querySelector<HTMLElement>(".review-inspector-scroll")!;
    inspector.querySelector("details")!.open = true;
    const report = inspector.querySelector<HTMLElement>(".review-report-body")!;
    const lastRow = queue.querySelector('[data-annotation-id="scroll-note-32"]')!;
    const footer = inspector.querySelector(".review-resolution-toolbar")!;
    const checkScroll = () => {
      for (const [pane, label] of [[queue, "意见列表"], [inspector, "意见详情"]] as const) {
        const bounds = pane.getBoundingClientRect();
        check(pane.clientHeight > 0 && pane.scrollHeight > pane.clientHeight
          && bounds.bottom <= board.getBoundingClientRect().bottom + 1,
        `${label}超出面板或无法滚动（${pane.clientHeight}/${pane.scrollHeight}）`);
        pane.scrollTop = 0;
      }
      check(report.clientHeight === report.scrollHeight, "展开的意见正文应随详情滚动");
      queue.scrollTop = queue.scrollHeight;
      check(queue.scrollTop > 0 && inspector.scrollTop === 0
        && lastRow.getBoundingClientRect().bottom <= queue.getBoundingClientRect().bottom + 1,
      "意见列表应独立滚到最后一条");
      inspector.scrollTop = inspector.scrollHeight;
      check(inspector.scrollTop > 0 && queue.scrollTop > 0 && footer
        && footer.getBoundingClientRect().bottom <= inspector.getBoundingClientRect().bottom + 1,
      "意见详情应独立滚到处理按钮");
    };
    checkScroll();
    board.querySelector<HTMLButtonElement>('[aria-label="专注检视"]')!.click();
    await until(() => document.querySelector(".workspace-studio.materials-fullscreen"), "未进入专注检视");
    check(queue.getBoundingClientRect().right <= inspector.getBoundingClientRect().left, "专注检视未并排显示两栏");
    checkScroll();
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (assistantDiagram) {
    await until(() => document.querySelector("#conv-architecture .md-block-code"), "缺少助手的文字图");
    const [diagram, shortCode] = document.querySelectorAll<HTMLElement>("#conv-architecture .md-block-code");
    check(diagram.textContent?.split("\n").length === 60 && diagram.textContent.includes("模块 60"), "文字图末行丢失");
    check(diagram.clientHeight > 840 && diagram.scrollHeight === diagram.clientHeight, "文字图被限制在内部滚动框");
    check(getComputedStyle(diagram).whiteSpace === "pre", "文字图应保留换行和缩进");
    check(shortCode.textContent === "return result;" && shortCode.clientHeight < 80, "短代码块高度异常");
    const stream = diagram.closest<HTMLElement>(".ws-stream")!;
    diagram.scrollIntoView({ block: "end" });
    check(diagram.getBoundingClientRect().bottom <= stream.getBoundingClientRect().bottom + 1 && stream.scrollTop > 0,
      "滚动会话应能直接读到图底");
    document.getElementById("conv-architecture")!.scrollIntoView({ block: "start" });
    return { passed: true, scenario, width: innerWidth };
  }
  if (verifiedReviews) {
    for (const note of stageNotes) {
      const row = () => document.querySelector(`.ws-stream [data-annotation-ids="${note.id}"]`);
      await until(row, "缺少确认记录：" + note.note);
      const chip = row()!.querySelector("button");
      check(chip?.textContent?.includes(note.note), "确认记录缺少对应意见：" + note.note);
      chip!.click();
      await until(() => document.querySelector(`#ws-review-canvas [data-detail-id="${note.id}"]`), "未定位到：" + note.note);
      document.querySelector<HTMLButtonElement>('button[aria-label="收起检视意见"]')!.click();
    }
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (followDecision) {
    await until(() => button("确认进入编码") && document.getElementById("conv-history-29"), "等待确认及历史记录");
    const stream = document.querySelector<HTMLElement>(".ws-stream")!;
    const bottom = () => stream.scrollHeight - stream.scrollTop - stream.clientHeight < 4;
    const readHistory = async () => {
      stream.scrollTop = 80;
      stream.dispatchEvent(new Event("scroll"));
      await pause();
      check(!bottom(), "测试需要足够长的历史");
    };
    await readHistory();
    await click("确认进入编码");
    check(document.body.textContent?.includes("这次决定没有提交") && !bottom(), "提交失败应保留错误和阅读位置");
    await click("确认进入编码");
    await until(() => bottom() && document.querySelector(".ws-anchor")?.textContent?.includes("决定已提交"), "提交成功后右栏仍停在历史记录");
    task.status = "running"; task.status_label = "执行中"; task.waiting = undefined;
    task.progress = { ...task.progress!, current_phase: "写代码", step_id: "build", step: "自由实现与定稿" };
    progressHistory.push(progressTurn("current-work", "开始编写拣货代码", true));
    render();
    await until(() => document.getElementById("conv-current-work") && bottom() && document.querySelector(".ws-anchor")?.textContent?.includes("正在写代码"), "新阶段到达后未跟随进展");
    await readHistory();
    progressHistory.push(progressTurn("following-work", "正在运行测试", true));
    await pause(4200);
    await until(() => document.getElementById("conv-following-work"), "等待下一次轮询");
    check(!bottom(), "翻看历史时被后台刷新拉回底部");
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (reviewDocuments) {
    const open = async (label: string, file: string) => {
      await until(() => button(label), "缺少" + label);
      await click(label);
      await until(() => document.querySelector(".ws-material-content")?.textContent?.includes("本轮文档 safe-464/" + file), "跳转文档错误：" + file);
    };
    await until(() => button("处理检视意见"), "有意见时仍应能读材料");
    await open("查看 Spec", "spec.md");
    check(!button("确认生成 Story"), "打开规格时提前显示了确认");
    stageNotes.length = 0;
    task.progress = { ...task.progress!, step_id: "story", step: "Story 与实施附录生成及一次设计检视" };
    task.waiting = { ...task.waiting!, waiting_id: "story-review", step: task.progress.step, state_version: 2,
      question: { questions: [{ question: "是否确认进入编码？", options: ["确认进入编码", "按检视意见修改"] }] },
      choice_effects: [{ key: "confirm", closes_feedback: true, answers: ["确认进入编码"], handles_feedback: false, allows_source_edit: false },
        { key: "review_adjust", closes_feedback: false, answers: ["按检视意见修改"], handles_feedback: true, allows_source_edit: false }] };
    render();
    await until(() => button("确认进入编码"), "Story 确认未展示");
    await open("查看 Story", "story.md");
    await open("查看编码计划", "implementation.md");
    check(document.querySelector(".ws-document-tabs .ws-tab.on span")?.textContent === "编码计划", "文档列表名称与检视入口不一致");
    check(!button("查看 Spec") && !mutations.length, "阅读文档提交了决定或保留了上阶段入口");
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (deliveryReview) {
    await until(() => document.querySelector(".stage-confirmation"), "未显示报告准备进度");
    check(!button("代码检视通过") && !button("查看交付报告"), "旧报告不能供本次确认");
    task.delivery_report = { ...task.delivery_report!, head: "current", review_waiting_id: task.waiting!.waiting_id };
    render();
    await until(() => button("查看交付报告") && button("代码检视通过"), "缺少送审报告或确认入口");
    await click("查看交付报告");
    await until(() => document.querySelector(".ws-material-content")?.textContent?.includes("本次检视对应的实现和验证"), "未打开本次报告正文");
    check(!mutations.length, "打开交付报告产生了写请求");
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (pushChoice) {
    const card = () => document.querySelector<HTMLElement>(".conv-card.current .decision-card")!;
    await until(card, "未打开推送确认卡");
    check(!document.querySelector(".ws-reply-dock") && !card().querySelector("textarea"), "推送确认出现了额外的答复入口");
    const choose = async (option: string) => {
      const radio = [...card().querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(item => item.querySelector(".option-title")?.textContent === option)!;
      radio.click(); await pause();
    };
    await choose("先调整");
    const input = card().querySelector<HTMLTextAreaElement>("textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "先补测试");
    input.dispatchEvent(new Event("input", { bubbles: true })); await pause();
    await click("交给 Agent 先调整", card().querySelector("footer")!);
    check(decision?.comment === "先补测试" && decision.selected_options?.["推送这个版本？"] === "先调整", "返工请求漏掉修改说明");
    check(Object.keys(decision ?? {}).every(key => ["waiting_id", "state_version", "selected_options", "free_responses", "comment"].includes(key)),
      "决定请求应只提交当前卡片及答复");
    await choose("确认推送");
    check(!card().querySelector("textarea"), "确认推送仍能填写修改要求");
    await click("确认推送", card().querySelector("footer")!);
    check(decision?.selected_options?.["推送这个版本？"] === "确认推送" && !decision.comment
      && !Object.keys(decision.free_responses ?? {}).length, "确认推送夹带了修改草稿");
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (failedRecovery) {
    await until(() => button("按原流程重试"), "失败卡没有提供重试");
    const card = document.querySelector('section[aria-label="任务执行失败"]')!;
    const more = card.querySelector<HTMLButtonElement>('[aria-label="更多恢复操作"]')!;
    const supplement = button("补充处理要求", card)!;
    const retry = button("按原流程重试", card)!;
    const center = (element: HTMLElement) => element.offsetHeight / 2 + element.getBoundingClientRect().top;
    check(Math.abs(center(supplement) - center(retry)) < 2 && Math.abs(center(retry) - center(more)) < 2, "恢复操作没有在同一行");
    check(!document.body.textContent?.includes("清空并从头重跑"), "清空重跑不应作为常驻操作");
    more.click();
    const reset = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent?.includes("清空并从头重跑"));
    await until(reset, "更多操作里没有清空重跑");
    reset()!.click();
    await until(() => document.querySelector('[role="alertdialog"]'), "缺少清空确认");
    await click("取消", document.querySelector('[role="alertdialog"]')!);
    check(!mutations.length, "取消清空后发出了请求");
    const stream = document.querySelector<HTMLElement>(".ws-stream")!;
    stream.scrollTop = 80; stream.dispatchEvent(new Event("scroll")); await pause();
    check(stream.scrollHeight - stream.scrollTop - stream.clientHeight > 40, "重试前正在看历史");
    await click("按原流程重试", card);
    check(stream.scrollHeight - stream.scrollTop - stream.clientHeight < 4 && document.querySelector(".ws-anchor")?.textContent?.includes("已提交重试请求"), "重试成功后没有定位并反馈");
    check(mutations.length === 1 && mutations[0] === `/tasks/${task.id}/retry`, "普通重试没有沿用现有接口");
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (adjustmentFlow) {
    const write = async (field: HTMLTextAreaElement, text: string) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true })); await pause();
    };
    await until(() => document.querySelector(".stage-confirmation")?.textContent?.includes("如需修改，可继续提意见。"), "阶段确认未显示提意见提示");
    check(!button("提整体意见", document.querySelector(".stage-confirmation")!), "确认区不应重复提供整体意见入口");
    document.querySelector<HTMLButtonElement>('button[aria-label="检视意见"]')!.click(); await pause();
    await click("提整体意见", document.querySelector("#ws-review-canvas")!);
    const input = document.querySelector<HTMLTextAreaElement>('#ws-review-canvas textarea[aria-label="整体意见"]')!;
    check(document.activeElement === input && button("保存意见")?.disabled, "选择调整应聚焦输入框");
    await write(input, "保留原接口");
    check(!button("保存意见")?.disabled, "填写后无法直接提交");
    if (directAdjustment) {
      await click("保存意见");
      check(!adjustmentSubmitted && !decision && stageNotes.length === 1 && stageNotes[0].status === "draft", "保存总体意见启动了返工");
      check(mutations.length === 1 && !errors.length, "直接调整重复发送或出现异常");
      root.unmount();
      return { passed: true, scenario, width: innerWidth };
    }
    document.querySelector<HTMLButtonElement>('[aria-label="收起检视意见"]')!.click(); await pause();
    for (const [i, text] of ["补充重复请求用例", "写清超时后的重试次数"].entries()) {
      const row = document.querySelectorAll<HTMLElement>(".annotatable [data-l]")[i];
      row.dispatchEvent(new MouseEvent("mousemove", { bubbles: true })); await pause();
      document.querySelector<HTMLButtonElement>('button[aria-label$="行添加批注"]')!.click(); await pause();
      await write(document.querySelector<HTMLTextAreaElement>(".annot-editor textarea")!, text);
      await click("记下");
    }
    await until(() => button("处理检视意见"), "新批注未收起右侧答复");
    check(!document.querySelector(".question-list [role=radio]"), "待处理批注出现时仍可选择通过");
    const directSend = "保存意见";
    const card = document.querySelector<HTMLElement>('[aria-label="阶段检视"]')!;
    check(!card.querySelector('textarea, input[type="checkbox"]') && !button(directSend, card), "批注应只在检视看板勾选");
    if (singleFromBoard) {
      await click("处理检视意见");
      const board = document.querySelector("#ws-review-canvas")!;
      const first = stageNotes[0], second = stageNotes[1];
      check(board.querySelector<HTMLInputElement>(`[aria-label="选择交办：${first.note}"]`)?.checked === false, "新批注应由责任人勾选");
      board.querySelector<HTMLElement>(`[data-annotation-id="${first.id}"] .review-row`)!.click(); await pause();
      await click("自行答复", board);
      await write(board.querySelector<HTMLTextAreaElement>('[placeholder="写下处理说明"]')!, "此项沿用现有规则");
      await click("保存答复", board);
      await until(() => !board.querySelector(`[aria-label="选择交办：${first.note}"]`), "人工答复的批注仍可交办");
      check(!adjustmentSubmitted && !decision && task.status === "waiting_for_human", "保存人工答复启动了 Agent");
      board.querySelector<HTMLInputElement>(`[aria-label="选择交办：${second.note}"]`)!.click(); await pause();
      check(!button(directSend, card) && !card.querySelector("input[type=checkbox]"), "看板勾选改变了右侧操作");
      await write(board.querySelector<HTMLTextAreaElement>('textarea[aria-label="整体意见"]')!, "保留原接口，补充测试");
      await click("交办所选 1 条", board);
      await until(() => !document.querySelector('[aria-label="阶段检视"], .stage-confirmation, .decision-footer'), "单条交办后右侧仍在等人");
      check(adjustmentSubmitted && mutations.filter(path => path.endsWith("/send")).length === 1 && !decision, "一条交办需要再次提交");
      root.unmount(); return { passed: true, scenario, width: innerWidth };
    }
    if (overallOnly) {
      await click("处理检视意见");
      document.querySelector<HTMLInputElement>('[aria-label="选择全部可交办意见"]')!.click(); await pause();
      const field = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="整体意见"]')!;
      check(field().value === "保留原接口", "保存新批注时丢失总体意见");
      await write(field(), "保留原接口，补充测试");
      rejectNextBatch = true;
      await click(directSend);
      check(document.querySelector('[role="alert"]')?.textContent?.includes("本次未提交") && field().value === "保留原接口，补充测试", "直接发送失败没有保留总体意见");
      await click(directSend);
      await until(() => stageNotes.length === 3 && !field(), "保存后未回到检视面板");
      check(stageNotes.every(note => note.status === "draft") && !decision, "单独保存意见夹带了勾选的批注");
      check(!errors.length, errors.join("; "));
      root.unmount();
      return { passed: true, scenario, width: innerWidth };
    }
    await click("处理检视意见");
    const board = document.querySelector("#ws-review-canvas")!;
    const batchReply = board.querySelector<HTMLTextAreaElement>('textarea[aria-label="整体意见"]')!;
    check(batchReply.value === "保留原接口", "切换到检视面板丢失调整说明");
    await write(batchReply, "保留原接口，补充测试");
    board.querySelector<HTMLInputElement>('[aria-label="选择全部可交办意见"]')!.click(); await pause();
    rejectNextBatch = true;
    await click("交办所选 2 条", board);
    await until(() => board.textContent?.includes("本次未提交，请重试"), "提交失败未展示原因");
    check(board.querySelector<HTMLTextAreaElement>('textarea[aria-label="整体意见"]')?.value === "保留原接口，补充测试"
      && !button("交办所选 2 条", board)?.disabled, "请求失败后丢失调整意见或勾选");
    await click("交办所选 2 条", board);
    await until(() => button("查看进展"), "交办后右侧没有切换到等待 Agent 答复");
    check(!document.querySelector(".question-list") && !decision && mutations.filter(path => path.endsWith("/send")).length === 2, "额外提交了阶段决定");
    check(!errors.length, errors.join("; "));
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (stageReview) {
    const gate = () => document.querySelector('[aria-label="阶段检视"]');
    await until(() => gate()?.textContent?.includes("2 条检视意见待处理"), "没有显示两条未闭环意见");
    check(!button("刷新 MR 状态"), "需求检视还没有远端交付记录，不应出现 MR 刷新入口");
    check(gate()?.querySelector("h3")?.textContent === "本阶段已完成", "阶段完成提示不正确");
    check(!document.querySelector(".question-list, .ws-reply-dock") && !gate()?.querySelector("textarea") && !button("保存意见", gate()!),
      "阶段卡只保留处理入口");
    await click("处理检视意见");
    const board = document.querySelector("#ws-review-canvas")!;
    if (sourceReview) {
      await click("提整体意见", board);
      const input = board.querySelector<HTMLTextAreaElement>('textarea[aria-label="整体意见"]')!;
      check(document.activeElement === input && button("保存意见", board)?.disabled, "输入整体意见的位置或焦点错误");
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "补充需求适用范围");
      input.dispatchEvent(new Event("input", { bubbles: true })); await pause();
      const beforeClose = mutations.length;
      await click("关闭", input.closest("form")!);
      check(!board.hasAttribute("hidden") && !board.contains(input) && mutations.length === beforeClose, "关闭整体意见应只收起输入区");
      await click("提整体意见", board);
      check(board.querySelector<HTMLTextAreaElement>('textarea[aria-label="整体意见"]')?.value === "补充需求适用范围", "重新打开丢失了未发送的意见");
      await click("保存意见", board);
      check(!mutations.some(path => path.endsWith("/send")) && !decision && stageNotes.length === 3 && stageNotes[2].status === "draft", "保存意见启动了 Agent");
      check(!gate()?.querySelector("textarea") && task.status === "waiting_for_human", "保存后未留在当前检视阶段");
      await click("自行答复", board);
      const response = board.querySelector<HTMLTextAreaElement>('[placeholder="写下处理说明"]')!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(response, "本次范围已核对");
      response.dispatchEvent(new Event("input", { bubbles: true })); await pause();
      await click("保存答复", board);
      await click("确认答复并闭环", board);
      check(!mutations.some(path => path.endsWith("/send")), "自行答复触发了交办");
    }
    for (const item of stageNotes.filter(note => note.status !== "verified")) {
      await until(() => button("确认闭环", board), "未打开可处理意见");
      await click("确认闭环", board);
      if (item === stageNotes[0]) await until(() => gate()?.textContent?.includes("1 条检视意见待处理"), "还有一条时提前显示了答复");
    }
    if (sourceReview) {
      await until(() => button("确认并开始分析"), "需求原文闭环后未恢复确认");
      check(!!button("确认并开始分析")?.closest(".decision-card") && !document.querySelector(".ws-reply-dock"),
        "需求确认按钮应紧跟当前问题");
      root.unmount();
      return { passed: true, scenario, width: innerWidth };
    }
    await until(() => !gate() && button("确认生成 Story"), "全部闭环后未恢复确认");
    check(!document.querySelector(".stage-confirmation textarea, .stage-confirmation [role=radio], .ws-reply-dock"), "确认时不应出现备注或另一个提交区");
    check(!button("自定义答复") && document.querySelectorAll(".stage-confirmation button").length === 1,
      "阶段确认卡只应保留确认按钮");
    await click("确认生成 Story");
    check(decision?.selected_options?.["确认这版需求规格？"] === confirmSpec
      && !Object.keys(decision.free_responses ?? {}).length && !decision.comment, "确认夹带了自由答复或改写了选项");
    check(!errors.length, errors.join("; "));
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (liveResult) {
    const launcher = () => document.querySelector<HTMLButtonElement>('button[aria-label="检视意见"]');
    await until(() => launcher()?.querySelector("em")?.textContent === "1", "the imported review did not load");
    check(!launcher()!.hasAttribute("data-review-attention"), "the result was not ready yet");
    hasResult = true;
    // 回到可见页签会立即执行与定时刷新相同的拉取。
    document.dispatchEvent(new Event("visibilitychange"));
    await until(() => launcher()?.hasAttribute("data-review-attention"), "a review result did not refresh the closed board");
    // 模拟通知链接。初次挂载和页内切换共用同一个定位入口。
    window.location.hash = `thread=${importedMr.id}`;
    const detail = () => document.querySelector(`#ws-review-canvas [data-detail-id="${importedMr.id}"]`);
    await until(() => detail()?.textContent?.includes(fixed.summary), "the notification link did not open the review result");
    check(document.querySelector("#ws-review-canvas .review-status")?.getAttribute("data-review-tone") === "verify",
      "the notification link did not show the check state");
    check(!errors.length, errors.join("; "));
    check(!mutations.length, "opening the result changed the task");
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  if (hasClarification) {
    const launcher = () => document.querySelector<HTMLButtonElement>('button[aria-label="检视意见"]');
    await until(() => launcher()?.hasAttribute("data-review-attention"), "live clarification did not signal the author");
    launcher()!.click(); await pause();
    const review = document.querySelector<HTMLElement>("#ws-review-canvas")!;
    check(button("待我处理1", review)?.getAttribute("aria-pressed") === "true", "review should open on my pending items");
    check(!launcher()!.hasAttribute("data-review-attention"), "open board keeps pulsing");
    await click("回答 Agent 的问题", review);
    const card = document.querySelector("#conv-card-review-question");
    try {
      await until(() => launcher()?.getAttribute("aria-expanded") === "false" && card && visible(card)
        && document.activeElement?.matches('textarea[aria-label="回复 Agent"]'),
        "live clarification action did not focus the existing decision card");
    } catch (error) {
      throw Error(`${error} board=${launcher()?.getAttribute("aria-expanded")} card=${Boolean(card)} input=${Boolean(document.querySelector('textarea[aria-label="回复 Agent"]'))} focus=${document.activeElement?.tagName} ${document.activeElement?.getAttribute('aria-label')}`);
    }
    check(document.activeElement?.tagName === "TEXTAREA", "open question did not focus the text input");
    check(!mutations.length, "opening the clarification submitted an answer");
    const input = document.activeElement!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "最多两次");
    input.dispatchEvent(new Event("input", { bubbles: true })); await pause();
    await click("发送答复");
    await until(() => decision?.waiting_id === "review-question"
      && decision.free_responses?.["失败后最多重试几次？"] === "最多两次", "reply did not reach the matching decision card");
    launcher()!.click(); await pause();
    await until(() => button("处理中1", review), "review pane did not refresh after decision submission");
    await click("处理中1", review);
    check(review.querySelector(".review-lifecycle-status")?.textContent === "等待 Agent 答复", "review pane still shows the old question status");
    root.unmount();
    return { passed: true, scenario, width: innerWidth };
  }
  await until(() => document.querySelector('[aria-label="交付验证"]'), "validation card did not render");
  check(!button("刷新 MR 状态") && !button("选择合入请求"), "已关联 MR 的交付任务应由后台监听");
  const card = document.querySelector<HTMLElement>('[aria-label="交付验证"]')!;
  const human = card.querySelector<HTMLElement>('[aria-label="流水线人工处理"]');
  check(human, "human pipeline feedback missing from the main validation card");
  const body = human!.textContent ?? "";
  check(resolution.length > 500, "fixture must exercise a long Agent resolution");
  for (const text of [summary, rootCause, plan, evidence, endMarker]) {
    check(body.includes(text), `main card truncated or omitted feedback: ${text}`);
  }
  const response = [...human!.querySelectorAll<HTMLParagraphElement>("p")]
    .find(element => element.textContent?.includes(endMarker));
  check(response && visible(response) && !response.closest("details:not([open])"),
    "long resolution tail is hidden or collapsed by default");
  check(!body.includes(mrItem.summary), "CodeHub discussion was treated as pipeline human feedback");
  const cardText = card.textContent ?? "";
  check(!cardText.includes("需要人时会在这里出卡"), "active human feedback still uses the generic waiting copy");

  await until(() => document.querySelector('[aria-label="流水线人工处理回执"]'),
    "conversation did not render the external pipeline human receipt");
  const receipt = document.querySelector<HTMLElement>('[aria-label="流水线人工处理回执"]')!;
  check(receipt.textContent?.includes(`${source === "build_fix" ? "Build-Fix" : "流水线"}有 1 项需要人工判断`),
    "conversation classified the pipeline receipt as code review");
  for (const text of [summary, rootCause, plan, evidence, endMarker]) {
    check(receipt.textContent?.includes(text), `conversation truncated or omitted receipt: ${text}`);
  }
  const receiptTail = [...receipt.querySelectorAll<HTMLParagraphElement>("p")]
    .find(element => element.textContent?.includes(endMarker));
  check(receiptTail && visible(receiptTail) && !receiptTail.closest("details:not([open])"),
    "conversation hides the full Agent response by default");

  if (owner) {
    await until(() => document.querySelector(".ws-composer textarea:not([disabled])"),
      "owner Composer did not become available");
    // 等初次挂载的自动聚焦完成，再模拟用户点击恢复入口。
    await pause(100);
    await click("我来接手");
    await until(() => document.querySelector('.ws-composer [role="tab"][aria-selected="true"]')?.textContent?.trim() === "我来接手",
      "fixture did not switch Composer away from the main Agent");
    await click("补充处理要求", card);
    await until(() => document.querySelector('.ws-composer [role="tab"][aria-selected="true"]')?.textContent?.trim() === "说给 Agent"
      && document.querySelector(".ws-composer textarea:not([disabled])"),
    "supplement action did not return to the existing editable Composer");
    check(!mutations.length, "opening the supplement action automatically submitted an instruction");
  } else {
    check(!button("补充处理要求", card), "observer can resume the task");
    check(!document.querySelector(".ws-composer textarea"), "observer can write to the task Composer");
    check(card.textContent?.includes("联系任务责任人"), "observer is instructed to use unavailable task actions");
  }
  const launcher = document.querySelector<HTMLButtonElement>('button[aria-label="检视意见"]')!;
  check(!button("查看交付记录", receipt), "交付反馈不应重复提供工作过程入口");
  await click("工作过程");
  await until(() => document.querySelector('.ws-execution-view [aria-label="执行日志"]'), "工作过程未显示执行日志");
  check(!document.querySelector('.ws-execution-view [aria-label="交付记录"]'), "执行日志下方不应重复显示交付记录");
  check(!document.querySelector(".ws-execution-view")?.textContent?.includes("组件使用检查"), "有组件检查报告时也不应在工作过程显示检查卡");
  check(launcher.getAttribute("aria-expanded") === "false", "delivery feedback opened the review pane");
  check(!launcher.hasAttribute("data-review-attention"), "delivery feedback made the review button flash");
  const launchCount = launcher.querySelector('em')?.textContent;
  check(launchCount === (deliveryOnly ? undefined : "1"), `review entry included delivery feedback, got ${launchCount}`);
  launcher.click(); await pause();
  const review = document.querySelector<HTMLElement>("#ws-review-canvas")!;
  check(!review.textContent?.includes(summary), "review pane included delivery feedback");
  check(!review.querySelector('[aria-label="反馈来源"]'), "review pane still has a source switcher");
  const humanRows = () => review.querySelectorAll(scenario === "imported"
    ? ".review-queue-items > li" : '.review-external-list [aria-label="CodeHub 代码检视"] > ol > li');
  if (deliveryOnly) {
    check(humanRows().length === 0 && !review.querySelector('.review-filter-list'), "empty review pane shows a delivery record or filters");
  } else {
    check(button("待我处理", review)?.getAttribute("aria-pressed") === "true", "review should open on my pending items even when empty");
    check(humanRows().length === 0 && review.textContent?.includes("没有需要你处理的意见"), "empty pending view shows an MR record that needs no action yet");
    await click("处理中1", review);
    const inProgress = humanRows();
    check(inProgress.length === 1 && visible(inProgress[0]), `one MR record should be visible, got ${inProgress.length}`);
    if (scenario === "pipeline") {
      const scroller = review.querySelector<HTMLElement>(".review-external-list")!;
      const report = scroller.querySelector<HTMLDetailsElement>("li details")!;
      report.open = true;
      await pause();
      check(scroller.clientHeight >= review.clientHeight * 0.65, "长 MR 报告只用到了面板上半部分");
      scroller.scrollTop = scroller.scrollHeight;
      const confirmations = scroller.querySelectorAll("button");
      check([...confirmations].filter(node => node.textContent === "确认闭环").length === 1,
        "同一条 MR 意见应只有一个确认闭环入口");
      const action = button("确认闭环", scroller);
      check(action && action.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().bottom + 1,
        "滚到底后无法处置历史 MR 记录");
      scroller.scrollTop = 0;
    }
    await click("已闭环", review);
    check(review.querySelector('.review-filter-option[aria-pressed="true"]')?.textContent === "已闭环"
      && !review.textContent?.includes(mrItem.summary), "the empty closed filter should not render the pending MR record");
    review.querySelector<HTMLButtonElement>('button[aria-label="收起检视意见"]')!.click();
    await pause();
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR", altKey: true }));
    await until(() => launcher.getAttribute("aria-expanded") === "true", "review shortcut should reopen the pane");
    check(button("待我处理", review)?.getAttribute("aria-pressed") === "true", "shortcut reopened the previous filter");
  }
  if (deliveryOnly) {
    const linked = task.delivery;
    task.delivery = { stalled: "找到多个同分支 MR，请选择本任务对应的 MR，请点击刷新 MR 状态选择" };
    render(); await pause();
    await until(() => button("选择合入请求"), "多个同分支 MR 待关联时应能选择");
    check(!button("刷新 MR 状态"), "选择候选不应要求手动刷新状态");
    task.delivery = linked;
    render(); await pause();
    check(!button("选择合入请求"), "MR 已关联后仍显示选择入口");
  }
  check(!mutations.length, "read-only feedback actions mutated the task");
  check(document.documentElement.scrollWidth <= window.innerWidth, "workspace overflows the desktop viewport");
  check(!errors.length, errors.join("; "));
  root.unmount();
  return { passed: true, scenario, width: innerWidth, owner, classified: true, completeSummary: true,
    conversationReceipt: true, importedMrDeduplicated: scenario === "imported" };
}
run().then(value => { document.getElementById("result")!.textContent = JSON.stringify(value); })
  .catch(error => { root.unmount(); document.getElementById("result")!.textContent = JSON.stringify({ error: String(error) }); });
