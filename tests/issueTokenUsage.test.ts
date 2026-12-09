import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { IssueFlowService } from "../src/issueFlow/service.ts";
import { handleIssueRoutes } from "../src/issueFlow/routes.ts";
import { issueTokenUsageSnapshot, newIssueTokenUsage, recordIssueTokenUsage } from "../src/issueFlow/tokenUsage.ts";
import { calibrateTokenHistory, estimateTokenHistory, inspectTokenHistory, recoverNativeTokenHistory } from "../src/issueFlow/tokenUsageHistory.ts";
import { modelTokenUsageSample } from "../src/tokenUsage.ts";
import { aggregateIssueTokenUsage, groupIssueTokenUsage } from "../web/src/issues/issueTokenTotals.ts";
import { mfcTemp } from "./mfcTmp.ts";

async function until<T>(probe: () => T | undefined, label: string): Promise<T> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const value = probe();
    if (value !== undefined) return value;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error(`等待超时：${label}`);
}

function getIssueOverHttp(service: IssueFlowService, id: string): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    void handleIssueRoutes({ method: "GET", url: `/issues/${id}` } as any,
      { writeHead: () => {}, end: (body: string) => resolve(JSON.parse(body)) } as any,
      ["issues", id], { issueFlow: service, authEnabled: false }).catch(reject);
  });
}

const cutoff = "2026-11-17T08:00:00.000Z";
const oldAt = "2026-11-17T07:00:00.000Z";
const newAt = "2099-01-01T09:00:00.000Z";

function writeJsonl(path: string, rows: unknown[]) {
  writeFileSync(path, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
}

function nativeHistory(root: string) {
  const folder = join(root, "pi-agent", "sessions", "main");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "current.json"), JSON.stringify({ identity: { task: "issue-1", session: "main" }, file: "session.jsonl" }));
  writeJsonl(join(folder, "session.jsonl"), [
    { type: "message", id: "old", timestamp: oldAt, message: { role: "assistant", provider: "p", model: "m", usage: { input: 100, output: 20, cacheRead: 80, cacheWrite: 0 } } },
    { type: "message", id: "new", timestamp: newAt, message: { role: "assistant", provider: "p", model: "m", usage: { input: 999, output: 999 } } },
  ]);
}

test("提供方实报按需求口径累计，缓存单列，缺失不显示为零", () => {
  assert.equal(modelTokenUsageSample({ content: "没有 usage" }, "main"), undefined);
  const sample = modelTokenUsageSample({ usage: { input: 20, output: 5, cacheRead: 80, cacheWrite: 3 } }, "main", cutoff)!;
  const state = recordIssueTokenUsage(newIssueTokenUsage(cutoff, "none"), sample);
  const usage = issueTokenUsageSnapshot(state, Date.parse(cutoff))!;
  assert.deepEqual(usage.actual, { input_tokens: 20, output_tokens: 5, total_tokens: 25, cache_read_tokens: 80, cache_write_tokens: 3 });
  assert.equal(usage.total?.total_tokens, 25);
  assert.equal(issueTokenUsageSnapshot(newIssueTokenUsage(cutoff, "none")), undefined);
  assert.equal(issueTokenUsageSnapshot({ ...state, recorded: undefined, missing_reports: 1 })?.total, undefined);
  const incomplete = modelTokenUsageSample({ usage: { output: 5 } }, "main", cutoff)!;
  const partial = issueTokenUsageSnapshot(recordIssueTokenUsage(newIssueTokenUsage(cutoff, "none"), incomplete))!;
  assert.equal(partial.missing_input, true);
  assert.equal(partial.missing_reports, 1);
});

