import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AnnotationStore, AnnotationPermissionError, TASK_REQUIREMENT_ARTIFACT, renderAnnotations } from "../src/annotations.ts";
import { annotationClosure, blockingAnnotations } from "../src/feedbackPolicy.ts";
import { buildConversation } from "../src/conversation.ts";
import { TaskService } from "../src/taskService.ts";

function fixture() {
  const path = join(mkdtempSync(join(tmpdir(), "mfc-owner-resolution-")), "annotations.jsonl");
  const store = new AnnotationStore(path);
  const item = store.add({ author: "reviewer", artifact: TASK_REQUIREMENT_ARTIFACT,
    file: "需求原文", line: 1, anchor: "同步接口返回值", note: "外部接口超时后应如何处理", kind: "doc" });
  store.markSent([item.id], "interrupt", "reviewer");
  return { path, store, item };
}

test("责任人逐条处置保留原始回执与理由，重放和迟到回执不伪造修复", () => {
  for (const outcome of ["not_adopted", "deferred", "accepted_risk"] as const) {
    const { path, store, item } = fixture();
    store.respond(item.id, { outcome: "not_fixed", summary: "缺少环境，无法完成接口验证", evidence: [] });
    assert.throws(() => store.resolveAsOwner(item.id, "owner", { revision: 0, outcome, reason: " " }), /理由/);
    const decided = store.resolveAsOwner(item.id, "owner", { revision: 0, outcome, reason: "环境缺失已评估，跟踪后续补验" });
    assert.equal(decided.response?.outcome, "not_fixed");
    store.markSent([item.id], "review_repair");
    // 已在路上的模型回执仍可落账，但不得改变人工决定或它参考的回执。
    store.respond(item.id, { outcome: "fixed", summary: "迟到的处理结果", evidence: ["spec.md:1"] });
    const replayed = new AnnotationStore(path).list()[0];
    assert.equal(replayed.status, "verified");
    assert.equal(replayed.resolution?.outcome, outcome);
    assert.equal(replayed.response?.outcome, "not_fixed");
    assert.equal(blockingAnnotations([replayed], "owner").length, 0);
    const history = buildConversation({ events: [], waiting: [], feedback: [],
      annotations: store.list(), annotationHistory: store.history() });
    const closure = history.items.find((row) => row.kind === "verified");
    assert.equal(closure?.resolution?.outcome, outcome);
    assert.equal(closure?.by, "owner");
    const lastReceipt = history.items.filter((row) => row.kind === "receipts").at(-1);
    assert.equal(lastReceipt?.items[0].current, false, "迟到回执不能再次背书人工结论");
  }
});

test("未修改说明可由责任人接受，追问不能当作解释或修复；两者都不自动放行", () => {
  for (const outcome of ["not_fixed", "needs_clarification"] as const) {
    const { store, item } = fixture();
    store.respond(item.id, { outcome, summary: "重复请求是否按订单号去重", evidence: [] });
    assert.equal(blockingAnnotations(store.list(), "owner").length, 1);
    const resolve = (decision: "fixed" | "answered") => store.resolveAsOwner(item.id, "owner", { revision: 0, outcome: decision, reason: "" });
    assert.throws(() => resolve("fixed"), /修复答复/);
    if (outcome === "needs_clarification") assert.throws(() => resolve("answered"), /处理说明/);
    else {
      const saved = resolve("answered");
      assert.equal(saved.response?.outcome, "not_fixed");
      assert.equal(saved.resolution?.outcome, "answered");
      assert.equal(blockingAnnotations(store.list(), "owner").length, 0);
    }
  }
});

