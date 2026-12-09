import assert from "node:assert/strict";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { installTaskAgentThinking, taskAgentReasoningUsage } from "../src/agentThinkingRuntime.ts";
import { LocalAuth } from "../src/auth.ts";
import { GateService } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { CloudSession, type CloudSessionOptions } from "../src/sessionDriver.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { newIssueTokenUsage } from "../src/issueFlow/tokenUsage.ts";
import { inspectTokenHistory } from "../src/issueFlow/tokenUsageHistory.ts";
import { mfcTemp } from "./mfcTmp.ts";

type Usage = Record<string, unknown>;
type Reply = { usage?: Usage; tool?: { name: string; arguments: string }; earlierUsage?: Usage;
  beforeResponse?: () => Promise<void> };
const MODEL = "GLM-5.3-NN";
const PROVIDER = "internal-fixture";
const usage = (count: number, key = "output_tokens_details") => ({
  prompt_tokens: 40, completion_tokens: 60, total_tokens: 100, [key]: { reasoning_tokens: count },
});

test("GLM Flash 的 Anthropic 请求显式关闭默认推理，保留显式设置及其他模型的请求", async t => {
  const root = mfcTemp("mfc-glm-flash-thinking-");
  const requests: Record<string, unknown>[] = [];
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const body = JSON.parse(text) as Record<string, unknown>;
    requests.push(body);
    const frames = [
      { type: "message_start", message: { id: "fixture", model: body.model,
        role: "assistant", content: [], usage: { input_tokens: 10, output_tokens: 0 } } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "已核对" } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 3 } },
      { type: "message_stop" },
    ];
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.end(frames.map(frame => `event: ${frame.type}\ndata: ${JSON.stringify(frame)}\n\n`).join(""));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const modelsPath = join(root, "models.json");
  writeFileSync(modelsPath, JSON.stringify({ providers: { glm: {
    api: "anthropic-messages", apiKey: "fixture-key", baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    models: [{ id: "glm-5.3-flash" }, { id: "other-model" }],
  } } }));
  const runtime = await ModelRuntime.create({ modelsPath });
  installTaskAgentThinking(runtime, undefined, () => {});
  const flash = runtime.getModel("glm", "glm-5.3-flash")!;
  const other = runtime.getModel("glm", "other-model")!;
  const context = { messages: [{ role: "user" as const, content: "核对任务", timestamp: 1 }] };
  const configured = { type: "enabled", budget_tokens: 1024 };
  assert.equal((await runtime.completeSimple(flash, context)).stopReason, "stop");
  await runtime.completeSimple(flash, context, { onPayload: payload => ({ ...(payload as object), thinking: configured }) });
  await runtime.completeSimple({ ...flash, reasoning: true }, context, { reasoning: "low" });
  await runtime.completeSimple(other, context);
  assert.deepEqual(requests[0]?.thinking, { type: "disabled" });
  assert.deepEqual(requests[1]?.thinking, configured);
  assert.equal((requests[2]?.thinking as { type?: string })?.type, "enabled");
  assert.equal(requests[3]?.thinking, undefined);
});

