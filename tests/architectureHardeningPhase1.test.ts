import { readTaskDemoSnapshot } from "../src/taskDemoSnapshot.ts";
import type { TaskSummary } from "../src/taskSummary.ts";

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { healPlatformToolGitignoreDirt } from "../src/codecheckArtifacts.ts";
import { taskContainerHostGatewayArgs } from "../src/containerRuntime.ts";
import { taskDiagramTool } from "../src/taskDiagramCheck.ts";
import { captureOriginalMr } from "../src/taskFinalMr.ts";
import { missingFeedbackResults, readTaskFeedbackReceipt, writeTaskFeedbackResult } from "../src/taskFeedbackReceipt.ts";

function directory(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mfc-hardening-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("Linux bridge maps the Docker host gateway only when explicitly enabled", () => {
  assert.deepEqual(taskContainerHostGatewayArgs("bridge", true, "linux"), [
    "--add-host=host.docker.internal:host-gateway",
  ]);
  assert.deepEqual(taskContainerHostGatewayArgs("bridge", false, "linux"), []);
  assert.deepEqual(taskContainerHostGatewayArgs("bridge", undefined, "linux"), []);
  assert.deepEqual(taskContainerHostGatewayArgs("bridge", undefined, "darwin"), []);
  assert.deepEqual(taskContainerHostGatewayArgs("none", undefined, "linux"), []);
});

test("#680 migrates known Git ignore rules without touching staged or business changes", t => {
  const repo = directory(t);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  const path = join(repo, ".gitignore");
  const original = "*.log\ncoverage/\n";
  writeFileSync(path, original);
  git("add", ".gitignore");
  git("-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-qm", "Add business rules");
  writeFileSync(path, "*.log\n.codecheckcli\ncoverage/\n.mae-flow*\n");
  assert.equal(healPlatformToolGitignoreDirt(repo), true);
  assert.equal(readFileSync(path, "utf8"), original);
  const exclude = join(repo, ".git", "info", "exclude");
  const local = readFileSync(exclude, "utf8");
  assert.match(local, /^\.codecheckcli$/m);
  assert.match(local, /^\.mae-flow\*$/m);
  assert.equal(healPlatformToolGitignoreDirt(repo), false);
  assert.equal(readFileSync(exclude, "utf8"), local);
  const business = original + ".codecheckcli/\nusers/\n";
  writeFileSync(path, business);
  assert.equal(healPlatformToolGitignoreDirt(repo), false);
  assert.equal(readFileSync(path, "utf8"), business);
  const staged = original + ".codecheckcli/\n";
  writeFileSync(path, staged);
  git("add", ".gitignore");
  assert.equal(healPlatformToolGitignoreDirt(repo), false);
  assert.equal(git("show", ":.gitignore"), staged);
});

test("#682 the first valid MR after a correction becomes the initial MR", t => {
  const old = "https://code.example/mr/1";
  const fresh = "https://code.example/mr/2";
  const head = "b".repeat(40);
  const summary = {
    workspace: directory(t), delivery: { initial_mr: { url: old, head: "a".repeat(40) } },
    ticket_correction: { id: "change-1", old_ticket: "AR123", ticket: "AR456", title: "修正单号",
      actor: "owner", state: "completed" as const, message: "已纠正", at: new Date().toISOString(), closed_mr_url: old },
  };
  assert.deepEqual(captureOriginalMr(summary, fresh, head), { url: fresh, head });
  summary.delivery.initial_mr = { url: fresh, head };
  assert.deepEqual(captureOriginalMr(summary, fresh, "c".repeat(40)), { url: fresh, head });
});

test("#691 receipt reader accepts legacy files, separates field errors and writes complete results", t => {
  const path = join(directory(t), "receipt.json");
  const receipt = { path, batchId: "batch-one", items: [{
    id: "item-one", source: "scope", source_id: "note-one", source_revision: 0,
    kind: "code", summary: "核对行为", verification: "owner",
  }] };
  const write = (value: unknown) => writeFileSync(path, JSON.stringify(value));
  const result = { id: "item-one", status: "explained", summary: "已核对" };
  write({ batch_id: receipt.batchId, results: [result] });
  assert.deepEqual(readTaskFeedbackReceipt(receipt).results, [{ ...result, evidence: undefined }]);
  write({ results: [result] });
  assert.deepEqual(readTaskFeedbackReceipt(receipt).problems, ["旧回执缺少 batch_id，期望 batch-one"]);
  write({ batch_id: receipt.batchId, results: {} });
  assert.deepEqual(readTaskFeedbackReceipt(receipt).problems, ["旧回执的 results 缺失或不是数组"]);
  write({ batch_id: receipt.batchId, results: [{ ...result, status: "invalid" }] });
  const invalid = readTaskFeedbackReceipt(receipt);
  assert.match(invalid.problems.join(), /item-one 的 status/);
  assert.deepEqual(missingFeedbackResults(receipt, invalid.results), ["item-one"]);
  writeTaskFeedbackResult(receipt, { feedback_id: result.id, status: result.status, summary: result.summary });
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), {
    schema: "mae-flow-feedback-results/1", batch_id: receipt.batchId, results: [result],
  });
});

