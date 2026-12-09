/** 拆分子任务的材料合同：自己的任务书是执行入口；整体 Chain 与用户
 * 原始需求是参考。长原文不能再把任务书挤到上下文末尾。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { createTaskServer } from "../src/server.ts";
import { readJson } from "../src/jsonBody.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { TaskService } from "../src/taskService.ts";
import { DELIVERY_CHAIN, prepareDeliveryDocument, publishDeliveryDocument, readDeliverySeed } from "../src/deliveryUnitDocuments.ts";
import { reclaimWorkspace } from "../src/workspaceReclaim.ts";

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "fixture",
  GIT_AUTHOR_EMAIL: "fixture@example.test",
  GIT_COMMITTER_NAME: "fixture",
  GIT_COMMITTER_EMAIL: "fixture@example.test",
};

function repository(root: string): string {
  const repo = join(root, "repo");
  execFileSync("git", ["init", "-q", "-b", "master", repo]);
  writeFileSync(join(repo, "README.md"), "fixture\n");
  execFileSync("git", ["-C", repo, "add", "README.md"]);
  execFileSync("git", ["-C", repo, "commit", "-q", "-m", "fixture"], {
    env: GIT_ENV,
  });
  return repo;
}

function kernel(root: string): string {
  const target = join(root, "kernel");
  mkdirSync(join(target, "scripts"), { recursive: true });
  mkdirSync(join(target, "hooks"), { recursive: true });
  mkdirSync(join(target, "flow"), { recursive: true });
  writeFileSync(join(target, "flow", "flow.json"), JSON.stringify({
    start: "config_confirm",
    steps: {
      config_confirm: { terminal: false },
      end: { terminal: true },
    },
  }));
  writeFileSync(join(target, "hooks", "dispatch.py"),
    "import sys\nsys.exit(0)\n");
  writeFileSync(join(target, "scripts", "mae-flow.py"), [
    "import json, os, sys",
    "command = sys.argv[1] if len(sys.argv) > 1 else ''",
    "if command == 'init':",
    "    with open('.mae-flow.json', 'w') as f:",
    "        json.dump({'current': 'config_confirm'}, f)",
    "if command == 'current':",
    "    print('CURRENT: 先确认当前单元配置')",
  ].join("\n"));
  return target;
}

async function until(probe: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!probe()) {
    if (Date.now() > deadline) throw new Error(`等待超时：${label}`);
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

test("子任务首屏先给任务书，内核入口指向任务书，原始长文档保持原样", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-delivery-unit-materials-"));
  const original = `# 原始需求\n\n${"很长的业务背景。".repeat(8_000)}\nORIGINAL_TAIL`;
  const unit = "# 当前单元任务书：订单接口\n\n只实现 src/api/ 下的订单接口。\n";
  const chain = "# 整体拆分方案\n\n订单页面依赖订单接口。\n";
  const model = new ScriptedModelServer([{ text: "已收到当前单元任务。" }]);
  await model.start();
  const service = new TaskService({
    dataDir,
    provider: "maeflow",
    model: "scripted-v1",
    modelsJson: model.modelsJson(),
    maxConcurrent: 1,
    host: { kernelRoot: kernel(dataDir) },
  });
  try {
    const child = service.create(original, {
      title: "订单接口交付",
      account: "alice",
      repo: repository(dataDir),
      ticket: "REQ-UNIT-1",
      baseline: "master",
      parentTaskId: "task-parent",
      internalRequirement: true,
      requirementDocumentName: "原始需求.md",
      deliveryScope: { name: "订单接口", paths: ["src/api/"] },
      deliveryUnitMaterials: { chain, unit },
    });
    await until(() => model.requests.length > 0, "子任务首轮提示词");

    assert.equal(service.get(child.id)?.requirement, original,
      "页面上的需求原文不能混入平台任务书");
    const state = (service as any).tasks.get(child.id);
    const cwd = String(state.cwd);
    assert.equal(readFileSync(join(cwd, ".mae-flow-unit.md"), "utf-8"), unit);
    assert.equal(readFileSync(join(cwd, ".mae-flow-chain.md"), "utf-8"), chain);
    assert.equal(readFileSync(join(cwd, ".mae-flow-requirement.md"), "utf-8"),
      original, "短文档或长文档都必须有独立原文文件");
    const order = JSON.parse(readFileSync(
      join(cwd, ".mae-flow-order.json"), "utf-8"));
    assert.equal(order["需求文档"], ".mae-flow-unit.md",
      "内核执行入口必须是当前单元任务书，不是整份 Chain");

    const opening = JSON.stringify(model.requests[0]);
    const entry = opening.indexOf("开发任务说明 · 阅读顺序");
    const originalPreview = opening.indexOf("# 原始需求");
    assert.ok(entry >= 0 && originalPreview > entry,
      "任务书阅读顺序必须出现在长原文预览之前");
    assert.match(opening, /先完整读取 \.mae-flow-unit\.md/);
    assert.match(opening, /后两份是背景与约束参考，不得据此擅自扩大/);
    assert.doesNotMatch(opening, /ORIGINAL_TAIL/,
      "长需求保留在文件中分段读，不把全文塞进首轮上下文");
  } finally {
    await service.cancel(service.list()[0]?.id ?? "", "test").catch(() => undefined);
    await model.stop();
  }
});

test("子任务开发主会话通过 Pi 工具读父 Story、修改本地设计，下一轮模型请求和工作台均能看到修订", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-pi-delivery-docs-"));
  const model = new ScriptedModelServer([], "scripted-v1", { textOnlyReply: "订单接口" });
  await model.start();
  const service = new TaskService({
    dataDir, provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson(),
    autoArchitecture: false, maxConcurrent: 1, host: { kernelRoot: fileURLToPath(new URL("../kernel", import.meta.url)), python: "python3" },
  });
  const server = createTaskServer(service);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const repo = repository(dataDir);
    const parent = service.create("订单系统", { account: "alice", repo, requirementAnalysisConfirmation: true });
    const published = "父任务已发布的接口约定：以订单号查询";
    service.overallStories.adoptAnalysis(parent.id, published, "alice");
    const working = ".mae-flow-chain.md";
    const artifact = "task-materials/chain-plan.md";
    const original = "订单缺失时返回空值";
    const revised = "订单缺失时返回明确错误码";
    model.script.push(
      { tool: { name: "read", input: { path: working } } },
      { tool: { name: "task_document", input: { task_id: parent.id, artifact: "task-materials/overall-story.md" } } },
      { tool: { name: "edit", input: { path: working, edits: [{ oldText: original, newText: revised }] } } },
      { tool: { name: "read", input: { path: working } } },
      { tool: { name: "task_document", input: { artifact } } },
      { text: "已核对当前设计。" },
    );
    const child = service.create("查询订单", { account: "alice", repo, baseline: "master", ticket: "ORDER-1",
      parentTaskId: parent.id, internalRequirement: true, deliveryUnitMaterials: { chain: original, unit: "实现查询接口" } });
    const requests = () => model.requests.filter(request => Array.isArray(request.tools) && request.tools.length);
    await until(() => requests().length >= model.script.length, "主会话接收全部工具结果");
    const offered = (requests()[0].tools as Array<{ name: string }>).map(tool => tool.name.toLowerCase());
    for (const name of ["read", "edit", "task_document"]) assert.ok(offered.includes(name), `首轮没有提供 ${name}`);
    function replyAfter(index: number) {
      const messages = requests()[index + 1].messages as Array<{ content: any[] }>;
      const blocks = messages.flatMap(message => Array.isArray(message.content) ? message.content : []);
      const id = `scripted-${index}`;
      assert.equal(blocks.find(block => block.type === "tool_use" && block.id === id)?.name.toLowerCase(), model.script[index].tool?.name);
      const result = blocks.find(block => block.type === "tool_result" && block.tool_use_id === id);
      assert.ok(result, `下一轮模型请求缺少 ${id} 的工具结果`);
      const text = typeof result.content === "string" ? result.content
        : result.content.map((item: { text: string }) => item.text).join("\n");
      assert.ok(!result.is_error, text);
      return text as string;
    }
    assert.equal(replyAfter(0).trim(), original);
    assert.equal(JSON.parse(replyAfter(1)).content, "1: " + published);
    replyAfter(2);
    assert.equal(replyAfter(3).trim(), revised);
    assert.equal(JSON.parse(replyAfter(4)).content, "1: " + revised);

    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const response = await fetch(`${base}/tasks/${child.id}/artifacts/${encodeURIComponent(artifact)}`);
    assert.equal(response.status, 200);
    assert.equal((await readJson<{ content: string }>(response)).content, revised);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await service.shutdown();
    await model.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

async function checkResumedDocuments(reclaimed: boolean) {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-edited-delivery-docs-"));
  const model = new ScriptedModelServer([{ text: "已读取当前设计与依赖安排。" }]);
  await model.start();
  const options = {
    dataDir, provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson(),
    host: { kernelRoot: kernel(dataDir) },
  };
  const initial = new TaskService({ ...options, maxConcurrent: 0 });
  const restored = new TaskService({ ...options, maxConcurrent: 1 });
  try {
    const repo = repository(dataDir);
    const child = initial.create("交付订单接口", {
      account: "alice", repo, ticket: "REQ-UNIT-2", baseline: "master",
      parentTaskId: "task-parent", internalRequirement: true,
      deliveryUnitMaterials: { chain: "已下发设计", unit: "初始任务书" },
    });
    const cwd = join(child.workspace, "repo");
    execFileSync("git", ["clone", "-q", repo, cwd]);
    const task = (initial as any).tasks.get(child.id);
    task.cwd = cwd;
    task.summary.dependency_adjustments = [{
      revision: "r1", at: "2026-11-27", by: "alice", released: ["task-upstream"],
      no_longer_waiting: ["task-upstream"], remaining: [], parallel: [], previous_ticket: "", ticket: child.ticket,
    }];
    (initial as any).persist(task);
    const chain = "Agent 已按批注修好的设计图";
    const unit = "责任人已补充接口验收约束";
    writeFileSync(join(cwd, ".mae-flow-chain.md"), chain);
    writeFileSync(join(cwd, ".mae-flow-unit.md"), unit);
    if (reclaimed) {
      const result = reclaimWorkspace(child.workspace, { dataDir, cwd });
      assert.ok(result.removed.includes("repo"));
      execFileSync("git", ["clone", "-q", repo, cwd]);
    }
    await initial.shutdown();
    restored.recover();
    await until(() => model.requests.length > 0, "恢复子任务的首轮提示词");
    assert.equal(readFileSync(join(cwd, ".mae-flow-chain.md"), "utf8"), chain);
    assert.equal(readFileSync(join(cwd, ".mae-flow-unit.md"), "utf8"), unit);
    assert.match(JSON.stringify(model.requests[0]), /不再等待这些任务合入：task-upstream/);
  } finally {
    await restored.shutdown();
    await initial.shutdown();
    await model.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
}

for (const reclaimed of [false, true]) {
  test(`${reclaimed ? "回收后重新克隆" : "恢复开发会话"}保留已修订的设计和任务书，当前依赖调整仍进入提示`, () => checkResumedDocuments(reclaimed));
}

test("新版仅更新未改工作稿，保留权限；已下发工作稿删除或改为软链接时不覆写", () => {
  const workspace = mkdtempSync(join(tmpdir(), "mfc-delivery-publication-"));
  const cwd = join(workspace, "code");
  mkdirSync(cwd);
  const path = join(cwd, DELIVERY_CHAIN.working);
  try {
    publishDeliveryDocument(workspace, DELIVERY_CHAIN, "r1", cwd);
    chmodSync(path, 0o640);
    const { uid, gid } = statSync(path);
    publishDeliveryDocument(workspace, DELIVERY_CHAIN, "r2", cwd);
    assert.equal(readFileSync(path, "utf8"), "r2");
    const updated = statSync(path);
    assert.equal(updated.mode & 0o777, 0o640);
    assert.deepEqual([updated.uid, updated.gid], [uid, gid]);
    writeFileSync(join(cwd, ".mae-flow-order.json"), JSON.stringify({ 需求文档: DELIVERY_CHAIN.working }));
    rmSync(path);
    publishDeliveryDocument(workspace, DELIVERY_CHAIN, "r3", cwd);
    assert.equal(readDeliverySeed(workspace, DELIVERY_CHAIN), "r3");
    assert.deepEqual(prepareDeliveryDocument(workspace, cwd, DELIVERY_CHAIN), { name: DELIVERY_CHAIN.working, missing: true });
    assert.equal(existsSync(path), false);
    symlinkSync(join(workspace, DELIVERY_CHAIN.seed), path);
    assert.throws(() => publishDeliveryDocument(workspace, DELIVERY_CHAIN, "r4", cwd), /普通文件/);
    assert.throws(() => prepareDeliveryDocument(workspace, cwd, DELIVERY_CHAIN), /普通文件/);
    assert.equal(readDeliverySeed(workspace, DELIVERY_CHAIN), "r3");
  } finally { rmSync(workspace, { recursive: true, force: true }); }
});