async function fixture(t: TestContext, replies: Reply[], model = MODEL,
  limits?: { contextWindow: number; maxTokens: number }) {
  const root = mfcTemp("mfc-605-thinking-");
  const agentDir = join(root, "agent");
  mkdirSync(agentDir);
  writeFileSync(join(root, "proof.txt"), "参考证据\n");
  const requests: Array<Record<string, unknown>> = [];
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const body = JSON.parse(text) as Record<string, unknown>;
    const reply = replies[requests.length] ?? {};
    requests.push(body);
    await reply.beforeResponse?.();
    const base = { id: `mock-${requests.length}`, object: "chat.completion.chunk", model, created: 1 };
    const frames: Record<string, unknown>[] = [];
    const delta = reply.tool ? { tool_calls: [{ index: 0, id: `call-${requests.length}`, type: "function", function: reply.tool }] }
      : { content: "验证完成" };
    frames.push({ ...base, choices: [{ index: 0, delta, finish_reason: null }], usage: reply.earlierUsage });
    frames.push({ ...base, choices: [{ index: 0, delta: {}, finish_reason: reply.tool ? "tool_calls" : "stop" }] });
    if (reply.usage) frames.push({ ...base, choices: [], usage: reply.usage });
    response.writeHead(200, { "content-type": "text/event-stream" });
    for (const frame of frames) response.write(`data: ${JSON.stringify(frame)}\n\n`);
    response.end("data: [DONE]\n\n");
  });
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const modelsPath = join(agentDir, "models.json");
  writeFileSync(modelsPath, JSON.stringify({ providers: { [PROVIDER]: {
    api: "openai-completions", baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    apiKey: "fixture-key", models: [{ id: model, ...limits }],
  } } }));
  const eventLog = new EventLog(join(root, "events.jsonl"));
  const logs: string[] = [];
  return { root, requests, eventLog, logs, modelsPath, open: async (options: Partial<CloudSessionOptions>) => {
    const driver = await CloudSession.create({
      taskId: "thinking-wire", workspace: root, agentDir, provider: PROVIDER, model, eventLog,
      transcript: new TranscriptStore(join(root, "transcript.jsonl"), "main"), gate: new GateService({ workspace: root }),
      humanGate: new HumanGate(join(root, "waiting.json")), log: line => logs.push(line), ...options,
    });
    t.after(() => driver.dispose());
    return driver;
  } };
}

for (const level of [undefined, "low", "medium", "high"] as const) {
  test(`GLM 旧配置的实际请求使用${level ?? "默认 medium"}，事件登记网关用量`, async t => {
    const h = await fixture(t, [{ earlierUsage: usage(1), usage: usage(50) }]);
    const driver = await h.open({ requirementWorkflow: true, thinkingLevel: level });
    assert.equal((await driver.start("验证当前结果")).status, "turn_finished");
    const [request] = h.requests;
    assert.equal(h.requests.length, 1);
    assert.equal((request.thinking as { type?: string }).type, "enabled");
    assert.equal(request.reasoning_effort, level ?? "medium");
    assert.equal(h.logs.some(line => /缺少有效的思考档位.*中等档/.test(line)), level === undefined);
    const events = h.eventLog.replay().filter(event => event.kind === "model_usage");
    assert.equal(events.length, 1);
    assert.equal(events[0].payload.thinking_level, level ?? "medium");
    assert.equal(events[0].payload.reasoning_tokens, 50, "记录最终累计值，不能把多个流式帧相加");
    assert.equal(events[0].payload.purpose, "agent");
    assert.ok(typeof events[0].payload.duration_ms === "number" && events[0].payload.duration_ms >= 0);
  });
}

test("纯工具回复同样登记推理量，未上报与真实 0 分开", async t => {
  const h = await fixture(t, [
    { tool: { name: "read", arguments: '{"path":"proof.txt"}' }, usage: usage(0, "completion_tokens_details") },
    { usage: { prompt_tokens: 40, completion_tokens: 60 } },
  ]);
  const driver = await h.open({ thinkingLevel: "low" });
  assert.equal((await driver.start("读 proof.txt 核实证据")).status, "turn_finished");
  assert.deepEqual(h.requests.map(request => request.reasoning_effort), ["low", "low"]);
  const events = h.eventLog.replay().filter(event => event.kind === "model_usage");
  assert.deepEqual(events.map(event => [event.payload.stop_reason, event.payload.reasoning_tokens]), [
    ["toolUse", 0], ["stop", null],
  ]);
});

