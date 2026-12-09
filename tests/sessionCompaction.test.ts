import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { createAgentSession, createReadToolDefinition, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager,
  defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { SessionCompaction, estimateContextSize, reportedContextLimit, type SessionCompactionOptions } from "../src/sessionCompaction.ts";
import { pendingDecisionsPrompt, PENDING_DECISIONS_FILE } from "../src/pendingDecisionsPrompt.ts";
import { concurrentWorkPrompt } from "../src/concurrentWorkPrompt.ts";
import { shortenWorkspaceReadOutput } from "../src/readCompaction.ts";
import { ScriptedModelServer, type Scene } from "../src/scriptedModel.ts";
import { GateService } from "../src/gateService.ts";
import { mfcTemp } from "./mfcTmp.ts";

const summaryText = "目标：实现功能。约束：不要修改 B。已完成：读取日志、写入 A；禁止重复执行。下一步：修复 C 后运行 UT，尚未验证。";
const isExtendedSummary = (request: any) => JSON.stringify(request.messages?.at(-1)).includes("只输出 <handoff>");
const isSummary = (request: any) => JSON.stringify(request.system).includes("你在整理 Coding Agent") || isExtendedSummary(request);

async function fixture(options: {
  window?: number;
  system?: (root: string) => string;
  normal?: (request: any, index: number) => Scene;
  summary?: (request: any, index: number) => Promise<Scene> | Scene;
  tool?: () => Promise<string> | string;
  context?: (messages: any[]) => any[];
  shortenBashOutput?: SessionCompactionOptions["shortenBashOutput"];
  nativeRead?: boolean;
  readWorkspace?: boolean;
  onUsageMissing?: () => void;
} = {}) {
  const root = mfcTemp("mfc-context-budget-");
  const agentDir = join(root, "agent");
  mkdirSync(agentDir);
  let normal = 0, summaries = 0, tools = 0;
  const server = new ScriptedModelServer(Array.from({ length: 100 }, () => ({ text: "完成" })), "scripted-v1", {
    linear: true,
    beforeScene: async ({ request, index }) => {
      if (isSummary(request)) {
        summaries++;
        server.script[index] = await options.summary?.(request, summaries) ?? { text: summaryText };
      } else {
        normal++;
        server.script[index] = options.normal?.(request, normal) ?? { text: "完成" };
      }
    },
  });
  await server.start();
  const models = server.modelsJson() as any;
  models.providers.maeflow.models[0] = { id: "scripted-v1", contextWindow: options.window ?? 16_000, maxTokens: 2048 };
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(models));
  const runtime = await ModelRuntime.create({ modelsPath: join(agentDir, "models.json") });
  const manager = SessionManager.create(root, join(agentDir, "sessions"));
  const loader = new DefaultResourceLoader({ cwd: root, agentDir, noExtensions: true,
    noSkills: true, noPromptTemplates: true, noThemes: true,
    extensionFactories: options.nativeRead ? [{ name: "read-note", factory: (pi) => {
      pi.on("tool_result", (event) => event.toolName === "read" && event.input.path === "old.ts"
        ? { content: [...event.content, { type: "text", text: "HOST-READ-NOTE" }] }
        : undefined);
    } }] : [],
    systemPromptOverride: () => "执行当前用户需求，禁止修改 B。" + (options.system?.(root) ?? ""), agentsFilesOverride: () => ({ agentsFiles: [] }) });
  await loader.reload();
  const { session } = await createAgentSession({ cwd: root, agentDir, modelRuntime: runtime,
    model: runtime.getModel("maeflow", "scripted-v1"), resourceLoader: loader,
    sessionManager: manager, settingsManager: SettingsManager.inMemory({ retry: { enabled: false } }),
    tools: options.nativeRead ? ["readLog", "read"] : ["readLog"],
    customTools: [defineTool({ name: "readLog", label: "读取日志", description: "读取测试日志",
      parameters: Type.Object({}), execute: async () => {
        tools++;
        return { content: [{ type: "text" as const, text: await options.tool?.() ?? "已经写入 A" }], details: {} };
      } })],
  });
  const logs: string[] = [];
  if (options.context) session.agent.transformContext = async (messages) => options.context!(messages);
  const policy = new SessionCompaction(session, runtime, {
    anchor: () => "用户禁止修改 B；当前在验证 C。",
    log: (s) => logs.push(s),
    shortenBashOutput: options.shortenBashOutput,
    readWorkspace: options.readWorkspace ? root : undefined,
    onUsageMissing: options.onUsageMissing,
  });
  policy.install();
  return { session, manager, runtime, policy, server, logs, root,
    counts: () => ({ normal, summaries, tools }),
    close: async () => { session.dispose(); await server.stop(); rmSync(root, { recursive: true, force: true }); },
  };
}

function seedBashResult(h: Awaited<ReturnType<typeof fixture>>, id: string, size: number, isError = false) {
  h.manager.appendMessage({ role: "assistant", content: [
    { type: "toolCall", id, name: "bash", arguments: { command: `cat ${id}.log` } },
  ], api: "anthropic-messages", provider: "maeflow", model: "scripted-v1",
  stopReason: "toolUse", timestamp: Date.now(),
  usage: { input: 100, output: 10, cacheRead: 0, cacheWrite: 0, totalTokens: 110,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } });
  return h.manager.appendMessage({ role: "toolResult", toolCallId: id, toolName: "bash",
    content: [{ type: "text", text: `RAW-${id} ` + "x".repeat(size) },
      { type: "text", text: `HOST-NOTE-${id}` }],
    timestamp: Date.now(), isError });
}

