import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  buildIssueDossier,
  classifyUnsolvedIssue,
  freezeIssueImprovementCode,
  ISSUE_CODE_ARCHIVE_DIR,
  ISSUE_IMPROVEMENT_DIR,
  issueImprovementCodeTool,
} from "../src/issueFlow/issueImprovementEvidence.ts";
import {
  IssueImprovements,
  readIssueImprovementPolicy,
  updateIssueImprovementPolicy,
  type IssueImprovementRunner,
} from "../src/issueFlow/issueImprovement.ts";
import { ISSUE_CODE_ORIGIN_FILE, ISSUE_CODE_ORIGIN_SCHEMA_VERSION } from "../src/issueFlow/codeOrigin.ts";
import { reclaimIssueWorkspace } from "../src/issueFlowWorkspaceReclaim.ts";
import { saveState, type IssueSessionState } from "../src/issueFlow/state.ts";
import { IssueFlowService } from "../src/issueFlow/service.ts";
import { createTaskServer } from "../src/server.ts";
import { TaskService } from "../src/taskService.ts";
import { LocalAuth } from "../src/auth.ts";

function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function makeIssueState(overrides: Partial<IssueSessionState> = {}): IssueSessionState {
  const now = new Date().toISOString();
  return {
    id: "issue-100",
    account: "dev1",
    reporter: "dev1",
    title: "测试问题单",
    description: "测试问题描述",
    source: "dts",
    ticket: "DTS2026120100100",
    module: "核心特性",
    status: "archived",
    stage: "fix",
    stage_note: "已归档",
    stage_at: now,
    created_at: now,
    updated_at: now,
    conclusion: { kind: "delivered", summary: "修复完成", at: now },
    ...overrides,
  };
}