test("the PlantUML tool gives guidance for semantic JSON without opening or rendering it", async () => {
  const tool = taskDiagramTool(() => assert.fail("A JSON file must not be read by the Markdown tool"));
  const result = await tool.execute("json", { artifact: "architecture.semantic.json" }, undefined, undefined, {} as never);
  assert.equal(result.isError, undefined);
  const content = result.content[0]!;
  assert.equal(content.type, "text");
  assert.match(content.text, /JSON 架构语义文件落盘后由宿主自动编译校验/);
});

test("host startup requires an image unless the demo is local and explicitly opts out", t => {
  const root = directory(t);
  const models = join(root, "models.json");
  writeFileSync(models, JSON.stringify({ providers: { test: { api: "openai-completions",
    baseUrl: "http://127.0.0.1:1", apiKey: "fixture", models: [{ id: "test", contextWindow: 8192 }] } } }));
  for (const [allow, args] of [
    ["0", []],
    ["1", ["--host", "0.0.0.0"]],
    ["1", ["--models", models, "--provider", "test", "--model", "test"]],
  ] as const) {
    const result = spawnSync(process.execPath, ["--import", "tsx", "src/serve.ts", "--kernel-mode",
      "--platform", "http://127.0.0.1:1", "--data", root, "--port", "0", ...args], {
      encoding: "utf8", timeout: 30_000, env: { ...process.env, MFC_AGENT_ENGINE: "icode", MFC_ALLOW_UNISOLATED_ICODE: allow },
    });
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /内核模式要求统一任务容器.*--isolate-image/);
  }
});

test("demo snapshots map both old phase names to the canonical phase list", async t => {
  const root = directory(t);
  const pulse = join(root, "panel-pulse.js");
  const task: TaskSummary = { id: "task-1", title: "词表兼容测试", requirement: "", status: "paused",
    workspace: root, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  const source = {
    options: { dataDir: root, provider: "test", model: "test", modelsJson: {} },
    storedTaskSummary: () => task, panelFile: () => pulse, artifactRoot: () => root, readDisplayEvents: async () => [],
  };
  for (const [phase, expected] of [["Spec定义", "定规格"], ["需求分析", "启动"]]) {
    writeFileSync(pulse, `window.__panelPulse=${JSON.stringify({ phase, revision: 1 })};`);
    const snapshot = await readTaskDemoSnapshot(source, task.id);
    assert.equal(snapshot.task.progress?.current_phase, expected);
    assert.equal(snapshot.task.progress?.phases[snapshot.task.progress.current_index], expected);
  }
});