for (const gateway of [false, true]) test(`渐进式压缩折叠旧结果但保留最近批次和失败证据（${gateway ? "网关校正" : "容量预判"}）`, async () => {
  const h = await fixture({ window: gateway ? 200_000 : 16_000,
    shortenBashOutput: id => `LOG-REFERENCE-${id}` });
  try {
    h.manager.appendMessage({ role: "user", content: "查看构建日志。", timestamp: Date.now() });
    const original = seedBashResult(h, "old", 17_000);
    seedBashResult(h, "failure", 2_000, true);
    seedBashResult(h, "latest", 18_000);
    h.session.refreshContext();
    if (gateway) h.server.failWith("input too long, max input length is 16000, current input length is 17954");
    await h.session.prompt("沿用已有日志，继续任务。");
    assert.equal(h.counts().summaries, 0);
    const request = JSON.stringify(h.server.requests.at(-1));
    assert.match(request, /LOG-REFERENCE-old/);
    assert.match(request, /HOST-NOTE-old/);
    assert.match(request, /RAW-failure/);
    assert.match(request, /RAW-latest/);
    assert.doesNotMatch(request, /RAW-old/);
    assert.match(request, /"tool_use_id":"old"/);
    const reopened = SessionManager.open(h.manager.getSessionFile()!);
    assert.match(JSON.stringify(reopened.getEntry(original)), /RAW-old/);
    assert.doesNotMatch(JSON.stringify(reopened.buildSessionProjection().messages), /RAW-old/);
  } finally { await h.close(); }
});

test("旧原生 Read 可回读时折叠指定行，保留调用、附注和最新结果，重启仍可恢复原文", async () => {
  const source = (name: string, lines: number, width: number) =>
    Array.from({ length: lines }, (_, i) => `const ${name}_${i + 1} = '${"x".repeat(width)}';`).join("\n");
  const old = source("old", 100, 320);
  const recent = source("recent", 60, 215);
  const h = await fixture({ window: 16_000, nativeRead: true, readWorkspace: true,
    normal: (_request, index) => index === 1
      ? { tool: { name: "read", input: { path: "old.ts", offset: 11, limit: 65 } } }
      : index === 2 ? { tool: { name: "read", input: { path: "recent.ts" } } } : { text: "已完成核对。" },
    summary: () => ({ text: "" }),
  });
  try {
    writeFileSync(join(h.root, "old.ts"), old);
    writeFileSync(join(h.root, "recent.ts"), recent);
    await h.session.prompt("核对两处实现。 ");
    assert.equal(h.counts().summaries, 0);
    assert.match(JSON.stringify(h.server.requests[1]), /const old_44/);
    const last = JSON.stringify(h.server.requests.at(-1));
    assert.match(last, /较早的 Read 结果已折叠/);
    assert.match(last, /\\"path\\":\\"old\.ts\\",\\"offset\\":11,\\"limit\\":65/);
    assert.match(last, /HOST-READ-NOTE/);
    assert.doesNotMatch(last, /const old_44/);
    assert.match(last, /const recent_20/);
    assert.match(last, /"tool_use_id":"scripted-0"/);

    const manager = SessionManager.open(h.manager.getSessionFile()!);
    assert.match(JSON.stringify(manager.getBranch()), /const old_44/);
    assert.doesNotMatch(JSON.stringify(manager.buildSessionProjection().messages), /const old_44/);
    writeFileSync(join(h.root, "old.ts"), old.replace("const old_44", "const changed_44"));
    const { session } = await createAgentSession({ cwd: h.root, agentDir: join(h.root, "agent"),
      modelRuntime: h.runtime, model: h.runtime.getModel("maeflow", "scripted-v1"),
      sessionManager: manager, settingsManager: SettingsManager.inMemory(), tools: ["read"] });
    try {
      new SessionCompaction(session, h.runtime, { readWorkspace: h.root,
        anchor: () => "重启继续核对", log: () => undefined }).install();
      await session.prompt("恢复后只核对变更。 ");
      const resumed = JSON.stringify(h.server.requests.at(-1));
      assert.match(resumed, /const old_44/);
      assert.match(resumed, /HOST-READ-NOTE/);
      assert.match(resumed, /上面的正文是旧 Read 当时的结果/);
      assert.doesNotMatch(resumed, /const changed_44|较早的 Read 结果已折叠/);
      const restored = SessionManager.open(h.manager.getSessionFile()!);
      assert.match(JSON.stringify(restored.buildSessionProjection().messages), /const old_44/);
    } finally { session.dispose(); }
  } finally { await h.close(); }
});

