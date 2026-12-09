import { DeliveryOutbox } from "../src/deliveryOutbox.ts";
import { projectKernelFeedback } from "../src/feedbackProjection.ts";
import { trackTaskHostToolWrite } from "../src/taskServiceHelpers.ts";
import { confirmMrReplyResolutions, projectTsFeedbackReply } from "../src/taskTsFeedbackReply.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { FakeGitPlatform } from "../src/gitPlatform.ts";
import { askMrDescription, MR_DESCRIPTION_STEP } from "../src/mrDescription.ts";
import { continueRetainedSession } from "../src/hostSessionContinuity.ts";
import { consumeQueuedInterventions } from "../src/taskInterventionRuntime.ts";
import { openCompletedRequirementReview } from "../src/requirementPlanSubmission.ts";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bootstrapTsRequirementFlow,
  closeTsDelivery,
  checkTsStageConfirmation, prepareTsStageQuestion, projectTsRequirementProgress,
  createRequirementFlowTools, createTsAnalysisOutputTool,
  isTsRequirementFlowEnabled,
  isTsRequirementFlowWorkspace,
  usesTsRequirementFlow, inferTaskFlowEngine, initializeNextTsDelivery, openTsFeedbackBatch, recordTsFeedbackResult,
  readReviewEvidenceRecords,
  readTsFlowState,
  recordTsPipelineEvidence,
  recordTsPublishedPush,
  renderStageGuidance,
  TS_REQUIREMENT_STAGES,
  writeTsFlowState,
  type TsRequirementStep,
} from "../src/requirementFlowEngine.ts";
import { HumanGate } from "../src/humanGate.ts";
import { parseReviewReplies } from "../src/deliveryOutbox.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { collectReportEvidence } from "../src/deliveryReportEvidence.ts";
import { listArtifactDocuments, readArtifact } from "../src/artifacts.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { TaskService } from "../src/taskService.ts";
import { createTaskHostTools, finishTaskHostOperation, TaskHostLedger } from "../src/taskHostTools.ts";
import {
  inspectKernelDeliveryReady,
  inspectKernelPosition,
  inspectKernelTaskCompletion,
} from "../src/terminalAttestation.ts";
import { closeKernelWorkspaceFeedback, correctKernelTicket, openKernelFeedback } from "../src/kernelDelivery.ts";
import { importExternalReviews } from "../src/externalReviewInbox.ts";
import { FeedbackStore } from "../src/feedbackStore.ts";

function makeTempGitRepo(): { root: string; repo: string; workspace: string } {
  const root = mkdtempSync(join(tmpdir(), "mfc-ts-flow-"));
  const workspace = join(root, "task-ws");
  const repo = join(workspace, "repo");
  mkdirSync(repo, { recursive: true });
  execFileSync("git", ["init", "-b", "main"], { cwd: repo, stdio: "ignore" });
  execFileSync("git", ["config", "user.name", "dev"], { cwd: repo, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "dev@local.dev"], { cwd: repo, stdio: "ignore" });
  writeFileSync(join(repo, "math.js"), "export const add = (a, b) => a + b;\n", "utf8");
  execFileSync("git", ["add", "math.js"], { cwd: repo, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "init"], { cwd: repo, stdio: "ignore" });
  return { root, repo, workspace };
}

test("isTsRequirementFlowEnabled defaults to MFC_AGENT_ENGINE=icode and respects explicit override", () => {
  assert.equal(isTsRequirementFlowEnabled({}), false);
  assert.equal(isTsRequirementFlowEnabled({ MFC_AGENT_ENGINE: "icode" }), true);
  assert.equal(isTsRequirementFlowEnabled({ MFC_AGENT_ENGINE: "icode", MFC_TS_FLOW: "0" }), false);
  assert.equal(isTsRequirementFlowEnabled({ MFC_AGENT_ENGINE: "pi", MFC_TS_FLOW: "1" }), true);
});

