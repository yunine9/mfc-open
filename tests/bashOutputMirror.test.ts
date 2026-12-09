import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  type BashOperations,
} from "@earendil-works/pi-coding-agent";
import {
  createWorkspaceBashToolDefinition,
  shortenWorkspaceBashOutput,
  withWorkspaceBashLogs,
} from "../src/bashOutputMirror.ts";
import { ScriptedModelServer, type Scene } from "../src/scriptedModel.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { GateService } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";

const FIXED_TIME = new Date("2026-08-21T03:04:05.000Z");

function wrapped(
  workspace: string,
  operations: BashOperations,
  nonce = "fixed",
): BashOperations {
  return withWorkspaceBashLogs(operations, {
    workspace,
    taskId: "REQ/42",
    sessionId: "child:1",
    now: () => FIXED_TIME,
    nonce: () => nonce,
  });
}

function hintedPath(output: string): string {
  const matched = output.match(/完整命令输出：([^（\n]+)（可用 Read 打开）/);
  assert.ok(matched, `缺少工作区日志提示: ${output.slice(-500)}`);
  return matched[1];
}

function replaceArchive(path: string): void {
  const original = readFileSync(path, "utf8");
  const replaced = original.replace("中段核对标记", "替换日志标记");
  assert.notEqual(replaced, original);
  assert.equal(Buffer.byteLength(replaced), Buffer.byteLength(original));
  writeFileSync(`${path}.replacement`, replaced);
  renameSync(`${path}.replacement`, path);
}

test("大输出只给 Pi 有界首尾预览，全文可从工作区相对路径逐字读取", async () => {
  const workspace = mkdtempSync(join(tmpdir(), "mfc-bash-log-large-"));
  const full = Buffer.from(Array.from({ length: 5_000 }, (_, index) =>
    `line-${String(index).padStart(4, "0")}-${"x".repeat(24)}\n`).join(""));
  const operations: BashOperations = {
    exec: async (_command, _cwd, options) => {
      // 故意用不规则 chunk，覆盖 UTF-8/预算边界不是一块输出一块算的情况。
      for (let offset = 0; offset < full.length; offset += 7_333) {
        options.onData(full.subarray(offset, offset + 7_333));
      }
      return { exitCode: 0 };
    },
  };
  const definition = createWorkspaceBashToolDefinition(
    workspace,
    operations,
    {
      workspace,
      taskId: "REQ/42",
      sessionId: "child:1",
      now: () => FIXED_TIME,
      nonce: () => "fixed",
    },
  );
  const result = await (definition.execute as any)(
    "call-large", { command: "fixture" }, undefined, undefined, undefined,
  );
  const output = String(result.content[0].text);
  const relativePath = hintedPath(output);

  assert.equal(readFileSync(join(workspace, relativePath)).compare(full), 0,
    "日志必须是未截断、未改写的原始字节流");
  assert.match(output, /line-0000/);
  assert.match(output, /line-4999/);
  assert.match(output, /中段已省略/);
  assert.ok(Buffer.byteLength(output) < 50 * 1024,
    "交给 Pi 的预览必须低于其 50KB 临时文件阈值");
  assert.ok(output.split("\n").length < 2_000,
    "交给 Pi 的预览必须低于其 2000 行临时文件阈值");
  assert.equal(result.details, undefined,
    "Pi 不应再生成宿主 /tmp/pi-bash 全文路径");
  assert.doesNotMatch(output, /\/tmp\/pi-bash/);
  assert.equal(lstatSync(join(workspace, relativePath)).mode & 0o777, 0o600);
});

