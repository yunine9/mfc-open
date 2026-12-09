import { test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryContext, MEMORY_CONTEXT_TYPE, memoryTurnQuery } from "../src/memoryContext.ts";
import { ExtensionRunner } from "../node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/runner.js";
import { convertToLlm } from "../node_modules/@earendil-works/pi-coding-agent/dist/core/messages.js";

const user = { role: "user", content: "实现功能", timestamp: 0 };
const result = (text: string) => ({role: "toolResult", toolCallId: "call1", toolName: "bash",
  content: [{type: "text", text}], isError: false, timestamp: 0});

test("同阶段新工具证据触发召回；重复上下文复用，撤回立即从下一轮消失", async () => {
  const queries: string[] = [];
  let active = true;
  const hook = createMemoryContext({ context: () => "当前任务", search: async query => {
    queries.push(query); return query.includes("toolchain failure") ? ["m1"] : [];
  }, resolve: ids => active ? ids.map(id => ({id, text: "平台工具链经验"})) : [] });
  assert.deepEqual(await hook([user]), [user]);
  const messages = [user, result("toolchain failure")];
  const snapshot = structuredClone(messages);
  const first = await hook(messages);
  assert.equal(first.at(-1).customType, MEMORY_CONTEXT_TYPE);
  assert.equal(queries.length, 2);
  assert.deepEqual(messages, snapshot, "不改工具原文和原始历史");
  const repeated = await hook(first);
  assert.equal(repeated.filter(m => m.customType === MEMORY_CONTEXT_TYPE).length, 1);
  assert.equal(queries.length, 2, "不对相同问题重复检索");
  active = false;
  assert.deepEqual(await hook(messages), messages, "缓存 ID 每轮仍检查撤回");
  await hook([...messages, {role: "user", content: "改为另一个目标"}]);
  assert.equal(queries.length, 3);
});

test("超时继续；迟到旧查询不串入新目标，每个会话缓存隔离", async () => {
  let finish!: (ids: string[]) => void;
  let calls = 0;
  const hook = createMemoryContext({budgetMs: 5, context: () => "", search: async () => {
    calls++; return new Promise(resolve => { finish = resolve; });
  }, resolve: ids => ids.map(id => ({id, text: id}))});
  assert.deepEqual(await hook([user]), [user], "挂起的检索不阻止模型继续");
  const newer = [{role: "user", content: "新目标"}];
  assert.deepEqual(await hook(newer), newer);
  assert.equal(calls, 1, "在途查询未结束不堆积请求");
  finish(["旧目标经验"]);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await hook(newer), newer, "旧请求结果不能用于新目标");
  finish([]);
  const other = createMemoryContext({context: () => "", search: async () => [], resolve: () => []});
  assert.deepEqual(await other([user]), [user]);
});

test("失败和日志写入故障不影响工具循环；查询不包含思考或图片", async () => {
  const hook = createMemoryContext({context: () => "", search: async () => { throw Error("offline"); },
    resolve: () => [], onUse: () => { throw Error("disk full"); }});
  assert.deepEqual(await hook([user, result("stderr")]), [user, result("stderr")]);
  const query = memoryTurnQuery([user, {role: "assistant", content: [{type: "thinking", thinking: "private"}]},
    {role: "toolResult", content: [{type: "image", data: "imagebase64"}, {type: "text", text: "public log"}]}], "目标");
  assert.match(query, /public log/);
  assert.doesNotMatch(query, /private|imagebase64/);
});

test("实际 PI context runner 接入：消息可转换给模型，重复调用不污染持久历史", async () => {
  const runner: any = Object.create(ExtensionRunner.prototype);
  runner.createContext = () => ({});
  runner.emitError = (error: unknown) => { throw error; };
  const hook = createMemoryContext({context: () => "", search: async () => ["m"],
    resolve: () => [{id: "m", text: "当前记忆"}]});
  runner.extensions = [{handlers: new Map([["context", [async (event: any) => ({messages: await hook(event.messages)})]]])}];
  const history = [user, {role: "assistant", content: [{type: "toolCall", id: "call1", name: "bash", arguments: {command: "pwd"}}]}, result("工具返回")];
  for (let i = 0; i < 2; i++) {
    const outgoing = await runner.emitContext(history);
    assert.equal(outgoing.length, 4);
    const llm = convertToLlm(outgoing);
    assert.match(JSON.stringify(llm.at(-1)), /当前记忆/);
    assert.deepEqual(outgoing.slice(0, 3), history);
  }
  assert.equal(history.length, 3);
});

