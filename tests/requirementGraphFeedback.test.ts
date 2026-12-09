import { test, type TestContext } from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TaskService } from "../src/taskService.ts";
import { storyArtifacts, writeStoryArtifacts } from "./requirementGraphFixture.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { REQUIREMENT_ASSESSMENT_EXAMPLE, REQUIREMENT_UNIT_EXAMPLE } from "../src/requirementProjection.ts";

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "mfc-graph-feedback-"));
  const logs: string[] = [];
  const service = new TaskService({ autoArchitecture: false, dataDir: dir,
    provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0,
    host: { kernelRoot: join(dir, "no-kernel") }, log: message => logs.push(message) });
  const parent = service.create("分析需求", { repos: [join(dir, "repo")],
    requirementAnalysis: true, account: "owner", ticket: "REQ1" });
  const internal = service as any, state = internal.tasks.get(parent.id);
  state.cwd = join(parent.workspace, "repositories");
  state.summary.status = "running";
  state.summary.waiting = undefined;
  const definition = { repository_assessments: [{ name: "repo", url: parent.repositories![0],
    outcome: "change_required", reason: "需要实现" }],
    repositories: [{ id: "unit", name: "模块", url: parent.repositories![0], responsibility: "完整实现" }], dependencies: [] };
  const directory = join(state.cwd, ".mae-flow-work", "REQ1");
  const artifacts = writeStoryArtifacts(directory, "REQ1", "# 设计\n完整需求。\n", definition);
  const graphPath = join(directory, "requirement-graph.json");
  const steers: string[] = [];
  state.driver = { steer: async (message: string) => { steers.push(message); }, dispose() {} };
  t.after(async () => {
    state.driver = undefined;
    await service.shutdown();
    rmSync(dir, { recursive: true, force: true });
  });
  const write = (value: unknown) => writeFileSync(graphPath, JSON.stringify(value));
  const refresh = () => { internal.refreshRequirementGraph(state); return state.summary.requirement_graph; };
  return { dir, service, internal, state, parent, directory, graphPath, artifacts, steers, logs, write, refresh };
}

test("草稿的校验记录所有缺失字段，修正后恢复，全程不打断分析", t => {
  const f = fixture(t);
  f.write({ nodes: [], edges: [] });
  assert.equal(f.refresh().projection_state, "invalid");
  assert.equal(f.steers.length, 0);
  for (const field of ["plan_revision", "repository_assessments", "repositories", "dependencies", "story_sha256"])
    assert.ok(f.state.summary.requirement_graph.projection_error.includes(field), field);
  writeFileSync(f.graphPath, f.artifacts.graph);
  assert.equal(f.refresh().projection_state, "ready");
  assert.equal(f.refresh().projection_error, undefined);
  assert.equal(f.steers.length, 0);
  assert.equal(readFileSync(join(f.directory, "story.md"), "utf8"), f.artifacts.chain);
});

test("举卡已返回坏图的修正原因，页面读取不再重复插话", async t => {
  const f = fixture(t);
  f.write({ nodes: [], edges: [] });
  const response = await f.internal.beforeReviewQuestion(f.state, {
    questions: [{ question: "确认方案？", options: ["需要修改", "确认方案"] }],
  });
  assert.match(response, /方案确认卡未发送.*repository_assessments/s);
  assert.equal(f.service.get(f.parent.id)?.requirement_graph?.projection_state, "invalid");
  assert.deepEqual(f.steers, []);
});

for (const inactive of ["no-driver", "waiting_for_human", "paused", "canceled", "completed", "failed"])
  test(`${inactive} 时不注入，错误仍可落盘`, t => {
    const f = fixture(t);
    if (inactive === "no-driver") f.state.driver = undefined;
    else f.state.summary.status = inactive;
    f.write({});
    assert.doesNotThrow(f.refresh);
    f.internal.persist(f.state);
    const saved = JSON.parse(readFileSync(join(f.parent.workspace, "task.json"), "utf8"));
    assert.equal(saved.summary.requirement_graph.projection_state, "invalid");
    assert.match(saved.summary.requirement_graph.projection_error, /plan_revision/);
    assert.equal(f.steers.length, 0);
  });

test("反复保存半成品只更新校验结果，状态不变不重复记录日志", t => {
  const f = fixture(t);
  for (const value of [{}, { nodes: [] }, { nodes: [], edges: [] }]) {
    f.write(value);
    assert.equal(f.refresh().projection_state, "invalid");
    f.refresh();
  }
  assert.equal(f.logs.filter(message => message.includes("模块依赖图不可用")).length, 1);
  assert.deepEqual(f.steers, []);
});

