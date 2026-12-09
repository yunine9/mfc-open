import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash, randomUUID } from "node:crypto";
import { bindArchifyArtifact, storyArchitecture } from "../src/storyArchitecture.ts";
import { ARCHIFY_ROOT, renderArchify, renderArchifyForDisplay } from "../src/archifyRender.ts";
import { TaskService } from "../src/taskService.ts";
import { createTaskServer } from "../src/server.ts";
import { LocalAuth } from "../src/auth.ts";
import { readStoryState, storyPath, storyRevisionPath, syncPublishedStoryCopy, writeStoryState } from "../src/overallStoryStore.ts";
import { materializeArchifyReferences } from "../src/archifyReferences.ts";

const source = { schema_version: 1, diagram_type: "architecture", meta: { title: "订单同步模块", locale: "zh-CN" },
  components: [{ id: "sync", type: "backend", label: "同步与校验", pos: [40, 40], size: [180, 64] }], connections: [] };
const block = (value: unknown) => `\n\`\`\`archify\n${JSON.stringify(value)}\n\`\`\`\n`;
const artifact = (story: string, diagrams: Array<Record<string, unknown>> = [{ id: "sync", view: "logical", story_line: 2, source }]) => JSON.stringify({
  schema_version: 1, story_sha256: createHash("sha256").update(story).digest("hex"), diagrams,
});

test("#679 publishing a new Story refreshes a repository copy and preserves independent edits", t => {
  const root = mkdtempSync(join(tmpdir(), "mfc-published-story-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, "repo"), ticket = "REQ-86";
  const target = join(cwd, ".mae-flow-work", ticket);
  mkdirSync(target, { recursive: true });
  const previous = randomUUID(), current = randomUUID();
  const a = "# 上次发布\n旧设计", b = "# 最新发布\n新版设计";
  const revision = (id: string, content: string) => {
    const path = storyPath(root, `revisions/${id}`);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "story.md"), content);
    return { id, at: new Date().toISOString(), by: "owner", additions: 0, deletions: 0,
      fingerprint: id, sources: [], annotation_ids: [] };
  };
  writeStoryState(root, { current, revisions: [revision(previous, a), revision(current, b)] });
  const repositoryStory = join(target, "story.md");
  writeFileSync(repositoryStory, a);
  syncPublishedStoryCopy(root, cwd, ticket, b);
  assert.equal(readFileSync(repositoryStory, "utf8"), b);
  writeFileSync(repositoryStory, a + "\nAgent 在开发稿补充了接口约束");
  syncPublishedStoryCopy(root, cwd, ticket, b);
  assert.match(readFileSync(repositoryStory, "utf8"), /补充了接口约束/);
});

test("架构投影不读取 Story PlantUML，平台内部 Archify 产物按 Story 版本绑定", () => {
  const text = "# Story\n```plantuml\nclass Order\n```\n" + block(source);
  const a = storyArchitecture(text, artifact(text));
  assert.equal(a.diagrams.length, 1);
  assert.equal(a.diagrams[0].title, "订单同步模块");
  assert.equal(a.diagrams[0].view, "logical");
  assert.match(a.warnings[0], /旧版 Archify/);
  assert.notEqual(storyArchitecture(text + "\n更新职责", artifact(text)).revision, a.revision);
  assert.equal(storyArchitecture("````text\n" + block(source) + "````").diagrams.length, 0);
  assert.equal(storyArchitecture("~~~archify\n" + JSON.stringify(source) + "\n~~~").diagrams.length, 0);
});

test("缺失、未完成、不支持或坏图源提供诊断，其他正常图仍可展示", () => {
  assert.deepEqual(storyArchitecture("# 老 Story\n只有类图").diagrams, []);
  const story = "# Story";
  const projection = storyArchitecture(story, artifact(story));
  assert.equal(projection.warnings.length, 0);
  assert.equal(projection.diagrams.length, 1);
  assert.equal(projection.diagrams[0].id, "archify-sync");
  assert.match(storyArchitecture("```archify\n{}").warnings[0], /未闭合/);
  assert.match(storyArchitecture(story, artifact(story, [{ id: "large", view: "logical", source: { ...source, extra: "a".repeat(256 * 1024) } }])).warnings[0], /超过/);
});

