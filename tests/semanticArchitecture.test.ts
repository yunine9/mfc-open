import assert from "node:assert/strict";
import test from "node:test";
import ELK from "elkjs/lib/elk.bundled.js";
import { compileSemanticArchitecture, relayoutSemanticArchitecture, SEMANTIC_ARCHITECTURE_GUIDANCE } from "../src/semanticArchitecture.ts";
import { storyArchitecture } from "../src/storyArchitecture.ts";
import { renderArchify } from "../src/archifyRender.ts";

test("分析提示词要求必须交付架构语义，文件路径只出现一次供宿主替换", () => {
  assert.ok(SEMANTIC_ARCHITECTURE_GUIDANCE.startsWith("架构语义是本次需求分析必须交付的产物之一"));
  assert.match(SEMANTIC_ARCHITECTURE_GUIDANCE, /写完 Story 后必须写它/);
  assert.match(SEMANTIC_ARCHITECTURE_GUIDANCE, /供平台布局和渲染架构图/);
  assert.match(SEMANTIC_ARCHITECTURE_GUIDANCE, /不要以 Story 已完成为由省略/);
  assert.equal(SEMANTIC_ARCHITECTURE_GUIDANCE.split("architecture.semantic.json").length - 1, 1);
});

test("语义模块由宿主生成坐标与连线，首次即可通过真实 Archify 渲染", async () => {
  const story = "# Story\n界面调用编排服务，编排服务写入版本存储。";
  const semantic = JSON.stringify({ schema_version: 1, title: "需求模块协作", modules: [
    { id: "workbench", name: "任务工作台", type: "frontend", summary: "发起与检视任务",
      responsibility: "展示任务状态", interfaces: "任务 API", acceptance: "可查看处理结果", evidence: "界面调用编排服务" },
    { id: "orchestrator", name: "任务编排", type: "backend", summary: "推进任务与文档会话",
      responsibility: "组织任务状态", interfaces: "任务 API 与存储", acceptance: "任务持续推进", evidence: "编排服务" },
    { id: "versions", name: "版本存储", type: "database", summary: "保存 Story 版本",
      responsibility: "保存已发布版本", interfaces: "文件版本", acceptance: "历史版本可读", evidence: "版本存储" },
  ], relations: [
    { from: "workbench", to: "orchestrator", label: "提交与查询" },
    { from: "orchestrator", to: "versions", label: "发布版本" },
  ] });
  const artifact = await compileSemanticArchitecture(story, semantic);
  const projection = storyArchitecture(story, artifact);
  assert.deepEqual(projection.warnings, []);
  assert.equal(projection.diagrams.length, 1);
  assert.equal(projection.diagrams[0].nodes?.length, 3);
  assert.equal(projection.diagrams[0].source.diagram_type, "architecture");
  const meta = projection.diagrams[0].source.meta as { views: unknown[] };
  assert.deepEqual(meta.views, [
    { id: "collaboration-1", label: "任务工作台 → 任务编排", focus: ["workbench", "orchestrator"], note: "提交与查询" },
    { id: "collaboration-2", label: "任务编排 → 版本存储", focus: ["orchestrator", "versions"], note: "发布版本" },
  ]);
  const rendered = await renderArchify(projection.diagrams[0].source);
  assert.ok(rendered.html, rendered.error);
  assert.match(rendered.html!, /id="guided-view-play"/);
  assert.match(rendered.html!, /collaboration-1/);
});

test("没有关系的单模块图仍生成可播放讲解入口", async () => {
  const artifact = await compileSemanticArchitecture("# Story\n单模块", JSON.stringify({
    schema_version: 1, title: "单模块", modules: [{ id: "only", name: "唯一模块", summary: "承担全部职责" }], relations: [],
  }));
  const source = JSON.parse(artifact).diagrams[0].source;
  assert.deepEqual(source.meta.views, [
    { id: "module-1", label: "唯一模块", focus: ["only"], note: "承担全部职责" },
  ]);
  const rendered = await renderArchify(source);
  assert.ok(rendered.html, rendered.error);
  assert.match(rendered.html!, /module-1/);
});

