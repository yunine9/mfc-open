import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ANALYSIS_REPOSITORY_CHOICES, ANALYSIS_REPOSITORY_STEP } from "../src/requirementAnalysisRepositories.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { TaskService } from "../src/taskService.ts";
import { mfcTemp } from "./mfcTmp.ts";
import { FakeTaskContainerHarness } from "./support/fakeTaskContainer.ts";

async function waitFor<T>(read: () => T | undefined): Promise<T> {
  const until = Date.now() + 12_000;
  while (Date.now() < until) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error("分析会话未到达预期待办");
}

function source(root: string, name: string): string {
  const path = join(root, name);
  mkdirSync(path);
  execFileSync("git", ["init", "-q", "-b", "master", path]);
  writeFileSync(join(path, "marker.txt"), name);
  execFileSync("git", ["-C", path, "add", "marker.txt"]);
  execFileSync("git", ["-C", path, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "fixture"]);
  return path;
}

for (const approved of [true, false]) test(`单仓正式下单先分析，补充仓需责任人${approved ? "确认" : "拒绝后沿用原范围"}`, async t => {
  const root = mfcTemp("mfc-analysis-repo-supplement-");
  const original = source(root, "initial");
  const extra = source(root, "extra");
  const url = "https://example.test/team/extra.git";
  const model = new ScriptedModelServer([
    { tool: { name: "request_analysis_repositories", input: { repositories: [url, url], reason: "已发现对方仓提供接口" } } },
    ...(approved ? [
      { tool: { name: "analysis_source", input: { repository: "2-extra", action: "list" } } },
      { tool: { name: "analysis_source", input: { repository: "2-extra", action: "search", query: "extra" } } },
      { tool: { name: "analysis_source", input: { repository: "2-extra", action: "read", path: "marker.txt" } } },
    ] : []),
    { tool: { name: "AskUserQuestion", input: { questions: [{ question: "还需要核对哪些业务信息？", options: ["继续核对", "稍后核对"], recommended: "继续核对" }] } } },
  ]);
  await model.start();
  const containers = new FakeTaskContainerHarness();
  const service = new TaskService({ dataDir: join(root, "tasks"), provider: "maeflow", model: "scripted-v1",
    modelsJson: model.modelsJson(), host: { kernelRoot: join(process.cwd(), "kernel") }, maxConcurrent: 1, autoArchitecture: false,
    isolation: { image: "fixture", containerFactory: input => {
      const container = containers.factory(input);
      return { ...container, exec: (command, cwd, options) => container.exec(command, cwd,
        command.startsWith("'python3' '-I'") ? { ...options, timeout: undefined } : options) };
    } } });
  t.after(async () => { await service.shutdown(); await model.stop(); });
  const internal = service as any;
  const clone = internal.cloneRepo.bind(internal);
  let attempts = 0;
  internal.cloneRepo = async (...args: any[]) => {
    if (args[3] !== url) return clone(...args);
    assert.equal(containers.records[0]?.stopped, true, "发布补充仓前必须停止原容器");
    if (++attempts === 1) throw new Error("模拟暂时不能访问新增仓");
    args[3] = extra;
    const target = await clone(...args);
    execFileSync("git", ["-C", target, "remote", "set-url", "origin", url]);
    return target;
  };
  const task = service.create("在不遗漏外部依赖的情况下修改接口", {
    repo: original, account: "owner", requirementAnalysisConfirmation: true,
  });
  assert.equal(task.waiting?.step, "cloud_requirement_analysis_confirm");
  assert.equal(task.requirement_analysis_requested, true);
  assert.equal(task.ticket, undefined, "正式交付的 AR 在分析后按单元收取");
  assert.equal(model.requests.length, 0);
  await service.decide(task.id, { actor: "owner", state_version: task.waiting!.state_version,
    decision: String((task.waiting!.question.questions as any[])[0].options[0]) });
  const waiting = await waitFor(() => {
    const current = service.get(task.id)!;
    if (current.status === "failed") throw new Error(current.detail);
    return current.waiting?.step === ANALYSIS_REPOSITORY_STEP ? current.waiting : undefined;
  });
  const tools = (model.requests[0].tools as Array<{ name: string }>).map(tool => tool.name);
  assert.ok(tools.includes("request_analysis_repositories"));
  assert.ok(tools.includes("analysis_source"));
  assert.ok(!tools.includes("task_control") && !tools.includes("task_pipeline"), "分析阶段没有交付写操作");
  assert.deepEqual(service.get(task.id)?.repositories, [original]);
  assert.deepEqual(waiting.question.repositories, [url]);
  assert.equal(attempts, 0, "确认前不克隆新增仓");
  const state = internal.tasks.get(task.id);
  const context = join(state.cwd, ".mae-flow-work", task.id, "draft.txt");
  writeFileSync(context, "已有分析");
  const decision = { waiting_id: waiting.waiting_id, state_version: waiting.state_version,
    decision: ANALYSIS_REPOSITORY_CHOICES[approved ? 0 : 1] };
  await assert.rejects(service.decide(task.id, { ...decision, actor: "collaborator" }), /只有主责任人/);
  const checkout = join(state.cwd, "2-extra");
  if (approved) {
    await assert.rejects(service.decide(task.id, { ...decision, actor: "owner" }), /暂时不能访问/);
    assert.deepEqual(service.get(task.id)?.repositories, [original], "克隆失败时保留原清单和待办");
    const persist = internal.persist.bind(internal);
    internal.persist = (task: typeof state, strict?: boolean) => {
      if (strict && task.summary.repositories?.includes(url)) {
        internal.persist = persist;
        throw new Error("模拟仓库清单写入失败");
      }
      return persist(task, strict);
    };
    await assert.rejects(service.decide(task.id, { ...decision, actor: "owner" }), /仓库清单写入失败/);
    assert.deepEqual(service.get(task.id)?.repositories, [original]);
    assert.ok(existsSync(checkout));
  }
  await service.decide(task.id, { ...decision, actor: "owner" });
  await waitFor(() => {
    const next = service.get(task.id)?.waiting;
    return next && next.waiting_id !== waiting.waiting_id ? next : undefined;
  });
  assert.equal(readFileSync(context, "utf8"), "已有分析");
  assert.equal(service.list().length, 1);
  assert.deepEqual(service.get(task.id)?.repositories, approved ? [original, url] : [original]);
  if (approved) {
    assert.equal(attempts, 2, "清单落盘失败后复用已经准备好的仓库");
    assert.equal(readFileSync(join(checkout, "marker.txt"), "utf8"), "extra");
    assert.equal(containers.records.length, 2);
    assert.ok(containers.records[1].volumes.includes(`${checkout}:${checkout}:ro`));
    assert.equal(containers.records[1].commands.filter(command => command.startsWith("'python3' '-I'")).length, 3);
    const toolResults = JSON.stringify(model.requests.at(-1)?.messages);
    assert.match(toolResults, /marker\.txt/);
    assert.match(toolResults, /1: extra/);
    assert.equal(execFileSync("git", ["-C", checkout, "config", "--get", "remote.origin.pushurl"], { encoding: "utf8" }).trim(), "/dev/null/mae-flow-readonly");
    assert.ok(model.requests.some(request => JSON.stringify(request).includes("已补充以下只读候选仓")));
  } else {
    assert.equal(existsSync(checkout), false);
    assert.equal(containers.records.length, 1);
    assert.equal(containers.records[0].stopped, false);
  }
  await service.cancel(task.id, "owner");
});
