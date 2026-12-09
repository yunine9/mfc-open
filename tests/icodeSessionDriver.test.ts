import { saveICodeInterventionAttempts } from "../src/taskInterventionRuntime.ts";
import { openSessionCheckpoint } from "../src/sessionCheckpoint.ts";
import { parse } from "yaml";
import { icodePermissionResponse } from "../src/icodePermissions.ts";
import { listTaskSkills } from "../src/taskSkills.ts";
import { resolveICodeModelBinding } from "../src/icodeModelBinding.ts";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { EventLog } from "../src/semanticEvents.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { GateService } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";
import { CloudSession, type CloudSessionOptions } from "../src/sessionDriver.ts";
import { TaskService } from "../src/taskService.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { createICodeContainerShell } from "../src/icodeContainerShell.ts";
import { bootstrapTsRequirementFlow, readTsFlowState, writeTsFlowState } from "../src/requirementFlowEngine.ts";
import {
  buildICodeSpawnSpec,
  detectICodeDefaultModel,
  ICodeCloudSession,
} from "../src/icodeSessionDriver.ts";

/**
 * 轻量确定性 Mock ACP stdio 脚本：
 * - 验证 initialize / session/new / session/load / session/prompt / _session/inject / session/cancel
 * - 在 session/prompt 中真实通过 HTTP 调用宿主 maeflow-host MCP 桥（同时校验无 Bearer 返回 401）
 * - 支持按 prompt 关键词触发：MCP extraTool、AskUserQuestion (带 annotation_ids)、native _chrys/request_input
 */