test("语义产物拒绝重复模块和未知关系端点", async () => {
  const base = { schema_version: 1, title: "错误样本", modules: [
    { id: "one", name: "一", summary: "一" }, { id: "one", name: "二", summary: "二" },
  ], relations: [] };
  await assert.rejects(compileSemanticArchitecture("Story", JSON.stringify(base)), /id 重复/);
  base.modules[1].id = "two";
  base.relations = [{ from: "one", to: "missing", label: "调用" }] as never[];
  await assert.rejects(compileSemanticArchitecture("Story", JSON.stringify(base)), /未知模块/);
});

test("MULTI_EDGE 回绕边损坏时仍生成可真实渲染的完整连线", async () => {
  const semantic = { schema_version: 1, title: "回绕图",
    modules: [2, 3, 4, 5].map(index => ({ id: `m${index}`, name: `模块${index}`, type: "backend", summary: "处理模块资料" })),
    relations: [[2, 3], [2, 5], [3, 4], [4, 5]].map(([from, to]) => ({ from: `m${from}`, to: `m${to}`, label: `关系${from}${to}` })),
  };
  const artifact = JSON.parse(await compileSemanticArchitecture("Story", JSON.stringify(semantic)));
  const source = artifact.diagrams[0].source;
  assert.equal(source.connections.length, semantic.relations.length);
  assert.ok(source.meta.viewBox[0] <= 1100, "折行失败不能退回超长横图");
  assert.deepEqual(source.connections.map(({ from, to, label }) => ({ from, to, label })), semantic.relations);
  const rendered = await renderArchify(source);
  assert.ok(rendered.html, rendered.error);
  const relaid = await relayoutSemanticArchitecture(source);
  const redisplayed = await renderArchify(relaid);
  assert.ok(redisplayed.html, redisplayed.error);
});

test("复杂回绕图和超宽模块图优先纵向延展，完整保留模块与关系文字", async () => {
  const samples = [
    { title: "多关系回绕图", modules: Array.from({ length: 6 }, (_, index) => ({ id: `m${index}`, name: `模块${index}`, type: "backend", summary: "处理模块资料" })),
      relations: [[0, 1], [0, 5], [1, 2], [1, 3], [2, 3], [2, 5], [3, 4], [4, 5]]
        .map(([from, to]) => ({ from: `m${from}`, to: `m${to}`, label: `关系${from}${to}` })) },
    { title: "长模块名称", modules: [0, 1].map(index => ({ id: `m${index}`, name: `${"订单资料校验".repeat(7)}${index}`, type: "backend", summary: "保留完整模块名称" })),
      relations: [{ from: "m0", to: "m1", label: "传递校验结果" }] },
  ];
  for (const sample of samples) {
    const source = JSON.parse(await compileSemanticArchitecture("Story", JSON.stringify({ schema_version: 1, ...sample }))).diagrams[0].source;
    assert.ok(source.meta.viewBox[0] <= 1100, `${sample.title} 超出工作台可读宽度`);
    assert.deepEqual(source.components.map(({ id, label, sublabel }) => ({ id, name: label, summary: sublabel })),
      sample.modules.map(({ id, name, summary }) => ({ id, name, summary })));
    assert.deepEqual(source.connections.map(({ from, to, label }) => ({ from, to, label })), sample.relations);
    const rendered = await renderArchify(source);
    assert.ok(rendered.html, `${sample.title}: ${rendered.error}`);
  }
});