test("任务结束后责任人仍能核对已交办的结果，返工保留在原意见中", async () => {
  const service = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "mfc-review-after-complete-")),
    provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  try {
    const task = service.create("核对接口", { account: "owner" });
    const state = (service as any).tasks.get(task.id);
    const store = (service as any).annotations(state) as AnnotationStore;
    const items = ["已修复", "仍需返工", "尚无答复"].map(note => service.addAnnotation(task.id, {
      author: "reviewer", artifact: TASK_REQUIREMENT_ARTIFACT, file: "需求原文", line: 1,
      anchor: "核对接口", note, kind: "doc" }));
    const [accept, rework, pending] = items;
    store.saveAgentContext(rework.id, "owner", "保持现有接口兼容");
    store.markSent(items.map(item => item.id), "interrupt");
    for (const item of [accept, rework]) {
      store.respond(item.id, { outcome: "fixed", summary: "已补超时处理和验证", evidence: ["需求原文:1"] });
    }
    state.summary.status = "completed";
    const view = (username: string) => service.listAnnotationsAsync(task.id, { username, can_override: true, can_route_others: true });
    const owner = await view("owner");
    assert.deepEqual(owner.closures.map(item => [item.can_resolve, item.can_reopen]), [[true, true], [true, true], [false, false]]);
    assert.ok((await view("reviewer")).closures.every(item => !item.can_resolve && !item.can_reopen));
    assert.throws(() => service.verifyAnnotation(task.id, accept.id, "reviewer"), AnnotationPermissionError);
    await assert.rejects(service.reopenAnnotation(task.id, pending.id, "owner", 0), /尚在处理/);
    assert.equal(service.verifyAnnotation(task.id, accept.id, "owner", false, 0).status, "verified");
    const returned = await service.reopenAnnotation(task.id, rework.id, "owner", 0);
    assert.equal(returned.status, "draft");
    assert.equal(returned.rework, 1);
    assert.equal((await view("owner")).closures.find(item => item.id === rework.id)?.text, "待返工");
    assert.ok(store.history().some(event => event.op === "respond" && event.id === rework.id));
    await assert.rejects(service.sendAnnotations(task.id, [rework.id], "owner"), /任务已经结束/);
    assert.equal(service.get(task.id)?.status, "completed");
    assert.equal((await view("owner")).closures.find(item => item.id === rework.id)?.can_reopen, true);
    const submitted = await service.reopenAnnotation(task.id, rework.id, "owner", 1, undefined, "");
    assert.equal(submitted.status, "sent");
    assert.equal(submitted.rework, 1, "已退回的意见不用再开一个版本");
    assert.equal(submitted.previous_attempt?.requirement, "保持现有接口兼容");
    assert.equal(submitted.previous_attempt?.summary, "已补超时处理和验证");
    assert.equal(submitted.agent_context, undefined, "没有补充时仍然直接交办");
    assert.equal(service.get(task.id)?.status, "queued");
  } finally { await service.shutdown(); }
});

test("一次提交返工保留原意见、上一轮要求和本次补充，并直接按新版本交办", async () => {
  for (const status of ["paused", "completed"] as const) {
    const service = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "mfc-rework-submit-")),
      provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
    try {
      const task = service.create("调整订单解析", { account: "owner" });
      const state = (service as any).tasks.get(task.id);
      const store = (service as any).annotations(state) as AnnotationStore;
      const item = service.addAnnotation(task.id, { author: "reviewer", artifact: "__workspace_diff__",
        file: "src/orders.ts", line: 1, anchor: "normalize", note: "统一订单编码", kind: "code" });
      store.assignToAgent(item.id, "owner", "保留原来的订单顺序");
      store.markSent([item.id], "interrupt", "owner");
      store.respond(item.id, { outcome: "fixed", summary: "已把数据库入口转成大写", evidence: ["src/orders.ts:12"] });
      state.summary.status = status;
      await assert.rejects(service.reopenAnnotation(task.id, item.id, "reviewer", 0, undefined, "快捷入口也要兼容"), AnnotationPermissionError);
      const next = await service.reopenAnnotation(task.id, item.id, "owner", 0, undefined, "快捷入口也要兼容");
      assert.equal(next.id, item.id);
      assert.equal(next.rework, 1);
      assert.equal(next.status, "sent");
      assert.equal(next.sent_via, status === "paused" ? "queued_decision" : "interrupt");
      assert.equal(next.note, "统一订单编码");
      assert.equal(next.agent_context?.text, "快捷入口也要兼容");
      assert.equal(next.previous_attempt?.requirement, "保留原来的订单顺序");
      assert.equal(next.previous_attempt?.summary, "已把数据库入口转成大写");
      const prompt = renderAnnotations(store.list(), "示例", { batch: true });
      assert.match(prompt, /统一订单编码[\s\S]*保留原来的订单顺序[\s\S]*已把数据库入口转成大写[\s\S]*快捷入口也要兼容/);
      if (status === "completed") {
        assert.equal(service.get(task.id)?.status, "queued");
        assert.match(state.mission, /快捷入口也要兼容[\s\S]*task_feedback_reply/);
      }
      await assert.rejects(service.reopenAnnotation(task.id, item.id, "owner", 0, undefined, "重复请求"), /版本已变化/);
    } finally { await service.shutdown(); }
  }
});