test("历史估算按真实模型事件顺序识别工具调用与下一次请求", async t => {
  const h = await fixture(t, [
    { tool: { name: "read", arguments: '{\"path\":\"proof.txt\"}' }, usage: usage(0) },
    { usage: usage(5) },
  ]);
  const driver = await h.open({ thinkingLevel: "low" });
  assert.equal((await driver.start("读 proof.txt 核实证据")).status, "turn_finished");
  const state = newIssueTokenUsage(new Date(Date.now() + 1000).toISOString(), "pending",
    statSync(join(h.root, "transcript.jsonl")).size);
  const evidence = inspectTokenHistory(h.root, state);
  const main = evidence.features.get("main")!;
  assert.equal(main.calls, 2);
  assert.equal(main.partial, false);
  assert.ok(main.input > 0 && main.output >= 5);
});

test("模型装配后若请求丢失档位，降为 medium 并警告，辅助补全也走同一保护", async t => {
  const h = await fixture(t, [{ usage: usage(8) }]);
  const runtime = await ModelRuntime.create({ modelsPath: h.modelsPath });
  installTaskAgentThinking(runtime, "high", message => h.logs.push(message));
  const model = runtime.getModel(PROVIDER, MODEL);
  assert.ok(model);
  const reply = await runtime.completeSimple(model, { messages: [{ role: "user", content: "交接摘要", timestamp: 1 }] }, {
    onPayload: payload => ({ ...(payload as object), reasoning_effort: undefined }),
  });
  assert.equal(h.requests[0].reasoning_effort, "medium");
  assert.equal((h.requests[0].thinking as { type?: string }).type, "enabled");
  assert.match(h.logs.join("\n"), /请求缺少有效的思考档位.*中等档/);
  assert.equal(taskAgentReasoningUsage(reply)?.thinking_level, "medium");
  assert.equal(reply.usage.reasoning, 8);
});

test("恢复会话优先使用本次指定档位", async t => {
  const h = await fixture(t, [{ usage: usage(8) }, { usage: usage(1) }]);
  const first = await h.open({ thinkingLevel: "high" });
  assert.equal((await first.start("初次运行")).status, "turn_finished");
  first.dispose();
  const resumed = await h.open({ thinkingLevel: "low", resumeSession: true });
  assert.equal((await resumed.startResume("继续运行")).status, "turn_finished");
  assert.deepEqual(h.requests.map(request => request.reasoning_effort), ["high", "low"]);
});

test("保留同一个运行会话，个人档位改动只作用于后续请求", async t => {
  let markEntered!: () => void;
  let releaseResponse!: () => void;
  const entered = new Promise<void>(resolve => { markEntered = resolve; });
  const responseReleased = new Promise<void>(resolve => { releaseResponse = resolve; });
  const h = await fixture(t, [{ usage: usage(8), beforeResponse: () => {
    markEntered();
    return responseReleased;
  } }, { usage: usage(1) }]);
  const auth = new LocalAuth(join(h.root, "auth.json"));
  auth.createUser("owner", "owner-fixture-password", "developer");
  auth.setThinkingLevel("owner", "high");
  const driver = await h.open({ thinkingLevel: () => auth.thinkingLevel("owner") });
  const checkpoint = driver["checkpoint"]!.manager.getSessionFile();
  const first = driver.start("初次运行");
  try {
    await Promise.race([entered, first.then(() => { throw new Error("首个请求尚未发出"); })]);
    auth.setThinkingLevel("owner", "low");
    assert.equal(new LocalAuth(auth.file).thinkingLevel("owner"), "low");
  } finally { releaseResponse(); }
  assert.equal((await first).status, "turn_finished");
  assert.equal((await driver.continueWith("继续在原会话核实结果")).status, "turn_finished");
  assert.equal(driver["checkpoint"]!.manager.getSessionFile(), checkpoint);
  assert.deepEqual(h.requests.map(request => request.reasoning_effort), ["high", "low"]);
  const events = h.eventLog.replay().filter(event => event.kind === "model_usage");
  assert.deepEqual(events.map(event => [event.payload.thinking_level, event.payload.reasoning_tokens]), [
    ["high", 8], ["low", 1],
  ]);
});

