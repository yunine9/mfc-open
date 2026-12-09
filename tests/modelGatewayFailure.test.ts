import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { CloudSession, looksLikeRateLimited, userFacingModelFailure } from "../src/sessionDriver.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { GateService } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { resolveModelConfig } from "../src/modelResolution.ts";
import { checkModelGateway } from "../src/modelGatewayCheck.ts";
import { mfcTemp } from "./mfcTmp.ts";

type GatewayError = { type: string; code: string; message: string };
async function fixture(t: TestContext, options: {
  error?: GatewayError; developerError?: GatewayError; provider?: string; compat?: object;
  providerCompat?: object; status?: number; acceptDeveloper?: boolean; holdErrorStreamOpen?: boolean;
} = {}) {
  const { error, provider = "fixture", compat, providerCompat } = options;
  const root = mfcTemp("mfc-gateway-606-");
  const requests: any[] = [];
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const body = JSON.parse(text);
    requests.push(body);
    const rejected = error ?? (!options.acceptDeveloper && body.messages.some((m: any) => m.role === "developer")
      ? options.developerError ?? { type: "invalid_request_error", code: "unsupported_role", message: "developer role is not supported" } : undefined);
    if (!body.stream || options.status) {
      response.writeHead(options.status ?? (rejected ? 400 : 200), { "content-type": "application/json" }).end(JSON.stringify(
        rejected ? { error: rejected } : { choices: [{ message: { content: "正常" } }] }));
      return;
    }
    response.writeHead(200, { "content-type": "text/event-stream" });
    if (rejected) response.write(`data: ${JSON.stringify({ error: rejected })}\n\n`);
    else {
      response.write(`data: ${JSON.stringify({ id: "ok", choices: [{ index: 0, delta: { content: "正常" }, finish_reason: null }] })}\n\n`);
      response.write(`data: ${JSON.stringify({ id: "ok", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
    }
    if (rejected && options.holdErrorStreamOpen) return;
    response.end("data: [DONE]\n\n");
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  const agentDir = join(root, "agent");
  mkdirSync(agentDir);
  const original = { providers: { [provider]: { api: "openai-completions", baseUrl, apiKey: "fixture-key",
    ...(providerCompat ? { compat: providerCompat } : {}),
    models: [{ id: "reasoning-fixture", reasoning: true, ...(compat ? { compat } : {}) }] } } };
  const before = JSON.stringify(original);
  const resolved = resolveModelConfig({ deployment: { modelsJson: original, provider, model: "reasoning-fixture" } });
  assert.equal(JSON.stringify(original), before, "默认值不能改写部署配置对象");
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(resolved.json));
  const eventLog = new EventLog(join(root, "events.jsonl"));
  const driver = await CloudSession.create({
    taskId: "606", workspace: root, agentDir, provider, model: "reasoning-fixture", eventLog,
    transcript: new TranscriptStore(join(root, "transcript.jsonl"), "main"),
    gate: new GateService({ workspace: root }), humanGate: new HumanGate(join(root, "waiting.json")),
    authRetryDelaysMs: [], excludeAgentFiles: true, allowHumanQuestions: false, allowSubagents: false,
    additionalSystemInstructions: ["请核对当前任务。"],
  });
  driver["session"].settingsManager.applyOverrides({ retry: { enabled: false } });
  t.after(async () => {
    driver.dispose();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  });
  return { driver, eventLog, requests, baseUrl };
}

for (const error of [
  { type: "rate_limit_error", code: "all_accounts_rate_limited", message: "All accounts rate limited..." },
  { type: "invalid_request_error", code: "unsupported_role", message: "developer rejected; not a rate limit problem" },
]) test(`HTTP 200 SSE 错误保留实际类型与原文：${error.type}`, async t => {
  const h = await fixture(t, { error });
  const result = await h.driver.start("继续任务");
  assert.equal(result.status, "session_ended");
  const detail = String(h.eventLog.replay().findLast(e => e.kind === "session_ended")?.payload.detail);
  assert.ok(detail.includes(error.type), detail);
  assert.ok(detail.includes(error.code), detail);
  assert.ok(detail.includes(error.message), detail);
  assert.doesNotMatch(detail, /429/, "HTTP 200 中的错误不能凭文案编造 HTTP 429");
  assert.equal(looksLikeRateLimited(detail), error.type === "rate_limit_error");
});

for (const [provider, compat, role] of [
  ["fixture", undefined, "developer"],
  ["fixture", { supportsDeveloperRole: false }, "system"],
  ["glm-internal", undefined, "system"],
  ["glm-internal", { supportsDeveloperRole: true }, "developer"],
] as const) test(`实际请求角色：${provider} / ${JSON.stringify(compat)} → ${role}`, async t => {
  const h = await fixture(t, { provider, compat });
  const outcome = await h.driver.start("只回复正常");
  assert.equal(h.requests[0].messages[0].role, role);
  assert.equal(outcome.status, role === "system" ? "turn_finished" : "session_ended");
});

test("网关超限补救失败时同时保留结构化错误和宿主提示", async t => {
  const error = {
    type: "invalid_request_error", code: "context_length_exceeded",
    message: "input too long, max input length is 169984",
  };
  const h = await fixture(t, { error });
  const result = await h.driver.start("继续任务");
  assert.equal(result.status, "session_ended");
  const detail = String(h.eventLog.replay().findLast(e => e.kind === "session_ended")?.payload.detail);
  const [gateway, hint = ""] = detail.split("\n");
  assert.deepEqual(JSON.parse(gateway), { error, http_status: 200 });
  assert.match(hint, /原会话已保留/);
  assert.match(hint, /单轮输入过大/);
  assert.equal(looksLikeRateLimited(detail), false);
  const mainRequests = h.requests.filter(request => !JSON.stringify(request.messages).includes("你在整理 Coding Agent"));
  assert.equal(mainRequests.length, 1, "压缩失败时不重发超限的主请求");
});

test("网关自检单独探测 developer 角色，并保留网关拒绝原因", async t => {
  const h = await fixture(t);
  const result = await checkModelGateway({ baseUrl: h.baseUrl, apiKey: "fixture-key",
    model: "reasoning-fixture", api: "openai-completions" });
  assert.equal(result.items.find(i => i.key === "chat")?.status, "ok");
  const role = result.items.find(i => i.key === "developer_role");
  assert.ok(role, "基础问答正常不能冒充角色兼容性通过");
  assert.notEqual(role.status, "ok");
  assert.match(role.detail, /unsupported_role/);
  assert.match(role.suggestion ?? "", /supportsDeveloperRole/);
});


test("HTTP 500 保留服务端错误，不伪装成限流", async t => {
  const h = await fixture(t, { status: 500, error: {
    type: "server_error", code: "gateway_failure", message: "upstream is unavailable",
  } });
  await h.driver.start("继续任务");
  const detail = String(h.eventLog.replay().findLast(e => e.kind === "session_ended")?.payload.detail);
  assert.match(detail, /server_error/);
  assert.match(detail, /gateway_failure/);
  assert.match(detail, /500/);
  assert.equal(looksLikeRateLimited(detail), false);
});

test("私有网络 provider 显式允许 developer 时保留该设置", async t => {
  const h = await fixture(t, { provider: "glm-internal", providerCompat: { supportsDeveloperRole: true } });
  await h.driver.start("继续任务");
  assert.equal(h.requests[0].messages[0].role, "developer");
});

test("网关接受 developer 的 SSE 探针通过", async t => {
  const h = await fixture(t, { acceptDeveloper: true });
  const result = await checkModelGateway({ baseUrl: h.baseUrl, apiKey: "fixture-key",
    model: "reasoning-fixture", api: "openai-completions" });
  assert.equal(result.items.find(i => i.key === "developer_role")?.status, "ok");
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].stream, true);
});

test("探针收到限流原文时不推断角色不受支持", async t => {
  const h = await fixture(t, { developerError: {
    type: "rate_limit_error", code: "all_accounts_rate_limited", message: "All accounts rate limited...",
  } });
  const result = await checkModelGateway({ baseUrl: h.baseUrl, apiKey: "fixture-key",
    model: "reasoning-fixture", api: "openai-completions" });
  assert.equal(result.items.find(i => i.key === "chat")?.status, "ok");
  const role = result.items.find(i => i.key === "developer_role")!;
  assert.equal(role.status, "warning");
  assert.match(role.detail, /all_accounts_rate_limited/);
  assert.doesNotMatch(role.detail, /429/);
  assert.match(role.suggestion ?? "", /无法确认/);
});

test("旧网关纯文本可兜底识别限流，但保留原文、不虚构 HTTP 状态", () => {
  const detail = userFacingModelFailure("All accounts rate limited...");
  assert.match(detail, /All accounts rate limited/);
  assert.doesNotMatch(detail, /429/);
  assert.equal(looksLikeRateLimited(detail), true);
  assert.equal(looksLikeRateLimited('429 {"error":{"type":"invalid_request_error","code":"unsupported_role","message":"developer rejected"}}'), false);
});


test("探针收到错误帧后立即报告，不等待网关关闭 SSE", async t => {
  const h = await fixture(t, { holdErrorStreamOpen: true });
  const result = await checkModelGateway({ baseUrl: h.baseUrl, apiKey: "fixture-key",
    model: "reasoning-fixture", api: "openai-completions" }, 300);
  const role = result.items.find(i => i.key === "developer_role")!;
  assert.match(role.detail, /unsupported_role/);
  assert.doesNotMatch(role.detail, /超时/);
});