test("重复 Read 按整批退出上下文，原调用仍在记录中，重启也无需重做摘要", async () => {
  const h = await fixture({ window: 16_000, nativeRead: true, readWorkspace: true });
  try {
    h.manager.appendMessage({ role: "user", content: "保留用户已定的验收范围。", timestamp: Date.now() });
    const path = "duplicate.ts";
    const source = "ORIGINAL-READ " + "x".repeat(3_700);
    writeFileSync(join(h.root, path), source);
    for (let index = 0; index < 12; index++) {
      const id = `duplicate-read-${index}`;
      h.manager.appendMessage({ role: "assistant", api: "anthropic-messages", provider: "maeflow",
        model: "scripted-v1", stopReason: "toolUse", timestamp: Date.now(),
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        content: [{ type: "toolCall", id, name: "read", arguments: { path, offset: 1, limit: 1 } }] });
      h.manager.appendMessage({ role: "toolResult", toolName: "read", toolCallId: id, isError: false,
        timestamp: Date.now(), content: [{ type: "text", text: source }] });
    }
    h.session.refreshContext();
    await h.session.prompt("沿用已核实的同一段代码，继续验证。");
    assert.equal(h.counts().summaries, 0);
    const assertWire = () => {
      const wire = JSON.stringify(h.server.requests.at(-1));
      assert.match(wire, /保留用户已定的验收范围/);
      assert.match(wire, /"tool_use_id":"duplicate-read-11"/);
      assert.deepEqual([...wire.matchAll(/"tool_use_id":"(duplicate-read-\d+)"/g)].map(match => match[1]),
        ["duplicate-read-11"]);
    };
    assertWire();
    const manager = SessionManager.open(h.manager.getSessionFile()!);
    assert.match(JSON.stringify(manager.getBranch()), /duplicate-read-0/);
    const { session } = await createAgentSession({ cwd: h.root, agentDir: join(h.root, "agent"),
      modelRuntime: h.runtime, model: h.runtime.getModel("maeflow", "scripted-v1"),
      sessionManager: manager, settingsManager: SettingsManager.inMemory(), tools: ["read"] });
    try {
      new SessionCompaction(session, h.runtime, { readWorkspace: h.root,
        anchor: () => "重启继续验证", log: () => undefined }).install();
      await session.prompt("恢复后保留当前结论。");
      assert.equal(h.counts().summaries, 0);
      assertWire();
    } finally { session.dispose(); }
  } finally { await h.close(); }
});

test("未写全的 Read 批次记录保留原调用与结果", async () => {
  const h = await fixture({ window: 200_000, nativeRead: true, readWorkspace: true });
  try {
    const assistant = h.manager.appendMessage({ role: "assistant", api: "anthropic-messages",
      provider: "maeflow", model: "scripted-v1", stopReason: "toolUse", timestamp: Date.now(),
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      content: [{ type: "toolCall", id: "complete-read", name: "read", arguments: { path: "a.ts" } }] });
    h.manager.appendMessage({ role: "toolResult", toolName: "read", toolCallId: "complete-read", isError: false,
      timestamp: Date.now(), content: [{ type: "text", text: "原始读取结果" }] });
    h.manager.appendCustomEntry("mae-duplicate-read-batches", [[assistant, "missing-result"]]);
    h.session.refreshContext();
    await h.session.prompt("沿用原始结果。");
    const wire = JSON.stringify(h.server.requests.at(-1));
    assert.match(wire, /"id":"complete-read"/);
    assert.match(wire, /"tool_use_id":"complete-read"/);
    assert.match(wire, /原始读取结果/);
  } finally { await h.close(); }
});

test("读取引用按 Pi 实际返回范围续读，变更、越界、软链和超预算不折叠", async () => {
  const workspace = mfcTemp("mfc-read-reference-");
  const other = mfcTemp("mfc-read-reference-other-");
  const file = join(workspace, "source.ts");
  const text = Array.from({ length: 300 }, (_, i) => `const row_${i + 1} = '${"x".repeat(300)}';`).join("\n");
  writeFileSync(file, text);
  const sdkRead = createReadToolDefinition(workspace);
  const input = { path: file, offset: 7 };
  const result = await (sdkRead.execute as any)("old-read", input, undefined, undefined, undefined);
  assert.equal(result.details.truncation.truncatedBy, "bytes");
  const original = result.content[0].text;
  const folded = shortenWorkspaceReadOutput(workspace, input, original);
  assert.ok(folded);
  const reference = JSON.parse(folded.slice(folded.indexOf("{")).split("\n", 1)[0]);
  assert.equal(reference.path, "source.ts");
  assert.equal(reference.offset, 7);
  assert.equal(reference.limit, result.details.truncation.outputLines);
  assert.match(reference.version, /^[a-f0-9]{24}$/);
  const gate = new GateService({ workspace, cwd: workspace, failClosed: true });
  assert.equal(gate.decide({ eventId: 1, taskId: "T-604", sessionId: "main", ts: "",
    kind: "tool_requested", payload: { name: "Read", input: { path: reference.path } } }).action, "allow");
  const reread = await (sdkRead.execute as any)("refetch", {
    path: reference.path, offset: reference.offset, limit: reference.limit,
  }, undefined, undefined, undefined);
  assert.equal(reread.content[0].text.split("\n\n[")[0], result.details.truncation.content);

  const outside = join(other, "source.ts");
  writeFileSync(outside, text);
  symlinkSync(outside, join(workspace, "symlink.ts"));
  assert.equal(shortenWorkspaceReadOutput(workspace, { ...input, path: outside }, original), undefined);
  assert.equal(shortenWorkspaceReadOutput(workspace, { ...input, path: "symlink.ts" }, original), undefined);
  assert.equal(shortenWorkspaceReadOutput(workspace, { ...input, path: "missing.ts" }, original), undefined);
  writeFileSync(file, text.replace("const row_44", "const changed"));
  assert.equal(shortenWorkspaceReadOutput(workspace, input, original), undefined);
  writeFileSync(file, text + "x".repeat(256 * 1024));
  assert.equal(shortenWorkspaceReadOutput(workspace, input, original), undefined);
});

test("网关超限后折叠能放进实际窗口时，直接续跑而不强制摘要", async () => {
  const h = await fixture({ window: 200_000, shortenBashOutput: id => `LOG-REFERENCE-${id}` });
  try {
    h.manager.appendMessage({ role: "user", content: "查看构建日志。", timestamp: Date.now() });
    seedBashResult(h, "old", 17_000);
    seedBashResult(h, "latest", 35_000);
    h.session.refreshContext();
    h.server.failWith("input too long, max input length is 16000, current input length is 18010");
    await h.session.prompt("继续核对最近的日志。");
    assert.equal(h.counts().summaries, 0);
    assert.match(h.logs.join("\n"), /折叠 1 条较早的 Bash 输出/);
    assert.match(JSON.stringify(h.server.requests.at(-1)), /LOG-REFERENCE-old/);
    assert.match(JSON.stringify(h.server.requests.at(-1)), /RAW-latest/);
  } finally { await h.close(); }
});