test("个人设置暂时读不到时发中档，恢复读取后立即采用原档位", async t => {
  const h = await fixture(t, [{ usage: usage(5) }, { usage: usage(8) }]);
  let readable = true;
  const driver = await h.open({ thinkingLevel: () => {
    if (!readable) throw new Error("读取失败");
    return "high";
  } });
  readable = false;
  assert.equal((await driver.start("暂用默认档位")).status, "turn_finished");
  readable = true;
  assert.equal((await driver.continueWith("继续核对结果")).status, "turn_finished");
  assert.deepEqual(h.requests.map(request => request.reasoning_effort), ["medium", "high"]);
  assert.equal(h.logs.filter(line => /读取个人思考档位失败.*中等档/.test(line)).length, 1);
});

test("主会话派发的 Pi 子 Agent 使用最新档位并单独登记用量", async t => {
  let level: "high" | "low" = "high";
  const h = await fixture(t, [{ tool: { name: "Task", arguments: JSON.stringify({
    subagent_type: "general-purpose", description: "核对证据", prompt: "报告已有证据", read_only: true,
  }) }, usage: usage(9), beforeResponse: async () => { level = "low"; } }, { usage: usage(3) }, { usage: usage(2) }]);
  const driver = await h.open({ thinkingLevel: () => level });
  assert.equal((await driver.start("请子 Agent 核对证据")).status, "turn_finished");
  assert.deepEqual(h.requests.map(request => request.reasoning_effort), ["high", "low", "low"]);
  const events = h.eventLog.replay().filter(event => event.kind === "model_usage");
  assert.deepEqual(events.map(event => [event.sessionId, event.payload.thinking_level, event.payload.reasoning_tokens]), [
    ["main", "high", 9], ["child-1", "low", 3], ["main", "low", 2],
  ]);
});

test("需求会话的上下文摘要沿用同一档位，用量单独标记", async t => {
  const h = await fixture(t, [{ usage: usage(3) }, { usage: usage(5) }, { usage: usage(8) }], MODEL,
    { contextWindow: 14_000, maxTokens: 1_000 });
  let level: "high" | "low" = "high";
  const driver = await h.open({ thinkingLevel: () => level, requirementWorkflow: true });
  level = "low";
  const manager = driver["checkpoint"]!.manager;
  manager.appendMessage({ role: "user", content: "旧历史 ".repeat(2000), timestamp: 1 });
  manager.appendMessage({ role: "assistant", content: [{ type: "text", text: "旧材料 ".repeat(2000) }],
    provider: PROVIDER, model: MODEL, api: "openai-completions", stopReason: "stop", timestamp: 2,
    usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } });
  assert.equal((await driver.start("继续验证")).status, "turn_finished");
  const events = h.eventLog.replay().filter(event => event.kind === "model_usage");
  assert.ok(events.some(event => event.payload.purpose === "compaction" && event.payload.reasoning_tokens === 3));
  assert.equal(events.at(-1)?.payload.purpose, "agent");
  assert.ok(h.requests.length > 1 && h.requests.every(request => request.reasoning_effort === "low"));
});

test("非任务会话与其他 GLM 型号沿用原请求", async t => {
  const auxiliary = await fixture(t, [{ usage: usage(8) }]);
  const auxiliaryDriver = await auxiliary.open({});
  assert.equal((await auxiliaryDriver.start("生成旁路报告")).status, "turn_finished");
  const other = await fixture(t, [{ usage: usage(8) }], "GLM-5.3-Flash");
  const otherDriver = await other.open({ thinkingLevel: "high" });
  assert.equal((await otherDriver.start("验证其他模型")).status, "turn_finished");
  for (const h of [auxiliary, other]) {
    assert.ok(!("thinking" in h.requests[0]) && !("reasoning_effort" in h.requests[0]));
    assert.ok(!h.eventLog.replay().some(event => event.kind === "model_usage"));
  }
});