test("真实 Archify 五种类型零安装渲染，中文与交互脚本保留，页面禁止联网", async () => {
  const files = ["web-app.architecture.json", "agent-tool-call.workflow.json", "cache-miss-request.sequence.json",
    "event-stream.dataflow.json", "agent-run.lifecycle.json"];
  for (const file of files) {
    const example = JSON.parse(readFileSync(join(ARCHIFY_ROOT, "examples", file), "utf8"));
    example.meta.locale = "zh-CN";
    example.meta.title = "订单模块验证";
    const result = await renderArchify(example);
    assert.equal(result.error, undefined, `${file}: ${result.error}`);
    assert.match(result.html!, /订单模块验证/);
    assert.match(result.html!, /<svg/);
    assert.match(result.html!, /connect-src 'none'/);
    assert.match(result.html!, /Archify\.view\.zoomIn/);
  }
});

test("多个后台架构图校验等待渲染空位，渲染繁忙不触发图源返工", async () => {
  const signal = new AbortController().signal;
  const results = await Promise.all([1, 2, 3, 4].map(index => renderArchify({
    ...source, meta: { ...source.meta, title: `并发图 ${index}` },
  }, signal)));
  for (const [index, result] of results.entries()) {
    assert.equal(result.error, undefined);
    assert.match(result.html!, new RegExp(`并发图 ${index + 1}`));
  }
});

test("#609 查看优化失败时回退已发布图源，原图也坏时保留真实错误", async () => {
  const expected = await renderArchify(source);
  assert.ok(expected.html);
  const invalid = { ...source, connections: [{ from: "sync", to: "missing" }] };
  assert.ok((await renderArchify(invalid)).error, "回归样本必须能被真实渲染器拒绝");
  const renderFailure = await renderArchifyForDisplay(source, async () => invalid);
  assert.equal(renderFailure.error, undefined, "重排图被渲染器拒绝时仍须展示原图");
  assert.equal(renderFailure.html, expected.html);
  const layoutFailure = await renderArchifyForDisplay(source, async () => { throw Error("布局失败"); });
  assert.equal(layoutFailure.html, expected.html, "布局抛异常也不能吞掉可渲染原图");
  const broken = await renderArchifyForDisplay(invalid, async () => invalid);
  assert.ok(broken.error);
  assert.equal(broken.html, undefined, "原图和重排图都坏时不能冒充成功");
});

test("图源不能让渲染器读取外部品牌、仓库或写出指定路径；坏关系不冒充成功", async () => {
  for (const field of ["brand", "sources", "repository"]) {
    const unsafe = { ...source, [field]: "https://example.invalid/private" };
    assert.equal(storyArchitecture("# Story", artifact("# Story", [{ id: field, view: "logical", source: unsafe }])).diagrams.length, 0);
    assert.match((await renderArchify(unsafe)).error!, /不读取外部/);
  }
  const result = await renderArchify({ ...source, connections: [{ from: "sync", to: "missing" }] });
  assert.ok(result.error); assert.equal(result.html, undefined);
  const harmless = await renderArchify({ ...source, meta: { ...source.meta, output: "/not-a-writable-path/probe.html" } });
  assert.equal(harmless.error, undefined);
  assert.match(harmless.html!, /订单同步模块/);
});