test("没有问答卡时答复当前追问，保留原意见并随原条目重新交办", async () => {
  const service = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "mfc-owner-clarification-")),
    provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  try {
    const task = service.create("核对接口", { account: "owner" });
    const state = (service as any).tasks.get(task.id);
    state.summary.status = "paused";
    const store = (service as any).annotations(state) as AnnotationStore;
    const item = service.addAnnotation(task.id, { author: "reviewer", artifact: TASK_REQUIREMENT_ARTIFACT,
      file: "需求原文", line: 1, anchor: "核对接口", note: "补充超时处理", kind: "doc" });
    store.markSent([item.id], "interrupt");
    const question = store.respond(item.id, { outcome: "needs_clarification", summary: "超时后重试几次？", evidence: [] }).response!;
    const clarification = { answer: "最多重试两次", responded_at: question.responded_at };
    await assert.rejects(service.reopenAnnotation(task.id, item.id, "reviewer", 0, clarification), AnnotationPermissionError);
    await assert.rejects(service.reopenAnnotation(task.id, item.id, "owner", 0, { ...clarification, responded_at: "old" }), /追问已变化/);
    const draft = await service.reopenAnnotation(task.id, item.id, "owner", 0, clarification);
    assert.equal(draft.note, item.note);
    assert.equal(draft.status, "draft");
    assert.equal(draft.rework, 1);
    assert.equal(draft.returned, undefined);
    await assert.rejects(service.reopenAnnotation(task.id, item.id, "owner", 0, clarification), /版本已变化/);
    const sent = await service.sendAnnotations(task.id, [item.id], "owner");
    assert.deepEqual(sent.sent, [item.id]);
    assert.match(sent.text, /超时后重试几次？[\s\S]*最多重试两次/);
    const replayed = new AnnotationStore(store.path).list();
    assert.equal(replayed[0].response, undefined);
    assert.equal(replayed[0].sent_via, "queued_decision");
    const stream = buildConversation({ events: [], waiting: [], feedback: [], annotations: replayed, annotationHistory: store.history() });
    assert.equal(stream.items.find(row => row.kind === "clarified")?.answer, clarification.answer);
    assert.equal(stream.items.some(row => row.kind === "reopened"), false);
  } finally { await service.shutdown(); }
});

test("已提交意见改字、申请撤回和退回仍待责任人闭环；旧版本处置被拒", () => {
  const { path, store, item } = fixture();
  store.requestWithdrawal(item.id, "reviewer");
  assert.equal(blockingAnnotations(store.list(), "owner").length, 1);
  assert.throws(() => store.requestWithdrawal(item.id, "owner"), AnnotationPermissionError);
  const edited = store.edit(item.id, "超时应重试并记录原因", "reviewer", true);
  assert.equal(edited.status, "draft");
  assert.equal(edited.needs_owner_closure, true);
  assert.equal(edited.withdrawal_requested, undefined);
  assert.equal(blockingAnnotations(new AnnotationStore(path).list(), "owner").length, 1);
  assert.throws(() => store.resolveAsOwner(item.id, "owner", { revision: 0, outcome: "deferred", reason: "旧页面操作" }), /版本/);
  store.edit(item.id, "超时应重试并记录原因和次数", "reviewer", true);
  store.markSent([item.id], "interrupt");
  store.respond(item.id, { outcome: "fixed", summary: "按新文字补充重试次数", evidence: ["spec.md:1"] });
  store.reopen(item.id, "owner", undefined, true);
  assert.equal(blockingAnnotations(store.list(), "owner").length, 1);
  assert.equal(store.list()[0].rework, 3);
  const stream = buildConversation({ events: [], waiting: [], feedback: [], annotations: store.list(), annotationHistory: store.history() });
  assert.equal(stream.items.find((row) => row.kind === "reopened")?.by, "owner");
  assert.equal(stream.items.filter((row) => row.kind === "withdrawal_requested").length, 1);
  assert.equal(stream.items.find((row) => row.kind === "receipts")?.items[0].current, true, "连续改字后的版本投影须与台账一致");
  store.resolveAsOwner(item.id, "owner", { revision: 3, outcome: "deferred", reason: "后续迭代处理" });
  assert.equal(blockingAnnotations(store.list(), "owner").length, 0);
});