test("重压缩只整理折叠后的内容，不再把旧工具正文送给摘要模型", async () => {
  const h = await fixture({ shortenBashOutput: id => `LOG-REFERENCE-${id}` });
  try {
    h.manager.appendMessage({ role: "user", content: "查看日志并保留当前要求。", timestamp: Date.now() });
    seedBashResult(h, "old", 15_000);
    seedBashResult(h, "latest", 38_000);
    h.session.refreshContext();
    await h.session.prompt("保留最近失败的上下文。");
    const summaries = JSON.stringify(h.server.requests.filter(isSummary));
    assert.ok(h.counts().summaries > 0);
    assert.match(summaries, /LOG-REFERENCE-old/);
    assert.doesNotMatch(summaries, /RAW-old/);
    assert.match(JSON.stringify(h.manager.getBranch()), /RAW-old/);
  } finally { await h.close(); }
});

test("需求交接摘要只发送可见证据，长隐藏推理不会增加摘要请求", async () => {
  const h = await fixture({ readWorkspace: true });
  try {
    h.manager.appendMessage({ role: "user", content: "用户已确定验证 A，仍需确认 B。", timestamp: Date.now() });
    h.manager.appendMessage({ role: "assistant", api: "anthropic-messages", provider: "maeflow",
      model: "scripted-v1", stopReason: "stop", timestamp: Date.now(),
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      content: [{ type: "thinking", thinking: "HIDDEN-SUMMARY-REASONING ".repeat(2500) },
        { type: "text", text: "已核对 A，证据在 test.log，B 等待决定。" }] });
    h.session.refreshContext();
    await h.session.prompt("沿用现有证据。");
    const requests = h.server.requests.filter(isSummary);
    assert.equal(requests.length, 1);
    const input = JSON.stringify(requests[0]);
    assert.match(input, /用户已确定验证 A/);
    assert.match(input, /已核对 A，证据在 test.log/);
    assert.doesNotMatch(input, /HIDDEN-SUMMARY-REASONING/);
    assert.match(JSON.stringify(h.manager.getBranch()), /HIDDEN-SUMMARY-REASONING/);
  } finally { await h.close(); }
});

test("已交接的旧需求回合本地折叠，决定、待办和证据留在请求里，重启无需摘要", async () => {
  const h = await fixture({ readWorkspace: true });
  try {
    const appendCompleted = (user: string, reply: string, thinking: string) => {
      const firstEntryId = h.manager.appendMessage({ role: "user", content: user, timestamp: Date.now() });
      const lastEntryId = h.manager.appendMessage({ role: "assistant", api: "anthropic-messages",
        provider: "maeflow", model: "scripted-v1", stopReason: "stop", timestamp: Date.now(),
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        content: [{ type: "thinking", thinking }, { type: "text", text: reply }] });
      h.manager.appendCustomEntry("mae-requirement-turn-completed", { firstEntryId, lastEntryId });
    };
    appendCompleted("用户决定采用方案 A，范围只包括退款。", "已核对 src/refund.ts:42，未完成跨仓联调，等待测试环境。",
      "OLD-HIDDEN-REASONING ".repeat(2_000));
    appendCompleted("继续沿用已确定的范围。", "最近一轮已核对测试预期。", "recent reasoning");
    h.session.refreshContext();
    await h.session.prompt("按既定范围继续，核对还有哪些验证。");
    assert.equal(h.counts().summaries, 0);
    const assertWire = () => {
      const wire = JSON.stringify(h.server.requests.at(-1));
      assert.match(wire, /用户决定采用方案 A，范围只包括退款/);
      assert.match(wire, /src\/refund\.ts:42，未完成跨仓联调，等待测试环境/);
      assert.match(wire, /最近一轮已核对测试预期/);
    };
    assertWire();
    const manager = SessionManager.open(h.manager.getSessionFile()!);
    assert.match(JSON.stringify(manager.getBranch()), /OLD-HIDDEN-REASONING/);
    const { session } = await createAgentSession({ cwd: h.root, agentDir: join(h.root, "agent"),
      modelRuntime: h.runtime, model: h.runtime.getModel("maeflow", "scripted-v1"),
      sessionManager: manager, settingsManager: SettingsManager.inMemory(), tools: ["read"] });
    try {
      new SessionCompaction(session, h.runtime, { readWorkspace: h.root,
        anchor: () => "重启后沿用决定", log: () => undefined }).install();
      await session.prompt("恢复后继续核对未完成项。");
      assert.equal(h.counts().summaries, 0);
      assertWire();
    } finally { session.dispose(); }
  } finally { await h.close(); }
});

function seed(h: Awaited<ReturnType<typeof fixture>>, size = 30_000) {
  h.manager.appendMessage({ role: "user", content: "OLD-MATERIAL " + "旧日志x".repeat(size / 4), timestamp: Date.now() });
  h.manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "旧材料已阅读，等待下一步" }],
    api: "anthropic-messages", provider: "maeflow", model: "scripted-v1", stopReason: "stop", timestamp: Date.now(),
    usage: { input: 100, output: 10, cacheRead: 0, cacheWrite: 0, totalTokens: 110,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } });
  h.session.agent.state.messages = h.manager.buildSessionContext().messages;
}