test("bootstrapTsRequirementFlow accepts AR ticket, auto-creates branch, and starts directly at grill", async () => {
  const { root, repo } = makeTempGitRepo();
  try {
    const boot = await bootstrapTsRequirementFlow({
      cwd: repo,
      taskId: "task-ar-1",
      ticket: "AR20261204009",
      badge: "dev",
      baseline: "main",
      requirementDoc: ".mae-flow-requirement.md",
      utGenerationMethod: "仓内既有写法",
      executionContract: { host: "cloud", compile: "pipeline", ut_run: "pipeline", codecheck: "pipeline", continuous_review: true },
    });

    assert.equal(boot.state.engine, "ts");
    assert.equal(boot.state.current, "grill");
    assert.equal(boot.state.config.单号, "AR20261204009");
    assert.equal(boot.state.config.单号类型, "feat");
    assert.equal(boot.state.config.分支名, "main_dev_AR20261204009");
    assert.equal(isTsRequirementFlowWorkspace(repo), true);

    const branch = execFileSync("git", ["branch", "--show-current"], { cwd: repo, encoding: "utf8" }).trim();
    assert.equal(branch, "main_dev_AR20261204009");

    const pulseText = readFileSync(join(repo, ".mae-flow-work", "panel-pulse.js"), "utf8");
    assert.match(pulseText, /"step":"grill"/);
    assert.match(pulseText, /"phase":"澄清需求"/);
    assert.ok(!boot.guidance.includes("mae-flow.py current"));
    assert.ok(boot.guidance.includes("advance_stage"));
    assert.ok(boot.guidance.includes("record_review_evidence"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const confirmationOptions = {
  open: ["Spec定义无需再调整，确认进入写设计", "Spec定义仍需调整（按当前检视意见修改）"],
  story: ["Story 与实施设计无需再调整，确认进入写代码", "Story 或实施设计仍需调整（按当前检视意见修改）"],
};

function createStageCard(gate: HumanGate, taskId: string, cwd: string, callId: string) {
  const state = readTsFlowState(cwd)!;
  const step = state.current as "open" | "story";
  return gate.createWaiting({ taskId, callId, step: TS_REQUIREMENT_STAGES[step].title,
    questionInput: prepareTsStageQuestion(state, { questions: [{ question: "请核对实际文档", options: confirmationOptions[step] }] }) });
}

function approveStage(gate: HumanGate, taskId: string, cwd: string, callId: string) {
  const card = createStageCard(gate, taskId, cwd, callId);
  gate.resolve(card.waiting_id, { stateVersion: card.state_version, decidedBy: "dev",
    decision: confirmationOptions[readTsFlowState(cwd)!.current as "open" | "story"][0],
    continuation: { stage_decision: "approve" } });
}

test("advance_stage enforces stage order & artifact prerequisites, and transitions to external_verify", async () => {
  const { root, repo, workspace } = makeTempGitRepo();
  try {
    await bootstrapTsRequirementFlow({
      cwd: repo,
      taskId: "task-ar-2",
      ticket: "AR20261204010",
      badge: "dev",
      baseline: "main",
      requirementDoc: ".mae-flow-requirement.md",
      utGenerationMethod: "仓内既有写法",
      executionContract: { host: "cloud", compile: "pipeline", ut_run: "pipeline", codecheck: "pipeline", continuous_review: true },
    });
    const eventLog = new EventLog(join(workspace, "events.jsonl"));
    const stageHandoffs: Array<{ from: string; to: string }> = [];
    const gate = new HumanGate(join(workspace, "waiting.json"));
    const [advanceStage, recordReview] = createRequirementFlowTools({
      ...{ eventLog }, // 旧宿主附带事件账时，登记检视也应只写检视记录。
      cwd: repo, workspace,
      taskId: "task-ar-2",
      checkStageConfirmation: (step, generation) => checkTsStageConfirmation(gate.all(), step, generation, actor => actor === "dev"),
      onStageAdvanced: (_state, from, to) => {
        stageHandoffs.push({ from, to });
      },
    });

    // Illegal jump grill -> build must fail
    const badJump = await advanceStage.execute("c1", { target: "build", summary: "skip" });
    assert.equal(badJump.isError, true);

    const workDir = join(repo, ".mae-flow-work", "AR20261204010");
    const toOpenArgs = { target: "open", summary: "完成调研与质询" } as const;
    const missingGrill = await advanceStage.execute("grill-empty", toOpenArgs);
    assert.equal(missingGrill.isError, true);
    assert.match(missingGrill.content[0].text, /survey\.md[\s\S]*decisions\.md/);
    writeFileSync(join(workDir, "survey.md"), "# 代码勘察\nmath.js 导出算术函数\n");
    const missingDecisions = await advanceStage.execute("grill-no-decisions", toOpenArgs);
    assert.equal(missingDecisions.isError, true);
    assert.match(missingDecisions.content[0].text, /decisions\.md/);
    assert.doesNotMatch(missingDecisions.content[0].text, /survey\.md/);
    writeFileSync(join(workDir, "decisions.md"), "# 澄清结论\n支持整数相减\n");
    const toOpen = await advanceStage.execute("c3", toOpenArgs);
    assert.equal(toOpen.isError, false);
    assert.equal(readTsFlowState(repo)?.current, "open");
    assert.match(toOpen.content[0]?.text ?? "", /【独立轮次交接】/);
    assert.doesNotMatch(toOpen.content[0].text, /AC-01/, "下一阶段指引交给独立新轮次");
    assert.equal(TS_REQUIREMENT_STAGES.open.phase, "定规格");
    assert.match(readFileSync(join(repo, ".mae-flow-work", "panel-pulse.js"), "utf8"), /"phase":"定规格"/);
    const specGuidance = renderStageGuidance(readTsFlowState(repo)!);
    assert.match(specGuidance, /触发条件或输入 → 预期业务行为/);
    assert.match(specGuidance, /AC-01/);
    assert.doesNotMatch(specGuidance, /EARS|THE SYSTEM SHALL/);

    // open -> story requires spec.md
    const missingSpec = await advanceStage.execute("c4", { target: "story", summary: "no spec yet" });
    assert.equal(missingSpec.isError, true);
    assert.match(missingSpec.content[0].text, /spec\.md/);

    writeFileSync(join(workDir, "spec.md"), " \n\t");
    const blankSpec = await advanceStage.execute("blank-spec", { target: "story", summary: "空白 Spec" });
    assert.equal(blankSpec.isError, true);
    assert.match(blankSpec.content[0].text, /spec\.md/);
    writeFileSync(join(workDir, "spec.md"), "# Spec\nAC-01 输入 5 和 3 时返回差值 2\n", "utf8");
    const missingApproval = await advanceStage.execute("unapproved-spec", { target: "story", summary: "规范已写好" });
    assert.equal(missingApproval.isError, true);
    assert.match(missingApproval.content[0].text, /AskUserQuestion.*责任人/);
    approveStage(gate, "task-ar-2", repo, "spec-approval");
    assert.equal(projectTsRequirementProgress(readTsFlowState(repo)!).current_index, 2);
    const toStory = await advanceStage.execute("c5", { target: "story", summary: "Spec 已确认" });
    assert.equal(toStory.isError, false);
    assert.equal(readTsFlowState(repo)?.current, "story");

    const toBuildArgs = { target: "build", summary: "Story 已确认" } as const;
    const missingDesign = await advanceStage.execute("story-empty", toBuildArgs);
    assert.equal(missingDesign.isError, true);
    assert.match(missingDesign.content[0].text, /story\.md[\s\S]*implementation\.md/);
    writeFileSync(join(workDir, "story.md"), "# Story\n4+1 视图与测试设计\n", "utf8");
    const missingImplementation = await advanceStage.execute("story-no-implementation", toBuildArgs);
    assert.equal(missingImplementation.isError, true);
    assert.match(missingImplementation.content[0].text, /implementation\.md/);
    assert.doesNotMatch(missingImplementation.content[0].text, /story\.md/);
    writeFileSync(join(workDir, "implementation.md"), "# 实施设计\nmath.js 增加 subtract 函数\n");
    const beforeApproval = await advanceStage.execute("unapproved-design", toBuildArgs);
    assert.equal(beforeApproval.isError, true);
    assert.match(beforeApproval.content[0].text, /AskUserQuestion.*责任人/);
    approveStage(gate, "task-ar-2", repo, "story-approval");
    const toBuild = await advanceStage.execute("c7", toBuildArgs);
    assert.equal(toBuild.isError, false);
    assert.equal(readTsFlowState(repo)?.current, "build");

    const toVerifyArgs = { target: "external_verify", summary: "编码提交完成" } as const;
    const noCommits = await advanceStage.execute("build-no-commits", toVerifyArgs);
    assert.equal(noCommits.isError, true);
    assert.match(noCommits.content[0].text, /相对基线 main 没有新增提交/);
    writeFileSync(join(repo, "math.js"), "export const add = (a, b) => a + b;\nexport const subtract = (a, b) => a - b;\n", "utf8");
    const dirty = await advanceStage.execute("build-dirty", toVerifyArgs);
    assert.equal(dirty.isError, true);
    assert.match(dirty.content[0].text, /math\.js.*git commit/);
    execFileSync("git", ["add", "math.js"], { cwd: repo, stdio: "ignore" });
    const staged = await advanceStage.execute("build-staged", toVerifyArgs);
    assert.equal(staged.isError, true);
    assert.match(staged.content[0].text, /math\.js.*git commit/);
    execFileSync("git", ["commit", "-m", "[AR20261204010][feat] add subtract"], { cwd: repo, stdio: "ignore" });
    const headSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();

    const toVerify = await advanceStage.execute("c9", toVerifyArgs);
    assert.equal(toVerify.isError, false);
    assert.equal(readTsFlowState(repo)?.current, "external_verify");
    assert.deepEqual(stageHandoffs, [
      { from: "grill", to: "open" },
      { from: "open", to: "story" },
      { from: "story", to: "build" },
      { from: "build", to: "external_verify" },
    ]);

    const pos = inspectKernelPosition(repo, join(process.cwd(), "kernel"));
    assert.equal(pos.kind, "external_verify");

    await recordReview.execute("c8", {
      kind: "design_consistency_review",
      verdict: "clear",
      summary: "实现与 Spec/Story 全部一致，单测 6/6 通过",
    });

    assert.deepEqual(eventLog.replay().filter(event => ["agent_spawned", "agent_finished"].includes(event.kind)), []);
    // Verify review-evidence.jsonl and collectReportEvidence sees design review with ZERO missing-review limitation
    // Also place stale pre-Grill overall-story.md / chain-plan.md / unit-brief.md / business-modules/INDEX.md to verify deduplication!
    writeFileSync(join(workspace, "chain-plan.md"), "# Stale pre-grill analysis plan\n", "utf8");
    writeFileSync(join(workspace, "unit-brief.md"), "# Fake unit 1/1 brief\n", "utf8");
    mkdirSync(join(workspace, "overall-story", "revisions"), { recursive: true });
    writeFileSync(join(workspace, "overall-story", "revisions", "v1.md"), "# Stale pre-grill analysis plan\n", "utf8");
    writeFileSync(join(workspace, "overall-story", "current.json"), JSON.stringify({ current: "v1" }), "utf8");
    mkdirSync(join(repo, ".mae-flow-work", "business-modules"), { recursive: true });
    writeFileSync(join(repo, ".mae-flow-work", "business-modules", "INDEX.md"), "# internal index\n", "utf8");

    const listed = listArtifactDocuments(repo, { taskMaterialRoot: workspace, singleUnitDelivery: true }).map((d) => d.name);
    assert.ok(listed.includes("AR20261204010/story.md"));
    assert.ok(listed.includes("AR20261204010/spec.md"));
    assert.ok(!listed.some((n) => n.includes("INDEX.md")), `INDEX.md leaked: ${listed}`);
    assert.ok(!listed.includes("task-materials/unit-brief.md"));
    assert.ok(!listed.includes("task-materials/chain-plan.md"));
    assert.ok(!listed.includes("task-materials/overall-story.md"));
    // Historical annotation link to chain-plan.md remains readable via readArtifact even though hidden from sidebar list
    assert.ok(readArtifact(repo, "task-materials/chain-plan.md", { taskMaterialRoot: workspace, singleUnitDelivery: true })?.content);

    const reviews = readReviewEvidenceRecords(repo, "AR20261204010", workspace);
    assert.equal(reviews.length, 1);
    const reportEvidence = await collectReportEvidence(repo, {
      id: "task-ar-2",
      workspace,
      ticket: "AR20261204010",
    } as any);
    assert.ok(reportEvidence.records.some((r) => r.id.startsWith("design-review:")));
    assert.ok(reportEvidence.records.some((r) => r.source === "AR20261204010/spec.md"));
    assert.ok(reportEvidence.records.some((r) => r.source === "AR20261204010/story.md"));
    assert.ok(!reportEvidence.records.some((r) => r.source === "task-materials/chain-plan.md"));
    assert.ok(!reportEvidence.records.some((r) => r.source === "task-materials/overall-story.md"));
    assert.ok(!reportEvidence.limitations.includes("未取得本轮独立设计检视结论。"));

    // Complete host pipeline + merge lifecycle purely in TS (zero Python CLI)
    recordTsPublishedPush(repo, { sha: headSha, ref: "refs/heads/main_dev_AR20261204010", remote: "origin" });
    const verdict = recordTsPipelineEvidence({
      cwd: repo, workspace, taskId: "task-ar-2",
      sha: headSha,
      status: "success",
      checks: [
        { name: "BUILD", status: "success" },
        { name: "UT", status: "success" },
        { name: "CODECHECK", status: "success" },
      ],
    });
    assert.equal(verdict?.verdict, "PASS");
    assert.equal(readTsFlowState(repo)?.current, "delivery_watch");

    const ready = inspectKernelDeliveryReady(repo, join(process.cwd(), "kernel"), true, {
      workspace,
      taskId: "task-ar-2",
    });
    assert.equal(ready.complete, true, ready.reason);

    closeTsDelivery({ cwd: repo, workspace, taskId: "task-ar-2", mrId: 8, sha: headSha, eventId: `mr-merged:task-ar-2:${headSha}` });
    const completed = inspectKernelTaskCompletion(repo, join(process.cwd(), "kernel"), true, {
      workspace, expectedMr: { id: 8 },
      taskId: "task-ar-2",
    });
    assert.equal(completed.complete, true, completed.reason);
    assert.equal(existsSync(join(workspace, "host-proofs", "review-evidence.jsonl")), true);
    assert.equal(existsSync(join(repo, ".mae-flow-work", "AR20261204010", "review-evidence.jsonl")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

async function flowAt(current: TsRequirementStep, baseline = "main") {
  const fixture = makeTempGitRepo();
  const { repo } = fixture;
  const { state, workDir } = await bootstrapTsRequirementFlow({
    cwd: repo, taskId: "task-rework", ticket: "AR20261204011", badge: "dev", baseline,
    requirementDoc: ".mae-flow-requirement.md", utGenerationMethod: "仓内既有写法", executionContract: {},
  });
  state.current = current;
  writeTsFlowState(repo, state);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
  return { ...fixture, workDir: join(repo, workDir), state, git };
}

for (const [from, to] of [["story", "open"], ["build", "story"], ["feedback_triage", "open"]] as const) {
  test(from + " -> " + to + " requires a reason and hands rework to a new turn", async () => {
    const { root, repo, workDir } = await flowAt(from);
    try {
      const handoffs: Array<[TsRequirementStep, TsRequirementStep]> = [];
      const [advance] = createRequirementFlowTools({
        cwd: repo, taskId: "task-rework",
        checkStageConfirmation: () => ({ ok: true }),
        onStageAdvanced: (_state, from, to) => handoffs.push([from, to]),
      });
      const args = { target: to, summary: "上游需要调整" };
      for (const rework_reason of [undefined, " \t"]) {
        const result = await advance.execute("no-reason", { ...args, rework_reason });
        assert.equal(result.isError, true);
        assert.match(result.content[0].text, /必须填写非空的 rework_reason/);
        assert.equal(readTsFlowState(repo)?.current, from);
        assert.deepEqual(handoffs, []);
      }
      const result = await advance.execute("rework", { ...args, rework_reason: " 补上重复请求的状态处理 " });
      assert.equal(result.isError, false);
      assert.match(result.content[0].text, /【独立轮次交接】/);
      const reworked = readTsFlowState(repo)!;
      assert.equal(reworked.current, to);
      assert.deepEqual(reworked.last_rework, {
        from, to, reason: "补上重复请求的状态处理", at: reworked.last_rework?.at,
      });
      assert.ok(Number.isFinite(Date.parse(reworked.last_rework!.at)));
      assert.deepEqual(reworked.rework_history, [reworked.last_rework]);
      assert.match(renderStageGuidance(reworked), new RegExp("【上游返工背景】由 " + from + " 回退至 " + to + "：补上重复请求的状态处理"));
      assert.deepEqual(handoffs, [[from, to]]);

      if (to === "open") {
        writeFileSync(join(workDir, "spec.md"), "# Spec\nAC-01 重复请求返回原结果\n");
      } else {
        writeFileSync(join(workDir, "story.md"), "# Story\n通过请求 ID 保持幂等\n");
        writeFileSync(join(workDir, "implementation.md"), "# 实施设计\n增加重复请求测试\n");
      }
      const target = to === "open" ? "story" : "build";
      const renewed = await advance.execute("confirmed", { target, summary: "返工内容已确认" });
      assert.equal(renewed.isError, false);
      const advanced = readTsFlowState(repo)!;
      assert.equal(advanced.current, target);
      assert.equal(advanced.last_rework, undefined);
      assert.deepEqual(advanced.rework_history, [reworked.last_rework]);
      assert.doesNotMatch(renderStageGuidance(advanced), /【上游返工背景】/);
      assert.deepEqual(handoffs, [[from, to], [to, target]]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

for (const current of ["build", "feedback_triage"] as const) {
  test(current + " preserves its stage when a push or pipeline result arrives", async () => {
    const { root, repo, git, state } = await flowAt(current);
    try {
      const receipt = { sha: git("rev-parse", "HEAD"), ref: "refs/heads/" + state.config.分支名, remote: "origin" };
      assert.equal(recordTsPublishedPush(repo, receipt)?.current, current);
      assert.equal(recordTsPipelineEvidence({ cwd: repo, sha: receipt.sha, status: "success" })?.verdict, "INCOMPLETE");
      const observed = readTsFlowState(repo)!;
      assert.equal(observed.current, current);
      assert.deepEqual(observed.delivery_loop.published_pushes, [{
        ...receipt, recorded_at: observed.delivery_loop.published_pushes[0]?.recorded_at,
      }]);
      assert.equal(observed.quality.external_verification?.sha, receipt.sha);
      if (current === "feedback_triage") {
        const [advance] = createRequirementFlowTools({ cwd: repo, taskId: "task-rework" });
        const done = await advance.execute("no-changes", { target: "delivery_watch", summary: "反馈已回复，无需改代码" });
        assert.equal(done.isError, false);
        assert.match(done.content[0].text, /由 Cloud 宿主继续等待检视与合入/);
        assert.equal(readTsFlowState(repo)?.current, "delivery_watch");
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test(current + " detects staged and committed runtime files before delivery", async () => {
    const { root, repo, workspace, git } = await flowAt(current);
    try {
      const [advance, review] = createRequirementFlowTools({ cwd: repo, workspace, taskId: "task-rework" });
      if (current === "build") {
        await review.execute("review", { kind: "design_consistency_review", verdict: "clear", summary: "验收用例已覆盖" });
      }
      const input = { target: "external_verify", summary: "已提交本单代码" } as const;
      const path = ".mae-flow-requirement.md";
      writeFileSync(join(repo, path), "本地需求材料\n");
      git("add", path);
      const staged = await advance.execute("runtime-staged", input);
      assert.equal(staged.isError, true);
      assert.match(staged.content[0].text, /\.mae-flow-requirement\.md.*--cached.*保留本地文件/);
      git("commit", "-m", "add runtime file");
      git("commit", "--allow-empty", "-m", "later commit");
      const committed = await advance.execute("runtime-committed", input);
      assert.equal(committed.isError, true);
      assert.match(committed.content[0].text, /\.mae-flow-requirement\.md/);
      git("rm", "--cached", path);
      git("commit", "-m", "remove runtime file from tree");
      assert.equal(git("diff", "--name-only", "main", "HEAD"), "");
      const earlier = await advance.execute("runtime-in-history", input);
      assert.equal(earlier.isError, true);
      assert.match(earlier.content[0].text, /\.mae-flow-requirement\.md/);
      assert.equal(readTsFlowState(repo)?.current, current);
      assert.equal(readFileSync(join(repo, path), "utf8"), "本地需求材料\n");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test("feedback re-verification checks Git hygiene without requiring a new review or commit", async () => {
  const { root, repo, git } = await flowAt("feedback_triage");
  try {
    const [advance] = createRequirementFlowTools({ cwd: repo, taskId: "task-rework" });
    const source = join(repo, "math.js");
    writeFileSync(source, "// 本次反馈改动\n");
    const input = { target: "external_verify", summary: "请求复验" } as const;
    const dirty = await advance.execute("feedback-dirty", input);
    assert.equal(dirty.isError, true);
    assert.match(dirty.content[0].text, /math\.js.*git commit/);
    writeFileSync(source, git("show", "HEAD:math.js") + "\n");
    const clean = await advance.execute("feedback-clean", input);
    assert.equal(clean.isError, false, clean.content[0].text);
    assert.equal(readTsFlowState(repo)?.current, "external_verify");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("task_control pushes the working branch during build and feedback without raising a card", async t => {
  const { root, repo, state, git } = await flowAt("build");
  const bare = join(root, "remote.git");
  git("init", "--bare", bare);
  const service = new TaskService({
    dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    host: { kernelRoot: join(process.cwd(), "kernel"), repoPath: bare },
    delivery: { platformUrl: "http://platform.invalid" },
  });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("发布阶段性提交", { account: "dev", baseline: "main" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  const internals = service as unknown as {
    pollPipeline: typeof service["pollPipeline"];
    tryDeliver: typeof service["tryDeliver"];
    ensureMergeWatch: typeof service["ensureMergeWatch"];
  };
  const observe = t.mock.method(internals, "pollPipeline", async () => undefined);
  const deliver = t.mock.method(internals, "tryDeliver", async () => undefined);
  t.mock.method(internals, "ensureMergeWatch", () => undefined);
  for (const stage of ["build", "feedback_triage"] as const) {
    task.summary.status = "running";
    writeTsFlowState(repo, { ...readTsFlowState(repo)!, current: stage });
    if (stage === "feedback_triage") task.summary.delivery!.mr_id = 18;
    writeFileSync(join(repo, "math.js"), "// " + stage + "\n");
    git("add", "math.js");
    git("commit", "-m", "update " + stage);
    const host = {
      ...service["taskHostRuntime"](task),
      allowPush: async () => true, preparePush: undefined,
      push: async (branch: string, sha: string) => {
        const ref = "refs/heads/" + branch;
        git("push", "--quiet", bare, sha + ":" + ref);
        assert.equal(git("--git-dir", bare, "rev-parse", ref), sha);
        assert.equal(branch, state.config.分支名);
        return { sha, remote: "origin", ref };
      },
    };
    const push = createTaskHostTools(host).find(item => item.name === "task_control")!;
    const request = await push.execute("push-" + stage, { action: "push", reason: "发布已提交的本阶段改动" },
      undefined, undefined, {} as Parameters<typeof push.execute>[4]);
    assert.equal(request.isError, false);
    assert.equal(await finishTaskHostOperation(host), true);
    assert.match(task.pendingMainSteers?.at(-1) ?? "", /已发布到远端/);
    assert.equal(task.summary.waiting, undefined);
    assert.deepEqual(task.humanGate.all(), []);
    const latest = readTsFlowState(repo)!;
    assert.equal(latest.current, stage);
    assert.equal(latest.delivery_loop.published_pushes.at(-1)?.sha, git("rev-parse", "HEAD"));
  }
  assert.equal(deliver.mock.callCount(), 0);
  assert.equal(observe.mock.callCount(), 2);
});

test("task_feedback_reply records a TS feedback batch before returning to merge watch", async t => {
  const { root, repo } = await flowAt("delivery_watch");
  const service = new TaskService({
    dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    host: { kernelRoot: join(process.cwd(), "kernel"), repoPath: repo, continuousReview: true },
  });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("核对流水线反馈", { account: "dev", baseline: "main" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  task.summary.status = "running";
  const batch = service["openFeedbackBatch"](task, "scope", [{
    id: "owner-review", kind: "scope", source: "scope", source_id: "owner-review", source_revision: 0,
    summary: "核对重复请求是否重复保存", verification: "manual",
  }]);
  assert.equal(readTsFlowState(repo)?.current, "feedback_triage");
  const tools = createTaskHostTools(service["taskHostRuntime"](task));
  assert.equal(tools.some(tool => tool.name === "task_feedback_result"), false);
  const tool = tools.find(item => item.name === "task_feedback_reply")!;
  const result = await tool.execute("feedback-reply", {
    annotation_id: batch.items[0].id, outcome: "not_fixed", summary: "确认原有逻辑只保存一次",
  }, undefined, undefined, {} as Parameters<typeof tool.execute>[4]);
  assert.equal(result.isError, false);
  const receipt = result.content[0];
  assert.equal(receipt.type, "text");
  assert.match(receipt.text, /本条已登记/);
  const advance = createRequirementFlowTools({ cwd: repo, taskId: summary.id })[0];
  const done = await advance.execute("feedback-done", { target: "delivery_watch", summary: "无需代码改动" });
  assert.equal(done.isError, false);
  assert.equal(service["recordActiveFeedbackResult"](task), undefined);
  const flow = readTsFlowState(repo)!;
  assert.equal(flow.delivery_loop.active_batch, undefined);
  assert.equal(flow.delivery_loop.history.at(-1)?.batch_id, batch.batch_id);
  assert.equal(flow.current, "delivery_watch");
});

for (const status of ["await_merge", "verifying"] as const) {
  test(`intervene in ${status} queues selected annotations for the main session on the existing MR`, async t => {
    const { root, repo } = await flowAt("delivery_watch");
    const service = new TaskService({
      dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
      host: { kernelRoot: join(process.cwd(), "kernel"), repoPath: repo, continuousReview: true },
    });
    t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
    const summary = service.create("核对已创建的 MR", { account: "dev", baseline: "main" });
    const task = service["tasks"].get(summary.id)!;
    task.summary.flow_engine = "ts";
    task.cwd = repo;
    task.summary.status = status;
    const mrUrl = "https://platform.invalid/merge_requests/7";
    task.summary.delivery = { ...task.summary.delivery, mr_id: 7, mr_url: mrUrl, mr_state: "打开" };
    const addNote = (note: string) => service.addAnnotation(summary.id, {
      author: "dev", artifact: "__workspace_diff__", file: "math.js", line: 1,
      anchor: "export const add", kind: "code", route: "owner_reply", note,
    });
    const selected = addNote("请补整数溢出的回归测试");
    const draft = addNote("文档意见先保留在草稿");

    const consultation = await service.intervene(summary.id, { text: "只查询流水线进度" }, "dev");
    assert.deepEqual(consultation.sent_annotation_ids, []);
    assert.equal(readTsFlowState(repo)?.current, "delivery_watch");
    assert.equal(readTsFlowState(repo)?.delivery_loop.active_batch, undefined);

    // Keep the fixture on the original MR while the subsequent request is made.
    task.summary.status = status;
    const instruction = "只增加测试，复用现有 MR";
    const intervention = { text: instruction, annotation_ids: [selected.id] };
    const submitted = await service.intervene(summary.id, intervention, "dev");
    assert.deepEqual(submitted.sent_annotation_ids, [selected.id]);
    assert.equal(submitted.task.delivery?.mr_url, mrUrl);
    assert.equal(readTsFlowState(repo)?.current, "delivery_watch");
    assert.equal(readTsFlowState(repo)?.delivery_loop.active_batch, undefined);
    const entry = service.listInterventionQueue(summary.id).find(item => item.annotation_ids.includes(selected.id))!;
    assert.match(entry.text, /只增加测试，复用现有 MR/);
    assert.match(entry.text, /math\.js:1 → 请补整数溢出的回归测试/);
    const notes = service.listAnnotations(summary.id).items;
    assert.equal(notes.find(note => note.id === selected.id)?.status, "draft");
    assert.equal(notes.find(note => note.id === selected.id)?.agent_assigned, true);
    assert.equal(notes.find(note => note.id === draft.id)?.agent_assigned, undefined);
    service.cancelQueuedIntervention(summary.id, entry.id, "dev");
    const canceled = service.listAnnotations(summary.id).items.find(note => note.id === selected.id)!;
    assert.equal(canceled.status, "draft");
    assert.ok(!canceled.agent_assigned);
    assert.ok(!canceled.sent_at);
    assert.equal(service.listInterventionQueue(summary.id).some(item => item.id === entry.id), false);

  });
}

test("rework needs a new approval and the latest card controls the stage", async t => {
  const { root, repo, workDir, workspace } = await flowAt("story");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(workDir, "story.md"), "# Story");
  writeFileSync(join(workDir, "implementation.md"), "# 实施设计");
  const taskId = "task-rework-fresh";
  const gate = new HumanGate(join(workspace, "waiting.json"));
  const [advance] = createRequirementFlowTools({ cwd: repo, taskId,
    checkStageConfirmation: (step, generation) => checkTsStageConfirmation(gate.all(), step, generation, actor => actor === "dev"),
  });
  const args = { target: "build", summary: "设计已确认" } as const;
  approveStage(gate, taskId, repo, "old");
  const pending = createStageCard(gate, taskId, repo, "latest");
  assert.equal((await advance.execute("waiting", args)).isError, true);
  gate.supersede(pending.waiting_id, { stateVersion: pending.state_version, notes: "方案仍待核对" });
  assert.equal((await advance.execute("superseded", args)).isError, true);
  approveStage(gate, taskId, repo, "initial-approval");
  assert.equal((await advance.execute("build", args)).isError, false);
  assert.equal((await advance.execute("back", { target: "story", summary: "重新设计", rework_reason: "接口变化" })).isError, false);
  assert.equal((await advance.execute("stale", args)).isError, true);
  approveStage(gate, taskId, repo, "rework-approval");
  assert.equal((await advance.execute("build-again", args)).isError, false);
  assert.equal(readTsFlowState(repo)?.current, "build");
});

test("TS pipeline evidence preserves failed jobs and distinguishes missing checks", async t => {
  const { root, repo, git, state } = await flowAt("external_verify");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const report = (checks: Array<{ dimension: string; status: string }>) => recordTsPipelineEvidence({
    cwd: repo, sha: git("rev-parse", "HEAD"), status: "success", checks,
  })!;
  const compile = { dimension: "COMPILE", status: "passed" };
  const ut = { dimension: "UT", status: "passed" };
  const codecheck = { dimension: "CODECHECK", status: "passed" };
  const red = report([{ ...compile, status: "failed" }, compile, ut, codecheck]);
  assert.equal(red.verdict, "RED");
  assert.equal(red.checks.COMPILE.status, "failed");
  const incomplete = report([compile, { ...compile, status: "skipped" }, ut]);
  assert.equal(incomplete.verdict, "INCOMPLETE");
  assert.equal(incomplete.checks.COMPILE.status, "unknown");
  assert.equal(incomplete.checks.CODECHECK, undefined);
  assert.equal(report([compile, ut, codecheck, { dimension: "publish", status: "pending" }]).verdict, "INCOMPLETE");
  assert.equal(report([compile, ut, codecheck]).verdict, "PASS");
  writeTsFlowState(repo, { ...state, execution_contract: { compile: "pipeline", ut_run: "local" } });
  assert.equal(report([compile]).verdict, "PASS");
});

test("an initialized Python flow keeps its engine while new tasks can select TS", t => {
  const { root, repo } = makeTempGitRepo();
  const saved = process.env.MFC_TS_FLOW;
  process.env.MFC_TS_FLOW = "1";
  t.after(() => {
    if (saved === undefined) delete process.env.MFC_TS_FLOW; else process.env.MFC_TS_FLOW = saved;
    rmSync(root, { recursive: true, force: true });
  });
  assert.equal(usesTsRequirementFlow(repo), true);
  const path = join(repo, ".mae-flow.json");
  writeFileSync(path, JSON.stringify({ current: "build", config: { 单号: "AR1234" } }));
  assert.equal(usesTsRequirementFlow(repo), false);
  writeFileSync(path, JSON.stringify({ engine: "python", current: "build" }));
  assert.equal(usesTsRequirementFlow(repo), false);
  writeFileSync(path, JSON.stringify({ schema: "mae-flow-ts/1", engine: "ts", current: "build", config: {}, quality: {}, delivery_loop: { history: [] } }));
  process.env.MFC_TS_FLOW = "0";
  assert.equal(usesTsRequirementFlow(repo), true);
});

test("TS owner decisions close feedback idempotently and ticket correction stays on TS paths", async t => {
  const { root, repo, workspace, git, state } = await flowAt("delivery_watch");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = { host: { kernelRoot: join(root, "missing-kernel"), python: "/missing-python" },
    cwd: repo, taskId: "task-rework", workspace };
  const sha = git("rev-parse", "HEAD");
  const item = { id: "feedback-1", source: "workspace", source_id: "note-1", source_revision: 0,
    kind: "code", summary: "核对变更", verification: "owner" };
  openKernelFeedback({ ...input, batch: {
    schema: "mae-flow-feedback-batch/1", batch_id: "active", task_id: input.taskId,
    opened_at: new Date().toISOString(), base_sha: sha, items: [item],
  } });
  const live = readTsFlowState(repo)!;
  live.delivery_loop.batches = [
    { ...live.delivery_loop.active_batch!, batch_id: "older", status: "awaiting_verification" },
    { ...live.delivery_loop.active_batch!, batch_id: "pipeline", items: [{ ...item, source: "pipeline" }] },
  ];
  writeTsFlowState(repo, live);
  const closure = { ...input, batchIds: ["active", "older", "pipeline"] };
  assert.equal(closeKernelWorkspaceFeedback(closure).idempotent, false);
  assert.equal(closeKernelWorkspaceFeedback(closure).idempotent, true);
  const closed = readTsFlowState(repo)!;
  assert.equal(closed.current, "delivery_watch");
  assert.equal(closed.delivery_loop.active_batch, undefined);
  assert.equal(closed.delivery_loop.history.at(-1)?.status, "closed");
  assert.deepEqual(closed.delivery_loop.batches?.map(batch => batch.status), ["closed", "repairing", "closed"]);
  assert.deepEqual(closed.delivery_loop.close_events.map(event => event.event_id), [
    "feedback-owner-closed:older", "feedback-owner-closed:active",
  ]);
  const correction = { ...input, correction: {
    old_ticket: state.config.单号, ticket: "AR20261208001", old_branch: state.config.分支名, branch: "main_dev_AR20261208001",
  } };
  assert.equal(correctKernelTicket(correction).idempotent, false);
  assert.equal(correctKernelTicket(correction).idempotent, true);
  const corrected = readTsFlowState(repo)!;
  assert.equal(corrected.ticket, correction.correction.ticket);
  assert.equal(corrected.config.单号, correction.correction.ticket);
  assert.equal(corrected.config.分支名, correction.correction.branch);
  assert.deepEqual(corrected.delivery_loop.close_events, closed.delivery_loop.close_events);
});

test("#684 TS external_verify with a pushed new SHA waits for its own pipeline record", async t => {
  const { root, repo, git } = await flowAt("external_verify");
  const service = new TaskService({
    dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo, continuousReview: true },
    delivery: { platformUrl: "http://127.0.0.1:1" },
  });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("等待本次流水线", { account: "dev", baseline: "main" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  const head = git("rev-parse", "HEAD");
  const old = "a".repeat(40);
  task.summary.status = "running";
  const state = readTsFlowState(repo)!;
  state.quality.external_verification = { sha: old, verdict: "PASS", required: [], checks: {}, recorded_at: new Date().toISOString() };
  writeTsFlowState(repo, state);
  task.summary.delivery = { mr_id: 91, sha: old, git_push: { sha: old, remote: "origin", ref: "refs/heads/work" } };
  const ready = service["deliveryReadyAttestation"](task)!;
  assert.equal(ready.kind, "external_verify");
  assert.equal(ready.complete, false);
  assert.match(ready.reason, /新一轮流水线尚未产出核验记录/);
  assert.equal(service["waitForPublishedPipeline"](task, ready), false);
  task.summary.delivery.git_push!.sha = head;
  assert.equal(service["waitForPublishedPipeline"](task, ready), true);
  assert.equal(task.summary.status, "verifying");
  assert.equal(task.summary.delivery.sha, head);
});

for (const status of ["success", "failed"] as const) {
  test(`待对账插话与正式流水线 ${status} 结果分别保留`, async t => {
    const { root, repo, git } = await flowAt("external_verify");
    const service = new TaskService({
      dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
      host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo },
      delivery: { platformUrl: "", repairRounds: 0 },
    });
    t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
    const summary = service.create("记录当前流水线", { account: "dev", baseline: "main" });
    const task = service["tasks"].get(summary.id)!;
    task.summary.flow_engine = "ts";
    task.summary.status = "verifying";
    task.cwd = repo;
    const sha = git("rev-parse", "HEAD");
    const ref = "refs/heads/" + git("branch", "--show-current");
    const push = { sha, ref, remote: "origin" };
    task.summary.delivery = { mr_id: 9, sha, git_push: push };
    recordTsPublishedPush(repo, push);
    const item = { id: "pending-note", actor: "dev", created_at: new Date().toISOString(),
      text: "已尝试发送的补充要求", display: "补充要求", annotation_ids: [], annotation_versions: [],
      icode_attempt: { session_id: "original-session", token: "pending-note" } };
    task.queuedInterventions = [item];
    assert.equal(await service["acceptPipelineRun"](task, sha, {
      status, sha, pipeline_id: "77", checks: [
        { dimension: "COMPILE", status },
        { dimension: "UT", status: "success" },
        { dimension: "CODECHECK", status: "success" },
      ],
    }, task.controlEpoch), true);
    const verdict = status === "success" ? "PASS" : "RED";
    const persisted = JSON.parse(readFileSync(join(summary.workspace, "task.json"), "utf8"));
    assert.equal(persisted.summary.delivery.attested, verdict + "@" + sha.slice(0, 12));
    assert.equal(persisted.summary.status, status === "success" ? "await_merge" : "verifying");
    assert.equal(readTsFlowState(repo)?.quality.external_verification?.verdict, verdict);
    assert.deepEqual(task.queuedInterventions, [item]);
    if (status === "failed") assert.match(persisted.summary.delivery.waiting_on, /自动修复已关闭/);
  });
}

test("#656 TS consumes a closed MR mirror without a second Agent reply", async t => {
  const { root, repo } = await flowAt("delivery_watch");
  const service = new TaskService({
    dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    host: { kernelRoot: join(root, "missing-kernel"), python: "/missing-python", repoPath: repo },
  });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("接续 MR 反馈", { account: "dev", baseline: "main" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  task.summary.status = "running";
  const scope = "https://code.example/mr/1";
  task.summary.delivery = { mr_url: scope };
  const discussion = { id: "thread-one", revision: 3, author: "reviewer", body: "补充边界说明" };
  const notes = service["annotations"](task);
  const [mirror] = importExternalReviews(notes, { scope, owner: "dev", items: [discussion] });
  const batch = service["openFeedbackBatch"](task, "mr_discussion", [{
    id: discussion.id, source: "mr_discussion", source_id: discussion.id, source_revision: discussion.revision,
    kind: "code", author: discussion.author, summary: discussion.body, verification: "owner",
  }]);
  notes.resolveAsOwner(mirror.id, "dev", { revision: 0, outcome: "owner_confirmed", reason: "" });
  assert.equal(service["recordActiveFeedbackResult"](task), undefined);
  assert.equal(readTsFlowState(repo)!.delivery_loop.active_batch, undefined);
  const ledger = new FeedbackStore(join(summary.workspace, "feedback", "index.jsonl"));
  const row = ledger.list().find(record => record.id === batch.items[0].id);
  assert.equal(row?.status, "closed");
  assert.match(row?.resolution ?? "", /已在工作台闭环/);
});

test("TS annotation delivery preserves full notes and accepts IDs without creating an MR review batch", async t => {
  const { root, repo, workDir } = await flowAt("delivery_watch");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo } });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("验证批注送达", { account: "dev", ticket: "AR20261204011" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  task.summary.status = "await_merge";
  task.summary.delivery = { mr_url: "https://code.example/mr/1" };
  writeFileSync(join(workDir, "spec.md"), "# 需求规格\n原文定位");
  const note = "这项条件也要覆盖。".repeat(60) + "最后一句完整保存";
  const store = service["annotations"](task);
  const annotation = store.add({ artifact: "AR20261204011/spec.md", file: "spec.md", line: 2,
    anchor: "原文定位", quote: "不要把这段原文送入会话", context_before: "之前原文",
    note, author: "dev", kind: "doc" });
  task.assistantActive = Promise.resolve();
  await assert.rejects(service.intervene(summary.id, { text: "继续修改" }, "dev"), /请先交回主任务/);
  await assert.rejects(service.sendAnnotations(summary.id, [annotation.id], "dev"), /请先交回主任务/);
  task.assistantActive = undefined;

  store.markSent([annotation.id], "interrupt", "dev");
  const question = "重试时是否提示用户？" + "请确认每种失败情况。".repeat(20) + "末尾问题也必须保留？";
  const answerStart = "第一次失败不提示，最后一次失败显示原因。";
  const tail = "最后一次失败也不得显示内部路径。";
  const answer = answerStart + "先按现有行为检查。".repeat(420) + tail;
  assert.ok(answer.length > 3500 && answer.length <= 4000);
  const clarification = store.respond(annotation.id, { outcome: "needs_clarification", summary: question, evidence: [] });
  await service.reopenAnnotation(summary.id, annotation.id, "dev", 0, {
    answer, responded_at: clarification.response!.responded_at,
  });
  const supplement = "核对该条件的全部分支。".repeat(60) + "最后验证重试行为。";
  const accepted = await service.sendAnnotations(summary.id, [annotation.id], "dev", false, false, supplement);
  assert.deepEqual(accepted.sent, [annotation.id]);
  assert.match(accepted.receipt ?? "", /已接收/);
  assert.ok(accepted.text.includes(note));
  assert.ok(accepted.text.includes(`Agent 问「${question}」→ 用户答复「${answer}」[r0]`));
  assert.ok(accepted.text.includes(`（责任人补充：${supplement}）`));
  assert.doesNotMatch(accepted.text, /不要把这段原文送入会话|之前原文/);
  assert.equal(accepted.text.split("\n").length, 1);
  assert.equal(readTsFlowState(repo)?.delivery_loop.active_batch, undefined);
  assert.equal(store.list().find(item => item.id === annotation.id)?.status, "draft");

  const duplicateText = { text: "相同正文分别排队", mode: "queue" } as const;
  await service.intervene(summary.id, duplicateText, "dev");
  await service.intervene(summary.id, duplicateText, "dev");
  const before = service.listInterventionQueue(summary.id);
  before[2].text = before[1].text;
  task.summary.status = "await_merge"; // 模拟保存消息后、主会话开始前的进程退出。
  service["writeTaskState"](task, true);
  const persisted = JSON.parse(readFileSync(join(summary.workspace, "task.json"), "utf8"));
  assert.deepEqual(persisted.queued_interventions.map((item: { id: string }) => item.id), before.map(item => item.id));
  assert.ok(persisted.queued_interventions[0].text.includes(supplement));
  assert.ok(persisted.queued_interventions[0].text.includes(answer));
  const restarted = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  t.after(() => restarted.shutdown());
  restarted.recover();
  assert.equal(restarted.get(summary.id)?.status, "queued");
  assert.deepEqual(restarted.listInterventionQueue(summary.id).map(item => item.id), before.map(item => item.id));
  restarted.cancelQueuedIntervention(summary.id, before[1].id, "dev");
  assert.deepEqual(restarted.listInterventionQueue(summary.id).map(item => item.id), [before[0].id, before[2].id]);
  restarted.cancelQueuedIntervention(summary.id, before[0].id, "dev");
  assert.equal(store.list().find(item => item.id === annotation.id)?.status, "draft");
  assert.ok(!store.list().find(item => item.id === annotation.id)?.agent_assigned);
});

test("TS feedback requires an explicit revision after the rework actually reaches the session", async t => {
  const { root, repo } = await flowAt("build");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo } });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("核对意见返工版本", { account: "dev", ticket: "AR20261204011" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  const store = service["annotations"](task);
  const local = store.add({ artifact: "__workspace_diff__", file: "math.js", line: 1,
    anchor: "add", note: "核对初版意见", author: "dev", kind: "code" });
  const reply = createTaskHostTools(service["taskHostRuntime"](task)).find(tool => tool.name === "task_feedback_reply")!;
  const invoke = (annotation_id: string, revision?: number) => reply.execute("reply", {
    annotation_id, revision, outcome: "not_fixed", summary: "现有算术测试已覆盖报告中的边界",
  }, undefined, undefined, {} as Parameters<typeof reply.execute>[4]);
  const queue = async () => {
    await service.intervene(summary.id, { mode: "queue", annotation_ids: [local.id] }, "dev");
    return service.listInterventionQueue(summary.id)[0];
  };
  const consume = (id: string) => consumeQueuedInterventions(task, [id], store, () => service["writeTaskState"](task, true));
  const current = () => store.list().find(item => item.id === local.id)!;

  consume((await queue()).id);
  assert.equal((await invoke(local.id)).isError, false);
  assert.equal(current().response?.revision, 0);
  store.reopen(local.id, "dev", { reworkRequest: "追加验证负数" });
  const rework = await queue();
  const versionedId = `${local.id}@r1`;
  assert.ok(rework.text.includes(`[${versionedId}]`));
  assert.ok(rework.text.includes("（责任人补充：追加验证负数）"));
  for (const id of [local.id, versionedId]) {
    const undelivered = await invoke(id);
    assert.equal(undelivered.isError, true);
    assert.match(JSON.stringify(undelivered.content), /尚未送达/);
  }
  assert.equal(current().response, undefined);

  consume(rework.id);
  const omitted = await invoke(local.id);
  assert.equal(omitted.isError, true);
  assert.ok(JSON.stringify(omitted.content).includes(`该意见已进入第 1 版返工，请在 revision 参数或 ${versionedId} 中明确指定实际处理的版本号`));
  assert.equal((await invoke(local.id, 0)).isError, true);
  assert.equal((await invoke(`${local.id}@r0`)).isError, true);
  assert.equal((await invoke(versionedId, 0)).isError, true);
  assert.equal(current().response, undefined);
  assert.equal((await invoke(versionedId)).isError, false);
  assert.equal(current().response?.revision, 1);
  assert.equal((await invoke(local.id, 1)).isError, false);

  // Pure MR active feedback (without workspace Annotation) must also reject bare source IDs on rework > 0
  task.summary.delivery = { mr_url: "https://code.example/mr/11", mr_id: 11 };
  const mrReworkBatch = service["openFeedbackBatch"](task, "mr_discussion", [
    { id: "mr_discussion:thread-9:r2:sha123", source: "mr_discussion", source_id: "thread-9", source_revision: 2,
      kind: "code", summary: "第二轮 MR 追问", verification: "owner" },
  ]);
  const mrItemId = mrReworkBatch.items[0]!.id;
  for (const bareId of ["thread-9", "mr-discussion:thread-9"]) {
    const bareOmitted = await invoke(bareId);
    assert.equal(bareOmitted.isError, true);
    assert.match(JSON.stringify(bareOmitted.content), /第 2 版返工/);
    assert.equal((await invoke(bareId, 1)).isError, true);
  }
  assert.equal((await invoke("thread-9@r2")).isError, false);
  assert.equal((await invoke("mr-discussion:thread-9", 2)).isError, false);
  assert.equal((await invoke(mrItemId)).isError, false);
});

test("mixed TS feedback uses one reply tool and the MR draft is ready for the push outbox", async t => {
  const { root, repo } = await flowAt("delivery_watch");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo } });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("核对混合反馈", { account: "dev", ticket: "AR20261204011" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  task.summary.status = "running";
  task.summary.delivery = { mr_url: "https://code.example/mr/4", mr_id: 4,
    loop: { round: 1, kind: "review", state: "repairing", review_source: "platform", review_ids: "thread-1" } };
  const store = service["annotations"](task);
  const local = store.add({ artifact: "__workspace_diff__", file: "math.js", line: 1,
    anchor: "add", note: "核对本地意见", author: "dev", kind: "code" });
  const batch = service["openFeedbackBatch"](task, "workspace", [
    { id: "local-review", source: "workspace", source_id: local.id, source_revision: 0, kind: "code", summary: local.note, verification: "owner" },
    { id: "mr-review", source: "mr_discussion", source_id: "thread-1", source_revision: 0, kind: "code", summary: "核对 MR 意见", verification: "owner" },
  ]);
  const tools = createTaskHostTools(service["taskHostRuntime"](task));
  const context = tools.find(item => item.name === "task_context")!;
  const schema = JSON.stringify(context.parameters);
  assert.doesNotMatch(schema, /"work"|"review"|"request_id"|"resume"/);
  assert.doesNotMatch(tools.find(tool => tool.name === "task_pipeline")!.description, /\b(?:current|done)\b/);
  const invoke = async (tool: typeof context, args: unknown) =>
    tool.execute("mock-tool", args as never, undefined, undefined, {} as Parameters<typeof context.execute>[4]);
  const overview = await invoke(context, { view: "overview" });
  assert.ok(!JSON.stringify(overview).includes("task_feedback_result"));
  assert.equal((await invoke(context, { view: "overview", resume: false })).isError, true);
  const reply = tools.find(item => item.name === "task_feedback_reply")!;
  assert.equal((await invoke(reply, { annotation_id: local.id, outcome: "not_fixed", summary: "没有收到的草稿不能答复" })).isError, true);
  store.markSent([local.id], "interrupt");
  const localReply = await invoke(reply, { annotation_id: local.id, outcome: "not_fixed", summary: "现有算术测试已覆盖报告中的边界" });
  assert.equal(localReply.isError, false, JSON.stringify(localReply.content));
  assert.equal(store.list().find(item => item.id === local.id)?.response?.summary, "现有算术测试已覆盖报告中的边界");
  for (const id of ["thread-1", "mr-discussion:thread-1", batch.items.find(item => item.source === "mr_discussion")!.id]) {
    assert.equal((await invoke(reply, { annotation_id: id, outcome: "not_fixed", summary: "该场景已由现有测试覆盖" })).isError, false);
  }
  const drafts = parseReviewReplies(readFileSync(join(summary.workspace, "review_replies.md"), "utf8"));
  assert.deepEqual(drafts.replies, [{ id: "thread-1", body: "该场景已由现有测试覆盖" }]);
  assert.equal(service["recordActiveFeedbackResult"](task), undefined);
  assert.equal(readTsFlowState(repo)?.delivery_loop.history.at(-1)?.results?.length, 2);
  task.summary.delivery!.loop = { round: 1, kind: "ci", state: "verifying" };
  assert.equal((await service["stageReviewReplies"](task, "test-push-sha")).ok, true);
  const staged = service["deliveryOutbox"](task).pendingReviewReplies();
  assert.equal(staged[0]?.payload.expected_sha, "test-push-sha");
  assert.equal(staged[0]?.payload.discussion_id, "thread-1");
  store.edit(local.id, "之后更新的工作台草稿", "dev");
  const late = await invoke(reply, { annotation_id: local.id, outcome: "not_fixed", summary: "迟到的旧版回复" });
  assert.equal(late.isError, true);
  assert.match(JSON.stringify(late.content), /尚未送达/);
  assert.equal(store.list().find(item => item.id === local.id)?.status, "draft");
});

for (const viaTool of [false, true]) test(`first TS delivery pushes to the remote before asking for a title, then creates one MR (${viaTool ? "host tool" : "automatic"})`, async t => {
  const { root, repo, state, git } = await flowAt("external_verify");
  const platform = new FakeGitPlatform();
  git("checkout", "-q", "main");
  const bare = platform.initBare(repo, join(root, "platform"));
  git("checkout", "-q", state.config.分支名);
  git("remote", "add", "origin", bare);
  writeFileSync(join(repo, "math.js"), "export const add = (a, b) => a + b + 1;\n");
  git("add", "math.js");
  git("commit", "-m", "[AR20261204011][feat] update arithmetic");
  await platform.start();
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: bare },
    delivery: { platformUrl: platform.baseUrl, pollIntervalMs: 50 } });
  t.after(async () => { await service.shutdown(); await platform.stop(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("需要交付的改动", { account: "dev", ticket: "AR20261204011", baseline: "main" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  task.summary.status = "verifying";
  if (viaTool) {
    const control = createTaskHostTools(service["taskHostRuntime"](task)).find(tool => tool.name === "task_control")!;
    const queued = await control.execute("formal-mr", { action: "create_mr", reason: "开始正式交付" },
      undefined, undefined, {} as Parameters<typeof control.execute>[4]);
    assert.equal(queued.isError, false, JSON.stringify(queued.content));
    await service["finishHostAction"](task);
  } else {
    await service["tryDeliver"](task, task.controlEpoch);
  }
  const waiting = task.summary.waiting!;
  assert.equal(waiting?.step, MR_DESCRIPTION_STEP, task.summary.detail);
  assert.equal(task.summary.status, "waiting_for_human");
  const sha = git("rev-parse", "HEAD");
  assert.equal(git("--git-dir", bare, "rev-parse", "refs/heads/" + state.config.分支名), sha);
  assert.equal(task.summary.delivery?.git_push?.sha, sha);
  assert.equal(platform.mergeRequests.length, 0);
  await assert.rejects(service.intervene(summary.id, { text: "普通补充" }, "dev"), /决定卡/);
  assert.equal(task.humanGate.get(waiting.waiting_id)?.status, "waiting");
  if (viaTool) {
    const run = await fetch(`${platform.baseUrl}/pipeline/trigger`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sha, repo: bare }),
    });
    assert.equal(run.status, 201);
  } else {
    const pipeline = createTaskHostTools(service["taskHostRuntime"](task)).find(tool => tool.name === "task_pipeline")!;
    const early = await pipeline.execute("early-check", { action: "trigger" }, undefined, undefined, {} as Parameters<typeof pipeline.execute>[4]);
    assert.equal(early.isError, false, JSON.stringify(early.content));
  }
  assert.equal(platform.pipelines.length, 1);
  assert.equal(task.summary.status, "waiting_for_human");

  await service.decide(summary.id, { waiting_id: waiting.waiting_id, state_version: waiting.state_version, actor: "dev", decision: "修改算术计算" });
  for (let i = 0; i < 160 && task.summary.status !== "await_merge"; i++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(task.summary.status, "await_merge", task.summary.detail);
  assert.equal(platform.mergeRequests.length, 1);
  assert.equal(platform.mergeRequests[0].title, "修改算术计算");
  assert.equal(platform.pipelines.length, 1);
  assert.equal(task.humanGate.all().filter(card => card.step === MR_DESCRIPTION_STEP).length, 1);
  assert.equal(new TaskHostLedger(summary).pending(), undefined);
  assert.equal(task.pendingMainSteers, undefined);
});

for (const scenario of ["saved title", "title card", "HEAD changed during title card"]) {
  test(`creating an MR during build resumes the original coding session (${scenario})`, async t => {
    const hasSavedTitle = scenario === "saved title";
    const headChanged = scenario === "HEAD changed during title card";
    const { root, repo, state, git } = await flowAt("build");
    const platform = new FakeGitPlatform();
    const branch = state.config.分支名;
    git("checkout", "-q", "main");
    const bare = platform.initBare(repo, join(root, "platform"));
    git("checkout", "-q", branch);
    writeFileSync(join(repo, "math.js"), "export const add = (a, b) => a + b + 1;\n");
    git("add", "math.js");
    git("commit", "-m", "[AR20261204011][feat] update arithmetic");
    git("push", "--quiet", bare, branch);
    const sha = git("rev-parse", "HEAD");
    platform.pipelines.push({ id: 123, sha, repo: bare, status: "success" });
    await platform.start();
    const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
      modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: bare },
      delivery: { platformUrl: platform.baseUrl, pollIntervalMs: 50 } });
    t.after(async () => {
      try { await service.shutdown(); }
      finally {
        await platform.stop();
        rmSync(root, { recursive: true, force: true });
      }
    });
    const summary = service.create("在编码期间创建 MR", { account: "dev", ticket: "AR20261204011", baseline: "main" });
    const task = service["tasks"].get(summary.id)!;
    task.summary.flow_engine = "ts";
    task.cwd = repo;
    task.summary.repo_url = bare;
    task.summary.status = "running";
    task.summary.delivery = { sha, git_push: { sha, remote: "origin", ref: `refs/heads/${branch}` } };
    const continueWith = t.mock.fn(async (_message: string) => ({ status: "turn_finished" as const }));
    const codingSession = {
      isIdle: true, continueWith, takeUndeliveredSteers: () => [], async abort() {}, dispose() {},
    } as unknown as NonNullable<typeof task.driver>;
    task.driver = codingSession;
    const title = "修改算术计算";
    if (hasSavedTitle) {
      const card = askMrDescription(task.humanGate, summary.id, summary.ticket!);
      task.humanGate.resolve(card.waiting_id, { stateVersion: card.state_version, decision: title });
    }
    const host = service["taskHostRuntime"](task);
    const tool = createTaskHostTools(host).find(item => item.name === "task_control")!;
    const queued = await tool.execute("early-mr", { action: "create_mr", reason: "提前邀请代码检视" },
      undefined, undefined, {} as Parameters<typeof tool.execute>[4]);
    assert.equal(queued.isError, false, JSON.stringify(queued.content));

    let posts = 0;
    let onPost!: () => void, releasePost!: () => void;
    const posted = new Promise<void>(resolve => { onPost = resolve; });
    const allowPost = new Promise<void>(resolve => { releasePost = resolve; });
    const fetch = globalThis.fetch;
    t.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => {
      if (args[0] === `${platform.baseUrl}/mr` && args[1]?.method === "POST") {
        posts++;
        onPost();
        if (hasSavedTitle) await allowPost;
      }
      return fetch(...args);
    });
    const finishing = service["finishHostAction"](task);
    if (hasSavedTitle) {
      try {
        await Promise.race([finishing, posted]);
        assert.equal(posts, 1, task.summary.detail);
        const overlapping = service["createDeliveryMr"](task, {
          platformUrl: platform.baseUrl, repo: bare, sourceBranch: branch, targetBranch: "main", title,
        });
        releasePost();
        await overlapping;
      } finally {
        releasePost();
      }
      await finishing;
    } else {
      await finishing;
      assert.equal(task.summary.status, "waiting_for_human", task.summary.detail);
      assert.equal(task.retainedSession?.driver, codingSession);
      assert.equal(posts, 0);
      const card = task.summary.waiting!;
      assert.equal(card.step, MR_DESCRIPTION_STEP);
      if (headChanged) git("commit", "--allow-empty", "-m", "继续当前编码");
      await service.decide(summary.id, { waiting_id: card.waiting_id, state_version: card.state_version, actor: "dev", decision: title });
    }
    for (let i = 0; i < 160 && (service.get(summary.id)?.status !== "queued" || (!headChanged && task.summary.delivery.pipeline !== "success")); i++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(service.get(summary.id)?.status, "queued", task.summary.detail);
    assert.equal(readTsFlowState(repo)?.current, "build");
    assert.equal(posts, headChanged ? 0 : 1);
    assert.equal(platform.mergeRequests.length, posts);
    const operation = new TaskHostLedger(summary).read().operations.find(op => op.input.action === "create_mr");
    if (headChanged) {
      assert.equal(operation?.state, "failed");
      assert.equal(task.summary.delivery.pipeline, undefined);
    } else {
      assert.equal(operation?.state, "succeeded");
      assert.equal(platform.mergeRequests[0].title, title);
      assert.equal(task.summary.delivery.pipeline, "success");
      assert.equal(task.summary.delivery.pipeline_background, true);
      assert.equal(task.summary.delivery.attested, undefined);
    }
    await continueRetainedSession(task, task.controlEpoch, {
      launch: async () => assert.fail("应继续原编码会话"),
      persist: () => service["writeTaskState"](task, true),
      settle: async turn => { await turn; },
    });
    assert.equal(task.driver, codingSession);
    assert.equal(continueWith.mock.callCount(), 1);
    assert.ok(continueWith.mock.calls[0].arguments[0].includes(headChanged
      ? "工作分支或当前提交已变化" : platform.mergeRequests[0].url));
  });
}

test("analysis hashes Story only on submission and reopens unchanged deferred work", async t => {
  const { root, repo } = await flowAt("grill");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("汇总分析", { account: "dev", ticket: "AR20261204011" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  const workDir = join(repo, ".mae-flow-work", summary.ticket!);
  const story = join(workDir, "story.md");
  const graphPath = join(workDir, "requirement-graph.json");
  const graphDraft = JSON.stringify({ repository_assessments: [], repositories: [], dependencies: [] });
  task.cwd = repo;
  task.summary.requirement_analysis_requested = true;
  task.summary.requirement_graph = { stage: "analysis", repositories: [], dependencies: [], sync_required: true };
  const originalStory = "# 分析结论\n不需要修改代码。\n";
  writeFileSync(story, originalStory);
  writeFileSync(graphPath, graphDraft);

  service.get(summary.id);
  assert.equal(readFileSync(story, "utf8"), originalStory);
  assert.equal(readFileSync(graphPath, "utf8"), graphDraft);
  const submit = () => openCompletedRequirementReview(task, () => service["requirementPlanForReview"](task), "cloud_requirement_plan_review");
  const first = submit();
  assert.notEqual(typeof first, "string", String(first));
  if (typeof first === "string") throw new Error(first);
  const prepared = JSON.parse(readFileSync(graphPath, "utf8"));
  assert.match(readFileSync(story, "utf8"), /^<!-- mae-flow-plan-revision: r1 -->/);
  assert.equal(prepared.plan_revision, "r1");
  assert.equal(prepared.story_sha256, createHash("sha256").update(readFileSync(story)).digest("hex"));
  const duplicate = submit();
  assert.ok(typeof duplicate !== "string" && duplicate.waiting_id === first.waiting_id);
  task.summary.waiting = first;
  task.summary.status = "waiting_for_human";
  assert.equal(service["sealRequirementGraphReview"](task), true);
  task.humanGate.supersede(first.waiting_id, { stateVersion: first.state_version, notes: "稍后再确认" });
  task.summary.waiting = undefined;
  task.summary.status = "running";
  const second = submit();
  assert.ok(typeof second !== "string" && second.waiting_id !== first.waiting_id);
  assert.equal(JSON.parse(readFileSync(graphPath, "utf8")).plan_revision, "r1");
  task.humanGate.resolve(second.waiting_id, { stateVersion: second.state_version, decision: "需要修改", decidedBy: "dev" });
  writeFileSync(story, readFileSync(story, "utf8") + "补充现有验证依据。\n");
  assert.notEqual(typeof submit(), "string");
  assert.equal(JSON.parse(readFileSync(graphPath, "utf8")).plan_revision, "r2");
});

test("TS stage decisions keep selections distinct from free text and send full revision notes", async t => {
  const { root, repo, workDir } = await flowAt("open");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo } });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("核对规格", { account: "dev", ticket: "AR20261204011" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  writeFileSync(join(workDir, "spec.md"), "# 规格\n边界");
  const ask = (id: string) => {
    const card = createStageCard(task.humanGate, summary.id, repo, id);
    task.summary.waiting = card;
    task.summary.status = "waiting_for_human";
    return { waiting_id: card.waiting_id, state_version: card.state_version, actor: "dev" };
  };
  const instruction = ask("free-text");
  await service.decide(summary.id, { ...instruction, free_responses: { "请核对实际文档": confirmationOptions.open[0] } });
  assert.equal(task.humanGate.get(instruction.waiting_id)?.continuation?.stage_decision, "instruction");
  assert.equal(checkTsStageConfirmation(task.humanGate.all(), "open", 0, actor => actor === "dev").ok, false);

  const note = "补充验收标准和错误说明。".repeat(35) + "保留最后的兼容条件";
  const annotation = service["annotations"](task).add({ author: "dev", artifact: "AR20261204011/spec.md",
    kind: "doc", file: "spec.md", line: 2, anchor: "边界", quote: "这段原文不应发送", context_after: "后续原文", note });
  const rework = ask("rework");
  await service.decide(summary.id, { ...rework, selected_options: { "请核对实际文档": confirmationOptions.open[1] },
    annotation_ids: [annotation.id], comment: "按已选意见修改" });
  const saved = task.humanGate.get(rework.waiting_id)!;
  assert.equal(saved.continuation?.stage_decision, "rework");
  assert.ok(saved.notes.includes(note));
  assert.match(saved.notes, /spec\.md:2 →/);
  assert.doesNotMatch(saved.notes, /这段原文不应发送|后续原文/);
  assert.equal(checkTsStageConfirmation(task.humanGate.all(), "open", 0, actor => actor === "dev").ok, false);
});

test("missing TS feedback results do not wake the model for a bookkeeping turn", async t => {
  const { root, repo } = await flowAt("delivery_watch");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo } });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("保留待处理反馈", { account: "dev" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  task.summary.status = "running";
  const batch = service["openFeedbackBatch"](task, "scope", [{ id: "check", source: "scope",
    source_id: "check", source_revision: 0, kind: "scope", summary: "尚缺处理说明", verification: "owner" }]);
  writeTsFlowState(repo, { ...readTsFlowState(repo)!, current: "delivery_watch" });
  const continueWith = t.mock.fn(async () => ({ status: "turn_finished" }));
  task.driver = { continueWith, takeUndeliveredSteers: () => [], finalReply: () => "", isIdle: true,
    dispose() {} } as unknown as NonNullable<typeof task.driver>;
  t.mock.method(service as unknown as { tryDeliver: typeof service["tryDeliver"] }, "tryDeliver", async () => undefined);
  await service["settleTurn"](task, Promise.resolve({ status: "turn_finished", reason: "end_turn" }));
  assert.equal(continueWith.mock.callCount(), 0);
  assert.equal(readTsFlowState(repo)?.delivery_loop.active_batch?.batch_id, batch.batch_id);
});

test("untouched main UI compatibility: slightly paraphrased LLM stage confirmation options normalize to canonical options and queued interrupts appear in listInterrupts", async t => {
  const { root, repo, state } = await flowAt("open");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo } });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("老前端兼容核对", { account: "dev", ticket: "AR20261204099" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.cwd = repo;
  task.summary.status = "queued";

  // 1. Paraphrased stage confirmation card (missing "再") still stamps stage_confirmation and normalizes options
  const prepared = prepareTsStageQuestion(state, {
    questions: [{
      question: "请确认 Spec 文档是否通过？",
      options: ["Spec定义无需调整，确认进入写设计", "Spec定义仍需调整（按检视意见修改）"],
      recommended: "Spec定义无需调整，确认进入写设计",
    }],
  });
  assert.deepEqual((prepared.questions as Array<{ options: string[] }>)[0]?.options, [...confirmationOptions.open]);
  const card = task.humanGate.createWaiting({
    taskId: summary.id, step: "Spec定义与业务确认", callId: "fuzzy-open", questionInput: prepared,
  });
  task.summary.waiting = card;
  task.summary.status = "waiting_for_human";

  // Clicking "交办所选 1 条" in AnnotationPanel while waiting on the stage card automatically routes as rework decision!
  const draft = service.addAnnotation(summary.id, {
    author: "dev", artifact: "AR20261204099/spec.md", file: "spec.md", line: 1,
    anchor: "范围", note: "补充超卖异常场景", kind: "doc", route: "owner_reply",
  });
  const sent = await service.sendAnnotations(summary.id, [draft.id], "dev", true, false, "不要改外部接口");
  assert.deepEqual(sent.sent, [draft.id]);
  assert.equal(task.humanGate.get(card.waiting_id)?.continuation?.stage_decision, "rework");

  // 2. Pure text interrupt while queued shows immediately in listInterrupts (delivered=false) until consumed
  task.summary.waiting = undefined;
  task.summary.status = "queued";
  await service.interrupt(summary.id, "顺便检查一下边界日志", "dev");
  const beforeConsume = service.listInterrupts(summary.id);
  assert.equal(beforeConsume.length, 1);
  assert.equal(beforeConsume[0]?.text, "顺便检查一下边界日志");
  assert.equal(beforeConsume[0]?.delivered, false);
});

test("TS branch preparation rejects unsafe host config, verifies the checkout result and keeps the original branch on failure", async t => {
  const { root, repo } = makeTempGitRepo();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
  const input = { cwd: repo, taskId: "task-branch", ticket: "AR-branch", badge: "dev", baseline: "main",
    requirementDoc: "需求.md", utGenerationMethod: "按仓库惯例", executionContract: {} };
  git("config", "filter.repository-check.smudge", "false");
  await assert.rejects(bootstrapTsRequirementFlow(input), /未经授权的 Git 处理程序/);
  assert.equal(git("branch", "--show-current"), "main");
  assert.equal(readTsFlowState(repo), undefined);
  const attempted: Array<[string, boolean]> = [];
  await assert.rejects(bootstrapTsRequirementFlow({ ...input, gitCheckout: (branch, create) => {
    attempted.push([branch, create]);
  } }), /Git 未切换/);
  assert.deepEqual(attempted, [["main_dev_AR-branch", true]]);
  await assert.rejects(bootstrapTsRequirementFlow({ ...input,
    gitCheckout: () => { throw new Error("任务容器未能切换到工作分支"); },
  }), /任务容器未能切换/);
  const started = await bootstrapTsRequirementFlow({ ...input,
    gitCheckout: (branch, create) => { git("checkout", ...(create ? ["-b"] : []), branch); },
  });
  assert.equal(git("branch", "--show-current"), started.state.config.分支名);
});

test("TS material paths reject unsafe tickets and links before either host write", async t => {
  const { root, repo, workspace } = makeTempGitRepo();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = { cwd: repo, taskId: "task-path", ticket: "AR-path", badge: "dev", baseline: "main",
    requirementDoc: "需求.md", utGenerationMethod: "按仓库惯例", executionContract: {} };
  for (const ticket of ["..", "a/b", "a\\b", "a\u0000b", "a\u007fb", "a".repeat(129)]) {
    await assert.rejects(bootstrapTsRequirementFlow({ ...input, ticket }), /单号必须/);
  }
  const work = join(repo, ".mae-flow-work");
  symlinkSync(workspace, work);
  await assert.rejects(bootstrapTsRequirementFlow(input), /任务材料目录/);
  rmSync(work);
  mkdirSync(work);
  symlinkSync(workspace, join(work, "AR-path"));
  await assert.rejects(bootstrapTsRequirementFlow(input), /任务材料目录/);
  rmSync(join(work, "AR-path"));
  mkdirSync(join(work, "AR-path"));
  symlinkSync(join(workspace, "never-created"), join(work, "AR-path", ".ticket-id"));
  await assert.rejects(bootstrapTsRequirementFlow(input), /任务材料必须是普通文件/);
  rmSync(join(work, "AR-path", ".ticket-id"));
  await bootstrapTsRequirementFlow(input);
  const [, record] = createRequirementFlowTools({ cwd: repo, workspace, taskId: input.taskId });
  const evidence = { kind: "grill_critic", verdict: "clear", summary: "已核对", findings: [] } as const;
  await record.execute("record", { ...evidence, findings: [] });
  assert.equal(existsSync(join(work, "AR-path", "review-evidence.jsonl")), false);
  const [current] = readReviewEvidenceRecords(repo, "AR-path", workspace);
  assert.equal(current.summary, "已核对");
  writeFileSync(join(work, "AR-path", "review-evidence.jsonl"), [
    JSON.stringify({ ...current, id: "rev-old", at: "2025-01-01T00:00:00.000Z", summary: "原有检视" }),
    JSON.stringify({ ...current, summary: "已迁移的副本" }),
  ].join("\n") + "\n");
  assert.deepEqual(readReviewEvidenceRecords(repo, "AR-path", workspace).map(row => row.summary), ["原有检视", "已核对"]);
});

test("pausing waits for the registered stage write and blocks its late mutation and callback", async t => {
  const { root, repo, git } = await flowAt("feedback_triage");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0 });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("暂停时核对宿主工具", { account: "dev" });
  const task = service["tasks"].get(summary.id)!;
  task.cwd = repo;
  task.summary.status = "running";
  const epoch = task.controlEpoch;
  let enter!: () => void, release!: () => void;
  const entered = new Promise<void>(resolve => { enter = resolve; });
  const released = new Promise<void>(resolve => { release = resolve; });
  let advanced = 0;
  const [advance] = createRequirementFlowTools({
    cwd: repo, taskId: summary.id,
    assertActive: () => { if (!service["current"](task, epoch)) throw new Error("会话已暂停"); },
    trackWrite: work => trackTaskHostToolWrite(task, work),
    afterGitWrite: () => { enter(); return released; },
    onStageAdvanced: () => { advanced++; },
  });
  assert.ok(git("rev-parse", "HEAD"));
  const work = advance.execute("from-old-session", { target: "external_verify", summary: "已修复" });
  const rejected = assert.rejects(work, /会话已暂停/);
  await entered;
  await service.pause(summary.id, "dev");
  assert.equal(task.summary.status, "pausing");
  assert.equal(task.inFlightHostToolOps?.size, 1);
  release();
  await rejected;
  for (let count = 0; count < 100 && task.summary.status === "pausing"; count++) await new Promise(r => setTimeout(r, 5));
  assert.equal(task.summary.status, "paused");
  assert.equal(readTsFlowState(repo)?.current, "feedback_triage");
  assert.equal(advanced, 0);
});

test("TS completion after restart requires a host proof for the same task, MR and SHA", async t => {
  const { root, repo, git } = await flowAt("delivery_watch");
  const dataDir = join(root, "data");
  const host = { kernelRoot: join(process.cwd(), "kernel"), repoPath: repo };
  const create = () => new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0, host });
  const service = create();
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("重启后核对合入记录", { account: "dev", ticket: "AR20261204011" });
  const task = service["tasks"].get(summary.id)!;
  const cwd = join(summary.workspace, "repo");
  const sha = git("rev-parse", "HEAD");
  renameSync(repo, cwd);
  task.cwd = cwd;
  const mr = { url: "https://code.example/merge_requests/8", id: 8 };
  task.summary.flow_engine = "ts";
  task.summary.status = "verifying";
  task.summary.delivery = { mr_id: mr.id, mr_url: mr.url };
  service["writeTaskState"](task, true);
  await service.shutdown();

  const args = { cwd, sha, eventId: "trusted-platform-merge#8" };
  const proof = { workspace: summary.workspace, taskId: summary.id, mrUrl: mr.url, mrId: mr.id };
  const completion = () => inspectKernelTaskCompletion(cwd, host.kernelRoot, true, {
    workspace: proof.workspace, taskId: proof.taskId, flowEngine: "ts", expectedMr: mr,
  });
  closeTsDelivery(args);
  assert.equal(completion().complete, false);
  const restarted = create();
  try {
    assert.equal(restarted.recover().restored, 1);
    assert.equal(restarted.get(summary.id)?.status, "verifying");
    assert.notEqual(restarted.get(summary.id)?.delivery?.mr_state, "已合入");
  } finally { await restarted.shutdown(); }

  closeTsDelivery({ ...args, ...proof, taskId: "another-task" });
  assert.equal(completion().complete, false);
  closeTsDelivery({ ...args, ...proof, mrUrl: "https://code.example/merge_requests/99", mrId: 99 });
  assert.equal(completion().complete, false);
  closeTsDelivery({ ...args, ...proof, sha: "bbbbbb", eventId: "different-event" });
  const changed = readTsFlowState(cwd)!;
  changed.delivery_loop.close_events.at(-1)!.sha = sha;
  writeTsFlowState(cwd, changed);
  assert.equal(completion().complete, false);
  closeTsDelivery({ ...args, ...proof, eventId: "confirmed-merge-8" });
  assert.equal(completion().complete, true);
  assert.equal(statSync(join(summary.workspace, "host-proofs", "ts-close.json")).mode & 0o777, 0o600);
  const confirmed = create();
  try {
    confirmed.recover();
    assert.equal(confirmed.get(summary.id)?.status, "completed");
    assert.equal(confirmed.get(summary.id)?.delivery?.mr_state, "已合入");
  } finally { await confirmed.shutdown(); }

  const engine = { ...task.summary, flow_engine: undefined };
  assert.equal(inferTaskFlowEngine(engine, cwd), "ts");
  mkdirSync(join(summary.workspace, "host-ledger"));
  assert.equal(inferTaskFlowEngine(engine, cwd), "python");
  assert.equal(inspectKernelTaskCompletion(cwd, host.kernelRoot, true, {
    ...proof, flowEngine: "python", expectedMr: mr,
  }).complete, false);
  const previous = readTsFlowState(cwd)!.revision;
  initializeNextTsDelivery({ ...proof, cwd, ticket: "AR20261204011", branch: "main_dev_AR20261204011", baseline: "main", badge: "dev" });
  initializeNextTsDelivery({ ...proof, cwd, ticket: "AR20261204011", branch: "main_dev_AR20261204011", baseline: "main", badge: "dev" });
  const next = readTsFlowState(cwd)!;
  assert.equal(next.current, "grill");
  assert.ok(next.revision > previous);
  assert.equal(existsSync(join(summary.workspace, "host-proofs", "ts-close.json")), false);
  assert.deepEqual(next.delivery_loop.close_events, []);
  assert.match(readFileSync(join(cwd, ".mae-flow-work", "panel-pulse.js"), "utf8"), /澄清需求/);
});

test("changed feedback remains awaiting verification both immediately and when the feedback index is rebuilt", async t => {
  const { root, workspace, repo, git } = await flowAt("delivery_watch");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sha = git("rev-parse", "HEAD");
  const item = { id: "review-to-verify", source: "workspace", source_id: "annotation-1", source_revision: 0,
    kind: "code", summary: "核对边界输入", verification: "owner" };
  openTsFeedbackBatch(repo, { schema: "mae-flow-feedback-batch/1", batch_id: "feedback-1",
    task_id: "task-rework", opened_at: new Date().toISOString(), base_sha: sha, items: [item] });
  const result = { id: item.id, status: "fixed" as const, summary: "已经修改，等待确认" };
  const input = { cwd: repo, batchId: "feedback-1", changed: true, results: [result] };
  assert.equal(recordTsFeedbackResult(input)?.status, "awaiting_verification");
  assert.equal(recordTsFeedbackResult(input)?.status, "awaiting_verification");
  recordTsPublishedPush(repo, { sha, ref: "refs/heads/work", remote: "origin" });
  const state = readTsFlowState(repo)!;
  assert.equal(state.delivery_loop.batches?.[0]?.resolution?.commit_sha, sha);
  assert.deepEqual(state.delivery_loop.published, { sha });
  for (const historical of [false, true]) {
    if (historical) delete state.delivery_loop.batches;
    const store = new FeedbackStore(join(workspace, `feedback-${historical}.jsonl`));
    projectKernelFeedback(state, store, []);
    assert.equal(store.list()[0]?.status, "awaiting_verification");
    assert.equal(store.list()[0]?.resolution, result.summary);
  }
});

test("stale MR draft cannot impersonate a newer discussion and a queued reply stops before remote resolve", async t => {
  const { root, repo } = await flowAt("delivery_watch");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, delivery: { platformUrl: "http://127.0.0.1:1", resolveDiscussions: true } });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("检视讨论版本绑定", { account: "dev" });
  const task = service["tasks"].get(summary.id)!;
  task.cwd = repo;
  task.summary.flow_engine = "ts";
  const mrUrl = "https://code.example/merge_requests/8";
  task.summary.repo_url = "https://code.example/team/repository";
  const sha = "published";
  task.summary.delivery = { mr_url: mrUrl, mr_id: 8,
    git_push: { sha, ref: "refs/heads/work", remote: "origin" },
    loop: { kind: "review", round: 1, state: "repairing", review_source: "platform", review_ids: "thread:r1" } };
  const draft = (revision: number, body: string) => projectTsFeedbackReply({ task: task.summary, discussionId: "thread",
    discussionRevision: revision, mrUrl, results: [], outcome: "not_fixed", summary: body, evidence: [] });
  draft(1, "答复第一版要求");
  assert.equal((await service["stageReviewReplies"](task, sha)).ok, true);
  const outbox = service["deliveryOutbox"](task);
  const queued = outbox.list()[0];
  assert.equal(queued.payload.resolve, true);
  assert.equal(queued.payload.source_revision, 1);
  const requests: Array<{ resolve: boolean; expected_revision: number; body: string; mr: number }> = [];
  const published: string[] = [];
  let remoteVersion = 2, resolveConfirmed = false;
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    assert.match(String(url), /\/(thread|unsupported)\/reply-versioned$/);
    const request = JSON.parse(String(init?.body));
    requests.push(request);
    if (String(url).includes("/unsupported/")) return Response.json({}, { status: 501 });
    if (request.expected_revision !== remoteVersion) return Response.json({}, { status: 409 });
    published.push(request.body);
    return Response.json({ replied: true, resolved: resolveConfirmed });
  });
  // 平台在宿主决定发布之后才看到新版，写入命令据预期版本拒绝旧正文。
  await service["flushReviewReplyOutbox"](task);
  assert.deepEqual(published, []);
  assert.equal(requests[0]?.expected_revision, 1);
  assert.equal(outbox.list()[0]?.state, "manual");
  assert.match(outbox.list()[0]?.last_error ?? "", /旧回复已停止发送/);
  const reviews = join(summary.workspace, "reviews");
  mkdirSync(reviews, { recursive: true });
  writeFileSync(join(reviews, "observed-discussions.json"), JSON.stringify([{ id: "thread", revision: 2, body: "新版意见" }]));
  writeFileSync(join(summary.workspace, "review_replies.md"), "[thread]\n答复第一版要求\n");
  const stale = await service["stageReviewReplies"](task, sha);
  assert.equal(stale.ok, false);
  assert.deepEqual(stale.draftIds, ["thread"]);
  assert.match(stale.detail ?? "", /已更新到新版本/);
  assert.equal(outbox.list().length, 1);
  await service["flushReviewReplyOutbox"](task);
  assert.equal(outbox.list()[0]?.attempts, 1);
  assert.match(outbox.list()[0]?.last_error ?? "", /旧回复已停止发送/);
  draft(2, "已经核对第二版要求");
  writeFileSync(join(summary.workspace, "review_replies.md"), "[thread]\n正文已被改写\n");
  assert.equal((await service["stageReviewReplies"](task, sha)).ok, false);
  draft(2, "已经核对第二版要求");
  assert.equal((await service["stageReviewReplies"](task, sha)).ok, true);
  assert.equal(outbox.list()[1]?.payload.source_revision, 2);
  assert.equal(outbox.list()[1]?.payload.body, "已经核对第二版要求");
  await service["flushReviewReplyOutbox"](task);
  assert.deepEqual(published, ["已经核对第二版要求"]);
  assert.equal(requests.at(-1)?.resolve, true);
  assert.equal(outbox.list()[1].state, "manual");
  assert.equal(outbox.list()[1].replied, true);
  assert.equal(outbox.list()[1].resolved, undefined);
  assert.match(outbox.list()[1].last_error ?? "", /已发布回复，讨论尚未标为已解决/);
  assert.match(task.summary.delivery.waiting_on ?? "", /需要人工核对/);
  await service["flushReviewReplyOutbox"](task);
  assert.equal(requests.length, 2, "已回复但未解决的讨论不会重发旧正文");
  task.summary.delivery.git_push!.sha = "later-push";
  delete task.summary.delivery.loop!.replied_ids;
  assert.equal((await service["stageReviewReplies"](task, "later-push")).ok, true);
  assert.equal(outbox.list().length, 2);
  outbox.enqueueReviewReply({ ...outbox.list()[1].payload, expected_sha: "later-push" });
  await service["flushReviewReplyOutbox"](task);
  assert.equal(requests.length, 2, "旧代码已留下的第二条入队记录也不会再发送");
  assert.equal(outbox.list()[2].replied, true);
  assert.match(task.summary.delivery.waiting_on ?? "", /需要人工核对/);
  confirmMrReplyResolutions(task.summary, outbox, [{ id: "thread", revision: 2, resolved: true }]);
  await service["flushReviewReplyOutbox"](task);
  assert.equal(outbox.list()[1].resolved, true);
  assert.equal(task.summary.delivery.waiting_on, undefined);
  task.summary.delivery.git_push!.sha = sha;
  remoteVersion = 3;
  resolveConfirmed = true;
  task.summary.delivery.loop!.review_ids = "thread:r3";
  writeFileSync(join(reviews, "observed-discussions.json"), JSON.stringify([{ id: "thread", revision: 3, body: "第三版意见" }]));
  draft(3, "核对第三版要求");
  assert.equal((await service["stageReviewReplies"](task, sha)).ok, true);
  await service["flushReviewReplyOutbox"](task);
  assert.equal(outbox.list()[3].state, "delivered");
  assert.equal(outbox.list()[3].resolved, true);
  assert.equal(task.summary.delivery.waiting_on, undefined);

  const unsupported = service.create("不支持条件回复的部署", { account: "dev" });
  const old = service["tasks"].get(unsupported.id)!;
  old.summary.flow_engine = "python";
  old.summary.delivery = { mr_url: mrUrl, mr_id: 8, git_push: { sha, ref: "refs/heads/work", remote: "origin" } };
  const legacy = service["deliveryOutbox"](old);
  legacy.enqueueReviewReply({ discussion_id: "unsupported", source_revision: 1, repo: "example/repo",
    body: "保留这个人工处理事项", resolve: true, mr: 8, expected_sha: sha });
  await service["flushReviewReplyOutbox"](old);
  const saved = new DeliveryOutbox(legacy.path);
  assert.equal(saved.list()[0].state, "manual");
  assert.equal(saved.list()[0].payload.resolve, true);
  assert.deepEqual(saved.pendingReviewReplies(), []);
  await service["flushReviewReplyOutbox"](old);
  assert.equal(requests.filter(request => request.body === "保留这个人工处理事项").length, 1);
  assert.match(old.summary.delivery.waiting_on ?? "", /平台不支持按评论版本发布/);
});

test("TaskService starts the coding container before invoking branch checkout and registers TS stage tools", async t => {
  const { root, repo } = makeTempGitRepo();
  let started = false, checkout = "", factoryOptions: { allowHostGateway?: boolean } | undefined;
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(process.cwd(), "kernel"), repoPath: repo },
    isolation: { image: "test-builder", containerFactory: input => {
      factoryOptions = input.options;
      return {
        start: async () => { started = true; }, stop: async () => { started = false; },
        name: input.name, get isAlive() { return started; },
        exec: async (command, cwd) => {
          assert.equal(started, true);
          assert.equal(cwd, input.workspace);
          checkout = command;
          const branch = command.match(/'checkout' '--no-recurse-submodules' '-b' '([^']+)' '--'$/)?.[1];
          assert.ok(branch, command);
          execFileSync("git", ["checkout", "-b", branch], { cwd, stdio: "ignore" });
          return { exitCode: 0 };
        },
      };
    } },
  });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("验证容器内准备代码分支", { account: "dev", ticket: "AR-container", baseline: "main" });
  const task = service["tasks"].get(summary.id)!;
  task.summary.status = "running";
  task.summary.flow_engine = "ts";
  task.cwd = join(summary.workspace, "repo");
  execFileSync("git", ["config", "filter.repository-check.smudge", "false"], { cwd: repo });
  renameSync(repo, task.cwd);
  const observeTurn = t.mock.fn(() => {});
  t.mock.method(service["reviewRoundArchive"](task), "mainTurnObserver", () => observeTurn);
  const session = t.mock.method(CloudSession, "create", async (options: Parameters<typeof CloudSession.create>[0]) => {
    assert.match(checkout, /^git -c core\.hooksPath=\/dev\/null -c core\.fsmonitor=false/);
    assert.ok(options.extraTools?.some(tool => tool && typeof tool === "object" && "name" in tool && tool.name === "advance_stage"));
    options.onICodeFallback?.();
    options.eventLog.append({ eventId: 1, taskId: summary.id, sessionId: "main",
      ts: new Date().toISOString(), kind: "turn_finished", payload: { reason: "end_turn" } });
    assert.equal(factoryOptions?.allowHostGateway, false);
    assert.equal(readTsFlowState(task.cwd)?.current, "grill");
    throw new Error("本例在会话启动前结束");
  });
  await service["launch"](task, task.controlEpoch);
  assert.equal(session.mock.callCount(), 1);
  assert.equal(observeTurn.mock.callCount(), 1);
  assert.match(task.summary.detail ?? "", /本例在会话启动前结束/);
});

test("read-only TS analysis can save only its three plan files via the host tool", async t => {
  const { root, repo } = makeTempGitRepo();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  let active = true;
  const tool = createTsAnalysisOutputTool(repo, "AR-PLAN", () => { if (!active) throw new Error("会话已暂停"); });
  await tool.execute("record", { file: "story.md", content: "# 需求分析" });
  assert.equal(readFileSync(join(repo, ".mae-flow-work", "AR-PLAN", "story.md"), "utf8"), "# 需求分析");
  await assert.rejects(tool.execute("invalid", { file: "main.js" as "story.md", content: "代码内容" }), /允许保存/);
  active = false;
  await assert.rejects(tool.execute("late", { file: "story.md", content: "旧会话内容" }), /会话已暂停/);
  assert.equal(readFileSync(join(repo, ".mae-flow-work", "AR-PLAN", "story.md"), "utf8"), "# 需求分析");
});

test("无代码改动的工作台解释等待责任人验收，重新投影时仍开放", async t => {
  const { root, repo, git } = await flowAt("delivery_watch");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test",
    modelsJson: {}, maxConcurrent: 0, host: { kernelRoot: join(root, "missing-kernel"), repoPath: repo } });
  t.after(async () => { await service.shutdown(); rmSync(root, { recursive: true, force: true }); });
  const summary = service.create("核对无需改动的检视意见", { account: "dev", ticket: "AR20261204011" });
  const task = service["tasks"].get(summary.id)!;
  task.cwd = repo;
  task.summary.flow_engine = "ts";
  const annotations = service["annotations"](task);
  const annotation = annotations.add({ author: "dev", artifact: "__workspace_diff__", file: "source.ts", line: 1,
    anchor: "输入校验", kind: "code", note: "这里需要更严格的检查吗？" });
  annotations.markSent([annotation.id], "interrupt", "dev");
  annotations.respond(annotation.id, { outcome: "not_fixed", summary: "现有校验覆盖本场景", evidence: [] });
  const items = [{ id: "workspace-no-change", source: "workspace", source_id: annotation.id, source_revision: 0,
    kind: "code", summary: annotation.note, verification: "owner" }];
  openTsFeedbackBatch(repo, { schema: "mae-flow-feedback-batch/1", batch_id: "unchanged", task_id: summary.id,
    opened_at: new Date().toISOString(), base_sha: git("rev-parse", "HEAD"), items });
  assert.equal(service["recordActiveFeedbackResult"](task), undefined);
  const state = readTsFlowState(repo)!;
  assert.equal(state.delivery_loop.batches?.[0]?.resolution?.changed, false);
  assert.equal(state.delivery_loop.batches?.[0]?.status, "addressed");
  const index = new FeedbackStore(join(summary.workspace, "feedback", "index.jsonl"));
  assert.equal(index.list()[0]?.status, "awaiting_verification");
  delete state.delivery_loop.batches;
  const rebuilt = new FeedbackStore(join(root, "recovered-feedback.jsonl"));
  projectKernelFeedback(state, rebuilt, []);
  assert.equal(rebuilt.list()[0]?.status, "awaiting_verification");
  assert.equal(rebuilt.list()[0]?.resolution, "现有校验覆盖本场景");
});