test("问题会话实际调用实时保存，重启后恢复且用量更新不改变业务时间", async () => {
  const dataDir = mfcTemp("mfc-issue-token-live-");
  const model = new ScriptedModelServer([{ tool: { name: "AskUserQuestion", input: { questions: [{ question: "请补充环境信息" }] } } }],
    "scripted-v1", { usage: { input_tokens: 100, output_tokens: 5, cache_read_input_tokens: 80 } });
  await model.start();
  const options = { dataDir, provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson() };
  const service = new IssueFlowService(options);
  let reopened: IssueFlowService | undefined;
  try {
    const created = service.create({ account: "dev", title: "统计问题会话", ticket: "DTS-TOKEN" });
    const live = await until(() => {
      const issue = service.get(created.id);
      return issue.token_usage?.actual ? issue : undefined;
    }, "提供方返回用量");
    assert.ok(live.token_usage!.actual!.input_tokens >= 100);
    assert.ok(live.token_usage!.actual!.output_tokens >= 5);
    assert.ok((live.token_usage!.actual!.cache_read_tokens ?? 0) >= 80);
    const internal = (service as any).live.get(created.id);
    const businessUpdatedAt = internal.state.updated_at;
    (service as any).recordTokenUsage(internal, { input_tokens: 7, output_tokens: 2, at: new Date().toISOString(), session_id: "child-1" });
    assert.equal(internal.state.updated_at, businessUpdatedAt);
    const saved = JSON.parse(readFileSync(join(dataDir, "issues", created.id, "issue.json"), "utf8"));
    assert.equal(saved.updated_at, businessUpdatedAt);
    const actual = service.get(created.id).token_usage!.actual!;
    assert.deepEqual(saved.token_usage_state.recorded.input_tokens, actual.input_tokens);
    const wire = await getIssueOverHttp(service, created.id);
    assert.equal(wire.token_usage.actual.input_tokens, actual.input_tokens);
    assert.equal("token_usage_state" in wire, false, "内部恢复记录不应暴露到 API");
    await service.shutdown();
    reopened = new IssueFlowService(options);
    assert.ok(reopened.get(created.id).token_usage!.actual!.input_tokens >= actual.input_tokens);
  } finally {
    await reopened?.shutdown();
    await service.shutdown();
    await model.stop();
  }
});

test("模型没有返回可用用量时，会话标记缺失而非显示零", async () => {
  const dataDir = mfcTemp("mfc-issue-token-missing-");
  const model = new ScriptedModelServer([{ tool: { name: "AskUserQuestion", input: { questions: [{ question: "请补充信息" }] } } }],
    "scripted-v1", { usage: { input_tokens: 0, output_tokens: 0 } });
  await model.start();
  const service = new IssueFlowService({ dataDir, provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson() });
  try {
    const created = service.create({ account: "dev", title: "用量缺失", ticket: "DTS-MISSING" });
    const usage = await until(() => {
      const value = service.get(created.id).token_usage;
      return value?.missing_reports ? value : undefined;
    }, "未上报用量");
    assert.equal(usage.actual, undefined);
    assert.equal(usage.total, undefined);
  } finally { await service.shutdown(); await model.stop(); }
});