test("长命令结束前就节流发布增量输出，观测旁路不必等待 Bash 收口", async () => {
  const workspace = mkdtempSync(join(tmpdir(), "mfc-bash-log-live-"));
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let finished = false;
  let sawProgress!: () => void;
  const progress = new Promise<void>((resolve) => (sawProgress = resolve));
  const chunks: string[] = [];
  const operations: BashOperations = {
    exec: async (_command, _cwd, options) => {
      options.onData(Buffer.from("compile started\n"));
      options.onData(Buffer.from("[ 24%] Building CXX object\n"));
      await held;
      options.onData(Buffer.from("compile done\n"));
      finished = true;
      return { exitCode: 0 };
    },
  };
  const running = withWorkspaceBashLogs(operations, {
    workspace,
    taskId: "REQ-LIVE",
    sessionId: "prepush-5",
    now: () => FIXED_TIME,
    nonce: () => "live",
    liveFlushMs: 5,
    onOutput: ({ text }) => {
      chunks.push(text);
      if (text.includes("24%")) sawProgress();
    },
  }).exec("make -j16", workspace, { onData: () => undefined });

  await Promise.race([
    progress,
    new Promise<never>((_, reject) => setTimeout(
      () => reject(new Error("增量输出没有在命令结束前发布")), 500)),
  ]);
  assert.equal(finished, false, "收到 24% 进度时底层命令仍应在运行");
  release();
  await running;
  assert.match(chunks.join(""), /compile done/,
    "命令收口时不足一个节流周期的尾包也不能丢");
});

test("实时输出旁路失败时编译与完整日志仍正常收口", async () => {
  const workspace = mkdtempSync(join(tmpdir(), "mfc-bash-log-live-fail-"));
  const warnings: string[] = [];
  const result = await withWorkspaceBashLogs({
    exec: async (_command, _cwd, options) => {
      options.onData(Buffer.from("real build output\n"));
      return { exitCode: 0 };
    },
  }, {
    workspace,
    taskId: "REQ-LIVE-FAIL",
    sessionId: "prepush-1",
    now: () => FIXED_TIME,
    nonce: () => "live-fail",
    onOutput: () => {
      throw new Error("event ledger unavailable");
    },
    log: (message) => warnings.push(message),
  }).exec("make", workspace, { onData: () => undefined });

  assert.equal(result.exitCode, 0);
  assert.match(warnings.join("\n"), /实时输出旁路不可用/);
  const logs = filesBelow(join(workspace, ".mae-flow-work", "bash-logs"));
  assert.equal(logs.length, 1);
  assert.equal(readFileSync(logs[0], "utf-8"), "real build output\n");
});

test("非零退出、Abort 与执行器异常都把可读路径作为最终错误行", async () => {
  for (const scenario of ["nonzero", "abort", "infrastructure"] as const) {
    const workspace = mkdtempSync(join(tmpdir(), `mfc-bash-log-${scenario}-`));
    const operations: BashOperations = {
      exec: async (_command, _cwd, options) => {
        options.onData(Buffer.from(`${scenario}-diagnostic\n`));
        if (scenario === "abort") throw new Error("aborted");
        if (scenario === "infrastructure") {
          throw new Error("container disappeared");
        }
        return { exitCode: 17 };
      },
    };
    const definition = createWorkspaceBashToolDefinition(
      workspace,
      operations,
      {
        workspace,
        taskId: "REQ/42",
        sessionId: "child:1",
        now: () => FIXED_TIME,
        nonce: () => scenario,
      },
    );
    let output = "";
    const execute = () => (definition.execute as any)(`call-${scenario}`, { command: "fixture" }, undefined, undefined, undefined);
    if (scenario === "nonzero") {
      const result = await execute();
      assert.equal(result.isError, true);
      assert.equal(result.structuredContent.exit_code, 17);
      output = result.content.map((block: any) => block.text ?? "").join("\n");
    } else {
      await assert.rejects(execute, (error: unknown) => {
        assert.ok(error instanceof Error);
        output = error.message;
        return true;
      });
    }
    const relativePath = hintedPath(output);
    assert.equal(readFileSync(join(workspace, relativePath), "utf-8"),
      `${scenario}-diagnostic\n`);
    assert.match(output.trimEnd(), /\[完整命令输出：.*（可用 Read 打开）\]$/,
      "失败/中断也必须以可定位路径收尾");
    if (scenario === "nonzero") assert.match(output, /exited with code 17/);
    if (scenario === "abort") assert.match(output, /Command aborted/);
    if (scenario === "infrastructure") {
      assert.match(output, /container disappeared/);
    }
  }
});