test("Agent 工作区的离线渲染器依赖齐全，可直接验证实际图源", () => {
  const root = mkdtempSync(join(tmpdir(), "mfc-archify-references-"));
  try {
    materializeArchifyReferences(root);
    const input = join(root, "input.json"), output = join(root, "preview.html");
    writeFileSync(input, JSON.stringify(source));
    execFileSync(process.execPath, [join(root, "renderers/architecture/render-architecture.mjs"), input, output],
      { cwd: root, timeout: 15000, stdio: "pipe" });
    assert.match(readFileSync(output, "utf8"), /订单同步模块/);
    assert.match(readFileSync(output, "utf8"), /<svg/);
    writeFileSync(input, JSON.stringify({ ...source, connections: [{ from: "sync", to: "missing" }] }));
    assert.throws(() => execFileSync(process.execPath,
      [join(root, "renderers/architecture/render-architecture.mjs"), input, output],
      { cwd: root, timeout: 15000, stdio: "pipe" }), /missing/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("架构 API 复用真实分析 Story、鉴权与版本检查，不接收任意文件图源", async () => {
  const root = mkdtempSync(join(tmpdir(), "mfc-archify-api-"));
  const auth = new LocalAuth(join(root, "auth.json"));
  auth.bootstrapAdmin("admin", "admin-password");
  auth.createUser("owner", "owner-password", "developer");
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const task = service.create("全局设计", { account: "owner", ticket: "REQ-ARCH", requirementAnalysis: true });
  const internal = (service as any).tasks.get(task.id);
  internal.cwd = join(task.workspace, "repo");
  internal.summary.requirement_graph = { stage: "analysis", repositories: [], dependencies: [] };
  const directory = join(internal.cwd, ".mae-flow-work", "REQ-ARCH");
  mkdirSync(directory, { recursive: true });
  const story = "# Story\n## 逻辑视图\n```plantuml\n@startuml\ntitle 订单类关系\ninterface Store\nclass OrderStore\nStore <|.. OrderStore\n@enduml\n```\n";
  const path = join(directory, "story.md"); writeFileSync(path, story);
  writeFileSync(join(directory, "architecture.json"), artifact(story));
  const child = service.create("模块设计", { account: "owner", ticket: "REQ-ARCH-U1", parentTaskId: task.id });
  const childInternal = (service as any).tasks.get(child.id);
  childInternal.cwd = join(child.workspace, "repo");
  childInternal.summary.requirement_graph = { stage: "confirmed", repositories: [], dependencies: [] };
  const childDirectory = join(childInternal.cwd, ".mae-flow-work", "REQ-ARCH-U1");
  mkdirSync(childDirectory, { recursive: true });
  const childStory = "# 模块 Story\n## 进程视图\n模块运行设计。\n";
  writeFileSync(join(childDirectory, "story.md"), childStory);
  writeFileSync(join(childDirectory, "architecture.json"), artifact(childStory, [{ id: "transaction", view: "process", story_line: 2, source: {
    ...source, meta: { ...source.meta, title: "模块事务时序" },
  } }]));
  const server = createTaskServer(service, { auth });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}`;
  try {
    const url = `${base}/tasks/${task.id}/architecture`;
    assert.equal((await fetch(url)).status, 401);
    const login = await fetch(`${base}/auth/login`, { method: "POST", body: JSON.stringify({ username: "owner", password: "owner-password" }) });
    const headers = { cookie: login.headers.get("set-cookie")!.split(";")[0] };
    const list = await fetch(url, { headers }).then((r) => r.json()) as { revision: string; diagrams: Array<{ source?: unknown }> };
    assert.equal(list.diagrams.length, 1);
    assert.equal(list.diagrams[0].source, undefined);
    const response = await fetch(`${url}/archify-sync?revision=${list.revision}`, { headers });
    assert.equal(response.status, 200);
    assert.match((await response.json() as { html: string }).html, /订单同步模块/);
    const childUrl = `${base}/tasks/${child.id}/architecture`;
    const childList = await fetch(childUrl, { headers }).then((r) => r.json()) as { revision: string; diagrams: Array<{ title: string }> };
    assert.equal(childList.diagrams[0].title, "模块事务时序");
    const childResponse = await fetch(`${childUrl}/archify-transaction?revision=${childList.revision}`, { headers });
    assert.equal(childResponse.status, 200);
    assert.match((await childResponse.json() as { html: string }).html, /模块事务时序/);
    const published = storyPath(child.workspace, "architecture.json");
    mkdirSync(join(published, ".."), { recursive: true });
    writeFileSync(published, artifact(childStory, [{ id: "updated", view: "process", source: {
      ...source, meta: { ...source.meta, title: "刷新后的模块图" },
    } }]));
    const refreshed = await fetch(childUrl, { headers }).then(r => r.json()) as { diagrams: Array<{ title: string }> };
    assert.equal(refreshed.diagrams[0].title, "刷新后的模块图", "子任务优先展示刷新发布的图，而非仓内旧图");
    writeFileSync(path, "# Story\n职责改变");
    assert.equal((await fetch(`${url}/archify-sync?revision=${list.revision}`, { headers })).status, 409);
    assert.equal((await fetch(`${url}/archify-sync`, { headers })).status, 409);
    assert.equal((await fetch(url, { method: "POST", headers, body: JSON.stringify(source) })).status, 404);
  } finally {
    await new Promise<void>((done) => server.close(() => done())); await service.shutdown(); rmSync(root, { recursive: true, force: true });
  }
});

test("#679 编码仓保留 A，架构页立即展示修订 B，缺图或图源过期时自动补齐", async t => {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-arch-revision-"));
  const service = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const task = service.create("订单方案", { ticket: "REQ-86" });
  const internal = (service as any).tasks.get(task.id);
  internal.cwd = join(task.workspace, "repo");
  execFileSync("git", ["init", "-q", internal.cwd]);
  internal.summary.requirement_graph = { stage: "confirmed", source_document: "story.md",
    repositories: [{ id: "orders", task_id: task.id }], dependencies: [] };
  const repoDir = join(internal.cwd, ".mae-flow-work", task.ticket!);
  mkdirSync(repoDir, { recursive: true });
  const old = "# A\n## 逻辑视图\n旧订单接口", current = "# B\n## 开发视图\n新版订单校验模块";
  writeFileSync(join(repoDir, "story.md"), old);
  writeFileSync(join(repoDir, "architecture.json"), artifact(old));
  const revision = randomUUID(), dir = storyPath(task.workspace, `revisions/${revision}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "story.md"), current);
  writeStoryState(task.workspace, { current: revision, revisions: [{ id: revision, by: "owner",
    at: new Date().toISOString(), fingerprint: "review", sources: [], annotation_ids: [], additions: 1, deletions: 1 }] });
  const good = artifact(current, [{ id: "review", view: "development", source: {
    ...source, meta: { ...source.meta, title: "新版订单校验模块" },
  } }]);
  const revisionDiagram = storyRevisionPath(task.workspace, revision, "architecture.json");
  writeFileSync(revisionDiagram, good);
  const published = storyPath(task.workspace, "architecture.json");
  writeFileSync(published, artifact(old));
  let release!: () => void, runs = 0;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const coordinator = service.overallStories;
  (coordinator as any).options.ready = () => {};
  (coordinator as any).options.run = async (_: unknown, job: import("../src/overallStory.ts").StoryRun) => {
    runs++; assert.equal(job.before, current); assert.equal(job.architectureOnly, true);
    await hold;
    writeFileSync(join(job.root, "architecture.json"), good);
  };
  const server = createTaskServer(service);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    release(); await coordinator.settled(task.id);
    await new Promise<void>(resolve => server.close(() => resolve()));
    await service.shutdown(); rmSync(dataDir, { recursive: true, force: true });
  });
  const url = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}/tasks/${task.id}/architecture`;
  const list = async () => {
    const response = await fetch(url);
    assert.equal(response.status, 200);
    return await response.json() as { warnings: string[]; generation?: string; revision: string; diagrams: Array<{ title: string }> };
  };
  assert.equal((await list()).diagrams[0].title, "新版订单校验模块");
  assert.equal(runs, 0);
  assert.throws(() => bindArchifyArtifact(current, artifact(old)), /版本已经变化/);
  writeFileSync(revisionDiagram, artifact(old));
  for (const pending of await Promise.all([list(), list()])) {
    assert.deepEqual(pending.diagrams, []);
    assert.match(pending.warnings.join(" "), /版本已经变化/);
    assert.ok(pending.generation);
  }
  assert.equal(runs, 1);
  release(); await coordinator.settled(task.id);
  const result = await list();
  assert.deepEqual(result.warnings, []);
  assert.equal(result.diagrams[0].title, "新版订单校验模块");
  const html = await fetch(`${url}/archify-review?revision=${result.revision}`).then(r => r.json()) as { html: string };
  assert.match(html.html, /新版订单校验模块/);
  assert.equal(JSON.parse(readFileSync(published, "utf8")).story_sha256, createHash("sha256").update(current).digest("hex"));
  assert.equal(readStoryState(task.workspace).current, revision);
  assert.equal(readFileSync(join(repoDir, "story.md"), "utf8"), old);
  assert.equal(runs, 1);
});

test("查看已发布的平台模块图时本地重排，保留文档、版本和手写图布局", async () => {
  const root = mkdtempSync(join(tmpdir(), "mfc-archify-relayout-"));
  const service = new TaskService({ dataDir: join(root, "data"), provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const task = service.create("模块协作", { ticket: "REQ-LAYOUT", requirementAnalysis: true });
  const internal = (service as any).tasks.get(task.id);
  internal.cwd = join(task.workspace, "repo");
  internal.summary.requirement_graph = { stage: "analysis", repositories: [], dependencies: [] };
  const directory = join(internal.cwd, ".mae-flow-work", "REQ-LAYOUT");
  mkdirSync(directory, { recursive: true });
  const story = "# Story\n## 开发视图\n七个模块协作处理订单。\n";
  const modules = ["sync", "load", "validate", "store", "notify", "review", "archive"].map((id, index) => ({
    id, type: "backend", label: ["同步订单", "读取输入", "校验资料", "保存记录", "发送通知", "检视结果", "归档数据"][index],
    sublabel: "处理订单数据", pos: [40 + index * 500, 80], size: [260, 100],
  }));
  const wide = { schema_version: 1, diagram_type: "architecture", meta: {
    title: "已有订单模块", locale: "zh-CN", subtitle: "模块职责与协作 · 连线不代表任务串行", viewBox: [3400, 540],
  }, components: modules, connections: modules.slice(1).map((module, index) => ({
    id: `r${index}`, from: modules[index].id, to: module.id, label: "传递结果",
    fromSide: "right", toSide: "left", via: [], labelAt: [420 + index * 500, 150],
  })) };
  const published = storyPath(task.workspace, "architecture.json");
  mkdirSync(join(published, ".."), { recursive: true });
  const original = artifact(story, [
    { id: "module-collaboration", view: "development", source: wide },
    { id: "handwritten", view: "development", source: wide },
  ]);
  writeFileSync(join(directory, "story.md"), story);
  writeFileSync(published, original);
  const server = createTaskServer(service);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}/tasks/${task.id}/architecture`;
  try {
    const before = await fetch(url).then(response => response.json()) as { revision: string; diagrams: unknown[] };
    assert.equal(before.diagrams.length, 2);
    const rendered = await fetch(`${url}/archify-module-collaboration?revision=${before.revision}`).then(response => response.json()) as { html?: string; error?: string; revision: string };
    assert.equal(rendered.error, undefined);
    assert.ok(rendered.html);
    const dimensions = /<svg viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(rendered.html!);
    assert.ok(dimensions, "应返回实际渲染的 SVG");
    assert.ok(Number(dimensions[1]) < 2200, `旧长横图未重排，画布宽 ${dimensions[1]}`);
    for (const module of modules) assert.ok(rendered.html!.includes(`data-node-id="${module.id}"`), `重排丢失模块 ${module.id}`);
    assert.equal(rendered.revision, before.revision);
    assert.equal(readFileSync(published, "utf8"), original);
    assert.equal(readFileSync(join(directory, "story.md"), "utf8"), story);
    const handwritten = await fetch(`${url}/archify-handwritten?revision=${before.revision}`).then(response => response.json()) as { html?: string; error?: string };
    assert.equal(handwritten.error, undefined);
    assert.equal(handwritten.html, (await renderArchify(wide)).html, "手写图必须沿用原坐标与渲染");
    const after = await fetch(url).then(response => response.json()) as { revision: string };
    assert.equal(after.revision, before.revision, "展示布局不能创建新的设计版本");

    const withoutSummary = { ...wide, components: modules.map(module => ({ ...module, sublabel: "" })) };
    const direct = await renderArchify(withoutSummary);
    assert.ok(direct.html, "原图可渲染，但缺少当前语义布局器要求的摘要");
    const fallbackArtifact = artifact(story, [{ id: "module-collaboration", view: "development", source: withoutSummary }]);
    writeFileSync(published, fallbackArtifact);
    const fallbackVersion = await fetch(url).then(response => response.json()) as { revision: string };
    const fallback = await fetch(`${url}/archify-module-collaboration?revision=${fallbackVersion.revision}`).then(response => response.json()) as { html?: string; error?: string; revision: string };
    assert.equal(fallback.error, undefined, "查看时重排失败应直接展示原图");
    assert.equal(fallback.html, direct.html);
    assert.equal(fallback.revision, fallbackVersion.revision);
    assert.equal(readFileSync(published, "utf8"), fallbackArtifact);

    writeFileSync(published, artifact(story, [{ id: "module-collaboration", view: "development", source: {
      ...wide, connections: [{ from: "sync", to: "missing", label: "不存在的模块" }],
    } }]));
    const broken = await fetch(url).then(response => response.json()) as { revision: string };
    const failure = await fetch(`${url}/archify-module-collaboration?revision=${broken.revision}`).then(response => response.json()) as { html?: string; error?: string };
    assert.equal(failure.html, undefined);
    assert.match(failure.error ?? "", /missing/);
  } finally {
    await new Promise<void>((done) => server.close(() => done())); await service.shutdown(); rmSync(root, { recursive: true, force: true });
  }
});