test("成功空结果复用，刷新可召回新记忆；独立会话各自发起查询", async () => {
  let count = 0;
  const create = () => createMemoryContext({context: () => "", refreshMs: 0,
    search: async () => { count++; return count === 1 ? [] : ["new"]; },
    resolve: ids => ids.map(id => ({id, text: "新记忆"}))});
  const first = create();
  assert.deepEqual(await first([user]), [user]);
  assert.match((await first([user])).at(-1).content, /新记忆/);
  const second = create();
  assert.match((await second([user])).at(-1).content, /新记忆/);
  assert.equal(count, 3);
});

test("默认召回预算覆盖正常的秒级语义检索，不提前丢弃有效结果", async () => {
  const usage: string[] = [];
  const hook = createMemoryContext({ context: () => "C++ 编译", search: async () => {
    await new Promise(resolve => setTimeout(resolve, 1600)); return ["ut-rule"];
  }, resolve: ids => ids.map(id => ({ id, text: "首次编译执行 UT" })), onUse: event => usage.push(event.status) });
  assert.match((await hook([user])).at(-1).content, /首次编译执行 UT/);
  assert.deepEqual(usage, ["ready"]);
});

test("需求会话只在阶段、用户决定或失败变化时后台搜索，空结果和异常都不随读取重试", async () => {
  let ready = false;
  let step = "当前步骤 build";
  const queries: string[] = [];
  const hook = createMemoryContext({
    mode: "on-change", canSearch: () => ready, context: () => step, refreshMs: 0,
    search: async query => {
      queries.push(query);
      if (query.includes("编译失败")) throw Error("检索暂不可用");
      return [];
    },
    resolve: () => assert.fail("空结果不读经验库"),
  });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const messages = [user, result("读到无关代码")];
  await hook(messages);
  await tick();
  assert.equal(queries.length, 0, "检索服务准备好之后才发请求");
  ready = true;
  await hook(messages);
  await tick();
  await hook([...messages, result("又一次成功读取")]);
  await tick();
  assert.deepEqual(queries, ["user: 实现功能\n当前步骤 build"]);
  const failed = [...messages, { ...result("编译失败"), isError: true }];
  await hook(failed);
  await tick();
  await hook([...failed, result("编译输出以外的文件")]);
  await tick();
  await hook([...failed, { ...result("编译失败"), toolCallId: "retry", isError: true }]);
  await tick();
  assert.equal(queries.length, 2, "失败会检索一次，同一失败不重复等待");
  assert.match(queries[1], /编译失败/);
  step = "当前步骤 review";
  await hook([...failed, { ...result("按责任人决定改用本地验证"), toolName: "AskUserQuestion" }]);
  await tick();
  assert.equal(queries.length, 3);
  assert.match(queries[2], /按责任人决定改用本地验证/);
  assert.match(queries[2], /当前步骤 review/);
});

test("需求会话在途搜索只接续最新输入，不注入迟到的旧目标结果", async () => {
  const queries: string[] = [];
  const observations: string[] = [];
  let finish!: (ids: string[]) => void;
  const oldResult = new Promise<string[]>(resolve => { finish = resolve; });
  const hook = createMemoryContext({
    mode: "on-change", context: () => "",
    search: async query => {
      queries.push(query);
      return queries.length === 1 ? oldResult : ["最新结果"];
    },
    resolve: ids => ids.map(id => ({ id, text: id })),
    onUse: event => observations.push(event.status),
  });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await hook([user]), [user]);
  await tick();
  await hook([{ role: "user", content: "中间目标" }]);
  const latest = [{ role: "user", content: "最新目标" }];
  assert.deepEqual(await hook(latest), latest);
  finish(["旧结果"]);
  await tick();
  assert.deepEqual(await hook(latest), latest, "旧目标的结果不带入新目标");
  assert.deepEqual(observations, [], "后台搜索进行中不记录为不可用");
  await tick();
  assert.deepEqual(queries, ["user: 实现功能", "user: 最新目标"]);
  assert.match((await hook(latest)).at(-1).content, /最新结果/);
  assert.deepEqual(observations, ["ready"]);
});