test("中文按保守大小预估、图片不按 base64 计数；容量解析只接收明确数值", () => {
  assert.ok(estimateContextSize("上下文".repeat(100)) > 400);
  assert.equal(estimateContextSize({ type: "image", data: "x".repeat(100_000) }), 4096);
  assert.equal(reportedContextLimit("max input length is 169984, current input length is 179544"), 169984);
  assert.equal(reportedContextLimit("maximum context length is 128,000 tokens"), 128000);
  assert.equal(reportedContextLimit("input too long"), undefined);
});

test("生产窗口量级：配置 200k、网关 169984，大材料在发给网关前缩小", async () => {
  const h = await fixture({ window: 200_000 });
  try {
    seed(h, 150_000);
    assert.ok(estimateContextSize(h.session.agent.state.messages) > 169984);
    await h.session.prompt("按最新流水线结果继续，不要重新推送已完成的提交");
    for (const request of h.server.requests) assert.ok(estimateContextSize(request) < 169984);
    assert.equal(h.counts().normal, 1);
    assert.ok(h.logs.some((s) => s.includes("容量预判")));
  } finally { await h.close(); }
});

test("200k 窗口按行装满摘要预算，九份独有证据两次发完", async () => {
  const h = await fixture({ window: 200_000, readWorkspace: true });
  const marker = /PACK-EVIDENCE-\d{2}-\d{4}/g;
  const expected = new Set<string>();
  try {
    for (let index = 0; index < 9; index++) {
      const body = Array.from({ length: 700 }, (_, line) =>
        `PACK-EVIDENCE-${String(index).padStart(2, "0")}-${String(line).padStart(4, "0")} source trace transfer ledger guard scope observed ${line * 17}.\n`,
      ).join("").slice(0, 49_800);
      for (const id of body.match(marker) ?? []) expected.add(id);
      h.manager.appendMessage({ role: "user", content: `请核对第 ${index + 1} 份现场`, timestamp: Date.now() });
      h.manager.appendMessage({ role: "assistant", content: [{ type: "text", text: body }],
        api: "anthropic-messages", provider: "maeflow", model: "scripted-v1", stopReason: "stop", timestamp: Date.now(),
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } });
    }
    h.session.refreshContext();
    await h.session.prompt("继续验证当前需求，禁止修改 B。");
    assert.deepEqual(h.counts(), { normal: 1, summaries: 2, tools: 0 });
    const requests = h.server.requests.filter(isSummary);
    assert.deepEqual(new Set(requests.flatMap(request => JSON.stringify(request).match(marker) ?? [])), expected);
    assert.match(JSON.stringify(h.server.requests.at(-1)), /禁止修改 B/);
  } finally { await h.close(); }
});

test("真实 usage（含缓存输入）会校准下一次请求的估算", async () => {
  const h = await fixture();
  try {
    // 字符量很少但服务端实际已占 12k，下一轮必须尊重 usage 而不是 chars/4。
    h.server.options.usage = { input_tokens: 4000, output_tokens: 10, cache_read_input_tokens: 8000 };
    await h.session.prompt("第一轮，保留用户约束，不要修改 B。".repeat(30));
    assert.equal(h.counts().summaries, 0);
    h.server.options.usage = undefined;
    await h.session.prompt("第二轮继续修复 C");
    const afterHighUsage = h.counts().summaries;
    assert.ok(afterHighUsage >= 1);
    await h.session.prompt("核对结果并继续。".repeat(150));
    assert.equal(h.counts().summaries, afterHighUsage, "服务端恢复低用量后，前一次高值不会让小请求继续触发摘要");
  } finally { await h.close(); }
});

test("知识注入也计入预算，临时知识不会被写入历史或压缩摘要", async () => {
  const memory = { role: "custom", customType: "mae-memory-context", display: false,
    content: [{ type: "text", text: "TEMP-KNOWLEDGE " + "知识".repeat(1200) }], timestamp: Date.now() };
  const h = await fixture({ context: (messages) => [...messages, memory] });
  try {
    seed(h, 6600);
    await h.session.prompt("按当前知识处理 C");
    assert.ok(h.counts().summaries > 0, "加入临时知识后越过触发水位");
    assert.match(JSON.stringify(h.server.requests.at(-1)), /TEMP-KNOWLEDGE/);
    assert.doesNotMatch(JSON.stringify(h.manager.getBranch()), /TEMP-KNOWLEDGE/);
  } finally { await h.close(); }
});

test("新材料发出前主动压缩；每段摘要有预算，当前用户约束仍在最终请求", async () => {
  const h = await fixture();
  try {
    seed(h);
    await h.session.prompt("CURRENT-INSTRUCTION 只改 C，不要修改 B。");
    assert.ok(h.counts().summaries > 1, "大历史分段，不把完整超限历史原样再发送");
    const normal = h.server.requests.filter((r) => !isSummary(r));
    assert.equal(normal.length, 1, "没有先故意撞网关");
    assert.match(JSON.stringify(normal[0]), /CURRENT-INSTRUCTION/);
    assert.doesNotMatch(JSON.stringify(normal[0]), /OLD-MATERIAL/);
    for (const request of h.server.requests) assert.ok(estimateContextSize(request) < 16_000);
    assert.ok(h.logs.some((s) => s.includes("容量预判")));
    assert.equal(h.manager.getBranch().filter((e) => e.type === "compaction").length, 1);
    const reopened = SessionManager.open(h.manager.getSessionFile()!);
    assert.doesNotMatch(JSON.stringify(reopened.buildSessionContext().messages), /OLD-MATERIAL/);
    assert.match(JSON.stringify(reopened.getBranch()), /OLD-MATERIAL/, "原文没有被删除");
  } finally { await h.close(); }
});