function writeMockAcpScript(dir: string): string {
  const scriptPath = join(dir, "mock-icode-acp.mjs");
  writeFileSync(
    scriptPath,
    `import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
const rl = createInterface({ input: process.stdin });
let mcpUrl = "";
let mcpAuth = "";
let sid = process.env.TEST_ACP_SESSION_ID ?? "mock-sid-1";
const injected = [];
let pausedPrompt;
let pauseMode;
let nextMcpId = 100;

function nativeSnapshotPath() {
  return join(process.env.HOME, ".chrys", "sessions", sid, "session.json");
}

function writeNativeSnapshot(counter) {
  const path = nativeSnapshotPath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ meta: { session_id: sid }, state: { turn_counter: counter } }));
}

function finishPrompt(id, text) {
  send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "agent_message_chunk", content: { text } } } });
  send({ jsonrpc: "2.0", id, result: { stopReason: "end_turn" } });
}

function pause(method) {
  send({ jsonrpc: "2.0", method, params: { sessionId: sid, invocationId: "sub-1" } });
}

function send(obj) { process.stdout.write(JSON.stringify(obj) + "\\n"); }

async function callMcp(method, params, withAuth = true, id = nextMcpId++) {
  const res = await fetch(mcpUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(withAuth ? { authorization: mcpAuth } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  const msg = JSON.parse(trimmed);
  void (async () => {
    if (msg.method === process.env.TEST_HANG_METHOD) {
      writeFileSync(join(process.env.HOME, "waiting-pid"), String(process.pid));
      return;
    }
    if (msg.method === "initialize") {
      writeFileSync(join(process.env.HOME, "runtime-env.json"), JSON.stringify({
        HOME: process.env.HOME, retained: process.env.TEST_RETAINED,
        database: process.env.DATABASE_URL, token: process.env.GITHUB_TOKEN, luban: process.env.LUBAN_TOKEN,
      }));
      send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1 } });
      return;
    }
    if (msg.method === "session/new") {
      writeFileSync(join(process.env.HOME, "created-session"), sid);
      const srv = msg.params?.mcpServers?.[0];
      if (srv) {
        mcpUrl = srv.url;
        mcpAuth = srv.headers?.find((h) => h.name === "Authorization")?.value ?? "";
      }
      send({ jsonrpc: "2.0", id: msg.id, result: { sessionId: sid, models: { currentModelId: "deepseek-flash-1017" } } });
      return;
    }
    if (msg.method === "session/load") {
      if (process.env.TEST_LOAD_FAILURE) {
        const reason = process.env.TEST_LOAD_FAILURE === "missing"
          ? "Session not found: " + msg.params.sessionId : process.env.TEST_LOAD_FAILURE;
        send({ jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: "Invalid params", data: { details: reason } } });
        return;
      }
      sid = msg.params?.sessionId ?? sid;
      const srv = msg.params?.mcpServers?.[0];
      if (srv) {
        mcpUrl = srv.url;
        mcpAuth = srv.headers?.find((h) => h.name === "Authorization")?.value ?? "";
      }
      send({ jsonrpc: "2.0", id: msg.id, result: { models: { currentModelId: "deepseek-flash-1017" } } });
      return;
    }
    if (msg.method === "session/set_model") {
      const modelId = msg.params.modelId;
      writeFileSync(join(process.env.HOME, "selected-model"), modelId);
      if (!process.env.TEST_MODEL_MISMATCH) {
        send({ jsonrpc: "2.0", method: "chrys/runtime_update",
          params: { sessionId: msg.params.sessionId, runtime: { modelProfileId: modelId } } });
      }
      send({ jsonrpc: "2.0", id: msg.id, result: {} });
      return;
    }
    if (msg.method === "_skills/list") {
      const root = join(process.env.HOME, ".chrys", "skills");
      const skillDetails = readdirSync(root).flatMap(name => {
        const source = readFileSync(join(root, name, "SKILL.md"), "utf8");
        return source.includes("name: " + name + "\\n") ? [{ name, description: source.split("description: ")[1]?.split("\\n")[0] }] : [];
      });
      send({ jsonrpc: "2.0", id: msg.id, result: { skillDetails } });
      return;
    }
    if (msg.method === "_session/inject") {
      const text = msg.params?.text ?? "";
      injected.push(text);
      if (text.startsWith("缺少回执")) return;
      send({ jsonrpc: "2.0", id: msg.id, result: {} });
      if (text.startsWith("迟到回执")) {
        while (!existsSync(join(process.env.HOME, "release-inject"))) await new Promise(resolve => setTimeout(resolve, 10));
      }
      send({ jsonrpc: "2.0", method: "chrys/user_inject_result", params: { sessionId: sid, text,
        consumed: !text.startsWith("拒绝接收") } });
      return;
    }
    if (msg.method === "_sub_agent/retry") {
      if (msg.params?.sessionId !== sid || msg.params?.invocationId !== "sub-1") throw new Error("wrong invocation");
      if (pauseMode === "PAUSE_TIMEOUT") return;
      if (pauseMode === "PAUSE_FAILURE") {
        send({ jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: "EndOfStream" } });
      } else {
        send({ jsonrpc: "2.0", id: msg.id, result: {} });
        if (pauseMode === "PAUSE_AGAIN") pause("_chrys/sub_agent_paused");
        else finishPrompt(pausedPrompt, "retried");
      }
      return;
    }
    if (msg.method === "_sub_agent/abort") {
      if (msg.params?.sessionId !== sid || msg.params?.invocationId !== "sub-1") throw new Error("wrong invocation");
      send({ jsonrpc: "2.0", id: msg.id, result: {} });
      finishPrompt(pausedPrompt, "aborted");
      return;
    }
    if (msg.method === "session/prompt") {
      const text = msg.params?.prompt?.[0]?.text ?? "";
      writeFileSync(join(process.env.HOME, "last-prompt.json"), JSON.stringify(text));
      if (text.includes("PERSIST_WITHOUT_CLOUD_RECEIPT")) {
        const path = join(dirname(nativeSnapshotPath()), "session.recovery.json");
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, JSON.stringify({ meta: { session_id: sid },
          state: { messages: [{ role: "user", contents: [{ type: "text", text }] }] } }));
        return;
      }
      if (text.includes("CANCEL_BEFORE_RECEIPT")) {
        send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "current_mode_update" } } });
        send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "cancelled" } });
        return;
      }
      if (text.includes("WAIT_FOR_INTERRUPT")) {
        setTimeout(() => finishPrompt(msg.id, "收到"), 800);
        return;
      }
      if (text.startsWith("PAUSE_")) {
        pausedPrompt = msg.id;
        pauseMode = text;
        pause("chrys/sub_agent_paused");
        return;
      }
      if (text.includes("CHECK_CONTAINER_SHELL")) {
        const shell = process.env.SHELL;
        const exec = promisify(execFile);
        const output = await exec(shell, ["-o", "pipefail", "-c", "printf fake-shell"], { cwd: process.cwd() }).catch(error => error);
        const list = await callMcp("tools/list", {});
        if (list.status !== 200 || !Array.isArray(list.body?.result?.tools)) throw new Error("missing MCP bridge");
        finishPrompt(msg.id, [output.stdout, output.code, list.body.result.tools.length].join("|"));
        return;
      }
      if (text.includes("（build）】") && text.includes("验证需求返工")) {
        writeNativeSnapshot(6);
        const result = await callMcp("tools/call", { name: "advance_stage", arguments: {
          target: "open", summary: "确认现有实现的边界", rework_reason: "补充重复请求的验收行为",
        } });
        send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "agent_message_chunk", content: { text: result.body?.result?.content?.[0]?.text ?? "" } } } });
        send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
        return;
      }
      if (text.includes("【上游返工背景】")) {
        const result = await callMcp("tools/call", { name: "advance_stage", arguments: { target: "story", summary: "核对 Spec 检视意见" } });
        const label = result.body?.result?.isError ? "等待责任人确认" : "错误地跳过了人工确认";
        await callMcp("tools/call", { name: "AskUserQuestion", arguments: {
          purpose: "confirmation",
          questions: [{ question: label + "：" + text.split("\\n").find(line => line.includes("【上游返工背景】")),
            options: ["Spec定义无需再调整，确认进入写设计", "Spec定义仍需调整（按当前检视意见修改）"],
            recommended: "Spec定义无需再调整，确认进入写设计" }],
        } });
        await callMcp("tools/call", { name: "advance_stage", arguments: { target: "story", summary: "按责任人确认推进" } });
        send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
        return;
      }
      if (text.includes("CHECK_QUEUED_REPLY")) {
        const ids = text.split("\\n").map(line => line.match(/^\\s*- \\[([^\\]]+)\\]/)?.[1]).filter(Boolean);
        const reply = id => callMcp("tools/call", { name: "task_feedback_reply", arguments: {
          annotation_id: id, outcome: "fixed", summary: "增加重复请求的测试断言", evidence: ["math.js:1"],
        } });
        writeNativeSnapshot(42);
        const response = await reply(ids[0]);
        rmSync(nativeSnapshotPath());
        await reply(ids[1]);
        finishPrompt(msg.id, response.body?.result?.content?.[0]?.text ?? "");
        return;
      }
      if (text.includes("CHECK_AUX_TOOLS")) {
        const list = await callMcp("tools/list", {});
        const names = (list.body?.result?.tools ?? []).map((t) => t.name);
        send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "agent_message_chunk", content: { text: "TOOLS:" + names.join(",") } } } });
        send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
        return;
      }
      if (text.includes("CHECK_FULL_FLOW")) {
        // 1. Verify unauthenticated call rejected with 401
        const unauth = await callMcp("tools/list", {}, false);
        if (unauth.status !== 401) throw new Error("Expected 401 without auth, got " + unauth.status);
        // 2. Call bridged extraTool
        await callMcp("tools/call", { name: "task_echo", arguments: { msg: "hello-bridge" } });
        // 3. Emit native Write tool completion to trigger afterFileMutation
        send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "tool_call", toolCallId: "w1", title: "src/a.ts", kind: "edit", status: "in_progress", rawInput: { path: "src/a.ts" } } } });
        send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "tool_call_update", toolCallId: "w1", title: "write_file", status: "completed", content: [{ text: "ok" }] } } });
        // 4. Suspend via AskUserQuestion with annotation_ids
        const ask = await callMcp("tools/call", {
          name: "AskUserQuestion",
          arguments: {
            purpose: "clarification",
            annotation_ids: ["ann-1"],
            annotation_revisions: { "ann-1": 2 },
            questions: [{ question: "确认批注修复方向？", options: ["同意", "调整"], recommended: "同意" }],
          },
        });
        const ans = ask.body?.result?.content?.[0]?.text ?? "";
        // 5. Verify streaming _chrys/usage_update does NOT double-count with final prompt result.usage
        send({ jsonrpc: "2.0", method: "_chrys/usage_update", params: { inputTokens: 120, outputTokens: 45, cachedReadTokens: 30 } });
        send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "agent_message_chunk", content: { text: "DONE:" + ans } } } });
        send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn", usage: { inputTokens: 120, outputTokens: 45, cachedReadTokens: 30 } } });
        return;
      }
      if (text.includes("CHECK_RETRY_DEDUP")) {
        const qArgs = {
          name: "AskUserQuestion",
          arguments: { questions: [{ question: "Spec 确认？", options: ["确认", "调整"], recommended: "确认" }] },
        };
        const p1 = callMcp("tools/call", qArgs, true, 99);
        await new Promise((r) => setTimeout(r, 80));
        const p2 = callMcp("tools/call", qArgs, true, 99);
        const [r1, r2] = await Promise.all([p1, p2]);
        const t1 = r1.body?.result?.content?.[0]?.text ?? "";
        const t2 = r2.body?.result?.content?.[0]?.text ?? "";
        send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "agent_message_chunk", content: { text: "DEDUP:" + (t1 === t2 && t1.includes("确认") ? "OK" : "FAIL") } } } });
        send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
        return;
      }
      if (text.includes("CHECK_REWORK_RETRY")) {
        const request = {
          name: "AskUserQuestion",
          arguments: { questions: [{ question: "是否确认方案？", options: ["确认", "调整"], recommended: "确认" }] },
        };
        const first = await callMcp("tools/call", request, true, 97);
        const retry = await callMcp("tools/call", request, true, 97);
        const fresh = await callMcp("tools/call", request, true, 98);
        const answer = first.body?.result?.content?.[0]?.text ?? "";
        const repeated = retry.body?.result?.content?.[0]?.text ?? "";
        const renewed = fresh.body?.result?.content?.[0]?.text ?? "";
        finishPrompt(msg.id, "REWORK:" + (answer === repeated && answer.includes("调整") && renewed.includes("确认") ? "OK" : "FAIL"));
        return;
      }
      if (text.includes("CHECK_ABORT_WAIT")) {
        await callMcp("tools/call", {
          name: "AskUserQuestion",
          arguments: { questions: [{ question: "等待中止？", options: ["继续", "停止"], recommended: "继续" }] },
        });
        send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "cancelled" } });
        return;
      }
      send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "agent_message_chunk", content: { text: "RESUMED:" + sid } } } });
      send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
    }
  })();
});
`
  );
  return scriptPath;
}