test("闭环权限随当前子任务责任人变化，不继承主任务或管理员代签", async () => {
  const service = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "mfc-owner-change-")),
    provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const task = service.create("子模块", { account: "child-owner" });
  const state = (service as any).tasks.get(task.id);
  const store = (service as any).annotations(state) as AnnotationStore;
  const item = service.addAnnotation(task.id, { author: "reviewer", artifact: TASK_REQUIREMENT_ARTIFACT,
    file: "需求原文", line: 1, anchor: "子模块", note: "说明幂等策略", kind: "doc" });
  store.markSent([item.id], "interrupt");
  state.summary.luban_account = "new-owner";
  for (const actor of ["child-owner", "parent-owner", "reviewer", "admin"]) {
    assert.throws(() => service.verifyAnnotation(task.id, item.id, actor, true, {
      revision: 0, outcome: "not_adopted", reason: "直接请求 API",
    }), AnnotationPermissionError);
  }
  store.respond(item.id, { outcome: "not_fixed", summary: "接口已有声明，请责任人确认", evidence: [] });
  const viewer = { username: "new-owner", can_override: false, can_route_others: true };
  assert.equal((await service.listAnnotationsAsync(task.id, viewer)).closures[0].can_resolve, true);
  assert.equal((await service.listAnnotationsAsync(task.id, { ...viewer, username: "reviewer" })).closures[0].can_resolve, false);
  const resolved = service.verifyAnnotation(task.id, item.id, "new-owner", false, {
    revision: 0, outcome: "not_adopted", reason: "接口已经声明相同约定",
  });
  assert.equal(resolved.resolution?.by, "new-owner");
  await assert.rejects(service.reopenAnnotation(task.id, item.id, "new-owner", 0), /已闭环/);
  assert.throws(() => service.editAnnotation(task.id, item.id, "改掉已闭环的原话", "reviewer"), AnnotationPermissionError);
});

test("当前 owner 可以明确处置缺回执意见，旧闭环保持原操作者语义", () => {
  const { store, item } = fixture();
  const facts = { task_status: "waiting_for_human", task_owner: "owner", owner_controlled: true,
    review_ready: true, review_annotation_ids: [item.id], archival: false };
  const viewer = { username: "owner", can_override: false, can_route_others: true };
  const pending = annotationClosure(store.list()[0], facts, viewer);
  assert.equal(pending.can_resolve, false);
  assert.equal(pending.can_verify, false);
  store.verify(item.id, "reviewer"); // 旧账只记录作者确认。
  const closed = annotationClosure(store.list()[0], facts, viewer);
  assert.equal(closed.can_resolve, false);
  assert.equal(closed.can_override_verify, false);
  assert.equal(store.list()[0].resolution, undefined);
});


test("责任人直接确认无需重复填写结论，也不伪造 Agent 回执", () => {
  const { store } = fixture();
  const decision = store.add({ author: "reviewer", artifact: TASK_REQUIREMENT_ARTIFACT,
    file: "需求原文", line: 1, anchor: "同步", note: "决定超时策略", kind: "doc", route: "owner_decision", assignee: "owner" });
  store.replyAsOwner(decision.id, "owner", "超时重试两次");
  assert.throws(() => store.resolveAsOwner(decision.id, "owner", { revision: 0, outcome: "fixed", reason: "" }), /修复答复/);
  const closed = store.resolveAsOwner(decision.id, "owner", { revision: 0, outcome: "answered", reason: "" });
  assert.equal(closed.status, "verified");
  assert.equal(closed.resolution?.by, "owner");
  assert.equal(store.list().find((a) => a.id === decision.id)?.response, undefined);
});


test("需求侧旧返工草稿仍需责任人处置，兼容读取不改写旧账或 Issue 语义", () => {
  const { path, store, item } = fixture();
  store.reopen(item.id, "reviewer");
  assert.equal(store.list()[0].needs_owner_closure, undefined);
  const historyLength = store.history().length;
  const migrated = new AnnotationStore(path, true);
  assert.equal(migrated.list()[0].needs_owner_closure, true);
  assert.equal(migrated.history().length, historyLength, "兼容读取不改账");
  assert.equal(migrated.requestWithdrawal(item.id, "reviewer").status, "draft");
  assert.equal(blockingAnnotations(migrated.list(), "owner").length, 1);
  migrated.resolveAsOwner(item.id, "owner", { revision: 1, outcome: "not_adopted", reason: "核对原意见后不再调整" });
  assert.equal(migrated.list()[0].status, "verified");
});