test("JSON 解析失败仅反馈一条错误，null/数组根值也能反馈修复", t => {
  const f = fixture(t);
  writeFileSync(f.graphPath, "{");
  assert.equal(f.refresh().projection_error, "requirement-graph.json 文件不是合法 JSON");
  assert.deepEqual(f.steers, []);
  writeFileSync(f.graphPath, f.artifacts.graph); f.refresh();
  for (const value of [null, []]) {
    f.write(value);
    assert.match(f.refresh().projection_error, /必须是 JSON 对象/);
  }
});

test("逐项及交叉校验汇总非法值、仓库、重复 id、排查结论及依赖错误", t => {
  const f = fixture(t), graph = JSON.parse(f.artifacts.graph);
  const assessment = graph.repository_assessments[0], unit = graph.repositories[0];
  graph.repository_assessments = [null, { ...assessment, outcome: "unknown", reason: "" },
    { ...assessment, outcome: "no_change" }, { ...assessment, url: "not-ordered" }];
  graph.repositories = [null, unit, { ...unit, url: "not-ordered", responsibility: "" }];
  graph.dependencies = [null, { dependent: "unit", prerequisite: "unit", reason: "循环" },
    { dependent: "unit", prerequisite: "unknown", reason: "未知" }];
  f.write(graph);
  const result = f.refresh();
  assert.equal(f.steers.length, 0);
  for (const problem of ["outcome 值", "缺 reason", "未下单的仓库", "重复的排查结论", "id 重复",
    "不是下单仓库地址", "缺少 responsibility", "无需修改，却生成了模块交付单元", "依赖关系包含未知模块、自依赖或缺少原因"])
    assert.ok(result.projection_error.includes(problem), problem);
});

test("单项契约错误的用户文案保持原样", t => {
  const f = fixture(t);
  const cases: Array<[string, string]> = [
    ["plan_revision", "requirement-graph.json 缺少合法的 plan_revision"],
    ["story_sha256", "requirement-graph.json 缺少合法的设计摘要（story_sha256 / 旧 chain_sha256）"],
    ["dependencies", "缺少 dependencies；没有硬依赖时也必须明确写空数组"],
  ];
  for (const [field, expected] of cases) {
    writeFileSync(f.graphPath, f.artifacts.graph); f.refresh();
    const graph = JSON.parse(f.artifacts.graph); delete graph[field]; f.write(graph);
    assert.equal(f.refresh().projection_error, expected);
  }
});

for (const conflict of ["sealed-review", "sealed-revision", "replay", "legacy", "revision-mismatch", "digest-mismatch"])
  test(`流程冲突 ${conflict} 保留原文案且不反馈修文件`, t => {
    const f = fixture(t);
    f.refresh();
    const graph = JSON.parse(f.artifacts.graph);
    let expected: RegExp;
    if (conflict.startsWith("sealed")) {
      const waiting = f.state.humanGate.createWaiting({ taskId: f.parent.id, step: "requirement-analysis",
        callId: "review", questionInput: { questions: [{ question: "确认方案？", options: ["需要修改", "确认并生成任务"] }] } });
      f.state.summary.status = "waiting_for_human"; f.state.summary.waiting = waiting;
      assert.equal(f.internal.sealRequirementGraphReview(f.state, waiting), true);
      graph.repositories[0].responsibility += "新内容";
      // 即使同时写坏 schema，流程冲突也不能变成自动改写指令。
      delete graph.repository_assessments;
      if (conflict === "sealed-revision") {
        f.state.summary.status = "running"; f.state.summary.waiting = undefined;
      }
      expected = conflict === "sealed-review" ? /送审中的版本 r1 已发生变化/ : /版本 r1 已经送审，产物内容不能原地改写/;
    } else if (conflict === "replay") {
      f.state.summary.requirement_graph.reviewed_plan_revisions = ["r1"];
      expected = /版本号 r1 已经送审过，不能重复使用/;
    } else if (conflict === "legacy") {
      writeFileSync(join(f.directory, "story.md"), "# 旧方案\n");
      delete graph.plan_revision; delete graph.story_sha256;
      expected = /机读依赖图仍是旧格式/;
    } else if (conflict === "revision-mismatch") {
      graph.plan_revision = "r2"; expected = /设计文档版本 r1 与机读图版本 r2 不一致/;
    } else {
      graph.story_sha256 = "a".repeat(64); expected = /设计文档内容已经变化，但机读依赖图还没有同步更新/;
    }
    f.write(graph);
    assert.match(f.refresh().projection_error, expected);
    assert.equal(f.steers.length, 0);
  });