test("历史恢复按接入时刻截断，主会话实报与子会话估算不重复", () => {
  const root = mfcTemp("mfc-issue-token-history-");
  nativeHistory(root);
  const events = [
    { ts: oldAt, sessionId: "main", kind: "user_message", payload: { text: "主会话问题" } },
    { ts: oldAt, sessionId: "main", kind: "model_usage", payload: { purpose: "agent", provider: "p", model: "m", reasoning_tokens: 0 } },
    { ts: oldAt, sessionId: "main", kind: "assistant_message", payload: { text: "主会话回答" } },
    { ts: oldAt, sessionId: "main", kind: "agent_spawned", payload: { child_session_id: "child-1", prompt: "请检查相关代码" } },
    { ts: oldAt, sessionId: "child-1", kind: "model_usage", payload: { purpose: "agent", provider: "p", model: "m", reasoning_tokens: 4 } },
    { ts: oldAt, sessionId: "child-1", kind: "assistant_message", payload: { text: "检查完毕" } },
    { ts: newAt, sessionId: "child-1", kind: "model_usage", payload: { purpose: "agent", provider: "p", model: "m", reasoning_tokens: 999 } },
  ];
  writeJsonl(join(root, "events.jsonl"), events);
  const state = newIssueTokenUsage(cutoff, "pending");
  const evidence = inspectTokenHistory(root, state);
  assert.deepEqual(evidence.native.counts, { input_tokens: 100, output_tokens: 20, cache_read_tokens: 80 });
  assert.deepEqual(evidence.native.sessions, ["main"]);
  assert.equal(evidence.native.calls, 1);
  const estimate = estimateTokenHistory(evidence, new Map())!;
  assert.equal(estimate.comparable, false);
  assert.equal(estimate.partial, true);
  assert.ok(estimate.counts.input_tokens > 0 && estimate.counts.output_tokens >= 4);
  assert.ok(estimate.counts.output_tokens < 999, "接入之后的记录不能进入历史估算");
  const calibrated = estimateTokenHistory(evidence, new Map([["p/m", { inputRatio: 2, outputRatio: 3, samples: 6, mape: 0.1 }]]))!;
  assert.equal(calibrated.comparable, true);
  assert.equal(calibrated.calibration?.samples, 6);
  assert.deepEqual(recoverNativeTokenHistory(root, cutoff).counts, evidence.native.counts);
});

test("历史转写缺少调用和缓存事实时只显示不可比较的粗略估算", () => {
  const root = mfcTemp("mfc-issue-token-transcript-");
  const path = join(root, "transcript.jsonl");
  writeJsonl(path, [
    { type: "user", message: { role: "user", content: [{ type: "text", text: "分析登录失败" }] } },
    { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "检查配置" }] } },
  ]);
  const bytes = readFileSync(path).length;
  const evidence = inspectTokenHistory(root, newIssueTokenUsage(cutoff, "pending", bytes));
  const estimate = estimateTokenHistory(evidence, new Map())!;
  assert.equal(estimate.comparable, false);
  assert.equal(estimate.partial, true);
  assert.ok(estimate.counts.input_tokens > 0 && estimate.counts.output_tokens > 0);
});

test("缺少压缩后的上下文时，历史估算不能标为可比较", () => {
  const root = mfcTemp("mfc-issue-token-compacted-");
  writeJsonl(join(root, "events.jsonl"), [
    { ts: oldAt, sessionId: "main", kind: "user_message", payload: { text: "分析问题" } },
    { ts: oldAt, sessionId: "main", kind: "model_usage", payload: { purpose: "agent", provider: "p", model: "m", reasoning_tokens: 0 } },
    { ts: oldAt, sessionId: "main", kind: "assistant_message", payload: { text: "先检查日志" } },
    { ts: oldAt, sessionId: "main", kind: "model_usage", payload: { purpose: "compaction", provider: "p", model: "m", reasoning_tokens: 0 } },
    { ts: oldAt, sessionId: "main", kind: "model_usage", payload: { purpose: "agent", provider: "p", model: "m", reasoning_tokens: 0 } },
    { ts: oldAt, sessionId: "main", kind: "assistant_message", payload: { text: "压缩后继续" } },
  ]);
  const evidence = inspectTokenHistory(root, newIssueTokenUsage(cutoff, "pending"));
  const estimate = estimateTokenHistory(evidence, new Map([["p/m", { inputRatio: 2, outputRatio: 3, samples: 6, mape: 0.1 }]]))!;
  assert.equal(estimate.partial, true);
  assert.equal(estimate.comparable, false);
});