test("一轮内工具返回巨量日志也提前整理，工具不重放且调用结果不会孤立", async () => {
  const h = await fixture({ normal: (_r, index) => index === 1
    ? { tool: { name: "readLog", input: {} } } : { text: "继续验证" },
    tool: () => "LOG-BEGIN " + "错误原因C 日志\n".repeat(4000) + " LOG-END" });
  try {
    await h.session.prompt("写入 A 后检查 C，禁止修改 B");
    assert.equal(h.counts().tools, 1, JSON.stringify({ counts: h.counts(), logs: h.logs, messages: h.session.agent.state.messages }).slice(0, 4000));
    assert.equal(h.counts().normal, 2);
    assert.ok(h.counts().summaries > 0);
    const final = h.server.requests.filter((r) => !isSummary(r)).at(-1)!;
    assert.ok(estimateContextSize(final) < 16_000);
    assert.match(JSON.stringify(final), /禁止重复执行/);
    assert.ok(h.server.requests.filter(isSummary).some((r) => JSON.stringify(r).includes("LOG-END")), "长日志尾部没有被丢弃");
  } finally { await h.close(); }
});

test("网关容量比配置小：校正并持久化容量，不再追加原用户消息", async () => {
  const h = await fixture({ window: 200_000 });
  try {
    seed(h, 10_000);
    h.server.failWith("input too long, max input length is 16000, current input length is 17954");
    await h.session.prompt("UNIQUE-USER-REQUEST 继续修复");
    const users = h.manager.getBranch().filter((e) => e.type === "message" && e.message.role === "user"
      && JSON.stringify(e.message).includes("UNIQUE-USER-REQUEST"));
    assert.equal(users.length, 1);
    const failure = h.manager.getBranch().find(e => e.type === "message" && e.message.role === "assistant" && e.message.stopReason === "error");
    assert.ok(failure, "保留原始失败记录");
    assert.ok(h.manager.getBranch().some(e => e.type === "context_edit" && e.targetId === failure.id && e.replacement === null));
    const reopened = SessionManager.open(h.manager.getSessionFile()!);
    assert.equal(reopened.buildSessionContext().messages.some(m => m.role === "assistant" && m.stopReason === "error"), false,
      "重启后失败回复也不能重新进入模型上下文");
    assert.ok(h.logs.some((s) => s.includes("校正上下文容量为 16000")));
    assert.ok(h.manager.getBranch().some((e) => e.type === "custom" && e.customType === "mae-context-capacity"));
    assert.equal(h.session.agent.state.messages.at(-1)?.role, "assistant");
    assert.equal((h.session.agent.state.messages.at(-1) as any).stopReason, "stop");
  } finally { await h.close(); }
});

test("新积累的第二次超限仍可恢复，每轮都只发送一份用户消息", async () => {
  const h = await fixture({ window: 200_000 });
  try {
    for (let round = 1; round <= 2; round++) {
      seed(h, round === 1 ? 10_000 : 3000);
      h.server.failWith("input too long, max input length is 16000, current input length is 17954");
      await h.session.prompt(`UNIQUE-ROUND-${round} 只处理尚未完成的任务`);
      assert.equal((h.session.agent.state.messages.at(-1) as any).stopReason, "stop");
      assert.equal(h.manager.getBranch().filter((entry) => entry.type === "message"
        && entry.message.role === "user" && JSON.stringify(entry.message).includes(`UNIQUE-ROUND-${round}`)).length, 1);
    }
    assert.equal(h.logs.filter((s) => s.includes("上下文超限，整理后")).length, 2);
  } finally { await h.close(); }
});

test("重启后沿用网关容量，不能恢复成模型配置里的大窗口", async () => {
  const h = await fixture({ window: 200_000 });
  let resumed: Awaited<ReturnType<typeof createAgentSession>>["session"] | undefined;
  try {
    seed(h, 10_000);
    h.server.failWith("input too long, max input length is 16000, current input length is 17954");
    await h.session.prompt("第一轮恢复");
    const manager = SessionManager.open(h.manager.getSessionFile()!);
    const created = await createAgentSession({ cwd: h.root, agentDir: join(h.root, "agent"),
      modelRuntime: h.runtime, model: h.runtime.getModel("maeflow", "scripted-v1"),
      sessionManager: manager, settingsManager: SettingsManager.inMemory(), tools: [] });
    resumed = created.session;
    const logs: string[] = [];
    new SessionCompaction(resumed, h.runtime, { anchor: () => "重启续跑", log: (s) => logs.push(s) }).install();
    await resumed.prompt("新材料：" + "当前问题C".repeat(2000));
    assert.ok(logs.some((line) => line.includes("容量预判") && line.includes("/ 16000 tokens")));
  } finally { resumed?.dispose(); await h.close(); }
});

test("小会话不压缩；摘要失败只尝试一次，保留历史继续原请求", async () => {
  const h = await fixture({ summary: () => ({ text: "" }) });
  try {
    await h.session.prompt("小任务");
    assert.equal(h.counts().summaries, 0);
    seed(h);
    await h.session.prompt("继续");
    assert.equal(h.counts().summaries, 1);
    assert.equal(h.manager.getBranch().filter((e) => e.type === "compaction").length, 0);
    assert.match(JSON.stringify(h.session.agent.state.messages), /OLD-MATERIAL/);
  } finally { await h.close(); }
});

