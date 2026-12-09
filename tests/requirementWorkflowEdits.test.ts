import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { TaskService } from "../src/taskService.ts";
import { mfcTemp } from "./mfcTmp.ts";

test("澄清阶段的源码编辑成功，告警随工具结果回给模型；重复编辑不重复提示", async () => {
  const root = mfcTemp("mfc-requirement-workflow-edits-");
  const repo = join(root, "repo");
  execFileSync("git", ["init", "-q", "-b", "master", repo]);
  writeFileSync(join(repo, "main.ts"), "export const color = 'red';\n");
  execFileSync("git", ["-C", repo, "add", "main.ts"]);
  execFileSync("git", ["-C", repo, "-c", "user.name=Workflow Test", "-c", "user.email=workflow@test.invalid", "commit", "-qm", "initial"]);
  let cwd: string;
  const edit = (oldText: string, newText: string) => ({ tool: { name: "edit", input: {
    path: "main.ts", edits: [{ oldText, newText }],
  } } });
  const model = new ScriptedModelServer([
    { tool: { name: "write", input: { path: "clarification.md", content: "范围已确认" } } },
    edit("does not exist", "also does not exist"),
    edit("'red'", "'blue'"),
    edit("'blue'", "'green'"),
    { tool: { name: "write", input: { path: "added.cpp", content: "int first() { return 1; }\n" } } },
    edit("'green'", "'purple'"),
    { text: "本轮编辑完成。" },
  ], "scripted-v1", { linear: true, textOnlyReply: "颜色修改", beforeScene: ({ index }) => {
    const step = ({ 0: "grill", 4: "story", 5: "build" } as Record<number, string>)[index];
    if (!step) return;
    // 用真实内核状态格式布置任务现场，Agent 只通过标准工具编辑业务文件。
    const path = join(cwd, ".mae-flow.json");
    const state = JSON.parse(readFileSync(path, "utf-8"));
    state.current = step;
    state.choices = { ...state.choices, workflow: "full" };
    writeFileSync(path, JSON.stringify(state));
  } });
  await model.start();
  const service = new TaskService({
    dataDir: join(root, "tasks"), provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson(),
    host: { repoPath: repo, kernelRoot: fileURLToPath(new URL("../kernel", import.meta.url)), python: "python3" },
  });
  try {
    const task = service.create("修改颜色", { account: "dev", lane: "完整开发", ticket: "REQ-607" });
    cwd = join(task.workspace, "repo");
    const path = join(task.workspace, "events.jsonl");
    const workflowRequests = () => model.requests.filter(request => (request.tools as unknown[])?.length);
    const deadline = Date.now() + 10_000;
    while (workflowRequests().length < 7 && Date.now() < deadline) {
      if (service.get(task.id)?.status === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const requests = workflowRequests();
    assert.equal(requests.length, 7, String(service.get(task.id)?.detail ?? "会话未完成"));
    assert.equal(readFileSync(join(cwd, "main.ts"), "utf-8"), "export const color = 'purple';\n");
    assert.ok(existsSync(join(cwd, "clarification.md")));
    assert.ok(existsSync(join(cwd, "added.cpp")));
    const finished = new EventLog(path).replay().filter((event) => event.kind === "tool_finished"
      && (event.payload.name === "Write" || event.payload.name === "Edit"));
    const warned = finished.filter((event) => String(event.payload.result).includes("流程进度待对齐"));
    assert.deepEqual(warned.map((event) => event.payload.call_id), ["scripted-2", "scripted-4"]);
    assert.ok(warned.every((event) => event.payload.is_error === false));
    const afterFirstEdit = JSON.stringify(requests[3]?.messages);
    assert.match(afterFirstEdit, /流程进度待对齐.*grill.*current/);
    assert.match(JSON.stringify(requests[5]?.messages), /流程进度待对齐.*story.*current/);
  } finally {
    await service.shutdown();
    await model.stop();
  }
});