function initGitRepo(dir: string): { base: string; first: string; rework: string } {
  mkdirSync(dir, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Tester");
  git("config", "user.email", "tester@example.com");
  writeFileSync(join(dir, "app.ts"), "export const v = 1;\n");
  git("add", ".");
  git("commit", "-m", "chore: base");
  const base = git("rev-parse", "HEAD");
  writeFileSync(join(dir, "app.ts"), "export const v = 2;\n");
  git("add", ".");
  git("commit", "-m", "fix: first attempt");
  const first = git("rev-parse", "HEAD");
  writeFileSync(join(dir, "app.ts"), "export const v = 3;\nexport const guard = true;\n");
  git("add", ".");
  git("commit", "-m", "fix: rework after verify fail");
  const rework = git("rev-parse", "HEAD");
  return { base, first, rework };
}

test("classifyUnsolvedIssue 与 DTS 一次解决率口径完全一致", () => {
  const delivered = makeIssueState();
  assert.equal(classifyUnsolvedIssue(delivered, { report_version_count: 1, verify_fail_count: 0 }).eligible, false);

  const multiReport = classifyUnsolvedIssue(delivered, { report_version_count: 3, verify_fail_count: 0 });
  assert.equal(multiReport.eligible, true);
  if (multiReport.eligible) {
    assert.equal(multiReport.scenario, "human_guided");
    assert.match(multiReport.reasons.join(" "), /定位多版/);
  }

  const verifyFail = classifyUnsolvedIssue(delivered, { report_version_count: 1, verify_fail_count: 2 });
  assert.equal(verifyFail.eligible, true);
  if (verifyFail.eligible) {
    assert.equal(verifyFail.scenario, "human_guided");
    assert.match(verifyFail.reasons.join(" "), /验证打回/);
  }

  const negCancel = classifyUnsolvedIssue(
    makeIssueState({ status: "canceled", conclusion: undefined, cancel_reason: "inaccurate" }),
    { report_version_count: 1, verify_fail_count: 0 },
  );
  assert.equal(negCancel.eligible, true);
  if (negCancel.eligible) assert.equal(negCancel.scenario, "abandoned");

  for (const neutral of ["resolved", "accidental", "wrong_module", undefined] as const) {
    const res = classifyUnsolvedIssue(
      makeIssueState({ status: "canceled", conclusion: undefined, cancel_reason: neutral }),
      { report_version_count: 1, verify_fail_count: 0 },
    );
    assert.equal(res.eligible, false, `中性取消 ${String(neutral)} 不应进入分析`);
  }

  assert.equal(
    classifyUnsolvedIssue(makeIssueState({ ticket: undefined }), { report_version_count: 3, verify_fail_count: 1 }).eligible,
    false,
  );
});

test("回收前冻结代码差异且终态清理保留 issue-improvement 目录，删 repo/ 后仍可只读核证", async () => {
  const root = makeTempDir("issue-imp-freeze-");
  try {
    const dataDir = join(root, "data");
    const issueRoot = join(dataDir, "issues", "issue-200");
    const repoUrl = "https://git.example.com/team/demo-repo.git";
    const repoDir = join(issueRoot, "repo", "demo-repo");
    const { base, first, rework } = initGitRepo(repoDir);

    const state = makeIssueState({
      id: "issue-200",
      repo_url: repoUrl,
      repo_urls: [repoUrl],
      pushes: [{ repo: repoUrl, branch: "fix/demo", sha: rework, at: new Date().toISOString() }],
    });
    saveState(issueRoot, state);
    writeFileSync(join(issueRoot, ISSUE_CODE_ORIGIN_FILE), JSON.stringify({
      schema_version: ISSUE_CODE_ORIGIN_SCHEMA_VERSION,
      generated_at: new Date().toISOString(),
      session_id: state.id,
      by_repo: [{
        repo: repoUrl, branch: "fix/demo", head: rework, head_basis: "mr_branch", base,
        boundary: { kind: "verify_fail", at: new Date().toISOString(), push_sha: first },
        lines: { first: 2, rework: 3, external: 0 },
        commits: [
          { sha: first, subject: "fix: first attempt", at: new Date().toISOString(), origin: "first", adds: 1, dels: 1 },
          { sha: rework, subject: "fix: rework after verify fail", at: new Date().toISOString(), origin: "rework", adds: 2, dels: 1 },
        ],
      }],
    }));
    mkdirSync(join(issueRoot, ".mae-flow-work", "business-modules"), { recursive: true });
    writeFileSync(join(issueRoot, ".mae-flow-work", "business-modules", "INDEX.md"), "# 业务知识索引\n- 主备倒换保护窗规则\n");
    writeFileSync(join(issueRoot, "agent-scratch.tmp"), "should be cleaned");

    const archiveRoot = join(issueRoot, ISSUE_IMPROVEMENT_DIR, ISSUE_CODE_ARCHIVE_DIR);
    const frozen = await freezeIssueImprovementCode(issueRoot, state, archiveRoot);
    assert.equal(frozen.repos_frozen, 1);
    assert.ok(frozen.bytes > 0);
    assert.ok(existsSync(join(archiveRoot, "business-knowledge-index.md")));

    // 模拟终态现场回收：删 repo/ 与白名单外文件
    rmSync(join(issueRoot, "repo"), { recursive: true, force: true });
    state.repo_reclaimed_at = new Date().toISOString();
    const reclaim = reclaimIssueWorkspace(issueRoot, { dataDir });
    assert.equal(reclaim.refused, undefined);
    assert.ok(!existsSync(join(issueRoot, "agent-scratch.tmp")));
    assert.ok(existsSync(join(issueRoot, ISSUE_IMPROVEMENT_DIR, ISSUE_CODE_ARCHIVE_DIR, "index.json")));

    // 删掉 repo/ 后，代码工具仍能读取冻结的 diff 与源码并落证据收据
    const receiptRoot = join(issueRoot, ISSUE_IMPROVEMENT_DIR, "test-receipts");
    const tool = issueImprovementCodeTool(issueRoot, state, archiveRoot, receiptRoot);
    const diffRes = await tool.execute("1", { action: "diff", repo: "demo-repo", sha: rework });
    const diffPayload = JSON.parse(diffRes.content[0].text) as { text: string; citation: string };
    assert.match(diffPayload.text, /guard = true/);
    assert.match(diffPayload.citation, /^analysis:\/\/evidence\/[a-f0-9]{64}$/);

    const readRes = await tool.execute("2", { action: "read", repo: "demo-repo", sha: rework, path: "app.ts" });
    const readPayload = JSON.parse(readRes.content[0].text) as { text: string };
    assert.match(readPayload.text, /export const v = 3/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("buildIssueDossier 完整提取人工对话、接管、检视意见与验证打回", () => {
  const root = makeTempDir("issue-imp-dossier-");
  try {
    const dataDir = join(root, "data");
    const issueRoot = join(dataDir, "issues", "issue-201");
    mkdirSync(issueRoot, { recursive: true });
    const state = makeIssueState({ id: "issue-201", repo_reclaimed_at: new Date().toISOString() });
    saveState(issueRoot, state);
    writeFileSync(join(issueRoot, "events.jsonl"), [
      JSON.stringify({ at: "2026-12-01T10:00:00Z", kind: "user_message", payload: { text: "请重点看主备倒换 30s 保护窗" } }),
      JSON.stringify({ at: "2026-12-01T10:15:00Z", kind: "user_message", payload: { via: "takeover", text: "人工排查确认是 config-center 同步时序" } }),
      JSON.stringify({ at: "2026-12-01T10:30:00Z", kind: "human_decision", payload: { gate: "env_verify", decision: "fail", note: "批量下发入口漏改" } }),
    ].join("\n") + "\n");

    const classification = classifyUnsolvedIssue(state, { report_version_count: 2, verify_fail_count: 1 });
    assert.equal(classification.eligible, true);
    if (!classification.eligible) return;

    const dossier = buildIssueDossier({
      issueRoot,
      state,
      facts: {
        id: state.id, ticket: state.ticket, status: state.status, conclusion_kind: "delivered",
        report_version_count: 2, verify_fail_count: 1, review_count: 1,
      },
      classification,
      dataDir,
      archiveRoot: join(issueRoot, ISSUE_IMPROVEMENT_DIR, ISSUE_CODE_ARCHIVE_DIR),
    });

    assert.equal(dossier.classification.scenario, "human_guided");
    assert.equal(dossier.human_interventions.length, 3);
    assert.deepEqual(dossier.human_interventions.map(i => i.channel), ["user_message", "takeover", "human_decision"]);
    assert.equal(dossier.evidence_boundaries.code_diff_available, false);
    assert.ok(dossier.evidence_boundaries.limitations.some(line => line.includes("已回收")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("IssueImprovements 队列优先级（手动 > 新终态 > 30天补跑）、防伪造引用与中断恢复", async () => {
  const root = makeTempDir("issue-imp-queue-");
  try {
    const dataDir = join(root, "data");
    const order: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>(resolve => { releaseFirst = resolve; });

    const runner: IssueImprovementRunner = async (input) => {
      order.push(input.issueId);
      if (input.issueId === "issue-block") await firstGate;
      if (input.issueId === "issue-forged") {
        return "## 初步结论\n伪造引用 [查看证据](analysis://evidence/" + "a".repeat(64) + ")";
      }
      const evidenceDir = join(input.runRoot, "evidence");
      mkdirSync(evidenceDir, { recursive: true });
      const hash = "b".repeat(64);
      writeFileSync(join(evidenceDir, `${hash}.json`), JSON.stringify({ citation: "analysis://issue/events.jsonl", text: "真实证据正文" }));
      return `## 初步结论\n问题已核实 [查看证据](analysis://evidence/${hash})\n`;
    };

    const improvements = new IssueImprovements(() => ({
      dataDir,
      model: { choice: { provider: "mock", model: "mock" }, json: {} },
    }), runner);

    const now = Date.now();
    const mkCand = (id: string, daysAgo: number, opts: { solved?: boolean; cancelReason?: IssueSessionState["cancel_reason"] } = {}) => {
      const at = new Date(now - daysAgo * 86_400_000).toISOString();
      const issueRoot = join(dataDir, "issues", id);
      mkdirSync(issueRoot, { recursive: true });
      const state = opts.cancelReason
        ? makeIssueState({ id, status: "canceled", conclusion: undefined, cancel_reason: opts.cancelReason, updated_at: at })
        : makeIssueState({ id, updated_at: at, conclusion: { kind: "delivered", summary: "ok", at } });
      saveState(issueRoot, state);
      return {
        issueRoot,
        state,
        facts: {
          id, ticket: state.ticket, status: state.status, conclusion_kind: state.conclusion?.kind,
          report_version_count: opts.solved ? 1 : 2, verify_fail_count: 0, review_count: opts.solved ? 0 : 1,
          ...(opts.cancelReason ? { cancel_reason: opts.cancelReason } : {}),
        },
      };
    };

    // 1. 先塞入一个占位任务占住单工作槽，再同时排补跑、新终态、手动，验证优先级
    const blocker = mkCand("issue-block", 1);
    const oldWithin30 = mkCand("issue-backfill-old", 10);
    const newWithin30 = mkCand("issue-backfill-new", 2);
    const tooOld = mkCand("issue-over-30", 45);
    const solved = mkCand("issue-solved", 1, { solved: true });
    const freshTerminal = mkCand("issue-fresh", 0);
    const manual = mkCand("issue-manual", 5, { cancelReason: "slow" });
    const forged = mkCand("issue-forged", 1);

    improvements.start(blocker);
    const backfilled = improvements.scheduleBackfill([oldWithin30, newWithin30, tooOld, solved], dataDir, now);
    assert.equal(backfilled, 2, "只补跑 30 天内未一次解决单，排除超期单和已一次解决单");
    improvements.consider(freshTerminal);
    improvements.start(manual);

    releaseFirst();
    await improvements.flush();

    assert.deepEqual(order, [
      "issue-block",
      "issue-manual",       // priority 0: 手动最先
      "issue-fresh",        // priority 1: 新终态其次
      "issue-backfill-new", // priority 2: 30天补跑按从新到旧
      "issue-backfill-old",
    ]);

    // 验证已发布报告与证据收据读取
    const view = improvements.view(manual.issueRoot, manual.state.id, true);
    assert.equal(view.state?.status, "completed");
    assert.equal(view.state?.available, true);
    assert.match(view.markdown ?? "", /人直接放弃/);
    const ev = improvements.evidence(manual.issueRoot, "b".repeat(64)) as { text: string };
    assert.equal(ev.text, "真实证据正文");
    assert.throws(() => improvements.evidence(manual.issueRoot, "c".repeat(64)), /没有读取此证据/);

    // 2. 伪造证据引用被拒绝发布
    improvements.start(forged);
    await improvements.flush();
    const forgedView = improvements.view(forged.issueRoot, forged.state.id, true);
    assert.equal(forgedView.state?.status, "failed");
    assert.equal(forgedView.state?.available, false);
    assert.match(forgedView.state?.message ?? "", /未读取的证据/);

    // 3. 策略读写与校验
    assert.deepEqual(readIssueImprovementPolicy(dataDir), { enabled: true, backfill_days: 30 });
    const updated = updateIssueImprovementPolicy(dataDir, { enabled: false, backfill_days: 14 });
    assert.equal(updated.enabled, false);
    assert.equal(updated.backfill_days, 14);
    assert.throws(() => updateIssueImprovementPolicy(dataDir, { enabled: "yes" }), /布尔值/);

    // 4. 孤儿 running 状态在无内存任务时投影为 failed
    const orphanRoot = join(dataDir, "issues", "issue-orphan");
    mkdirSync(join(orphanRoot, ISSUE_IMPROVEMENT_DIR), { recursive: true });
    writeFileSync(join(orphanRoot, ISSUE_IMPROVEMENT_DIR, "state.json"), JSON.stringify({
      status: "running", started_at: new Date().toISOString(), scenario: "human_guided", available: false,
    }));
    const orphanView = improvements.view(orphanRoot, "issue-orphan");
    assert.equal(orphanView.state?.status, "failed");
    assert.match(orphanView.state?.message ?? "", /服务中断/);

    await improvements.shutdown();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("IssueFlowService 路由权限、onceGeneratedStats 投影与策略端点联调", async () => {
  const root = makeTempDir("issue-imp-http-");
  let server: Server | undefined;
  let issueFlow: IssueFlowService | undefined;
  let taskService: TaskService | undefined;
  try {
    const dataDir = join(root, "data");
    mkdirSync(dataDir, { recursive: true });
    const auth = new LocalAuth(join(dataDir, "auth.json"));
    auth.createUser("admin", "Admin123456!", "admin", "管理员");
    auth.createUser("dev1", "Dev12345678!", "developer", "开发者");

    // 预置两条终态单：一条已一次解决，一条负面原因终止
    const now = new Date().toISOString();
    const solvedRoot = join(dataDir, "issues", "issue-solved-1");
    saveState(solvedRoot, makeIssueState({ id: "issue-solved-1", ticket: "DTS2026120100001", updated_at: now }));
    const unsolvedRoot = join(dataDir, "issues", "issue-unsolved-1");
    saveState(unsolvedRoot, makeIssueState({
      id: "issue-unsolved-1",
      ticket: "DTS2026120100002",
      status: "canceled",
      conclusion: undefined,
      cancel_reason: "slow",
      cancel_reason_text: "预热和编译卡顿半小时",
      updated_at: now,
    }));

    const runner: IssueImprovementRunner = async (input) => {
      const evidenceDir = join(input.runRoot, "evidence");
      mkdirSync(evidenceDir, { recursive: true });
      const hash = "d".repeat(64);
      writeFileSync(join(evidenceDir, `${hash}.json`), JSON.stringify({ citation: "analysis://issue/issue.json", text: "耗时卡在预热阶段" }));
      return `## 初步结论\n本单为耗时阻塞导致的放弃 [查看证据](analysis://evidence/${hash})\n`;
    };

    issueFlow = new IssueFlowService({
      dataDir,
      provider: "mock",
      model: "mock",
      modelsJson: {},
      improvementRunner: runner,
    });
    await new Promise<void>(resolve => setImmediate(resolve));
    await issueFlow.flushImprovements();

    taskService = new TaskService({
      dataDir,
      provider: "mock",
      model: "mock",
      modelsJson: {},
      maxConcurrent: 1,
    });

    server = createTaskServer(taskService, { auth, issueFlow });
    await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
    const port = (server!.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;
    const login = async (username: string, password: string) => {
      const res = await fetch(`${base}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      assert.equal(res.status, 200);
      const cookie = res.headers.get("set-cookie")?.split(";")[0];
      assert.ok(cookie);
      return { cookie };
    };
    const devHeaders = await login("dev1", "Dev12345678!");
    const adminHeaders = await login("admin", "Admin123456!");

    // 1. 启动自动补跑应已产出 issue-unsolved-1 的报告，并投影到 once-generated
    const statsRes = await fetch(`${base}/issues/once-generated`, { headers: devHeaders });
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json() as { per_session: Array<{ id: string; improvement?: { status: string; available: boolean } }> };
    const unsolvedRow = stats.per_session.find(r => r.id === "issue-unsolved-1");
    const solvedRow = stats.per_session.find(r => r.id === "issue-solved-1");
    assert.equal(unsolvedRow?.improvement?.status, "completed");
    assert.equal(unsolvedRow?.improvement?.available, true);
    assert.equal(solvedRow?.improvement, undefined);

    // 2. 普通登录用户可读报告与证据，可手动重跑未一次解决单，但不能触发已一次解决单
    const getRes = await fetch(`${base}/issues/issue-unsolved-1/improvement`, { headers: devHeaders });
    assert.equal(getRes.status, 200);
    const report = await getRes.json() as { state?: { status: string }; markdown?: string };
    assert.equal(report.state?.status, "completed");
    assert.match(report.markdown ?? "", /耗时阻塞/);

    const evRes = await fetch(`${base}/issues/issue-unsolved-1/improvement/evidence?ref=${"d".repeat(64)}`, { headers: devHeaders });
    assert.equal(evRes.status, 200);
    assert.match(await evRes.text(), /耗时卡在预热阶段/);

    const badEv = await fetch(`${base}/issues/issue-unsolved-1/improvement/evidence?ref=bad`, { headers: devHeaders });
    assert.equal(badEv.status, 404);

    const solvedPost = await fetch(`${base}/issues/issue-solved-1/improvement`, { method: "POST", headers: devHeaders });
    assert.equal(solvedPost.status, 409);

    const retryPost = await fetch(`${base}/issues/issue-unsolved-1/improvement`, { method: "POST", headers: devHeaders });
    assert.equal(retryPost.status, 202);
    await issueFlow.flushImprovements();

    // 3. 策略端点：普通用户可读不可改，管理员可改
    const devPolicyGet = await fetch(`${base}/delivery-analytics/issue-improvement-policy`, { headers: devHeaders });
    assert.equal(devPolicyGet.status, 200);
    assert.equal((await devPolicyGet.json() as { can_configure: boolean }).can_configure, false);

    const devPolicyPut = await fetch(`${base}/delivery-analytics/issue-improvement-policy`, {
      method: "PUT", headers: { ...devHeaders, "content-type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(devPolicyPut.status, 403);

    const adminPolicyPut = await fetch(`${base}/delivery-analytics/issue-improvement-policy`, {
      method: "PUT", headers: { ...adminHeaders, "content-type": "application/json" },
      body: JSON.stringify({ enabled: false, backfill_days: 15 }),
    });
    assert.equal(adminPolicyPut.status, 200);
    const policyBody = await adminPolicyPut.json() as { enabled: boolean; backfill_days: number; can_configure: boolean };
    assert.equal(policyBody.enabled, false);
    assert.equal(policyBody.backfill_days, 15);
    assert.equal(policyBody.can_configure, true);
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    if (issueFlow) await issueFlow.shutdown();
    if (taskService) await taskService.shutdown();
    rmSync(root, { recursive: true, force: true });
  }
});