test("摘要请求异常时标记用量缺失，原会话仍可继续", async () => {
  let missing = 0;
  const h = await fixture({ onUsageMissing: () => { missing += 1; } });
  try {
    seed(h);
    h.runtime.completeSimple = async () => { throw new Error("摘要网关不可用"); };
    await h.session.prompt("继续处理");
    assert.equal(missing, 1);
    assert.ok(h.counts().normal > 0, "统计旁路不应阻止原会话继续");
  } finally { await h.close(); }
});

for (const retrySucceeds of [true, false]) test(
  `未开放原文回读时只重试超限分段一次（${retrySucceeds ? "成功" : "再次触限"}）`, async () => {
  const h = await fixture({
    readWorkspace: true,
    summary: (_request, index) => index === 2 || (!retrySucceeds && index === 3)
      ? { text: "被截断的文字", stopReason: "max_tokens" } : { text: summaryText },
  });
  try {
    seed(h);
    await h.session.prompt("保留用户决定，继续");
    const requests = h.server.requests.filter(isSummary);
    assert.ok(requests.length >= 3);
    assert.equal(requests[1].max_tokens, requests[2].max_tokens);
    assert.deepEqual(requests[1].messages, requests[2].messages, "只重试出问题的分段，沿用之前完成的摘要");
    assert.match(JSON.stringify(requests[2].messages), /已有摘要/);
    assert.match(JSON.stringify(requests[2].system), /上次输出未能写完/);
    assert.doesNotMatch(JSON.stringify(h.server.requests.at(-1)), /被截断的文字/);
    const checkpoints = h.manager.getBranch().filter(entry => entry.type === "compaction");
    if (retrySucceeds) {
      assert.equal(checkpoints.length, 1);
      assert.doesNotMatch(JSON.stringify(h.server.requests.at(-1)), /OLD-MATERIAL/);
    } else {
      assert.equal(requests.length, 3);
      assert.equal(checkpoints.length, 0, "原文无法按需回读时，不提交不完整的交接");
      assert.match(JSON.stringify(h.server.requests.at(-1)), /OLD-MATERIAL/);
    }
  } finally { await h.close(); }
});

test("取消压缩不会写入半截摘要，也不会发后续执行请求", async () => {
  let started!: () => void;
  const entered = new Promise<void>((r) => { started = r; });
  let release!: () => void;
  const hold = new Promise<void>((r) => { release = r; });
  const h = await fixture({ summary: async () => { started(); await hold; return { text: summaryText }; } });
  try {
    seed(h);
    const run = h.session.prompt("继续修复");
    await entered;
    await h.session.abort();
    release();
    await run;
    assert.equal(h.manager.getBranch().filter((e) => e.type === "compaction").length, 0);
    assert.equal(h.counts().normal, 0);
  } finally { release(); await h.close(); }
});

test("工具未结束期间不压缩、不取消工具", async () => {
  let entered!: () => void, release!: () => void;
  const started = new Promise<void>((r) => { entered = r; });
  const hold = new Promise<void>((r) => { release = r; });
  const h = await fixture({ normal: (_r, i) => i === 1 ? { tool: { name: "readLog", input: {} } } : { text: "结束" },
    tool: async () => { entered(); await hold; return "UT通过"; } });
  try {
    const run = h.session.prompt("执行一次 UT");
    await started;
    assert.equal(h.counts().summaries, 0);
    release(); await run;
    assert.equal(h.counts().tools, 1, JSON.stringify({ counts: h.counts(), logs: h.logs, messages: h.session.agent.state.messages }).slice(0, 4000));
    assert.match(JSON.stringify(h.server.requests.at(-1)), /UT通过/);
  } finally { release(); await h.close(); }
});


test("#555：多轮压缩后固定恢复指令仍在模型请求中，原决策文件可重复读取", async () => {
  let path = "";
  const decisions = { decisions: [{ id: "lock-strategy", question: "是否调整锁策略", status: "pending", basis: "analysis.md；原 UT 已通过" }] };
  const h = await fixture({ system: root => pendingDecisionsPrompt(root),
    normal: (_request, index) => index % 2 === 1 ? { tool: { name: "readLog", input: {} } } : { text: "已有分析和验证保留；原决策尚待答复。" },
    tool: () => readFileSync(path, "utf8") });
  try {
    path = join(h.root, PENDING_DECISIONS_FILE); mkdirSync(join(h.root, ".mae-flow-work"), { recursive: true });
    writeFileSync(path, JSON.stringify(decisions));
    for (let round = 0; round < 2; round++) {
      seed(h);
      await h.session.prompt("新交办完成后接续原工作。\n" + concurrentWorkPrompt());
      assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), decisions);
      const request = h.server.requests.filter(r => !isSummary(r)).at(-1)!;
      assert.ok(JSON.stringify(request.system).includes(path));
      assert.match(JSON.stringify(request), /lock-strategy/);
    }
    assert.equal(h.counts().tools, 2, "压缩不重放已经执行的工具");
    assert.equal(h.manager.getBranch().filter(e => e.type === "compaction").length, 2);
    for (const request of h.server.requests.filter(isSummary)) {
      assert.match(JSON.stringify(request.system), /未决决策与承诺/);
      assert.match(JSON.stringify(request.system), /新交办不等于旧工作已取消/);
    }
  } finally { await h.close(); }
});