test("服务后台恢复历史用量并投影到登记问题统计，不改变结论时间", async () => {
  const dataDir = mfcTemp("mfc-issue-token-backfill-");
  const root = join(dataDir, "issues", "issue-1");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "issue.json"), JSON.stringify({ id: "issue-1", account: "dev", reporter: "dev",
    created_at: oldAt, updated_at: oldAt, title: "历史登记", description: "", source: "manual", scenario: "no_ticket",
    status: "archived", stage: "analyze", stage_at: oldAt, stage_note: "", conclusion: { kind: "non_issue", at: oldAt } }));
  nativeHistory(root);
  const service = new IssueFlowService({ dataDir, provider: "p", model: "m", modelsJson: {} });
  try {
    const usage = await until(() => {
      const item = service.get("issue-1").token_usage;
      return item?.actual && item.history_status !== "pending" ? item : undefined;
    }, "历史用量恢复");
    assert.equal(usage.actual?.total_tokens, 120);
    assert.equal(usage.history_status, "partial");
    assert.equal(service.get("issue-1").updated_at, oldAt);
    const row = service.registrationStats().per_session.find(item => item.id === "issue-1")!;
    assert.equal(row.token_usage?.actual?.total_tokens, 120);
    assert.equal(row.concluded_at, oldAt);
  } finally { await service.shutdown(); }
});

test("DTS 首次打开时区分历史处理中，处理完成后归档转写可用于粗估", async () => {
  const dataDir = mfcTemp("mfc-issue-token-dts-history-");
  const root = join(dataDir, "issues", "issue-1");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "issue.json"), JSON.stringify({ id: "issue-1", account: "dev",
    created_at: oldAt, updated_at: oldAt, title: "旧 DTS", description: "", source: "dts", scenario: "ticket",
    ticket: "DTS-1", status: "archived", stage: "mr_green", stage_at: oldAt, stage_note: "",
    conclusion: { kind: "delivered", at: oldAt } }));
  // 旧转写的最后一条是完整 JSON，但没有末尾换行。
  writeFileSync(join(root, "transcript.jsonl"), [
    { type: "user", message: { role: "user", content: [{ type: "text", text: "调查登录失败" }] } },
    { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "检查配置" }] } },
  ].map(row => JSON.stringify(row)).join("\n"));
  const service = new IssueFlowService({ dataDir, provider: "p", model: "m", modelsJson: {}, deferRecovery: true });
  try {
    service.start();
    const readUsage = () => service.onceGeneratedStats().per_session[0]?.token_usage;
    const first = readUsage();
    await until(() => {
      const state = JSON.parse(readFileSync(join(root, "issue.json"), "utf8"));
      return state.token_usage_state?.history_status !== undefined ? true : undefined;
    }, "历史补算结束");
    const final = readUsage();
    assert.deepEqual([first?.history_status, final?.estimated?.comparable], ["pending", false]);
    assert.ok((final?.estimated?.total_tokens ?? 0) > 0);
  } finally { await service.shutdown(); }
});

test("DTS 用量跟随现有完成与终止范围，不把进行中或其他终止计入", async () => {
  const dataDir = mfcTemp("mfc-issue-token-dts-");
  for (const [id, status, reason] of [["issue-done", "archived", ""], ["issue-negative", "canceled", "inaccurate"],
    ["issue-other", "canceled", "resolved"], ["issue-active", "idle", ""]] as const) {
    const root = join(dataDir, "issues", id);
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, "issue.json"), JSON.stringify({ id, account: "dev", reporter: "dev",
      created_at: oldAt, updated_at: oldAt, title: id, description: "", source: "dts", scenario: "ticket",
      ticket: `DTS-${id}`, status, stage: "mr_green", stage_at: oldAt, stage_note: "",
      ...(status === "archived" ? { conclusion: { kind: "delivered", at: oldAt } } : {}),
      ...(reason ? { cancel_reason: reason } : {}),
      token_usage_state: { ...newIssueTokenUsage(oldAt, "none"), recorded: { input_tokens: 50, output_tokens: 10 } } }));
  }
  const service = new IssueFlowService({ dataDir, provider: "p", model: "m", modelsJson: {} });
  try {
    const rows = service.onceGeneratedStats().per_session;
    assert.deepEqual(rows.map(row => row.id).sort(), ["issue-done", "issue-negative"]);
    assert.deepEqual(rows.map(row => row.token_usage?.actual?.total_tokens), [60, 60]);
  } finally { await service.shutdown(); }
});