test("DOWN 布局异常保留有效 RIGHT，损坏图仍使用 OFF 回退", async context => {
  const layout = ELK.prototype.layout;
  const calls: string[] = [];
  context.mock.method(ELK.prototype, "layout", async function (this: InstanceType<typeof ELK>, input, options) {
    const direction = input.layoutOptions["elk.direction"], wrapping = input.layoutOptions["elk.layered.wrapping.strategy"];
    calls.push(`${direction}:${wrapping}`);
    if (direction === "DOWN") throw new Error("DOWN layout failed");
    return layout.call(this, input, options);
  });
  for (const broken of [false, true]) {
    calls.length = 0;
    const semantic = { schema_version: 1, title: "纵向优化失败",
      modules: (broken ? [2, 3, 4, 5] : [2, 3]).map(index => ({ id: `m${index}`,
        name: broken ? `模块${index}` : `${"订单资料校验".repeat(7)}${index}`, type: "backend", summary: "处理模块资料" })),
      relations: (broken ? [[2, 3], [2, 5], [3, 4], [4, 5]] : [[2, 3]])
        .map(([from, to]) => ({ from: `m${from}`, to: `m${to}`, label: `关系${from}${to}` })),
    };
    const source = JSON.parse(await compileSemanticArchitecture("Story", JSON.stringify(semantic))).diagrams[0].source;
    assert.deepEqual(calls, broken ? ["RIGHT:MULTI_EDGE", "DOWN:OFF", "RIGHT:OFF"] : ["RIGHT:MULTI_EDGE", "DOWN:OFF"]);
    assert.equal(source.components.length, semantic.modules.length);
    assert.deepEqual(source.connections.map(({ from, to, label }) => ({ from, to, label })), semantic.relations);
    const rendered = await renderArchify(source);
    assert.ok(rendered.html, rendered.error);
  }
});

test("重排按模块和连线 ID 保留内容，不依赖 ELK 返回顺序", async context => {
  const semantic = { schema_version: 1, title: "保留图源身份", modules: [
    { id: "a", name: "界面", summary: "提交资料", type: "frontend" },
    { id: "b", name: "服务", summary: "处理资料", type: "backend" },
    { id: "c", name: "存储", summary: "保存资料", type: "database" },
  ], relations: [{ from: "a", to: "b", label: "提交" }, { from: "b", to: "c", label: "保存" }] };
  const source = JSON.parse(await compileSemanticArchitecture("Story", JSON.stringify(semantic))).diagrams[0].source;
  source.components.forEach(component => { component.tag = `证据-${component.id}`; });
  source.connections.forEach((connection, index) => { connection.id = `original-${index}`; connection.width = index + 1; });
  source.connections.reverse();
  const original = structuredClone(source);
  const layout = ELK.prototype.layout;
  context.mock.method(ELK.prototype, "layout", async function (this: InstanceType<typeof ELK>, input, options) {
    const graph = await layout.call(this, input, options);
    graph.children?.reverse(); graph.edges?.reverse();
    return graph;
  });
  const result = await relayoutSemanticArchitecture(source);
  assert.deepEqual(source, original, "查看重排不能修改原图源");
  for (const key of ["components", "connections"]) {
    const semantics = ({ pos, size, fromSide, toSide, via, labelAt, ...content }: Record<string, unknown>) => content;
    assert.deepEqual((result[key] as Array<Record<string, unknown>>).map(semantics), original[key].map(semantics));
  }
  const rendered = await renderArchify(result);
  assert.ok(rendered.html, rendered.error);
});

test("正常长链保持紧凑折行，回绕线和自环都能真实渲染", async () => {
  const samples = [
    { name: "长链", count: 12, edges: Array.from({ length: 11 }, (_, index) => [index, index + 1]), compact: true },
    { name: "回环", count: 4, edges: [[0, 1], [1, 2], [2, 3], [3, 0]] },
    { name: "自环", count: 2, edges: [[0, 0], [0, 1]] },
  ];
  for (const sample of samples) {
    const semantic = { schema_version: 1, title: sample.name,
      modules: Array.from({ length: sample.count }, (_, index) => ({ id: `m${index}`, name: `订单模块${index}`, summary: "处理订单资料", type: "backend" })),
      relations: sample.edges.map(([from, to]) => ({ from: `m${from}`, to: `m${to}`, label: "传递结果" })),
    };
    const source = JSON.parse(await compileSemanticArchitecture("Story", JSON.stringify(semantic))).diagrams[0].source;
    assert.equal(source.connections.length, sample.edges.length);
    if (sample.compact) {
      assert.ok(source.meta.viewBox[0] < 1600, "有效的长链不能退回超长横图");
      const nodes = new Map<string, { pos: number[] }>(source.components.map(component => [component.id, component]));
      assert.ok(source.connections.some(edge => nodes.get(edge.from)!.pos[0] > nodes.get(edge.to)!.pos[0]), "保留折行回绕边");
    }
    const rendered = await renderArchify(source);
    assert.ok(rendered.html, `${sample.name}: ${rendered.error}`);
  }
});