test("交接后压力偏高，在重开的会话先整理更早的归档，完整保留刚交接的一轮", async () => {
  const shortenBashOutput = (id: string) => `归档日志 ${id}`;
  const h = await fixture({ readWorkspace: true, shortenBashOutput });
  const finish = (firstEntryId: string) => {
    const lastEntryId = h.manager.appendMessage({ role: "assistant", api: "anthropic-messages", provider: "maeflow",
      model: "scripted-v1", stopReason: "stop", timestamp: Date.now(), content: [{ type: "text", text: "核对完成。" }],
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } });
    h.manager.appendCustomEntry("mae-requirement-turn-completed", { firstEntryId, lastEntryId });
  };
  try {
    for (const id of ["old", "recent"]) {
      const first = h.manager.appendMessage({ role: "user", content: `核对 ${id}`, timestamp: Date.now() });
      seedBashResult(h, id, 15_000);
      finish(first);
    }
    const manager = SessionManager.open(h.manager.getSessionFile()!);
    const { session } = await createAgentSession({ cwd: h.root, agentDir: join(h.root, "agent"), modelRuntime: h.runtime,
      model: h.session.model, sessionManager: manager, tools: [], settingsManager: SettingsManager.inMemory(),
      resourceLoader: h.session.resourceLoader });
    try {
      new SessionCompaction(session, h.runtime, { anchor: () => "", log: line => h.logs.push(line),
        readWorkspace: h.root, shortenBashOutput }).install();
      await session.prompt("沿用上轮结果。");
      const wire = JSON.stringify(h.server.requests.at(-1));
      assert.match(wire, /归档日志 old/);
      assert.match(wire, /RAW-recent/);
      assert.doesNotMatch(wire, /RAW-old/);
      assert.equal(h.counts().summaries, 0);
      assert.equal(h.counts().tools, 0);
    } finally { session.dispose(); }
  } finally { await h.close(); }
});

test("一轮内再次请求时保留能放下的完整工具批次，用户短指令和结果重启后仍可见", async () => {
  let calls = 0;
  const h = await fixture({ normal: (_request, index) => index <= 2
    ? { tool: { name: "readLog", input: {} } } : { text: "完成" },
    tool: () => ++calls === 1 ? "OLD-PREFIX " + "x".repeat(30_200) : "NEW-RESULT " + "y".repeat(3600),
  });
  try {
    await h.session.prompt("CURRENT-RULE 不要修改锁文件。");
    assert.equal(calls, 2);
    const final = h.server.requests.filter(request => !isSummary(request)).at(-1)!;
    const wire = JSON.stringify(final.messages);
    assert.match(wire, /NEW-RESULT y{3600}/);
    assert.doesNotMatch(wire, /OLD-PREFIX/);
    assert.match(wire, /CURRENT-RULE/);
    assert.match(wire, /"tool_use"/);
    assert.match(wire, /"tool_result"/);
    assert.ok(h.counts().summaries > 0);
    const persisted = SessionManager.open(h.manager.getSessionFile()!).buildSessionContext().messages;
    assert.ok(persisted.some(message => message.role === "toolResult" && JSON.stringify(message.content).includes("NEW-RESULT")));
  } finally { await h.close(); }
});

for (const scene of ["成功", "工具调用", "截断", "普通答复", "临时知识", "服务端工具", "空间不足"]) {
  test(`主请求缓存摘要：${scene}`, async () => {
    const h = await fixture({
      window: 24_000, readWorkspace: true,
      normal: (_r, n) => n === 1 ? { tool: { name: "readLog", input: {} } } : { text: "已完成" },
      tool: () => "LOG-START " + "x".repeat(scene === "空间不足" ? 60_000 : 18_000) + " LOG-END",
      context: scene === "临时知识" ? messages => messages.map(message => message.role === "user"
        ? { ...message, content: "TEMP-CACHE-NOTE " + message.content } : message) : undefined,
      summary: request => {
        if (!isExtendedSummary(request)) return { text: summaryText };
        if (scene === "工具调用") return { tool: { name: "readLog", input: {} } };
        if (scene === "截断") return { text: "<handoff>错误的未完成交接", stopReason: "max_tokens" };
        if (scene === "普通答复") return { text: "普通任务回复，没有生成交接。" };
        return { text: `<handoff>${summaryText}</handoff>` };
      },
    });
    try {
      if (scene === "服务端工具") {
        h.session.agent.onPayload = payload => isExtendedSummary(payload)
          ? { ...(payload as object), tools: [{ type: "web_search_20250305", name: "web_search" }] } : payload;
      }
      h.server.options.usage = { input_tokens: 2400, cache_read_input_tokens: 3200, output_tokens: 20 };
      await h.session.prompt("请核对日志，然后继续验证。\n" + "archived material ".repeat(2020));
      const extended = h.server.requests.filter(isExtendedSummary);
      const independent = h.server.requests.filter(r => isSummary(r) && !isExtendedSummary(r));
      const skipped = ["临时知识", "服务端工具", "空间不足"].includes(scene);
      assert.equal(extended.length, skipped ? 0 : 1);
      if (scene === "成功") {
        const [first] = h.server.requests;
        assert.deepEqual(extended[0].system, first.system);
        assert.deepEqual(extended[0].tools, first.tools);
        assert.match(JSON.stringify(extended[0].messages), /LOG-END/);
        assert.equal(independent.length, 0);
        assert.match(h.logs.join("\n"), /读取缓存 3200 tokens/);
      } else assert.ok(independent.length >= 1);
      assert.equal(h.counts().tools, 1, "摘要模型的工具调用不会被执行，原工具也不会重跑");
      const checkpoint = h.manager.getBranch().findLast(entry => entry.type === "compaction");
      assert.ok(checkpoint);
      assert.match(checkpoint.summary, /禁止重复执行/);
      assert.doesNotMatch(checkpoint.summary, /handoff|错误的未完成交接|普通任务回复/);
      assert.doesNotMatch(JSON.stringify(independent), /TEMP-CACHE-NOTE/);
    } finally { await h.close(); }
  });
}