test("架构页只采用独立 Archify 产物，Story 中的 PlantUML 与旧 Archify 都不混入", () => {
  const story = "## 逻辑视图\n~~~plantuml\n@startuml\ntitle 订单职责与接口\nclass Order\n@enduml\n~~~\n"
    + block(source) + "\n## 物理视图\n```plantuml\nnode Server\n```\n```plantuml\n";
  const result = storyArchitecture(story, artifact(story, [{ id: "sync", view: "logical", story_line: 9, source }]));
  assert.deepEqual(result.diagrams.map(({ title, renderer, line }) => ({ title, renderer, line })), [
    { title: "订单同步模块", renderer: "archify", line: 9 },
  ]);
  assert.match(result.warnings.join("\n"), /旧版 Archify/);
  assert.equal(storyArchitecture("```plantuml\n```\n").warnings.length, 0);
});


test("节点详情按真实节点投影，局部查看不是新增交付任务，旧图仍可读", () => {
  const story = "# Story";
  const result = storyArchitecture(story, artifact(story, [{id:"overview",view:"logical",source,nodes:[
    {id:"sync", responsibility:"同步订单", interfaces:"订单 → 回执"},
    {id:"invented",responsibility:"不存在的节点"},
  ]}, {id:"local",view:"logical",source,overview_id:"overview",focus_node:"sync"}]));
  assert.equal(result.diagrams[0].nodes?.length,1);
  assert.equal(result.diagrams[0].nodes?.[0].responsibility,"同步订单");
  assert.equal(result.diagrams[1].overview_id,"archify-overview");
  assert.equal(storyArchitecture(story,artifact(story)).diagrams[0].nodes?.[0].name,"同步与校验");
});
