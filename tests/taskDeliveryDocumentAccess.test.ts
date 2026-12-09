import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { OVERALL_STORY_ARTIFACT } from "../src/overallStoryStore.ts";
import { createTaskHostTools } from "../src/taskHostTools.ts";
import { TaskService } from "../src/taskService.ts";

test("子任务 Agent 分页读父任务已发布 Story，保持本地修订，仅读取关联任务的登记材料", async t => {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-agent-document-"));
  const service = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, autoArchitecture: false, maxConcurrent: 0 });
  t.after(async () => {
    await service.shutdown();
    rmSync(dataDir, { recursive: true, force: true });
  });
  const parent = service.create("库存交付", { account: "owner" });
  const child = service.create("库存查询", {
    account: "owner", parentTaskId: parent.id, internalRequirement: true, ticket: "REQ-687",
    deliveryUnitMaterials: { chain: "# 派发时的设计", unit: "# 查询库存" },
  });
  const unrelated = service.create("另一个独立需求", { account: "owner" });
  service.overallStories.adoptAnalysis(unrelated.id, "# 另一任务的设计", "owner");

  const tasks = (service as any).tasks;
  const parentTask = tasks.get(parent.id);
  parentTask.summary.requirement_graph = {
    stage: "confirmed", source_document: "story.md", dependencies: [],
    repositories: [{ id: "inventory", name: "库存", task_id: child.id }],
  };
  const task = tasks.get(child.id);
  const toolsFor = (id: string) => createTaskHostTools((service as any).taskHostRuntime(tasks.get(id)));
  const invoke = (tools: ReturnType<typeof toolsFor>, name: string, input: object) =>
    (tools.find(tool => tool.name === name)!.execute as any)("call", input);
  await t.test("代码仓尚未准备时，父任务 Agent 用工作文件名读取排队子任务的原稿", async () => {
    assert.equal(task.summary.status, "queued");
    assert.equal(task.cwd, undefined);
    parentTask.summary.status = "running";
    const tools = toolsFor(parent.id);
    for (const [name, original] of [[".mae-flow-chain.md", "# 派发时的设计"], [".mae-flow-unit.md", "# 查询库存"]]) {
      const result = await invoke(tools, "task_document", { artifact: name, task_id: child.id });
      assert.equal(result.isError, false, result.content[0].text);
      assert.equal(JSON.parse(result.content[0].text).content, "1: " + original);
    }
  });
  task.summary.status = "running";
  task.cwd = join(child.workspace, "repo");
  const storyPath = ".mae-flow-work/REQ-687/story.md";
  mkdirSync(join(task.cwd, ".mae-flow-work/REQ-687"), { recursive: true });
  writeFileSync(join(task.cwd, ".mae-flow.json"), "{}");
  writeFileSync(join(task.cwd, storyPath), "本模块的接口设计");
  writeFileSync(join(task.cwd, ".mae-flow-chain.md"), "子任务添加了库存不足的处理");
  writeFileSync(join(task.cwd, "chain-plan-check.md"), "未发布的临时草稿");
  const prefixLines = 1100;
  const prefix = ("库存条件".repeat(42) + "\n").repeat(prefixLines);
  assert.ok(Buffer.byteLength(prefix) > 512 * 1024);
  const tail = "父任务新发布的最终约定：返回可用库存和更新时间。";
  service.overallStories.adoptAnalysis(parent.id, prefix + tail, "owner");
  const tools = toolsFor(child.id);
  const read = (artifact: string, task_id?: string, start_line?: number) =>
    invoke(tools, "task_document", { artifact, task_id, start_line });
  const page = async (artifact: string, taskId?: string, startLine?: number) => {
    const result = await read(artifact, taskId, startLine);
    assert.equal(result.isError, false, result.content[0].text);
    return JSON.parse(result.content[0].text) as { content: string; total_lines: number; start_line: number;
      next?: { start_line: number; start_column?: number } };
  };

  await t.test("子任务从工具和更新通知发现父任务及发布材料", async () => {
    const result = await invoke(tools, "task_context", { view: "related" });
    assert.equal(result.isError, false, result.content[0].text);
    const related = JSON.parse(result.content[0].text) as Array<{ id: string }>;
    assert.ok(related.some(item => item.id === parent.id));
    assert.ok(related.every(item => item.id !== unrelated.id));
    const update = task.summary.cross_repository_updates.find((item: { source_task_id: string }) => item.source_task_id === parent.id);
    assert.ok(update, "子任务收到父任务发布通知");
    assert.ok(update.text.includes("task_document") && update.text.includes(parent.id) && update.text.includes(OVERALL_STORY_ARTIFACT));
  });
  await t.test("子任务的工作稿和工作台材料名读到同一份修订", async () => {
    const working = readFileSync(join(task.cwd, ".mae-flow-chain.md"), "utf8");
    for (const name of [".mae-flow-chain.md", "task-materials/chain-plan.md"]) {
      assert.equal((await page(name)).content, "1: " + working);
    }
  });
  await t.test("工作区相对路径与 Agent 直接读文件一致", async () => {
    assert.equal((await page(storyPath)).content, "1: " + readFileSync(join(task.cwd, storyPath), "utf8"));
    assert.equal((await page("story.md")).content, (await page(storyPath)).content);
  });
  await t.test("超过工作台预览上限仍可按行读父任务已发布正文", async () => {
    const start = prefixLines + 1;
    const result = await page(OVERALL_STORY_ARTIFACT, parent.id, start);
    assert.equal(result.start_line, start);
    assert.equal(result.total_lines, start);
    assert.equal(result.content, `${start}: ${tail}`);
    assert.equal((await page("story.md", parent.id, start)).content, result.content);
  });
  await t.test("一行超过单次工具回复上限时按返回位置继续，能读到行尾", async () => {
    const longLine = "库存".repeat(15000) + "行尾约定";
    writeFileSync(join(task.cwd, storyPath), longLine + "\n下一行");
    const first = await page(storyPath);
    assert.equal(first.next?.start_line, 1);
    assert.ok((first.next?.start_column ?? 0) > 1);
    const rest = await invoke(tools, "task_document", { artifact: storyPath, ...first.next });
    const second = JSON.parse(rest.content[0].text);
    assert.equal(first.content.slice(3) + second.content.slice(3), longLine + "\n2: 下一行");
    assert.equal(second.next, undefined);
  });
  await t.test("拒绝无关任务及未登记临时文件", async () => {
    const denied = await read(OVERALL_STORY_ARTIFACT, unrelated.id);
    assert.equal(denied.isError, true);
    assert.doesNotMatch(denied.content[0].text, /另一任务的设计/);
    const temporary = await read("chain-plan-check.md");
    assert.equal(temporary.isError, true);
    assert.doesNotMatch(temporary.content[0].text, /未发布的临时草稿/);
  });
});