for (const invalid of ["缺少排查结论", "错误的依赖字段"])
  test(`回合结束后只让模型修正方案内容：${invalid}`, async t => {
    const f = fixture(t);
    f.refresh();
    const graph = JSON.parse(f.artifacts.graph);
    if (invalid === "缺少排查结论") delete graph.repository_assessments;
    else graph.dependencies = {};
    f.write(graph);
    assert.equal(f.refresh().projection_state, "invalid");
    const field = invalid === "缺少排查结论" ? "repository_assessments" : "dependencies";
    const continuations: string[] = [];
    Object.assign(f.state.driver, {
      takeUndeliveredSteers: () => [], finalReply: () => "仍然结束",
      continueWith: async (message: string) => {
        continuations.push(message);
        return { status: "turn_finished" };
      },
    });
    await f.internal.settleTurn(f.state, Promise.resolve({ status: "turn_finished" }));
    assert.equal(continuations.length, 1);
    const prompt = continuations[0];
    assert.ok(prompt.includes(field), "指出实际需要改正的字段");
    assert.doesNotMatch(prompt, /64位十六进制|实际字节的 SHA-256/);
    assert.ok(prompt.includes(REQUIREMENT_ASSESSMENT_EXAMPLE));
    assert.ok(prompt.includes(REQUIREMENT_UNIT_EXAMPLE));
    assert.equal(f.state.summary.status, "failed");
    assert.ok(f.state.summary.detail.includes(field));

  });

test("合法草稿在普通澄清、宿主操作或收到用户补充时保持可修改", async t => {
  const f = fixture(t);
  const clarification = f.state.humanGate.createWaiting({ taskId: f.parent.id, step: "requirement-analysis",
    callId: "clarification", questionInput: { purpose: "clarification", questions: [{ question: "实际调用方是谁？", options: ["A", "B"] }] } });
  await f.internal.settleTurn(f.state, Promise.resolve({ status: "waiting_for_human", waiting: clarification }));
  assert.equal(f.state.summary.requirement_graph.projection_state, "ready");
  assert.equal(f.state.summary.requirement_graph.review_snapshot, undefined);
  f.state.humanGate.resolve(clarification.waiting_id, { stateVersion: 1, decision: "A" });
  f.state.summary.waiting = undefined;
  f.state.summary.status = "running";
  f.internal.finishHostAction = async () => true;
  await f.internal.settleTurn(f.state, Promise.resolve({ status: "turn_finished", reason: "end_turn" }));
  assert.deepEqual(f.state.humanGate.pending(), []);
  let messages = ["还有一个验收条件"];
  f.internal.finishHostAction = async () => false;
  f.state.driver.takeUndeliveredSteers = () => messages.splice(0);
  f.state.driver.continueWith = async (message: string) => {
    assert.equal(message, "还有一个验收条件");
    f.internal.finishHostAction = async () => true;
    return { status: "turn_finished", reason: "end_turn" };
  };
  await f.internal.settleTurn(f.state, Promise.resolve({ status: "turn_finished", reason: "end_turn" }));
  assert.deepEqual(f.state.humanGate.pending(), []);
  assert.equal(f.state.summary.requirement_graph.review_snapshot, undefined);
});

test("读取任务和检视页面不会发起方案确认或打断 Agent", t => {
  const f = fixture(t);
  f.write({});
  const previous = f.state.summary.requirement_graph.projection_state;
  assert.equal(f.service.get(f.parent.id)!.requirement_graph!.projection_state, previous);
  assert.equal(f.service.listCards()[0].requirement_graph!.projection_state, previous);
  assert.equal(f.refresh().projection_state, "invalid");
  assert.deepEqual(f.steers, []);
  assert.deepEqual(f.state.humanGate.pending(), []);
});