test("工作区回收先保存还未处理的原生用量", async () => {
  const dataDir = mfcTemp("mfc-issue-token-reclaim-");
  const root = join(dataDir, "issues", "issue-1");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "issue.json"), JSON.stringify({ id: "issue-1", account: "dev", reporter: "dev",
    created_at: oldAt, updated_at: oldAt, title: "历史会话", description: "", source: "manual", scenario: "no_ticket",
    status: "archived", stage: "analyze", stage_at: oldAt, stage_note: "", conclusion: { kind: "non_issue", at: oldAt } }));
  nativeHistory(root);
  const service = new IssueFlowService({ dataDir, provider: "p", model: "m", modelsJson: {} });
  try {
    (service as any).reclaimLooseEntries(root, "issue-1");
    assert.equal(existsSync(join(root, "pi-agent")), false);
    const saved = JSON.parse(readFileSync(join(root, "issue.json"), "utf8"));
    assert.equal(saved.token_usage_state.recovered.input_tokens, 100);
    assert.equal(saved.token_usage_state.recovered.output_tokens, 20);
    assert.equal(saved.updated_at, oldAt);
  } finally { await service.shutdown(); }
});

test("校准要求足够样本且留一误差可接受", () => {
  const stable = Array.from({ length: 6 }, (_, index) => ({ model: "p/m", input: 100 + index, output: 20 + index,
    actual: { input_tokens: 2 * (100 + index), output_tokens: 3 * (20 + index) } }));
  assert.equal(calibrateTokenHistory(stable.slice(0, 4)).size, 0);
  assert.deepEqual(calibrateTokenHistory(stable).get("p/m"), { inputRatio: 2, outputRatio: 3, samples: 6, mape: 0 });
  stable[0].actual.input_tokens = 1;
  assert.equal(calibrateTokenHistory(stable).size, 0);
});

test("汇总按会话去重，实报和可比较估算分开，不可比较估算不混入", () => {
  const actual = issueTokenUsageSnapshot(recordIssueTokenUsage(newIssueTokenUsage(cutoff, "none"),
    { input_tokens: 20, output_tokens: 5, at: cutoff, session_id: "main" }))!;
  const estimated = { ...actual, history_status: "estimated" as const,
    estimated: { input_tokens: 10, output_tokens: 2, total_tokens: 12, comparable: true, partial: false, method: "校准" } };
  const partial = { ...estimated, history_status: "partial" as const,
    estimated: { ...estimated.estimated, comparable: false, partial: true } };
  const totals = aggregateIssueTokenUsage([{ id: "1", token_usage: estimated }, { id: "1", token_usage: estimated },
    { id: "2", token_usage: partial }, { id: "3" }]);
  assert.equal(totals.sessions, 3);
  assert.equal(totals.available, 2);
  assert.equal(totals.actual.input, 40);
  assert.equal(totals.estimated.input, 10);
  assert.deepEqual(totals.rough, { sessions: 1, input: 10, output: 2 });
});

test("历史粗估即使没有真实记录也在总览和对应特性下看得到", () => {
  const tokens = { input_tokens: 100, output_tokens: 15, total_tokens: 115 };
  const usage = { history_status: "partial" as const,
    estimated: { ...tokens, comparable: false, partial: true, method: "粗估" }, total: tokens,
    input_tokens_per_minute: 0, output_tokens_per_minute: 0 };
  const rows = [{ id: "wide-1", module: "登录", token_usage: usage },
    { id: "wide-2", module: "登录" }, { id: "wide-3", module: "搜索", token_usage: usage }];
  const overview = aggregateIssueTokenUsage(rows);
  assert.equal(overview.actual.sessions, 0);
  assert.equal(overview.estimated.sessions, 0);
  assert.deepEqual(overview.rough, { sessions: 2, input: 200, output: 30 });
  const groups = groupIssueTokenUsage(rows, row => row.module);
  assert.equal(groups.get("登录")?.sessions, 2);
  assert.deepEqual(groups.get("登录")?.rough, { sessions: 1, input: 100, output: 15 });
  assert.equal(groups.get("搜索")?.available, 1);
});