test("日志根被业务软链到仓外时先拒绝，绝不执行命令或越界落盘", async () => {
  const workspace = mkdtempSync(join(tmpdir(), "mfc-bash-log-boundary-"));
  const outside = mkdtempSync(join(tmpdir(), "mfc-bash-log-outside-"));
  mkdirSync(dirname(join(workspace, ".mae-flow-work")), { recursive: true });
  symlinkSync(outside, join(workspace, ".mae-flow-work"), "dir");
  let executed = false;
  const operations: BashOperations = {
    exec: async () => {
      executed = true;
      return { exitCode: 0 };
    },
  };
  await assert.rejects(
    wrapped(workspace, operations).exec("fixture", workspace, {
      onData: () => undefined,
    }),
    /不是受控目录/,
  );
  assert.equal(executed, false, "日志边界不可靠时必须在命令前 fail-closed");
  assert.deepEqual(readdirSync(outside), []);
});

function filesBelow(path: string): string[] {
  if (!lstatSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap((name) => filesBelow(join(path, name)));
}

async function runSession(
  taskId: string,
  script: Scene[],
  allowHumanQuestions = true,
  exitCode = 0,
  compaction?: {
    contextWindow: number;
    output: (command: string) => string;
    archive?: "keep-on-restart" | "lose-on-restart" | "change-on-restart" | "lose-before-fold" | "change-before-fold";
  },
): Promise<{ workspace: string; transcript: string; commands: string[]; requests: unknown[] }> {
  const workspace = mkdtempSync(join(tmpdir(), "mfc-bash-log-session-"));
  const agentDir = join(workspace, "pi-agent");
  mkdirSync(agentDir, { recursive: true });
  let next = 0;
  const model = new ScriptedModelServer(compaction
    ? Array.from({ length: 40 }, () => ({ text: "完成" })) : script, "scripted-v1", {
    linear: true,
    beforeScene: compaction ? ({ request, index }) => {
      model.script[index] = JSON.stringify(request.system).includes("你在整理 Coding Agent")
        ? { text: "已执行命令，保留原始日志供后续核对。" }
        : script[Math.min(next++, script.length - 1)];
    } : undefined,
  });
  await model.start();
  const commands: string[] = [];
  const operations: BashOperations = {
    exec: async (command, _cwd, options) => {
      commands.push(command);
      options.onData(Buffer.from(compaction?.output(command) ?? `ran:${command}\n`));
      return { exitCode };
    },
  };
  const transcript = join(workspace, "transcript.jsonl");
  const models = join(agentDir, "models.json");
  const config = model.modelsJson() as { providers: { maeflow: { models: Record<string, unknown>[] } } };
  if (compaction) Object.assign(config.providers.maeflow.models[0], {
    contextWindow: compaction.contextWindow, maxTokens: 2048,
  });
  writeFileSync(models, JSON.stringify(config));
  const open = (resumeSession = false) => CloudSession.create({
    taskId,
    workspace,
    agentDir,
    provider: "maeflow",
    model: "scripted-v1",
    eventLog: new EventLog(join(workspace, "events.jsonl")),
    transcript: new TranscriptStore(transcript, "main"),
    gate: new GateService({ workspace, cwd: workspace }),
    humanGate: new HumanGate(join(workspace, "waiting.json")),
    allowHumanQuestions,
    streamBashOutput: !allowHumanQuestions,
    bashOperations: operations,
    progressiveBashCompaction: Boolean(compaction),
    resumeSession,
    hostHooks: compaction?.archive === "lose-before-fold" || compaction?.archive === "change-before-fold"
      ? { postTool: async (event) => {
        if (event.payload.name !== "Bash") return;
        const path = join(workspace, hintedPath(String(event.payload.result)));
        if (compaction.archive === "lose-before-fold") unlinkSync(path);
        else replaceArchive(path);
      } } : undefined,
  });
  let session: CloudSession | undefined;
  try {
    session = await open();
    const outcome = await session.start("开始");
    assert.equal(outcome.status, "turn_finished", outcome.detail ?? "");
    if (compaction?.archive?.endsWith("-on-restart")) {
      session.dispose();
      if (compaction.archive !== "keep-on-restart") {
        const result = new EventLog(join(workspace, "events.jsonl")).replay()
          .find(event => event.kind === "tool_finished" && event.payload.name === "Bash");
        const path = join(workspace, hintedPath(String(result?.payload.result)));
        if (compaction.archive === "lose-on-restart") unlinkSync(path);
        else replaceArchive(path);
        // 用能接住原始预览的窗口单独验证恢复，不再触发摘要。
        config.providers.maeflow.models[0].contextWindow = 64_000;
        writeFileSync(models, JSON.stringify(config));
      }
      session = await open(true);
      const continued = await session.startResume("继续核对刚才的日志");
      assert.equal(continued.status, "turn_finished", continued.detail ?? "");
    }
  } finally {
    session?.dispose();
    await model.stop();
  }
  return { workspace, transcript, commands, requests: model.requests };
}

test("需求主会话先折叠早期 Bash 预览，完整输出留在原日志和执行记录", async () => {
  const output = (command: string) => `head:${command}\n${"x".repeat(15_000)}\nmiddle:${command}\n${"x".repeat(15_000)}\ntail:${command}\n`;
  const run = await runSession("REQ-LOG-COMPACT", [
    { tool: { name: "bash", input: { command: "old-build" } } },
    { tool: { name: "bash", input: { command: "recent-build" } } },
    { text: "已完成。" },
  ], true, 0, { contextWindow: 32_000, output });
  assert.deepEqual(run.commands, ["old-build", "recent-build"]);
  assert.equal(run.requests.length, 3, "折叠够用时不应发出额外的摘要请求");
  assert.match(JSON.stringify(run.requests[1]), /middle:old-build/);
  const latest = JSON.stringify(run.requests[2]);
  assert.doesNotMatch(latest, /middle:old-build/);
  assert.match(latest, /较早的 Bash 输出已折叠，命令退出码 0/);
  assert.match(latest, /middle:recent-build/);
  const events = new EventLog(join(run.workspace, "events.jsonl")).replay();
  const result = String(events.find(event => event.kind === "tool_finished"
    && String(event.payload.result).includes("middle:old-build"))?.payload.result);
  const logPath = hintedPath(result);
  assert.ok(latest.includes(logPath));
  assert.equal(readFileSync(join(run.workspace, logPath), "utf8"), output("old-build"));
  assert.match(readFileSync(run.transcript, "utf8"), /middle:old-build/);
  assert.equal(shortenWorkspaceBashOutput(result, {
    workspace: run.workspace, taskId: "REQ-LOG-COMPACT", sessionId: "child-1",
  }), undefined, "不能引用另一会话的日志");
});

const largeBashOutput = () => `原始开头\n${"x".repeat(18_000)}\n中段核对标记\n${"x".repeat(18_000)}\n原始末尾\n`;
const summaryRequests = (requests: unknown[]) => requests.filter(request =>
  JSON.stringify((request as { system: unknown }).system).includes("你在整理 Coding Agent"));

function assertBashPair(request: unknown): void {
  const messages = (request as { messages: Array<{ content: unknown }> }).messages;
  const blocks = messages.flatMap(({ content }) => Array.isArray(content) ? content : []);
  const calls = blocks.filter(block => block.type === "tool_use" && block.name === "bash");
  const results = blocks.filter(block => block.type === "tool_result");
  assert.equal(calls.length, 1);
  assert.equal(results.length, 1);
  assert.equal(results[0].tool_use_id, calls[0].id, "归档前后的调用编号和结果必须成对");
}

for (const [archive, description] of [["keep-on-restart", "归档可用"], ["lose-on-restart", "重启后归档丢失"],
  ["change-on-restart", "重启后归档被替换为等长文件"]] as const) {
  test(`最近的成功 Bash 仅在能省去摘要时用归档续跑（${description}）`, async () => {
    const run = await runSession(`REQ-LOG-NEWEST-${archive}`, [
      { tool: { name: "bash", input: { command: "verify-build" } } },
      { text: "日志可供核对。" },
      { text: "继续完成。" },
    ], true, 0, { contextWindow: 16_000, output: largeBashOutput, archive });
    assert.deepEqual(run.commands, ["verify-build"], "重启不重放已经完成的工具");
    assert.equal(run.requests.length, 3, "三次均为主执行请求，不调用模型摘要");
    const original = new EventLog(join(run.workspace, "events.jsonl")).replay()
      .find(event => event.kind === "tool_finished" && event.payload.name === "Bash");
    const originalOutput = String(original?.payload.result);
    const logPath = hintedPath(originalOutput);
    const initial = JSON.stringify(run.requests[1]);
    assertBashPair(run.requests[1]);
    assert.match(initial, /Bash 输出已折叠，命令退出码 0/);
    assert.match(initial, /原始开头/);
    assert.match(initial, /原始末尾/);
    assert.doesNotMatch(initial, /中段核对标记/);
    assert.ok(initial.includes(logPath));
    const final = JSON.stringify(run.requests.at(-1));
    assertBashPair(run.requests.at(-1));
    assert.match(final, /原 Pi 会话上下文已恢复/);
    assert.ok(final.includes(logPath));
    assert.match(readFileSync(run.transcript, "utf8"), /中段核对标记/);
    if (archive === "keep-on-restart") {
      assert.doesNotMatch(final, /中段核对标记/);
      assert.equal(readFileSync(join(run.workspace, logPath), "utf8"), largeBashOutput());
    } else {
      assert.match(final, /中段核对标记/);
      assert.match(final, /Bash 日志归档已变化或无法回读/);
      assert.doesNotMatch(final, /替换日志标记/);
      assert.doesNotMatch(final, /Bash 输出已折叠，命令退出码 0/);
      assert.equal(shortenWorkspaceBashOutput(originalOutput, {
        workspace: run.workspace, taskId: `REQ-LOG-NEWEST-${archive}`, sessionId: "main",
      }), undefined, "归档失效后，变成旧批次也不能再次用这份归档替换原文");
    }
  });
}

for (const [archive, description] of [[undefined, "命令失败"], ["lose-before-fold", "归档缺失"],
  ["change-before-fold", "归档在首次折叠前被替换"]] as const) {
  test(`最近的大 Bash ${description}时保留原始证据给摘要`, async () => {
    const run = await runSession(`REQ-LOG-NOFOLD-${archive ?? "error"}`, [
      { tool: { name: "bash", input: { command: "verify-build" } } },
      { text: "保留实际结果。" },
    ], true, archive ? 0 : 17, { contextWindow: 16_000, output: largeBashOutput, archive });
    assert.deepEqual(run.commands, ["verify-build"]);
    const summary = summaryRequests(run.requests);
    assert.ok(summary.length > 0);
    const evidence = summary.map(request => JSON.stringify(request)).join("\n");
    assert.match(evidence, /中段核对标记/);
    assert.doesNotMatch(evidence, /替换日志标记/);
    assert.doesNotMatch(evidence, /Bash 输出已折叠，命令退出码 0/);
    if (!archive) assert.match(evidence, /exited with code 17/);
  });
}

test("最近一次回复有两条工具调用时，保留整批 Bash 结果给摘要", async () => {
  const run = await runSession("REQ-LOG-MULTIPLE", [
    { tools: [{ name: "bash", input: { command: "build-one" } },
      { name: "bash", input: { command: "build-two" } }] },
    { text: "保留两条命令的实际结果。" },
  ], true, 0, { contextWindow: 16_000, output: command => largeBashOutput().replace("中段核对标记", `结果标记:${command}`) });
  assert.deepEqual(run.commands.sort(), ["build-one", "build-two"]);
  const evidence = summaryRequests(run.requests).map(request => JSON.stringify(request)).join("\n");
  assert.match(evidence, /结果标记:build-one/);
  assert.match(evidence, /结果标记:build-two/);
  assert.doesNotMatch(evidence, /Bash 输出已折叠，命令退出码 0/);
});

test("CloudSession 给普通、子 Agent 与 prepush 三类 Bash 会话统一装配日志", async () => {
  const ordinary = await runSession("REQ-LOG", [
    { tool: { name: "bash", input: { command: "main-command" } } },
    { tool: { name: "Task", input: {
      subagent_type: "reviewer-agent",
      description: "检查日志",
      prompt: "执行子命令",
    } } },
    { tool: { name: "bash", input: { command: "child-command" } } },
    { text: "子 Agent 完成。" },
    { text: "主 Agent 完成。" },
  ]);
  assert.deepEqual(ordinary.commands, ["main-command", "child-command"]);
  const ordinaryLogs = filesBelow(
    join(ordinary.workspace, ".mae-flow-work", "bash-logs"));
  assert.equal(ordinaryLogs.length, 2);
  assert.ok(ordinaryLogs.some((path) => path.includes("main-")));
  assert.ok(ordinaryLogs.some((path) => path.includes("child-1-")));
  const ordinaryTranscript = readFileSync(ordinary.transcript, "utf-8");
  const childTranscripts = filesBelow(
    ordinary.transcript.replace(/\.jsonl$/, "/subagents"));
  const allTranscripts = [ordinaryTranscript, ...childTranscripts.map((path) =>
    readFileSync(path, "utf-8"))].join("\n");
  assert.equal((allTranscripts.match(/完整命令输出：/g) ?? []).length, 2);
  assert.doesNotMatch(allTranscripts, /\/tmp\/pi-bash/);

  const prepush = await runSession("REQ-LOG:prepush:1", [
    { tool: { name: "bash", input: { command: "prepush-command" } } },
    { text: "prepush 完成。" },
  ], false);
  assert.deepEqual(prepush.commands, ["prepush-command"]);
  const prepushLogs = filesBelow(
    join(prepush.workspace, ".mae-flow-work", "bash-logs"));
  assert.equal(prepushLogs.length, 1);
  assert.match(readFileSync(prepushLogs[0], "utf-8"), /ran:prepush-command/);
  assert.match(readFileSync(prepush.transcript, "utf-8"), /完整命令输出：/);
  const prepushEvents = readFileSync(
    join(prepush.workspace, "events.jsonl"), "utf-8")
    .trim().split("\n").map((line) => JSON.parse(line));
  assert.ok(prepushEvents.some((event) => event.kind === "tool_output"
    && String(event.payload?.text ?? "").includes("ran:prepush-command")),
  "prepush stdout 必须在 Bash 结束前后的独立事件流中可见");
  assert.equal((readFileSync(prepush.transcript, "utf-8")
    .match(/ran:prepush-command/g) ?? []).length, 1,
  "tool_output 只服务可观测性，不能重复灌进模型 transcript");
});

test("Pi 1.x Bash 非零退出在宿主事件和模型历史中都记为失败", async () => {
  const run = await runSession("REQ-LOG-ERROR", [
    { tool: { name: "bash", input: { command: "failing-command" } } },
    { text: "命令失败，保留日志。" },
  ], true, 17);
  const events = new EventLog(join(run.workspace, "events.jsonl")).replay();
  const finished = events.find(event => event.kind === "tool_finished" && event.payload.name === "Bash");
  assert.ok(finished);
  assert.equal(finished.payload.is_error, true);
  const toolResult = (run.requests.at(-1) as any).messages.flatMap((message: any) =>
    Array.isArray(message.content) ? message.content : []).find((block: any) => block.type === "tool_result");
  assert.equal(toolResult?.is_error, true, "模型必须收到失败标记，不能当成成功执行");
  assert.match(String(finished.payload.result), /exited with code 17/);
  assert.match(String(finished.payload.result).trimEnd(), /完整命令输出：.*（可用 Read 打开）\]$/);
});
