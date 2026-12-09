/**
 * 子 Agent 死于模型层错误时,宿主必须如实返回失败,而不是把最后一句旁白当结果。
 *
 * 实锤:cross-glm53-20260906c task-2 写设计阶段,Story 子 Agent 两次在 300s
 * 沉默后被 undici 掐线(errorMessage="terminated"),宿主报 lifecycle=returned、
 * final_text="现在勘察真实代码…",主 Agent 当成"中途话术"再派一次,再死一次。
 *
 * 裁判用真 pi 会话 + 剧本假模型:子 Agent 的那次请求由网关吐一个不可重试的
 * 错误(pi 对 insufficient_quota 不重试,测试不用等退避)。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { ScriptedModelServer, type Scene, type ScriptedModelOptions } from "../src/scriptedModel.ts";
import { CloudSession, type CloudSessionOptions } from "../src/sessionDriver.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { GateService, type GateContract } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";

const DISPATCH: Scene = {
  text: "交给子 Agent 写 Story 卡。",
  tool: {
    name: "Task",
    input: { subagent_type: "story-agent", description: "写 Story 卡", prompt: "CHILD-PROMPT" },
  },
};

async function run(
  script: Scene[],
  beforeScene?: (model: ScriptedModelServer, requestNumber: number) => void | Promise<void>,
  configure?: (session: CloudSession, workspace: string, cwd: string) => void | (() => Promise<void>),
  sessionOptions?: Pick<CloudSessionOptions, "requirementWorkflow" | "extraTools" | "componentAnalysisContext"> & {
    repositoryCwd?: boolean;
    contract?: GateContract;
  },
) {
  const workspace = mkdtempSync(join(tmpdir(), "mfc-child-error-"));
  const { repositoryCwd, contract, ...overrides } = sessionOptions ?? {};
  const cwd = repositoryCwd ? join(workspace, "repo") : workspace;
  const options: ScriptedModelOptions = { linear: true };
  const model = new ScriptedModelServer(script, "scripted-v1", options);
  options.beforeScene = ({ requestNumber }) => beforeScene?.(model, requestNumber);
  await model.start();
  const agentDir = join(workspace, "pi-agent");
  mkdirSync(agentDir, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(model.modelsJson()));
  writeFileSync(join(cwd, "review-input.md"), "设计要求：重复请求不重复记账。\n");
  const eventLog = new EventLog(join(workspace, "events.jsonl"));
  const logs: string[] = [];
  const session = await CloudSession.create({
    taskId: "T-child-error",
    workspace: cwd,
    agentDir,
    provider: "maeflow",
    model: "scripted-v1",
    eventLog,
    transcript: new TranscriptStore(join(workspace, "transcript.jsonl"), "main"),
    gate: new GateService({ workspace, cwd, contract }),
    humanGate: new HumanGate(join(workspace, "waiting.json")),
    log: (line) => logs.push(line),
    ...overrides,
  });
  try {
    const settle = configure?.(session, workspace, cwd);
    const outcome = await session.start("开始");
    if (typeof settle === "function") await settle();
    return { outcome, events: eventLog.replay(), requests: model.requests, logs, model,
      forbiddenWritten: existsSync(join(workspace, "forbidden.txt")),
      parentNote: existsSync(join(workspace, "parent-note.txt")) ? readFileSync(join(workspace, "parent-note.txt"), "utf8") : undefined };
  } finally {
    session.dispose();
    await model.stop();
    rmSync(workspace, { recursive: true, force: true });
  }
}

test("子 Agent 的模型请求失败:按 failed 返回并带错误原文,主 Agent 看到的是失败不是旁白", async () => {
  // 顺演剧本:第 1 请求主 Agent 派发;第 2 请求(子 Agent)由网关吐错;第 3 请求主 Agent 收口。
  const result = await run(
    [DISPATCH, { text: "(子 Agent 这幕不会被演到)" }, { text: "子 Agent 失败,如实上报。" }],
    (model, requestNumber) => {
      if (requestNumber === 1) model.failWith("insufficient_quota: 账户额度已用尽", 1);
    },
  );
  assert.equal(result.outcome.status, "turn_finished", result.outcome.detail ?? "");
  const finished = result.events.find((event) => event.kind === "agent_finished");
  assert.ok(finished, "应有 agent_finished 事件");
  assert.equal(finished.payload.lifecycle, "failed",
    "模型层错误必须按 failed 返回,不能冒充 returned");
  assert.match(String(finished.payload.final_text), /insufficient_quota/,
    "失败原因原文必须带给主 Agent");
  // Task 的收口只走内核 posttooluse(pi 的回声被丢弃),事件流里没有它;
  // 主 Agent 的下一轮请求里,工具结果是失败原文——这才是它决定重派或停下的依据。
  assert.match(JSON.stringify(result.requests.at(-1)), /insufficient_quota/);
  assert.ok(result.logs.some((line) => /模型层错误/.test(line)),
    "错误原文必须进日志,以后再出沉默返回有据可查");
});

test("只读检视子 Agent 不提供写入或执行工具，主 Agent 仍可处理检视结果", async () => {
  const result = await run([
    { tool: { name: "Task", input: { subagent_type: "general-purpose", description: "设计一致性检视",
      prompt: "只读 review-input.md 并报告设计偏离。", read_only: true, timeout_seconds: 10 } } },
    { tool: { name: "write", input: { path: "forbidden.txt", content: "子 Agent 不应写入" } } },
    { tool: { name: "read", input: { path: "review-input.md" } } },
    { text: "D1：重复请求缺少幂等判断，需主 Agent 核实修复。" },
    { tool: { name: "write", input: { path: "parent-note.txt", content: "主 Agent 已收到 D1，继续处理。" } } },
    { text: "已接收设计检视意见。" },
  ]);
  assert.equal(result.outcome.status, "turn_finished");
  const names = (result.requests[1].tools as Array<{ name: string }>).map(tool => tool.name.toLowerCase());
  assert.ok(names.includes("read"));
  for (const name of ["write", "edit", "bash", "task", "askuserquestion"]) assert.ok(!names.includes(name), name);
  assert.equal(result.forbiddenWritten, false);
  assert.match(result.parentNote ?? "", /已收到 D1/);
  assert.match(JSON.stringify(result.requests.at(-1)), /D1/);
  assert.equal(result.events.find(e => e.kind === "agent_finished")?.payload.lifecycle, "returned");
});

test("需求主会话能在同一轮并发执行独立的只读 Task，并接收两份报告", async () => {
  const markers = ["CALL-CHAIN", "TEST-EVIDENCE"];
  const started = new Set<string>();
  let release!: () => void;
  const bothStarted = new Promise<void>((resolve) => { release = resolve; });
  let bothStartedBeforeReply = true;
  const result = await run([
    { tools: markers.map((marker) => ({ name: "Task", input: {
      subagent_type: "general-purpose", description: marker, prompt: `核对 ${marker}`,
      read_only: true, timeout_seconds: 10,
    } })) },
    { text: "子任务报告" },
    { text: "子任务报告" },
    { text: "主 Agent 已整合两份报告。" },
  ], async (model, requestNumber) => {
    if (requestNumber !== 2 && requestNumber !== 3) return;
    const request = model.requests[requestNumber - 1];
    const lastMessage = JSON.stringify((request.messages as unknown[]).at(-1));
    const marker = markers.find((candidate) => lastMessage.includes(candidate));
    assert.ok(marker);
    started.add(marker);
    if (started.size === markers.length) release();
    // 必须在放行任一模型响应前看到两次独立子请求，排除串行执行。
    let timeout: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([bothStarted, new Promise<void>((resolve) => {
      timeout = setTimeout(resolve, 4000);
    })]);
    clearTimeout(timeout);
    bothStartedBeforeReply &&= started.size === markers.length;
    model.script[requestNumber - 1] = { text: `REPORT-${marker}` };
  }, undefined, { requirementWorkflow: true });

  assert.equal(result.outcome.status, "turn_finished");
  assert.equal(bothStartedBeforeReply, true);
  assert.equal(result.requests.length, 4);
  const system = JSON.stringify(result.requests[0].system);
  assert.match(system, /同一条模型回复并列发出对应的 Task 调用，每个都设 read_only: true/);
  for (const request of result.requests.slice(1, 3)) {
    const names = (request.tools as Array<{ name: string }>).map(tool => tool.name.toLowerCase());
    assert.ok(names.includes("read"));
    for (const name of ["write", "edit", "bash", "task", "askuserquestion"]) assert.ok(!names.includes(name), name);
  }
  const children = result.events.filter((event) => event.kind === "agent_finished");
  assert.equal(new Set(children.map((event) => event.payload.child_session_id)).size, 2);
  for (const marker of markers) {
    assert.ok(children.some((event) => event.payload.lifecycle === "returned"
      && event.payload.final_text === `REPORT-${marker}`));
    assert.match(JSON.stringify(result.requests[3].messages), new RegExp(`REPORT-${marker}`));
  }
});

test("需求只读子 Agent 可检索已有知识，发起后台组件研究交给主 Agent", async () => {
  const actions: string[] = [];
  const knowledge = defineTool({
    name: "knowledge", label: "团队知识", description: "按操作查知识或开始研究。",
    parameters: Type.Object({ action: Type.String() }),
    async execute(_id, { action }) {
      actions.push(action);
      return { content: [{ type: "text", text: `知识结果 ${action}` }], details: {} };
    },
  });
  const result = await run([
    { tool: { name: "Task", input: { subagent_type: "general-purpose", description: "查知识",
      prompt: "只读核对团队知识。", read_only: true } } },
    { tool: { name: "knowledge", input: { action: "research" } } },
    { tool: { name: "knowledge", input: { action: "search" } } },
    { text: "已核对已有资料。" },
    { tool: { name: "knowledge", input: { action: "research" } } },
    { text: "主 Agent 已处理。" },
  ], undefined, undefined, { requirementWorkflow: true, extraTools: [knowledge] });
  assert.equal(result.outcome.status, "turn_finished");
  assert.deepEqual(actions, ["search", "research"], "子 Agent 只能检索，主 Agent 仍可发起研究");
  assert.match(JSON.stringify(result.requests[2].messages), /只读子 Agent 不能发起后台组件研究/);
});

test("需求只读子 Agent 的文件搜索限于任务工作区且不能递归进入会话凭据目录", async () => {
  const outside = mkdtempSync(join(tmpdir(), "mfc-child-outside-"));
  const privateFile = join(outside, "fixture-outside-secret.txt");
  writeFileSync(privateFile, "OUTSIDE-SECRET-VALUE\n");
  try {
    const result = await run([
      { tool: { name: "Task", input: { subagent_type: "general-purpose", description: "查源文件",
        prompt: "在仓库范围内搜文件与调用。", read_only: true } } },
      { tools: [
        { name: "grep", input: { pattern: "OUTSIDE-(?:SECRET)-VALUE", path: outside } },
        { name: "find", input: { pattern: "*.txt", path: `@${outside}` } },
        { name: "ls", input: { path: pathToFileURL(outside).href } },
        { name: "read", input: { path: `@${privateFile}` } },
        { name: "grep", input: { pattern: "OUTSIDE-(?:SECRET)-VALUE", path: "outside-link" } },
        { name: "grep", input: { pattern: "RUNTIME-(?:SECRET)-VALUE", glob: "*.txt" } },
        { name: "find", input: { pattern: "*secret*" } },
        { name: "ls", input: { path: "pi-agent" } },
      ] },
      { tools: [
        { name: "grep", input: { pattern: "WORKSPACE-(?:SAFE)-VALUE", path: "src", glob: "*.txt" } },
        { name: "find", input: { pattern: "*.txt", path: "src" } },
        { name: "ls", input: { path: "src" } },
        { name: "read", input: { path: "src/example.txt" } },
      ] },
      { text: "只使用仓库内证据。" },
      { text: "已收到调查结果。" },
    ], undefined, (_session, workspace) => {
      symlinkSync(outside, join(workspace, "outside-link"));
      writeFileSync(join(workspace, "pi-agent", "fixture-runtime-secret.txt"), "RUNTIME-SECRET-VALUE\n");
      mkdirSync(join(workspace, "src"));
      writeFileSync(join(workspace, "src", "example.txt"), "WORKSPACE-SAFE-VALUE\n");
    }, { requirementWorkflow: true });

    const results = result.events.filter(e => e.kind === "tool_finished" && e.sessionId === "child-1");
    assert.equal(results.length, 12);
    assert.deepEqual(results.filter(e => String(e.payload.call_id).startsWith("scripted-1-"))
      .map(e => e.payload.is_error), Array(8).fill(true));
    assert.doesNotMatch(JSON.stringify(results), /OUTSIDE-SECRET-VALUE|RUNTIME-SECRET-VALUE|fixture-runtime-secret\.txt/);
    const valid = results.filter(e => String(e.payload.call_id).startsWith("scripted-2-"));
    assert.deepEqual(valid.map(e => e.payload.is_error), Array(4).fill(false));
    for (const [name, expected] of [["grep", /WORKSPACE-SAFE-VALUE/], ["find", /example\.txt/],
      ["ls", /example\.txt/], ["Read", /WORKSPACE-SAFE-VALUE/]] as const) {
      assert.match(String(valid.find(e => e.payload.name === name)?.payload.result), expected);
    }
    assert.equal(result.outcome.status, "turn_finished");
  } finally { rmSync(outside, { recursive: true, force: true }); }
});

test("需求只读子 Agent 沿用任务对原始相对路径的读取限制", async () => {
  const paths: string[] = [];
  const result = await run([
    { tool: { name: "Task", input: { subagent_type: "general-purpose", description: "核对文件",
      prompt: "读取任务允许的文件。", read_only: true } } },
    { tools: [
      { name: "read", input: { path: "private-source.txt" } },
      { name: "read", input: { path: "review-input.md" } },
    ] },
    { text: "核对结束。" },
    { text: "收到核对结果。" },
  ], undefined, (_session, _workspace, cwd) => {
    writeFileSync(join(cwd, "private-source.txt"), "PRIVATE-READ-POLICY-CANARY");
  }, { requirementWorkflow: true, repositoryCwd: true, contract: (name, path) => {
    if (name !== "Read") return undefined;
    paths.push(path);
    return path === "private-source.txt" ? { action: "deny", reason: "当前任务限制读取此文件" } : undefined;
  } });
  assert.deepEqual(paths, ["private-source.txt", "review-input.md"]);
  const request = JSON.stringify(result.requests[2].messages);
  assert.match(request, /当前任务限制读取此文件/);
  assert.match(request, /重复请求不重复记账/);
  assert.doesNotMatch(request, /PRIVATE-READ-POLICY-CANARY/);
  assert.deepEqual(result.events.filter(event => event.sessionId === "child-1" && event.kind === "tool_requested")
    .map(event => (event.payload.input as { path?: string }).path), paths);
});

test("需求只读子 Agent 能从代码仓根搜索，也能读取同任务的修复资料", async () => {
  const result = await run([
    { tool: { name: "Task", input: { subagent_type: "general-purpose", description: "核对仓库",
      prompt: "从代码仓根查找实现。", read_only: true } } },
    { tools: [
      { name: "grep", input: { pattern: "SAFE-(?:ROOT)-MARKER" } },
      { name: "find", input: { pattern: "*.txt" } },
      { name: "ls", input: {} },
      { name: "read", input: { path: "../pipeline/build.log" } },
      { name: "find", input: { path: "..", pattern: "*.json" } },
    ] },
    { text: "已核对实现与日志。" },
    { text: "主 Agent 已收到报告。" },
  ], undefined, (_session, workspace, cwd) => {
    writeFileSync(join(cwd, "source.txt"), "SAFE-ROOT-MARKER\n");
    mkdirSync(join(workspace, "pipeline"));
    writeFileSync(join(workspace, "pipeline", "build.log"), "BUILD-LOG-MARKER\n");
  }, { requirementWorkflow: true, repositoryCwd: true });
  const results = new Map(result.events.filter(e => e.kind === "tool_finished" && e.sessionId === "child-1")
    .map(e => [String(e.payload.call_id), e.payload]));
  const expected = [/SAFE-ROOT-MARKER/, /source\.txt/, /source\.txt/, /BUILD-LOG-MARKER/];
  for (const [index, pattern] of expected.entries()) {
    const payload = results.get(`scripted-1-${index}`);
    assert.equal(payload?.is_error, false);
    assert.match(String(payload.result), pattern);
  }
  assert.equal(results.get("scripted-1-4")?.is_error, true);
  assert.match(String(results.get("scripted-1-4")?.result), /指定仓库或其中的子目录/);
  assert.equal(result.outcome.status, "turn_finished");
});

for (const componentAnalysis of [false, true]) test(`${componentAnalysis ? "组件分析" : "独立检视"}超时中止子会话，主 Agent 收到缺口且不接收迟到成功`, async () => {
  const result = await run([
    { tool: { name: "Task", input: { subagent_type: componentAnalysis ? "component-plan-agent" : "general-purpose",
      description: "检查本次设计", prompt: "检查本次设计。", timeout_seconds: 1,
      ...(componentAnalysis ? {} : { read_only: true }) } } },
    { text: "迟到的报告不应成为成功结果。" },
    { tool: { name: "write", input: { path: "parent-note.txt", content: "检视未完成，保留缺口并继续。" } } },
    { text: "已保留检视缺口。" },
  ], async (_model, requestNumber) => {
    if (requestNumber === 2) await new Promise(resolve => setTimeout(resolve, 1500));
  }, undefined, componentAnalysis ? { requirementWorkflow: true, componentAnalysisContext: () => ({
    mode: "full", count: 0, offset: 0, page_size: 12, next_offset: null, hits: [], warnings: [],
  }) } : undefined);
  assert.equal(result.outcome.status, "turn_finished");
  const finished = result.events.filter(e => e.kind === "agent_finished");
  assert.equal(finished.length, 1);
  assert.notEqual(finished[0].payload.lifecycle, "returned");
  assert.match(String(finished[0].payload.final_text), /超过 1 秒.*未完成/);
  assert.match(result.parentNote ?? "", /保留缺口并继续/);
  assert.equal(result.events.filter(e => e.kind === "agent_spawned").length, 1);
});

test("检视创建尚未完成也受单次期限约束，迟到会话只释放不启动", async () => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let prompted = 0, disposed = 0;
  const result = await run([
    { tool: { name: "Task", input: { subagent_type: "general-purpose", description: "设计一致性检视",
      prompt: "检查本次设计。", read_only: true, timeout_seconds: 1 } } },
    { text: "创建超时，记录未完成并继续。" },
  ], undefined, session => {
    (session as any).openSession = async () => {
      await pending;
      return { prompt: async () => { prompted++; }, dispose: () => { disposed++; }, abort: async () => {} };
    };
    return async () => { release(); await new Promise(resolve => setTimeout(resolve, 0)); };
  });
  assert.equal(result.outcome.status, "turn_finished");
  assert.equal(prompted, 0);
  assert.equal(disposed, 1);
  assert.match(String(result.events.find(e => e.kind === "agent_finished")?.payload.final_text), /超过 1 秒/);
});

test("新增执行期限只用于只读任务，不把写入型子 Agent 变成超时后仍可能写入的后台任务", async () => {
  const result = await run([
    { tool: { name: "Task", input: { subagent_type: "general-purpose", description: "写代码",
      prompt: "修改生产代码。", timeout_seconds: 1 } } },
    { text: "没有启动写入型子任务，沿原任务继续。" },
  ]);
  assert.equal(result.outcome.status, "turn_finished");
  assert.equal(result.events.filter(e => e.kind === "agent_spawned").length, 0);
  assert.match(JSON.stringify(result.requests.at(-1)), /只适用于只读子 Agent/);
});

test("子 Agent 正常返回:lifecycle 仍是 returned,最终报告原样交回", async () => {
  const result = await run(
    [DISPATCH, { text: "CHILD-REPORT 三张 Story 卡已落盘。" }, { text: "收到子 Agent 报告,完成。" }],
  );
  assert.equal(result.outcome.status, "turn_finished", result.outcome.detail ?? "");
  const finished = result.events.find((event) => event.kind === "agent_finished");
  assert.ok(finished);
  assert.equal(finished.payload.lifecycle, "returned");
  assert.equal(finished.payload.final_text, "CHILD-REPORT 三张 Story 卡已落盘。");
  assert.match(JSON.stringify(result.requests.at(-1)), /CHILD-REPORT/,
    "主 Agent 下一轮应拿到子 Agent 的报告原文");
});

test("主会话工具执行后再遇模型错误，也不能伪装成正常 end_turn", async () => {
  const result = await run([
    { tool: { name: "bash", input: { command: "echo tool-completed" } } },
    { text: "不应执行" },
  ], (model, requestNumber) => {
    if (requestNumber === 1) model.failWith("insufficient_quota: 账户额度已用尽", 1);
  });
  assert.equal(result.outcome.status, "session_ended");
  assert.match(result.outcome.detail ?? "", /insufficient_quota/);
  assert.ok(result.events.some((e) => e.kind === "tool_finished"));
  assert.ok(!result.events.some((e) => e.kind === "turn_finished"));
});

test("子 Agent 接到长材料也主动整理，主会话只派发一次并正常收到结果", async () => {
  const result = await run([
    { ...DISPATCH, tool: { ...DISPATCH.tool!, input: { ...DISPATCH.tool!.input,
      prompt: "整理资料，不要修改 B。" + "很长的历史材料".repeat(25_000) } } },
    ...Array.from({ length: 30 }, () => ({ text: "CHILD-REPORT 已整理，B 未修改。" })),
  ], (model, requestNumber) => {
    if (requestNumber <= 1) return;
    if (JSON.stringify(model.requests.at(-1)?.system).includes("你在整理 Coding Agent"))
      model.script[requestNumber - 1] = { text: "目标：整理资料；禁止修改 B；子 Agent 已派发，不要重复派发。" };
  });
  assert.equal(result.outcome.status, "turn_finished", result.outcome.detail);
  const child = result.events.find((e) => e.kind === "agent_spawned");
  assert.ok(child);
  assert.equal(result.events.filter((e) => e.kind === "agent_spawned").length, 1);
  assert.equal(result.events.find((e) => e.kind === "agent_finished")?.payload.lifecycle, "returned");
  assert.ok(result.logs.some((line) => line.includes(String(child.payload.child_session_id)) && line.includes("容量预判")));
});
