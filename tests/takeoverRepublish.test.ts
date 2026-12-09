import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readDeveloperAssistant, writeDeveloperAssistant } from "../src/developerAssistant.ts";
import { beginDeveloperAssistantHandoff, captureDeveloperAssistantWorktree, inspectDeveloperAssistantAvailability } from "../src/developerAssistantHandoff.ts";
import { FakeGitPlatform } from "../src/gitPlatform.ts";
import { buildService, deliveryModel, git, KERNEL_ROOT, makeSourceRepo, until, walkScript } from "./delivery.helpers.ts";

test("交回接手期间的修改，正式推送新提交后重启只查询新流水线", async t => {
  const root = mkdtempSync(join(tmpdir(), "mfc-return-republish-"));
  const source = makeSourceRepo();
  const data = join(root, "tasks");
  const platform = new FakeGitPlatform();
  platform.initBare(source, root);
  git(platform.barePath, "config", "core.logAllRefUpdates", "true");
  platform.nextPipelineStatus = "running";
  await platform.start();
  const requests: { method: string; sha: string | null }[] = [];
  const server = (platform as unknown as { server: Server }).server;
  server.on("request", req => {
    const url = new URL(req.url!, platform.baseUrl);
    if (url.pathname.startsWith("/pipeline/")) requests.push({ method: req.method!, sha: url.searchParams.get("sha") });
  });
  const model = deliveryModel([...walkScript(),
    { tool: { name: "bash", input: { command: "cat a.txt" } } },
    { text: "已检查接手期间的修改，可继续验证。" },
  ], data, { linear: true });
  await model.start();
  const service = buildService(platform, data, model.modelsJson(), { pollIntervalMs: 100 });
  const monitorPushes = (instance: typeof service) =>
    t.mock.method(instance as unknown as { pushFromHost: (...args: unknown[]) => unknown }, "pushFromHost");
  const beforePushes = monitorPushes(service);
  let restored: ReturnType<typeof buildService> | undefined;
  t.after(async () => {
    await restored?.shutdown();
    await service.shutdown();
    await model.stop();
    await platform.stop();
    rmSync(root, { recursive: true, force: true });
    rmSync(source, { recursive: true, force: true });
  });
  const task = service.create("交付 REQ9 并接手修改", { ticket: "REQ9", account: "alice" });
  await until(() => service.get(task.id)?.delivery?.pipeline === "running", "第一次推送开始验证");
  const first = service.get(task.id)!.delivery!.git_push!;
  const mr = service.get(task.id)!.delivery!.mr_url;
  assert.ok(mr);
  assert.equal(git(platform.barePath, "rev-parse", first.ref), first.sha);
  assert.equal(git(platform.barePath, "show", first.sha + ":a.txt"), "change");
  await service.pause(task.id, "alice");
  const cwd = (service as unknown as { tasks: Map<string, { cwd: string }> }).tasks.get(task.id)!.cwd;
  // 从助手已取得工作区的记录开始，责任人的改动通过真实交回接口交给主任务。
  const handoff = beginDeveloperAssistantHandoff(undefined, inspectDeveloperAssistantAvailability(cwd, KERNEL_ROOT), captureDeveloperAssistantWorktree(cwd));
  writeDeveloperAssistant(task.workspace, { state: "ready", messages: [], handoff });
  writeFileSync(join(cwd, "a.txt"), "接手期间修改\n");
  const returned = await service.returnDeveloperAssistant(task.id, "alice");
  assert.equal(returned.delivery?.sha, undefined);
  assert.equal(returned.delivery?.mr_url, mr);
  const history = () => readDeveloperAssistant(task.workspace).handoff?.previous_publication;
  assert.equal(history()?.git_push?.sha, first.sha);
  await until(() => {
    const current = service.get(task.id)?.delivery;
    return !!current?.sha && current.sha !== first.sha && current.pipeline === "running";
  }, "主任务提交和推送交回的修改，开始正式验证");
  const second = service.get(task.id)!.delivery!.sha!;
  assert.equal(service.get(task.id)!.status, "verifying");
  assert.equal(service.get(task.id)!.delivery!.pipeline_background, false);
  assert.equal(git(platform.barePath, "rev-parse", first.ref), second);
  assert.equal(git(platform.barePath, "show", second + ":a.txt"), "接手期间修改");
  assert.equal(git(platform.barePath, "rev-parse", second + "^"), first.sha);
  await service.shutdown();
  assert.equal(beforePushes.mock.callCount(), 2);
  const afterRestart = requests.length;
  restored = buildService(platform, data, {}, { pollIntervalMs: 30 });
  const resumedPushes = monitorPushes(restored);
  assert.equal(restored.recover().restored, 1);
  platform.finishPipeline(first.sha, "failed");
  platform.finishPipeline(second, "success");
  await until(() => restored!.get(task.id)?.status === "await_merge", "重启后只核实新提交");
  const settled = restored.get(task.id)!.delivery!;
  assert.equal(settled.sha, second);
  assert.equal(settled.attested, "PASS@" + second.slice(0, 12));
  assert.equal(settled.mr_url, mr);
  assert.equal(history()?.git_push?.sha, first.sha);
  assert.equal(history()?.pipeline, "running");
  assert.equal(platform.mergeRequests.length, 1);
  assert.deepEqual(platform.pipelines.map(run => run.sha), [first.sha, second]);
  assert.equal(resumedPushes.mock.callCount(), 0);
  assert.equal(requests.filter(req => req.method === "POST").length, 2);
  const resumed = requests.slice(afterRestart);
  assert.ok(resumed.length > 0);
  assert.ok(resumed.every(req => req.method === "GET" && req.sha === second), JSON.stringify(resumed));
  assert.deepEqual(git(platform.barePath, "reflog", "show", "--format=%H", first.ref).split("\n"), [second, first.sha]);
});