test("TaskService requires owner approval after rework and accepts approval with notes through ACP", async t => {
  const root = mkdtempSync(join(tmpdir(), "mfc-icode-rework-"));
  const originalTsFlow = process.env.MFC_TS_FLOW;
  process.env.MFC_TS_FLOW = "1";
  const mockScript = writeMockAcpScript(root);
  t.mock.method(CloudSession, "create", (options: Parameters<typeof CloudSession.create>[0]) =>
    ICodeCloudSession.create(options, { spawnCommandOverride: { command: process.execPath, args: [mockScript] } }));
  const service = new TaskService({
    dataDir: root, provider: "icode", model: "test", modelsJson: {}, maxConcurrent: 0,
    host: { kernelRoot: join(process.cwd(), "kernel"), repoPath: root },
  });
  t.after(async () => {
    if (originalTsFlow === undefined) delete process.env.MFC_TS_FLOW;
    else process.env.MFC_TS_FLOW = originalTsFlow;
    await service.shutdown();
    rmSync(root, { recursive: true, force: true });
  });
  const summary = service.create("验证需求返工", { account: "dev", ticket: "AR20261204011", baseline: "main" });
  const task = service["tasks"].get(summary.id)!;
  const cwd = join(summary.workspace, "repo");
  mkdirSync(cwd, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.test", ...args], { cwd, stdio: "ignore" });
  git("init", "-qb", "main");
  git("commit", "--allow-empty", "-qm", "baseline");
  const { state, workDir } = await bootstrapTsRequirementFlow({
    cwd, taskId: summary.id, ticket: summary.ticket, badge: "dev", baseline: "main",
    requirementDoc: ".mae-flow-requirement.md", utGenerationMethod: "仓内既有写法", executionContract: {},
  });
  state.current = "build";
  writeTsFlowState(cwd, state);
  writeFileSync(join(cwd, workDir, "spec.md"), "# Spec\nAC-01 处理重复请求\n");
  const annotations = service["annotations"](task);
  const comment = (note: string) => annotations.add({
    author: "dev", artifact: "AR20261204011/spec.md", file: "spec.md",
    line: 2, anchor: "AC-01 处理重复请求", kind: "doc", note,
  });
  const pendingNote = comment("说明重复请求的返回结果");
  annotations.markSent([pendingNote.id], "interrupt");
  comment("还没提交的草稿");
  task.cwd = cwd;
  task.summary.status = "running";
  await service["launch"](task, task.controlEpoch);
  const result = service.get(summary.id)!;
  const events = new EventLog(join(summary.workspace, "events.jsonl")).replay();
  assert.equal(result.status, "waiting_for_human", JSON.stringify({ detail: result.detail, events: events.map(event => [event.kind, event.payload.name, event.payload.result]) }));
  assert.equal(result.progress?.step_id, "open");
  assert.match(result.waiting?.question.questions?.[0]?.question ?? "", /等待责任人确认：【上游返工背景】由 build 回退至 open：补充重复请求的验收行为/);
  assert.equal(readTsFlowState(cwd)?.current, "open");

  const outcomes = events.filter(event => event.kind === "tool_finished" && event.payload.name === "advance_stage");
  assert.equal(outcomes.length, 2);
  assert.equal(outcomes[0].payload.is_error, false);
  assert.equal(outcomes[1].payload.is_error, true);
  assert.match(String(outcomes[1].payload.result ?? ""), /AskUserQuestion.*责任人/);
  assert.ok(events.some(event => event.kind === "turn_finished"
    && event.eventId > outcomes[0].eventId && event.eventId < outcomes[1].eventId));
  const waiting = result.waiting!;
  assert.equal(waiting.question.host_context, undefined);
  assert.deepEqual(task.humanGate.get(waiting.waiting_id)?.question.host_context, { kind: "stage_confirmation", step_id: "open", rework_generation: 1 });
  const queuedNote = annotations.add({ author: "dev", artifact: "__workspace_diff__", file: "math.js",
    line: 1, anchor: "add", kind: "code", note: "增加重复请求的测试断言" });
  const unknownTurnNote = annotations.add({ author: "dev", artifact: "__workspace_diff__", file: "math.js",
    line: 2, anchor: "add", kind: "code", note: "增加重复请求的另一条测试断言" });
  const queued = await service.intervene(summary.id, { mode: "queue",
    annotation_ids: [queuedNote.id, unknownTurnNote.id], text: "CHECK_QUEUED_REPLY" }, "dev");
  assert.equal(queued.delivered, "queued");
  assert.equal(annotations.list().find(item => item.id === queuedNote.id)?.status, "draft");
  assert.equal(task.humanGate.get(waiting.waiting_id)?.status, "waiting");
  const driver = task.driver as unknown as ICodeCloudSession;
  const snapshot = join(summary.workspace, "agent", "icode-home", ".chrys", "sessions", "mock-sid-1", "session.json");
  assert.equal(driver.currentNativeTurnRef, undefined);
  rmSync(snapshot);
  assert.equal(driver.currentNativeTurnRef, undefined);
  writeFileSync(join(snapshot, "..", "session.recovery.json"), JSON.stringify({
    meta: { session_id: "mock-sid-1" }, state: { turn_counter: 14 },
  }));
  assert.deepEqual(driver.currentNativeTurnRef, { session_id: "mock-sid-1", turn_id: 14 });
  rmSync(join(snapshot, "..", "session.recovery.json"));
  writeFileSync(snapshot, JSON.stringify({ meta: { session_id: "another-session" }, state: { turn_counter: 14 } }));
  assert.equal(driver.currentNativeTurnRef, undefined);
  writeFileSync(snapshot, JSON.stringify({ meta: { session_id: "mock-sid-1" },
    state: { chrys_mutations: { turns: [{ turn_id: 15 }] } } }));
  assert.deepEqual(driver.currentNativeTurnRef, { session_id: "mock-sid-1", turn_id: 15 });
  const question = (waiting.question.questions as Array<{ question: string; options: string[] }>)[0];
  const decide = { waiting_id: waiting.waiting_id, state_version: waiting.state_version, selected_options: {
    [question.question]: question.options![0],
  }, comment: "通过。请保留现有日志格式。" };
  await assert.rejects(service.decide(summary.id, { ...decide, actor: "reviewer" }), /只有任务责任人/);
  await service.decide(summary.id, { ...decide, actor: "dev" });
  for (let i = 0; i < 80 && readTsFlowState(cwd)?.current !== "story"; i++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.equal(readTsFlowState(cwd)?.current, "story");
  assert.equal(task.humanGate.get(waiting.waiting_id)?.continuation?.stage_decision, "approve");
  assert.match(task.humanGate.get(waiting.waiting_id)?.notes ?? "", /请保留现有日志格式/);
  assert.equal(task.humanGate.all().filter(card => card.question.host_context).length, 1);
  for (let i = 0; i < 80 && !annotations.list().find(item => item.id === unknownTurnNote.id)?.response; i++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  const response = annotations.list().find(item => item.id === queuedNote.id)?.response;
  assert.deepEqual(response?.fixing_native_turn, { session_id: "mock-sid-1", turn_id: 42 });
  const unknownTurnResponse = annotations.list().find(item => item.id === unknownTurnNote.id)?.response;
  assert.equal(unknownTurnResponse?.outcome, "fixed");
  assert.equal(unknownTurnResponse?.fixing_native_turn, undefined);
  assert.equal(service.listInterventionQueue(summary.id).length, 0);
  assert.equal(annotations.list().find(item => item.id === pendingNote.id)?.status, "sent");

});

test("buildICodeSpawnSpec builds local and Docker --user same-UID container specs accurately", () => {
  const local = buildICodeSpawnSpec({
    cwd: "/tmp/work-a",
    agentProfile: "Code",
    icodeBin: "/usr/local/bin/icode",
  });
  assert.equal(local.command, "/usr/local/bin/icode");
  assert.equal(local.inContainer, false);
  assert.equal(local.mcpBindHost, "127.0.0.1");
  assert.equal(local.mcpClientHost, "127.0.0.1");

  const docker = buildICodeSpawnSpec({
    cwd: "/tmp/work-a",
    agentProfile: "Code",
    icodeBin: "/usr/local/bin/icode",
    env: { ICODE_RUN_INSIDE_CONTAINER: "1", ICODE_DOCKER_BIN: process.execPath },
    containerExec: {
      containerName: "mfc-task-42",
      user: "1001:1001",
      icodeBin: "/opt/icode/bin/icode",
      mcpHost: "172.17.0.1",
    },
  });
  assert.equal(docker.command, process.execPath);
  assert.equal(docker.inContainer, true);
  assert.equal(docker.mcpBindHost, "0.0.0.0");
  assert.equal(docker.mcpClientHost, "172.17.0.1");
  assert.deepEqual(docker.args.slice(0, 7), [
    "exec",
    "-i",
    "--user",
    "1001:1001",
    "-w",
    local.cwd,
    "mfc-task-42",
  ]);
  assert.ok(docker.args.includes("/opt/icode/bin/icode"));
  assert.ok(docker.args.includes("acp"));
  const host = buildICodeSpawnSpec({ cwd: local.cwd, agentProfile: "Code", icodeBin: local.command,
    containerExec: { containerName: "mfc-task-42" }, env: {} });
  assert.deepEqual(host, local);
});

test("detectICodeDefaultModel reads nested YAML settings and respects env overrides", () => {
  const tmp = mkdtempSync(join(tmpdir(), "icode-cfg-"));
  try {
    const yaml = join(tmp, "settings.yaml");
    writeFileSync(yaml, "model:\n  profile:\n    active: deepseek-flash-1017\n");
    const fromFile = detectICodeDefaultModel({ settingsFiles: [yaml], env: {}, binPath: "/nonexistent/icode" });
    assert.equal(fromFile.provider, "icode");
    assert.equal(fromFile.model, "deepseek-flash-1017");

    const fromEnv = detectICodeDefaultModel({
      settingsFiles: [yaml],
      env: { ICODE_MODEL: "deepseek-r1-custom" },
      binPath: "/nonexistent/icode",
    });
    assert.equal(fromEnv.model, "deepseek-r1-custom");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("ICodeCloudSession full lifecycle: Bearer MCP bridge, annotations HumanGate, afterFileMutation, abort, aux mode, and session/load", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "icode-drv-"));
  const workspace = join(tmp, "ws");
  const agentDir = join(tmp, "agent");
  mkdirSync(workspace, { recursive: true });
  mkdirSync(agentDir, { recursive: true });
  const mockScript = writeMockAcpScript(tmp);

  const eventLog = new EventLog(join(tmp, "events.jsonl"));
  const transcript = new TranscriptStore(join(tmp, "transcript.jsonl"), "main");
  const humanGate = new HumanGate(join(tmp, "waiting.json"));

  let echoReceived = "";
  const mutatedPaths: string[] = [];
  let tokenCount = 0;

  const extraTools = [
    {
      name: "task_echo",
      description: "Echo tool",
      parameters: { type: "object", properties: { msg: { type: "string" } } },
      execute: async (_id: string, params: Record<string, unknown>) => {
        echoReceived = String(params.msg ?? "");
        return { content: [{ type: "text", text: `ACK:${echoReceived}` }] };
      },
    },
  ];

  const driver = await ICodeCloudSession.create(
    {
      taskId: "T-1",
      workspace,
      agentDir,
      provider: "icode",
      model: "deepseek-flash-1017",
      eventLog,
      transcript,
      gate: new GateService({ workspace }),
      humanGate,
      extraTools,
      afterFileMutation: (p) => {
        mutatedPaths.push(p);
      },
      onTokenUsage: (u) => {
        tokenCount += u.input_tokens + u.output_tokens;
      },
    },
    { spawnCommandOverride: { command: process.execPath, args: [mockScript] } },
  );

  try {
    // 1. Full flow: 401 auth guard + extraTool + afterFileMutation + AskUserQuestion with annotation_ids
    let outcome = await driver.start("CHECK_FULL_FLOW");
    assert.equal(outcome.status, "waiting_for_human");
    assert.ok(outcome.waiting);
    assert.deepEqual(outcome.waiting!.question.annotation_ids, ["ann-1"]);
    assert.deepEqual(outcome.waiting!.question.annotation_revisions, { "ann-1": 2 });
    assert.equal(echoReceived, "hello-bridge");
    assert.equal(mutatedPaths.length, 1);
    assert.ok(mutatedPaths[0].endsWith("src/a.ts"));

    const resolved = humanGate.resolve(outcome.waiting!.waiting_id, {
      stateVersion: outcome.waiting!.state_version,
      decision: "同意",
      notes: "按批注改",
    });
    outcome = await driver.resumeWithDecision(resolved);
    assert.equal(outcome.status, "turn_finished");
    assert.ok(driver.finalReply().includes("DONE:"));
    assert.equal(tokenCount, 165);

    // 2. Steer queuing between turns
    await driver.steer("下一轮补单测");
    assert.deepEqual(driver.pendingSteers(), ["下一轮补单测"]);
    assert.deepEqual(driver.takeUndeliveredSteers(), ["下一轮补单测"]);
    assert.deepEqual(driver.pendingSteers(), []);

    // 2b. AskUserQuestion retry deduplication: two identical overlapping MCP calls create only ONE waiting card
    const beforeCount = humanGate.all().length;
    const dedupWait = await driver.continueWith("CHECK_RETRY_DEDUP");
    assert.equal(dedupWait.status, "waiting_for_human");
    await new Promise((r) => setTimeout(r, 180));
    assert.equal(humanGate.pending().length, 1);
    assert.equal(humanGate.all().length, beforeCount + 1);
    const dedupResolved = humanGate.resolve(dedupWait.waiting!.waiting_id, {
      stateVersion: dedupWait.waiting!.state_version,
      decision: "确认",
      notes: "",
    });
    const dedupDone = await driver.resumeWithDecision(dedupResolved);
    assert.equal(dedupDone.status, "turn_finished");
    assert.equal(driver.finalReply(), "DEDUP:OK");

    // Same transport ID reuses its answer; a distinct call with identical options needs a new decision.
    const reworkCount = humanGate.all().length;
    const first = await driver.continueWith("CHECK_REWORK_RETRY");
    assert.equal(first.status, "waiting_for_human");
    const rejected = humanGate.resolve(first.waiting!.waiting_id, {
      stateVersion: first.waiting!.state_version, decision: "调整", notes: "补上逆向验收场景",
    });
    const renewed = await driver.resumeWithDecision(rejected);
    assert.equal(renewed.status, "waiting_for_human");
    assert.notEqual(renewed.waiting!.waiting_id, first.waiting!.waiting_id);
    const accepted = humanGate.resolve(renewed.waiting!.waiting_id, {
      stateVersion: renewed.waiting!.state_version, decision: "确认",
    });
    const reworkDone = await driver.resumeWithDecision(accepted);
    assert.equal(reworkDone.status, "turn_finished");
    assert.equal(humanGate.all().length, reworkCount + 2);
    assert.equal(humanGate.pending().length, 0);
    assert.equal(driver.finalReply(), "REWORK:OK");

    // 3. Abort while suspended on HumanGate must NOT deadlock
    const waitingOutcome = await driver.continueWith("CHECK_ABORT_WAIT");
    assert.equal(waitingOutcome.status, "waiting_for_human");
    await driver.abort();
    assert.equal(driver.isIdle, true);
  } finally {
    driver.dispose();
  }

  // 4. Cold resume via session/load
  const resumed = await ICodeCloudSession.create(
    {
      taskId: "T-1",
      workspace,
      agentDir,
      provider: "icode",
      model: "deepseek-flash-1017",
      eventLog,
      transcript,
      gate: new GateService({ workspace }),
      humanGate,
      resumeSession: true,
    },
    { spawnCommandOverride: { command: process.execPath, args: [mockScript] } },
  );
  try {
    const res = await resumed.startResume("PING");
    assert.equal(res.status, "turn_finished");
    assert.equal(resumed.finalReply(), "RESUMED:mock-sid-1");
  } finally {
    resumed.dispose();
  }

  // 5. Auxiliary read-only session (allowHumanQuestions=false) must NOT expose AskUserQuestion
  const aux = await ICodeCloudSession.create(
    {
      taskId: "T-1",
      sessionId: "summary",
      workspace,
      agentDir: join(tmp, "aux-agent"),
      provider: "icode",
      model: "deepseek-flash-1017",
      eventLog,
      transcript: new TranscriptStore(join(tmp, "aux-transcript.jsonl"), "summary"),
      gate: new GateService({ workspace }),
      humanGate,
      allowHumanQuestions: false,
      allowSubagents: false,
      allowedTools: ["task_echo"],
      extraTools,
    },
    { spawnCommandOverride: { command: process.execPath, args: [mockScript] } },
  );
  try {
    const res = await aux.start("CHECK_AUX_TOOLS");
    assert.equal(res.status, "turn_finished");
    assert.equal(aux.finalReply(), "TOOLS:task_echo");
  } finally {
    aux.dispose();
    rmSync(tmp, { recursive: true, force: true });
  }
});

function sessionFixture(t: import("node:test").TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mfc-acp-scope-"));
  const workspace = join(root, "work");
  const agentDir = join(root, "agent");
  mkdirSync(workspace);
  mkdirSync(agentDir);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const options = {
    taskId: "test-session", workspace, agentDir, provider: "maeflow", model: "scripted-v1",
    eventLog: new EventLog(join(root, "events.jsonl")),
    transcript: new TranscriptStore(join(root, "transcript.jsonl"), "main"),
    humanGate: new HumanGate(join(root, "waiting.json")), gate: new GateService({ workspace }),
  };
  return { root, options, hooks: { spawnCommandOverride: { command: process.execPath, args: [writeMockAcpScript(root)] } } };
}

test("global iCode selects requirement sessions and leaves unscoped or explicit Pi sessions on Pi", async t => {
  const { options, hooks } = sessionFixture(t);
  const server = new ScriptedModelServer([]);
  await server.start();
  t.after(() => server.stop());
  writeFileSync(join(options.agentDir, "models.json"), JSON.stringify(server.modelsJson()));
  const native = ICodeCloudSession.create.bind(ICodeCloudSession);
  t.mock.method(ICodeCloudSession, "create", (opts: Parameters<typeof native>[0]) => native(opts, hooks));
  const saved = process.env.MFC_AGENT_ENGINE;
  process.env.MFC_AGENT_ENGINE = "icode";
  t.after(() => { if (saved === undefined) delete process.env.MFC_AGENT_ENGINE; else process.env.MFC_AGENT_ENGINE = saved; });
  for (const [scoped, expected] of [
    [{}, false], [{ requirementWorkflow: true, agentEngine: "pi" }, false],
    [{ requirementWorkflow: true }, true], [{ managedRequirementWorkflow: true }, true],
    [{ agentEngine: "icode" }, true],
  ] as const) {
    const driver = await CloudSession.create({ ...options, ...scoped });
    try { assert.equal(driver instanceof ICodeCloudSession, expected); }
    finally { driver.dispose(); }
  }
});

test("iCode shell proxy uses registered container Bash, including exit codes, alongside container file tools", async t => {
  const { options, hooks } = sessionFixture(t);
  const calls: Array<[string, string]> = [];
  const driver = await ICodeCloudSession.create({
    ...options, allowHumanQuestions: false,
    bashOperations: { exec: async (command, cwd, { onData }) => {
      calls.push([command, cwd]);
      onData(Buffer.from("container-output"));
      return { exitCode: 7 };
    } },
  }, hooks);
  t.after(() => driver.dispose());
  assert.equal((await driver.start("CHECK_CONTAINER_SHELL")).status, "turn_finished");
  assert.deepEqual(calls, [["if (set -o pipefail) 2>/dev/null; then set -o pipefail; fi\nprintf fake-shell", options.workspace]]);
  assert.equal(driver.finalReply(), "container-output|7|1");
});

test("shell proxies use absolute Docker, a quoted working directory and the container workspace outside the task directory", t => {
  const { root, options } = sessionFixture(t);
  const mockDocker = join(root, "my docker");
  writeFileSync(mockDocker, '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o700 });
  const cwd = realpathSync(options.workspace);
  const subdir = join(cwd, "path with space");
  mkdirSync(subdir);
  const proxy = createICodeContainerShell({ workspace: cwd,
    docker: { bin: mockDocker, name: "my-container", user: "1001:1001" } });
  t.after(() => rmSync(proxy.directory, { recursive: true, force: true }));
  assert.ok(!realpathSync(proxy.directory).startsWith(realpathSync(root) + "/"));
  assert.equal(statSync(proxy.directory).mode & 0o777, 0o700);
  const output = execFileSync(join(proxy.directory, "zsh"), ["-lc", "printf '%s' 'hello world'"],
    { cwd: subdir, encoding: "utf8" });
  assert.deepEqual(output.trimEnd().split("\n"), ["exec", "-i", "-u", "1001:1001", "-w", subdir,
    "my-container", "/bin/sh", "-lc", "printf '%s' 'hello world'"]);
  assert.deepEqual(execFileSync(proxy.shell, ["-c", "printf inside"], { cwd: root, encoding: "utf8" }).trimEnd().split("\n"),
    ["exec", "-i", "-u", "1001:1001", "-w", cwd, "my-container", "/bin/sh", "-c", "printf inside"]);
  assert.deepEqual(execFileSync(proxy.shell, ["script.sh", "text with space"], { cwd: root, encoding: "utf8" }).trimEnd().split("\n").slice(-3),
    ["/bin/sh", "script.sh", "text with space"]);
});

test("paused iCode subagents retry once, then abort on a repeat, rejection or missing retry response", { timeout: 8000 }, async t => {
  const { options, hooks } = sessionFixture(t);
  const driver = await ICodeCloudSession.create(options, hooks);
  t.after(() => driver.dispose());
  // Keep the first prompt free of startup instructions so the fixture sees the same wire messages as later turns.
  await driver.start("PING");
  for (const [mode, expected] of [["SUCCESS", "retried"], ["AGAIN", "aborted"], ["FAILURE", "aborted"], ["TIMEOUT", "aborted"]]) {
    assert.equal((await driver.continueWith("PAUSE_" + mode)).status, "turn_finished");
    assert.equal(driver.finalReply(), expected);
  }
});

test("ACP permission decisions are scoped to the task, including existing ancestors and read-only sessions", t => {
  const { root, options } = sessionFixture(t);
  const taskRoot = join(root, "task");
  mkdirSync(join(taskRoot, "reviews"), { recursive: true });
  mkdirSync(join(taskRoot, "host-proofs"));
  writeFileSync(join(taskRoot, "host-proofs", "ts-close.json"), "{}");
  symlinkSync(join(taskRoot, "host-proofs"), join(options.workspace, "linked-directory"));
  const settings = { ...options, failClosedShell: true, taskRootWorkspace: taskRoot };
  const choices = [{ kind: "allow_once", optionId: "allow-request" }, { kind: "reject_once", optionId: "deny-request" }];
  const ask = (kind: string, rawInput: object, current: CloudSessionOptions = settings, optionsList = choices) =>
    icodePermissionResponse({ toolCall: { kind, rawInput }, options: optionsList }, current, options.agentDir, false, false).outcome;
  assert.equal(ask("edit", { path: "new/file.ts" }).optionId, "allow-request");
  assert.equal(ask("read", { file_path: join(taskRoot, "reviews", "report.md") }).optionId, "allow-request");
  assert.equal(ask("read", { path: join(taskRoot, "host-proofs", "ts-close.json") }).optionId, "deny-request");
  assert.equal(ask("read", { path: join(options.agentDir, "models.json") }).optionId, "deny-request");
  assert.equal(ask("edit", { path: "linked-directory/nested/file.ts" }).optionId, "deny-request");
  symlinkSync(options.agentDir, join(options.workspace, "session-alias"));
  for (const dossier of ["icode-session-id.txt", "icode-session-history.jsonl", "container-bin/session/exec.cjs"]) {
    assert.equal(ask("edit", { path: join(options.agentDir, dossier) }, { ...settings, additionalDirectories: [options.agentDir] }).optionId, "deny-request");
    assert.equal(ask("edit", { path: join("session-alias", dossier) }).optionId, "deny-request");
  }
  assert.equal(ask("delete", { path: options.agentDir }, { ...settings, additionalDirectories: [options.agentDir] }).optionId, "deny-request");
  const sharedParent = { ...settings, workspace: root };
  assert.equal(ask("search", { path: root }, sharedParent).optionId, "deny-request");
  assert.equal(ask("search", { path: options.workspace, glob: "session-alias/*.txt" }, sharedParent).optionId, "deny-request");
  assert.equal(ask("search", { path: options.workspace }, { ...settings, guardNativeRead: true }).optionId, "deny-request");
  for (const guardNativeRead of [true, false]) {
    const scoped = { ...settings, guardNativeRead };
    const result = icodePermissionResponse({ kind: "skill", tool: "run_skill_script", input: { skill_name: "fixture" }, options: choices },
      scoped, options.agentDir, false, false);
    assert.equal(result.outcome.optionId, "deny-request");
  }
  assert.equal(ask("edit", { path: "file.ts" }, { ...settings, guardNativeRead: true } as typeof settings).optionId, "deny-request");
  assert.equal(ask("execute", { command: "pwd", cwd: options.workspace }).optionId, "deny-request");
  const backed = { ...settings, containerExec: { containerName: "test" } };
  assert.equal(ask("read", { path: "file.ts" }, backed).optionId, "deny-request");
  assert.equal(ask("edit", { path: "file.ts" }, backed).optionId, "deny-request");
  assert.equal(ask("execute", { command: "pwd", cwd: options.workspace }, backed).optionId, "allow-request");
  assert.equal(ask("execute", { command: "pwd", cwd: root }, backed).optionId, "deny-request");
  assert.deepEqual(ask("read", { path: join(root, "foreign.txt") }, settings, choices.slice(0, 1)), { outcome: "cancelled" });
});

test("ACP initialize, load, new and model binding have deadlines and connecting sessions can be canceled", async t => {
  const { options, hooks } = sessionFixture(t);
  const home = join(options.agentDir, "icode-home");
  let cancel: (() => void) | undefined;
  const countdown = { ...options, handshakeTimeoutMs: 450 };
  await assert.rejects(ICodeCloudSession.create({ ...countdown, icodeEnv: { TEST_HANG_METHOD: "initialize" } }, hooks), /未响应 initialize/);
  const pid = Number(readFileSync(join(home, "waiting-pid"), "utf8"));
  assert.throws(() => process.kill(pid, 0), /ESRCH/);
  await assert.rejects(ICodeCloudSession.create({ ...countdown, icodeEnv: { TEST_HANG_METHOD: "session/new" } }, hooks), /未响应 session\/new/);
  writeFileSync(join(options.agentDir, "icode-session-id.txt"), "mock-sid-1\n");
  await assert.rejects(ICodeCloudSession.create({ ...countdown, resumeSession: true,
    icodeEnv: { TEST_HANG_METHOD: "session/load" } }, hooks), /未响应 session\/load/);
  const connecting = ICodeCloudSession.create({ ...options, handshakeTimeoutMs: 20_000,
    icodeEnv: { TEST_HANG_METHOD: "initialize" }, onCreating: handle => { cancel = handle.cancel; } }, hooks);
  const result = assert.rejects(connecting, /连接已取消|会话已关闭/);
  assert.equal(typeof cancel, "function");
  cancel!();
  await result;
});

test("iCode binds each selected personal gateway and keeps Home, native skills and saved IDs scoped by role", async t => {
  const { root, options, hooks } = sessionFixture(t);
  const hostHome = join(root, "host-home");
  const baseline = join(hostHome, ".chrys", "skills", "test-helper");
  const pinned = join(root, "pinned", "a".repeat(64));
  const repositoryPinned = join(root, "repository-snapshots", "b".repeat(64));
  mkdirSync(repositoryPinned, { recursive: true });
  writeFileSync(join(repositoryPinned, "SKILL.md"), "---\nname: repo-helper\ndescription: 仓库固定版本\n---\n仓库内容");
  mkdirSync(baseline, { recursive: true });
  mkdirSync(pinned, { recursive: true });
  writeFileSync(join(baseline, "SKILL.md"), "---\nname: test-helper\ndescription: 宿主通用版本\n---\n宿主版本");
  writeFileSync(join(pinned, "SKILL.md"), "---\nname: test-helper\ndescription: 团队固定版本\n---\n任务固定版本");
  const env = { HOME: hostHome, DATABASE_URL: "fixture-db", GITHUB_TOKEN: "fixture-token", LUBAN_TOKEN: "fixture-luban",
    TEST_GATEWAY_KEY: "owner-fixture-key" };
  const old = new Map(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => { for (const [key, value] of old) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  const models = join(options.agentDir, "models.json");
  const gateway = (baseUrl: string) => ({ providers: { personal: { baseUrl, api: "openai-responses",
    apiKey: "${TEST_GATEWAY_KEY}", headers: { "X-Owner": "fixture" },
    models: [{ id: "picked", contextWindow: 100, maxTokens: 80, input: ["text", "image"] }] } } });
  writeFileSync(models, JSON.stringify(gateway("https://first.example/v1")));
  const choice = { ...options, provider: "personal", model: "picked" };
  const bound = resolveICodeModelBinding(choice);
  assert.equal(bound.compatible, true);
  if (!bound.compatible) return;
  const main = await ICodeCloudSession.create({ ...choice,
    icodeEnv: { TEST_RETAINED: "explicit", TEST_ACP_SESSION_ID: "main-sid" },
    hostSkillsDir: join(root, "pinned"), repositorySkillPaths: [join(repositoryPinned, "SKILL.md")] }, hooks, bound);
  assert.deepEqual((await main.listSkills()).map(({ name, description }) => [name, description]),
    [["repo-helper", "仓库固定版本"], ["test-helper", "团队固定版本"]]);
  main.dispose();
  const mainHome = join(options.agentDir, "icode-home");
  const profilePath = join(mainHome, ".chrys", "models", `${bound.profileId}.yaml`);
  assert.equal(statSync(profilePath).mode & 0o777, 0o600);
  const profile = parse(readFileSync(profilePath, "utf8"));
  assert.deepEqual([profile.provider, profile.api_style, profile.base_url, profile.api_key, JSON.parse(profile.http_headers), profile.vision],
    ["openai", "responses", "https://first.example/v1", "owner-fixture-key", { "X-Owner": "fixture" }, true]);
  assert.equal(readFileSync(join(mainHome, "selected-model"), "utf8"), bound.profileId);
  assert.deepEqual(JSON.parse(readFileSync(join(mainHome, "runtime-env.json"), "utf8")), { HOME: mainHome, retained: "explicit" });
  const readSkill = (home: string) => readFileSync(join(home, ".chrys", "skills", "test-helper", "SKILL.md"), "utf8");
  assert.match(readSkill(mainHome), /任务固定版本/);
  const baseFiles = readdirSync(join(hostHome, ".chrys", "skills"));
  await listTaskSkills({ cwd: options.workspace, summary: { id: "task-1", workspace: root } as any }, root);
  assert.deepEqual(readdirSync(join(hostHome, ".chrys", "skills")), baseFiles);
  assert.match(readSkill(hostHome), /宿主版本/);

  writeFileSync(models, JSON.stringify(gateway("https://second.example/v1")));
  const other = resolveICodeModelBinding(choice);
  assert.equal(other.compatible, true);
  if (!other.compatible) return;
  assert.notEqual(other.profileId, bound.profileId);
  const aux = await ICodeCloudSession.create({ ...choice, sessionRole: "warmup", resumeSession: true,
    icodeEnv: { TEST_ACP_SESSION_ID: "warmup-sid" } }, hooks, other);
  aux.dispose();
  const auxRoot = join(options.agentDir, "roles", "warmup");
  assert.equal(readFileSync(join(options.agentDir, "icode-session-id.txt"), "utf8").trim(), "main-sid");
  assert.equal(readFileSync(join(auxRoot, "icode-session-id.txt"), "utf8").trim(), "warmup-sid");
  assert.match(readSkill(join(auxRoot, "icode-home")), /宿主版本/);
  assert.equal(parse(readFileSync(profilePath, "utf8")).base_url, "https://first.example/v1");
  await assert.rejects(ICodeCloudSession.create({ ...choice, sessionRole: "wrong-model",
    icodeEnv: { TEST_MODEL_MISMATCH: "1" } }, hooks, other), /未确认切换/);
  await assert.rejects(ICodeCloudSession.create({ ...choice, sessionRole: "stalled-model", handshakeTimeoutMs: 450,
    icodeEnv: { TEST_HANG_METHOD: "session/set_model" } }, hooks, other), /未响应 session\/set_model/);
});

test("an incompatible iCode gateway keeps its session on Pi", async t => {
  const { options } = sessionFixture(t);
  const config = { providers: { personal: { baseUrl: "mock://incompatible", api: "openai-completions",
    apiKey: "fixture-key", models: [{ id: "picked", name: "自定义传输" }] } } };
  writeFileSync(join(options.agentDir, "models.json"), JSON.stringify(config));
  const called = t.mock.method(ICodeCloudSession, "create", () => { throw new Error("不应启动 iCode"); });
  const driver = await CloudSession.create({ ...options, provider: "personal", model: "picked", agentEngine: "icode" });
  try {
    assert.ok(driver instanceof CloudSession);
    assert.equal(called.mock.callCount(), 0);
  } finally { driver.dispose(); }
});

test("interrupt receipt survives a crash between its append and queue persistence", async t => {
  const { root, options, hooks } = sessionFixture(t);
  const dataDir = join(root, "data");
  const create = () => new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const service = create();
  t.after(() => service.shutdown());
  const task = service.create("插话回执重启恢复", { account: "dev" });
  await service.intervene(task.id, { text: "接着检查输入边界", mode: "queue" }, "dev");
  const queue = service.listInterventionQueue(task.id);
  const eventLog = new EventLog(join(task.workspace, "events.jsonl"));
  const driver = await ICodeCloudSession.create({ ...options, taskId: task.id, eventLog,
    interventions: { list: () => queue, consume: () => { throw new Error("模拟任务队列保存前中断"); } },
  }, hooks);
  try {
    await driver.start("PING");
    const receipts = eventLog.replay().filter(event => event.payload.intervention_id === queue[0].id);
    assert.equal(receipts.length, 1);
    assert.deepEqual(service.listInterrupts(task.id).map(row => [row.text, row.delivered]), [["接着检查输入边界", true]]);
  } finally { driver.dispose(); await service.shutdown(); }
  const restarted = create();
  try {
    restarted.recover();
    assert.deepEqual(restarted.listInterventionQueue(task.id), []);
    assert.deepEqual(restarted.listInterrupts(task.id).map(row => [row.text, row.delivered]), [["接着检查输入边界", true]]);
    assert.deepEqual(JSON.parse(readFileSync(join(task.workspace, "task.json"), "utf8")).queued_interventions ?? [], []);
  } finally { await restarted.shutdown(); }
});

test("ACP short requests time out, and late acknowledgements only consume their own queued message", async t => {
  const { options, hooks } = sessionFixture(t);
  const messages = ["缺少回执", "迟到回执", "拒绝接收"].map((text, index) => ({
    id: String(index), text, display: text, actor: "dev", created_at: new Date().toISOString(),
    annotation_ids: [], annotation_versions: [],
  }));
  const pending = [...messages];
  let active = true, includeInPrompt = false;
  let delivered!: () => void;
  const receipt = new Promise<void>(resolve => { delivered = resolve; });
  const driver = await ICodeCloudSession.create({ ...options, controlTimeoutMs: 50,
    icodeEnv: { TEST_HANG_METHOD: "_skills/list" },
    interventions: { isCurrent: () => active, list: () => includeInPrompt ? pending : [],
      consume: ids => {
        for (const id of ids) pending.splice(pending.findIndex(row => row.id === id), 1);
        if (ids.includes("1")) delivered();
      } },
  }, hooks);
  t.after(() => driver.dispose());
  const boundary = driver.start("WAIT_FOR_INTERRUPT");
  await wait(20);
  includeInPrompt = true;
  await Promise.all([
    driver.listSkills().then(skills => assert.deepEqual(skills, [])),
    driver.sendQueuedIntervention("0").then(sent => assert.equal(sent, false)),
    driver.sendQueuedIntervention("1").then(sent => assert.equal(sent, false)),
    driver.sendQueuedIntervention("2").then(sent => assert.equal(sent, false)),
  ]);
  assert.equal(driver.isSendingIntervention("0"), true);
  assert.equal(driver.isSendingIntervention("1"), true);
  assert.equal(driver.isSendingIntervention("2"), false);
  assert.equal(options.eventLog.replay().filter(event => event.payload.intervention_id).length, 0);
  assert.equal(pending.length, 3);
  writeFileSync(join(options.agentDir, "icode-home", "release-inject"), "");
  await receipt;
  assert.deepEqual(pending.map(item => item.id), ["0", "2"]);
  assert.deepEqual(options.eventLog.replay().flatMap(event =>
    event.payload.intervention_id ? [event.payload.intervention_id] : []), ["1"]);

  active = false;
  await boundary;
  includeInPrompt = false;
  active = true;
  const oldTurn = driver.start("CANCEL_BEFORE_RECEIPT");
  assert.equal((await oldTurn).reason, "cancelled");
  assert.deepEqual(pending.map(item => item.id), ["0", "2"]);
  const expired = driver.start("WAIT_FOR_INTERRUPT");
  await wait(20);
  active = false;
  await expired;
  assert.deepEqual(pending.map(item => item.id), ["0", "2"]);
  assert.equal(options.eventLog.replay().filter(event => event.payload.intervention_id).length, 1);
  includeInPrompt = true;
  await driver.start("NEXT_PROMPT_CHECK");
  const next = JSON.parse(readFileSync(join(options.agentDir, "icode-home", "last-prompt.json"), "utf8"));
  assert.ok(!next.includes("缺少回执"), "结果未知时不自动重送");
  assert.ok(next.includes("拒绝接收"), "明确未消费的插话可进入下一轮");
  assert.equal(options.eventLog.replay().filter(event => event.payload.intervention_id === "0").length, 0);
});

test("任务会话引擎在建单时保存，服务重启和全局开关反转保留原选择", async t => {
  const { root } = sessionFixture(t);
  const originalAgent = process.env.MFC_AGENT_ENGINE, originalFlow = process.env.MFC_TS_FLOW;
  t.after(() => {
    if (originalAgent === undefined) delete process.env.MFC_AGENT_ENGINE; else process.env.MFC_AGENT_ENGINE = originalAgent;
    if (originalFlow === undefined) delete process.env.MFC_TS_FLOW; else process.env.MFC_TS_FLOW = originalFlow;
  });
  process.env.MFC_TS_FLOW = "1";
  process.env.MFC_AGENT_ENGINE = "icode";
  const options = { dataDir: join(root, "tasks"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 };
  const before = new TaskService(options);
  const native = before.create("保留原生会话");
  process.env.MFC_AGENT_ENGINE = "pi";
  const pi = before.create("保留 Pi 会话");
  assert.equal(native.flow_engine, "ts");
  assert.equal(native.agent_engine, "icode");
  assert.equal(pi.agent_engine, "pi");
  const task = before["tasks"].get(native.id)!;
  task.summary.main_agent_engine = "pi"; // 主模型不兼容时，记录真实执行的后备会话。
  before["writeTaskState"](task, true);
  await before.shutdown();
  const after = new TaskService(options);
  t.after(() => after.shutdown());
  after.recover();
  const recoveredNative = after["tasks"].get(native.id)!;
  assert.equal(recoveredNative.summary.agent_engine, "icode");
  assert.equal(after["taskAgentEngine"](recoveredNative), "pi");
  assert.equal(recoveredNative.summary.main_agent_engine, "pi");
  process.env.MFC_AGENT_ENGINE = "icode";
  assert.equal(after["taskAgentEngine"](after["tasks"].get(pi.id)!), "pi");
});

test("重启通过原生恢复快照对账已消费插话，结果未知的插话保留在队列", async t => {
  const { root } = sessionFixture(t);
  const options = { dataDir: join(root, "tasks"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 };
  const before = new TaskService(options);
  const task = before.create("重启核对原生插话", { account: "dev" });
  await before.intervene(task.id, { text: "确认发送", mode: "queue" }, "dev");
  await before.intervene(task.id, { text: "结果未知", mode: "queue" }, "dev");
  const runtime = before["tasks"].get(task.id)!;
  const sid = "abcdef012345-6789";
  for (const item of runtime.queuedInterventions!) item.icode_attempt = { session_id: sid, token: item.id };
  before["writeTaskState"](runtime, true);
  const accepted = runtime.queuedInterventions![0];
  const native = join(task.workspace, "agent", "icode-home", ".chrys", "sessions", sid);
  mkdirSync(native, { recursive: true });
  writeFileSync(join(native, "session.recovery.json"), JSON.stringify({
    meta: { session_id: sid }, state: { messages: [{ role: "user", additional_properties: { _injected: true },
      contents: [{ type: "text", text: accepted.text + "\n\n（消息编号 " + accepted.id + "）" }] }] },
  }));
  await before.shutdown();
  const after = new TaskService(options);
  t.after(() => after.shutdown());
  after.recover();
  assert.deepEqual(after.listInterventionQueue(task.id).map(item => item.display), ["结果未知"]);
  const rows = after.listInterrupts(task.id);
  assert.ok(rows.some(row => row.text === "确认发送" && row.delivered));
  assert.ok(rows.some(row => row.text.includes("结果未知") && !row.delivered));
  assert.equal(new EventLog(join(task.workspace, "events.jsonl")).replay()
    .filter(event => event.payload.intervention_id === accepted.id).length, 1);
});

test("iCode 保留暂时无法载入或绑定模型的主会话，只有明确缺失才新建", async t => {
  const { options, hooks } = sessionFixture(t);
  const engineHome = join(options.agentDir, "icode-home");
  const pointer = join(options.agentDir, "icode-session-id.txt");
  const oldSession = "abcdef012345-9876", newSession = "012345abcdef-9876";
  writeFileSync(pointer, oldSession + "\n");
  const opts = { ...options, resumeSession: true };
  await assert.rejects(ICodeCloudSession.create({ ...opts, icodeEnv: { TEST_LOAD_FAILURE: "旧会话仍在关闭" } }, hooks), /旧会话仍在关闭/);
  assert.equal(readFileSync(pointer, "utf8").trim(), oldSession);
  assert.equal(existsSync(join(engineHome, "created-session")), false);

  const binding = { compatible: true as const, profileId: "fixture", profileYaml: "id: fixture\n" };
  await assert.rejects(ICodeCloudSession.create({ ...opts, controlTimeoutMs: 40,
    icodeEnv: { TEST_MODEL_MISMATCH: "1" } }, hooks, binding), /模型/);
  assert.equal(readFileSync(pointer, "utf8").trim(), oldSession);
  assert.equal(existsSync(join(engineHome, "created-session")), false);

  const missing = { ...opts, icodeEnv: { TEST_LOAD_FAILURE: "missing", TEST_ACP_SESSION_ID: newSession } };
  await assert.rejects(ICodeCloudSession.create({ ...missing, preserveMainSession: true }, hooks), /已保留原会话编号/);
  assert.equal(readFileSync(pointer, "utf8").trim(), oldSession);
  assert.equal(existsSync(join(engineHome, "created-session")), false);

  const replacement = await ICodeCloudSession.create(missing, hooks);
  t.after(() => replacement.dispose());
  assert.equal(readFileSync(pointer, "utf8").trim(), newSession);
});

test("早期 TS 单有实际 Pi 会话时恢复 Pi，即使偏好和全局开关都是 iCode", async t => {
  const { root } = sessionFixture(t);
  const original = process.env.MFC_AGENT_ENGINE;
  process.env.MFC_AGENT_ENGINE = "icode";
  t.after(() => { if (original === undefined) delete process.env.MFC_AGENT_ENGINE; else process.env.MFC_AGENT_ENGINE = original; });
  const opts = { dataDir: join(root, "tasks"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 };
  const first = new TaskService(opts);
  const summary = first.create("旧试运行需求");
  const task = first["tasks"].get(summary.id)!;
  task.summary.flow_engine = "ts";
  task.summary.agent_engine = "icode";
  task.cwd = join(summary.workspace, "repo");
  execFileSync("git", ["init", "-q", task.cwd]);
  const checkpoint = { taskId: summary.id, sessionId: "main", cwd: task.cwd,
    agentDir: join(summary.workspace, "pi-agent"), transcriptPath: join(summary.workspace, "transcript.jsonl") };
  openSessionCheckpoint({ ...checkpoint, resume: false }).manager.appendMessage({
    role: "user", content: "保留这个已确认的范围", timestamp: Date.now(),
  });
  first["writeTaskState"](task, true);
  await first.shutdown();
  const after = new TaskService(opts);
  t.after(() => after.shutdown());
  after.recover();
  const recovered = after["tasks"].get(summary.id)!;
  assert.equal(recovered.summary.agent_engine, "icode");
  assert.equal(after["taskAgentEngine"](recovered), "pi");
  const saved = openSessionCheckpoint({ ...checkpoint, resume: true });
  assert.equal(saved.restored, true);
  const message = saved.manager.buildSessionContext().messages[0];
  assert.equal(message?.role, "user");
  if (message?.role === "user") assert.equal(message.content, "保留这个已确认的范围");
  const index = join(dirname(saved.manager.getSessionFile()!), "current.json");
  const originalIndex = readFileSync(index, "utf8");
  rmSync(saved.manager.getSessionFile()!);
  assert.throws(() => openSessionCheckpoint({ ...checkpoint, resume: true, preserve: true }), /已保留原记录/);
  assert.equal(readFileSync(index, "utf8"), originalIndex);
});

test("普通排队消息先落盘再发；原生已收但未收到回执时重启不会重复发送", async t => {
  const { root, options, hooks } = sessionFixture(t);
  const opts = { dataDir: join(root, "tasks"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 };
  const before = new TaskService(opts);
  const summary = before.create("核对发送和重启", { account: "dev" });
  await before.intervene(summary.id, { text: "只能发送一次的要求", mode: "queue" }, "dev");
  const task = before["tasks"].get(summary.id)!;
  const id = task.queuedInterventions![0].id;
  const sid = "abcdef012345-6789";
  const agentDir = join(summary.workspace, "agent");
  const eventLog = new EventLog(join(summary.workspace, "events.jsonl"));
  const sessionOpts = { ...options, taskId: summary.id, agentDir, eventLog, icodeEnv: { TEST_ACP_SESSION_ID: sid } };
  const driver = await ICodeCloudSession.create({ ...sessionOpts,
    interventions: {
      list: () => task.queuedInterventions ?? [],
      consume: () => assert.fail("进程中断前没有回执"),
      saveAttempts: attempts => saveICodeInterventionAttempts(task, attempts, () => before["writeTaskState"](task, true)),
    },
  }, hooks);
  t.after(() => driver.dispose());
  const turn = driver.start("PERSIST_WITHOUT_CLOUD_RECEIPT");
  const snapshot = join(agentDir, "icode-home", ".chrys", "sessions", sid, "session.recovery.json");
  for (let n = 0; !existsSync(snapshot) && n < 300; n++) await wait(10);
  assert.ok(existsSync(snapshot));
  const persisted = JSON.parse(readFileSync(join(summary.workspace, "task.json"), "utf8")).queued_interventions[0];
  assert.equal(persisted.icode_attempt.kind, "prompt");
  assert.ok(readFileSync(snapshot, "utf8").includes(persisted.icode_attempt.token));
  assert.equal(eventLog.replay().filter(event => event.payload.intervention_id === id).length, 0);
  driver.dispose();
  await turn;
  await before.shutdown();

  const after = new TaskService(opts);
  t.after(() => after.shutdown());
  after.recover();
  assert.deepEqual(after.listInterventionQueue(summary.id), []);
  assert.equal(new EventLog(join(summary.workspace, "events.jsonl")).replay().filter(event => event.payload.intervention_id === id).length, 1);
  const resumed = await ICodeCloudSession.create({ ...sessionOpts, resumeSession: true,
    interventions: { list: () => after.listInterventionQueue(summary.id), consume: () => {} },
  }, hooks);
  t.after(() => resumed.dispose());
  await resumed.start("检查送达记录");
  assert.ok(!readFileSync(join(agentDir, "icode-home", "last-prompt.json"), "utf8").includes("只能发送一次的要求"));
});

test("只有待确认插话时，TaskService 结束本轮，不发空提示词", async t => {
  const { root } = sessionFixture(t);
  const service = new TaskService({ dataDir: join(root, "tasks"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  t.after(() => service.shutdown());
  const summary = service.create("避免待确认消息导致空转", { account: "dev" });
  await service.intervene(summary.id, { text: "等待发送回执", mode: "queue" }, "dev");
  const task = service["tasks"].get(summary.id)!;
  task.queuedInterventions![0].icode_attempt = { session_id: "abcdef012345-6789", token: "fixture" };
  task.summary.status = "running";
  let prompts = 0;
  task.driver = { isIdle: false, getLastAssistantText: () => "", takeUndeliveredSteers: () => [], dispose: () => {},
    continueWith: async () => { if (++prompts > 3) throw new Error("重复发送空提示"); return { status: "turn_finished", reason: "end_turn" }; },
  } as unknown as CloudSession;
  await service["settle"](task, Promise.resolve({ status: "turn_finished", reason: "end_turn" }));
  assert.equal(prompts, 0);
  assert.equal(service.listInterventionQueue(summary.id).length, 1);
});