test("责任人直接确认当前 fixed 回执，无需重复填写理由，重读后保持闭环", () => {
  const { path, store, item } = fixture();
  store.respond(item.id, { outcome: "fixed", summary: "已补超时处理", evidence: ["requirement.md:1"] });
  const decision = { revision: 0, outcome: "fixed" as const, reason: "" };
  store.resolveAsOwner(item.id, "owner", decision);
  store.resolveAsOwner(item.id, "owner", decision);
  const saved = new AnnotationStore(path).list()[0];
  assert.equal(saved.status, "verified");
  assert.equal(saved.resolution?.by, "owner");
  assert.equal(saved.response?.summary, "已补超时处理");
  assert.equal(blockingAnnotations([saved], "owner").length, 0);
});


for (const artifact of [TASK_REQUIREMENT_ARTIFACT, "diff", "design.md"]) {
  test(`${artifact}：统一记下、责任人答复闭环、返工和删除权限`, async () => {
    const service = new TaskService({ dataDir: mkdtempSync(join(tmpdir(), "owner-policy-")),
      provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
    try {
      const task = service.create("核对接口", { account: "owner" });
      const state = (service as any).tasks.get(task.id);
      state.summary.status = "waiting_for_human";
      const store = (service as any).annotations(state) as AnnotationStore;
      const own = service.addAnnotation(task.id, { author: "reviewer", artifact,
        file: "spec.md", line: 1, anchor: "核对接口", note: "补充重试说明", kind: "doc", route: "owner_reply" });
      for (const actor of ["reviewer", "admin"]) {
        await assert.rejects(service.sendAnnotations(task.id, [own.id], actor), AnnotationPermissionError);
        assert.throws(() => service.dropAnnotation(task.id, own.id, actor), AnnotationPermissionError);
        await assert.rejects(service.replyToAnnotation(task.id, own.id, actor, "答复"), AnnotationPermissionError);
      }
      assert.throws(() => service.verifyAnnotation(task.id, own.id, "owner"), /先交给 Agent/);
      await service.replyToAnnotation(task.id, own.id, "owner", "本轮不修改，原因是已有接口约定");
      assert.equal(service.verifyAnnotation(task.id, own.id, "owner").resolution?.outcome, "answered");
      await assert.rejects(service.reopenAnnotation(task.id, own.id, "owner", 0), /已闭环/);
      assert.equal(store.list()[0].status, "verified");
      const delegated = service.addAnnotation(task.id, { author: "owner", artifact,
        file: "spec.md", line: 1, anchor: "核对接口", note: "补充超时说明", kind: "doc", route: "owner_reply" });
      const sent = await service.sendAnnotations(task.id, [delegated.id], "owner", false, false, "保持现有接口兼容");
      assert.match(sent.text, /补充超时说明[\s\S]*责任人补充（owner）：保持现有接口兼容/);
      const delivered = store.list().find((row) => row.id === delegated.id)!;
      assert.equal(delivered.note, "补充超时说明");
      assert.equal(delivered.agent_context?.text, "保持现有接口兼容");
      assert.equal(store.list().find((row) => row.id === delegated.id)?.agent_assigned, true);
      assert.throws(() => service.dropAnnotation(task.id, delegated.id, "owner"), /不能删除/);
      store.respond(delegated.id, { outcome: "fixed", summary: "已经补齐超时处理", evidence: ["spec.md:1"] });
      await service.reopenAnnotation(task.id, delegated.id, "owner", 0);
      assert.doesNotMatch(renderAnnotations([store.list().find((row) => row.id === delegated.id)!], "test"), /保持现有接口兼容/, "旧轮补充不应默默带入新一轮");
      assert.equal(store.list().find((row) => row.id === delegated.id)?.agent_assigned, undefined);
      await service.replyToAnnotation(task.id, delegated.id, "owner", "重新核对后，维持原有约定");
      assert.equal(service.verifyAnnotation(task.id, delegated.id, "owner").status, "verified");
      await assert.rejects(service.reopenAnnotation(task.id, delegated.id, "owner", 1), /已闭环/);
    } finally { await service.shutdown(); }
  });
}