for (const interruptedSave of [false, true]) test(`正常结束产生唯一方案卡，重启保留相同待办与原始结论（中断写任务状态 ${interruptedSave}）`, async t => {
  const f = fixture(t);
  f.state.driver.takeUndeliveredSteers = () => [];
  f.state.driver.finalReply = () => "复用现有模块即可交付。";
  f.internal.persist(f.state);
  const path = join(f.parent.workspace, "task.json"), before = readFileSync(path);
  await f.internal.settleTurn(f.state, Promise.resolve({ status: "turn_finished", reason: "end_turn" }));
  const waiting = f.state.summary.waiting;
  assert.equal(waiting.preface, "复用现有模块即可交付。");
  assert.match(waiting.question.questions[0].question, /本任务继续开发「模块」/);
  assert.equal(f.state.summary.requirement_graph.review_snapshot.waiting_id, waiting.waiting_id);
  if (interruptedSave) writeFileSync(path, before);
  const restored = new TaskService({ autoArchitecture: false, dataDir: f.dir,
    provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  try {
    restored.recover();
    const parent = restored.get(f.parent.id)!;
    assert.equal(parent.status, "waiting_for_human", parent.detail);
    assert.equal(parent.waiting?.waiting_id, waiting.waiting_id);
    assert.equal(parent.requirement_graph?.review_snapshot?.waiting_id, waiting.waiting_id);
    assert.equal((restored as any).tasks.get(f.parent.id).humanGate.all().length, 1);
  } finally { await restored.shutdown(); }
});

for (const failure of ["回合结束前旧格式", "回合结束前字段缺失", "举卡时版本冲突", "举卡时依赖成环"] as const) test(`真实 Pi 会话：${failure}，送审时补齐版本或指出方案问题`, async t => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-graph-feedback-session-"));
  const repo = join(dir, "repo");
  execFileSync("git", ["init", "-q", "-b", "master", repo]);
  execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"]);
  const unit = { id: "unit", name: "模块", url: repo, responsibility: "完整实现" };
  const artifacts = storyArtifacts("# 设计\n完整需求。\n", {
    repository_assessments: [{ name: "repo", url: repo, outcome: "change_required", reason: "需要实现" }],
    repositories: [unit], dependencies: [],
  });
  const legacy = failure === "回合结束前旧格式";
  const badGraph = legacy ? { repository_assessments: JSON.parse(artifacts.graph).repository_assessments, repositories: [unit], dependencies: [] }
    : failure === "回合结束前字段缺失" ? { nodes: [], edges: [] }
    : failure === "举卡时版本冲突" ? { ...JSON.parse(artifacts.graph), plan_revision: "r2" }
    : { ...JSON.parse(artifacts.graph), repositories: [unit, { ...unit, id: "unit2" }], dependencies: [
      { dependent: "unit", prerequisite: "unit2", reason: "需要先实现接口" },
      { dependent: "unit2", prerequisite: "unit", reason: "需要先实现功能" },
    ] };
  const story = ".mae-flow-work/REQ1/story.md", graph = ".mae-flow-work/REQ1/requirement-graph.json";
  const submitForReview = { tool: { name: "AskUserQuestion", input: { questions: [{ question: "确认方案？", options: ["需要修改", "确认方案"], recommended: "确认方案" }] } } };
  const model = new ScriptedModelServer([
    { tool: { name: "bash", input: { command: `cat > ${story} <<'STORY'\n${legacy ? "# 旧方案\n" : artifacts.chain}STORY\ncat > ${graph} <<'GRAPH'\n${JSON.stringify(badGraph)}\nGRAPH` } } },
    failure.startsWith("回合结束前") ? { text: "分析结束。" } : submitForReview,
    { tool: { name: "bash", input: { command: (legacy ? `cat > ${story} <<'STORY'\n${artifacts.chain}STORY\n` : "") + `cat > ${graph} <<'GRAPH'\n${artifacts.graph}\nGRAPH` } } },
    { text: "已修正机读图。" },
  ], "scripted-v1", { linear: true });
  await model.start();
  const logs: string[] = [];
  const service = new TaskService({ autoArchitecture: false, dataDir: dir,
    provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson(), maxConcurrent: 1,
    host: { kernelRoot: join(dir, "no-kernel") }, log: message => logs.push(message) });
  t.after(async () => { await service.shutdown(); await model.stop(); rmSync(dir, { recursive: true, force: true }); });
  const parent = service.create("分析完整需求", { repos: [repo], requirementAnalysis: true, account: "owner", ticket: "REQ1" });
  const state = (service as any).tasks.get(parent.id);
  const deadline = Date.now() + 20_000;
  while (state.summary.status !== "waiting_for_human") {
    assert.notEqual(state.summary.status, "failed", state.summary.detail);
    assert.ok(Date.now() < deadline, `等待真实会话送审超时：${state.summary.status} ${state.summary.detail}；场景 ${model.served.slice(-10).join(",")}；${logs.slice(-10).join("\n")}`);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  const chronologyOnly = legacy || failure === "举卡时版本冲突";
  if (chronologyOnly) {
    assert.deepEqual(model.served, [0, 1], "宿主补齐版本与摘要，无需 Agent 重写");
  } else {
    assert.equal(state.summary.waiting.step, "cloud_requirement_plan_review");
    assert.deepEqual(model.served, [0, 1, 2, 3]);
    const repairRequest = JSON.stringify(model.requests[2].messages);
    if (failure === "回合结束前字段缺失") {
      assert.match(repairRequest, /requirement-graph.json 字段示例/);
      for (const field of ["repository_assessments", "repositories", "dependencies"]) assert.ok(repairRequest.includes(field), field);
    } else {
      assert.match(repairRequest, /仓库依赖存在循环/);
    }
  }
  assert.equal(state.humanGate.all().length, 1);
  assert.equal(state.summary.requirement_graph.projection_state, "ready");
  assert.deepEqual(state.summary.requirement_graph.reviewed_plan_revisions, ["r1"]);
  assert.equal(readFileSync(join(state.cwd, story), "utf8"), legacy ? "<!-- mae-flow-plan-revision: r1 -->\n# 旧方案\n" : artifacts.chain);
});

for (const restart of [false, true]) test(`相同分析方案可重新送审，主责任人确认才结束（重启 ${restart}）`, async t => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-analysis-rework-"));
  const repo = join(dir, "repo");
  execFileSync("git", ["init", "-q", "-b", "master", repo]);
  execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"]);
  const graph = { repository_assessments: [{ name: "repo", url: repo, outcome: "no_change", reason: "已有接口满足需求" }],
    repositories: [], dependencies: [] };
  const writeVersion = (revision: string, story: string) => {
    const artifacts = storyArtifacts(story, graph, revision);
    return { tool: { name: "bash", input: { command:
      `cat > .mae-flow-work/REQ1/story.md <<'STORY'\n${artifacts.chain}STORY\n`
      + `cat > .mae-flow-work/REQ1/requirement-graph.json <<'GRAPH'\n${artifacts.graph}\nGRAPH` } } };
  };
  const model = new ScriptedModelServer([
    writeVersion("r1", "# 设计\n沿用批量接口。\n"), { text: "现有接口满足要求。" },
    { text: "复核后建议按原方案再次送审。" },
  ], "scripted-v1", { linear: true });
  await model.start();
  const options = { autoArchitecture: false, dataDir: dir, provider: "maeflow", model: "scripted-v1",
    modelsJson: model.modelsJson(), maxConcurrent: 1, host: { kernelRoot: join(dir, "no-kernel") } };
  let service = new TaskService(options);
  t.after(async () => { await service.shutdown(); await model.stop(); rmSync(dir, { recursive: true, force: true }); });
  const parent = service.create("核对批量接口的能力", { repos: [repo], requirementAnalysis: true, account: "owner", ticket: "REQ1" });
  service.setRequirementCollaborators(parent.id, ["alice"]);
  const waitForRevision = async (revision: string, previous?: string) => {
    const deadline = Date.now() + 15_000;
    for (;;) {
      const task = service.get(parent.id)!;
      if (task.status === "waiting_for_human" && task.waiting?.waiting_id !== previous
          && task.requirement_graph?.review_snapshot?.plan_revision === revision) return task.waiting!;
      assert.notEqual(task.status, "failed", task.detail);
      assert.ok(Date.now() < deadline, `未出现 ${revision} 方案卡：${task.status} ${task.detail}`);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };
  const first = await waitForRevision("r1");
  if (restart) {
    await service.shutdown();
    service = new TaskService(options);
    service.recover();
    assert.equal((await waitForRevision("r1")).waiting_id, first.waiting_id);
  }
  await assert.rejects(service.decide(parent.id, { state_version: 1, actor: "alice", decision: "确认方案" }), /只有主责任人/);
  await service.decide(parent.id, { waiting_id: first.waiting_id, state_version: 1, actor: "owner", decision: "需要修改", notes: "补充现有限流能力" });
  const second = await waitForRevision("r1", first.waiting_id);
  assert.notEqual(second.waiting_id, first.waiting_id);
  assert.deepEqual(model.served, [0, 1, 2]);
  assert.match(JSON.stringify(model.requests[2].messages), /补充现有限流能力/);
  assert.equal((service as any).tasks.get(parent.id).humanGate.all().length, 2, "同一份内容用新的决定卡确认");
  const result = await service.decide(parent.id, { waiting_id: second.waiting_id, state_version: 1, actor: "owner", decision: "确认方案" });
  assert.equal(result.status, "completed", result.detail);
  assert.equal(result.requirement_graph?.stage, "confirmed");
  assert.deepEqual(model.served, [0, 1, 2], "确认后不唤醒分析会话");
});
