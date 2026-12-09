import assert from "node:assert/strict";
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { listArtifactDocuments, readArtifact, reviewDocumentFiles } from "../src/artifacts.ts";
import { ARCHIVED_DOCUMENTS_DIR, DELIVERY_CHAIN, DELIVERY_UNIT, prepareDeliveryDocument, type DeliveryUnitDocument } from "../src/deliveryUnitDocuments.ts";

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "mfc-unit-docs-")), workspace = join(dir, "task-A");
  const cwd = join(workspace, "repo");
  mkdirSync(cwd, { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const sources = { taskMaterialRoot: workspace };
  const read = (doc: DeliveryUnitDocument, root: string | undefined = cwd) =>
    readArtifact(root, doc.artifact, sources)?.content;
  return { dir, workspace, cwd, sources, read };
}

test("只展示本任务派发的材料，普通仓库中的同名文件不能自行登记", t => {
  const { workspace, cwd, sources, read } = fixture(t);
  writeFileSync(join(cwd, DELIVERY_CHAIN.working), "仓库自带的文件");
  assert.deepEqual(listArtifactDocuments(cwd, sources), []);
  writeFileSync(join(workspace, DELIVERY_UNIT.seed), "只派发了任务书");
  assert.equal(read(DELIVERY_CHAIN), undefined);
  assert.equal(read(DELIVERY_UNIT), "只派发了任务书");
});

test("旧任务已登记链路计划时，能从工作区读取最新内容，即使材料原稿缺失", t => {
  const { cwd, read } = fixture(t);
  writeFileSync(join(cwd, ".mae-flow-order.json"), JSON.stringify({ 需求文档: DELIVERY_CHAIN.working }));
  writeFileSync(join(cwd, DELIVERY_CHAIN.working), "工作区的最新修订");
  assert.equal(read(DELIVERY_CHAIN), "工作区的最新修订");
});

test("排队时能读原稿并取得实际编辑路径；旧任务升级补出的任务书仍可读", t => {
  const { workspace, cwd, sources, read } = fixture(t);
  writeFileSync(join(workspace, DELIVERY_CHAIN.seed), "原始方案");
  writeFileSync(join(workspace, DELIVERY_UNIT.seed), "升级时补出的任务书");
  assert.equal(readArtifact(undefined, DELIVERY_CHAIN.artifact, sources)?.content, "原始方案");
  assert.equal(reviewDocumentFiles(undefined, sources).find(doc => doc.name === DELIVERY_CHAIN.artifact)?.workingFile, DELIVERY_CHAIN.working);
  assert.equal(read(DELIVERY_CHAIN), "原始方案");
  writeFileSync(join(cwd, ".mae-flow-order.json"), JSON.stringify({ 需求文档: DELIVERY_CHAIN.working }));
  assert.equal(read(DELIVERY_CHAIN), undefined);
  assert.equal(read(DELIVERY_UNIT), "升级时补出的任务书");
});

test("已下发 unit 的工作区删掉任一工作稿后不会读回原稿或让旧图参与验证", t => {
  const { workspace, cwd, read } = fixture(t);
  writeFileSync(join(cwd, ".mae-flow-order.json"), JSON.stringify({ 需求文档: DELIVERY_UNIT.working }));
  for (const document of [DELIVERY_UNIT, DELIVERY_CHAIN]) {
    writeFileSync(join(workspace, document.seed), "派发时的图");
    writeFileSync(join(cwd, document.working), "修改后的图");
    assert.equal(read(document), "修改后的图");
    rmSync(join(cwd, document.working));
    assert.equal(read(document), undefined);
  }
});

test("回收后刚重新克隆时，工作台与即将交给 Agent 的修改和删除一致", t => {
  const { workspace, cwd, read } = fixture(t);
  const archive = join(workspace, ARCHIVED_DOCUMENTS_DIR);
  mkdirSync(archive);
  mkdirSync(join(cwd, ".git"));
  writeFileSync(join(workspace, DELIVERY_CHAIN.seed), "原始方案");
  writeFileSync(join(workspace, DELIVERY_UNIT.seed), "原始任务书");
  writeFileSync(join(archive, DELIVERY_CHAIN.working), "回收前修正的图");
  writeFileSync(join(archive, ".mae-flow-order.json"), JSON.stringify({ 需求文档: DELIVERY_UNIT.working }));
  assert.equal(read(DELIVERY_CHAIN), "回收前修正的图");
  assert.equal(read(DELIVERY_UNIT), undefined);
  assert.equal(prepareDeliveryDocument(workspace, cwd, DELIVERY_CHAIN)?.missing, false);
  assert.equal(prepareDeliveryDocument(workspace, cwd, DELIVERY_UNIT)?.missing, true);
  assert.equal(read(DELIVERY_CHAIN), "回收前修正的图");
  writeFileSync(join(cwd, DELIVERY_CHAIN.working), "本轮修改");
  assert.equal(read(DELIVERY_CHAIN), "本轮修改");
  writeFileSync(join(cwd, ".mae-flow-order.json"), JSON.stringify({ 需求文档: DELIVERY_UNIT.working }));
  rmSync(join(cwd, DELIVERY_CHAIN.working));
  assert.equal(read(DELIVERY_CHAIN), undefined);
  assert.equal(prepareDeliveryDocument(workspace, cwd, DELIVERY_CHAIN)?.missing, true);
});

test("任务材料不读取外置工作区，也不以硬链接、软链接或损坏的下单记录认领原稿", t => {
  const { dir, workspace, cwd, read } = fixture(t);
  const other = join(dir, "task-B"), target = join(other, "文档");
  mkdirSync(other);
  writeFileSync(target, "其他任务的文档");
  const seed = join(workspace, DELIVERY_CHAIN.seed), working = join(cwd, DELIVERY_CHAIN.working);
  writeFileSync(seed, "本任务原稿");
  assert.equal(read(DELIVERY_CHAIN, other), undefined);
  writeFileSync(join(other, DELIVERY_CHAIN.working), "其他任务的工作稿");
  assert.equal(read(DELIVERY_CHAIN, other), undefined);
  for (const link of [linkSync, symlinkSync]) {
    link(target, working);
    assert.equal(read(DELIVERY_CHAIN), undefined);
    rmSync(working);
    rmSync(seed);
    link(target, seed);
    writeFileSync(working, "无法确认派发的工作稿");
    assert.equal(read(DELIVERY_CHAIN), undefined);
    rmSync(working);
    rmSync(seed);
    writeFileSync(seed, "本任务原稿");
  }
  const order = join(cwd, ".mae-flow-order.json");
  for (const content of ["{", "[]"]) {
    writeFileSync(order, content);
    assert.equal(read(DELIVERY_CHAIN), undefined);
  }
  rmSync(order);
  for (const link of [linkSync, symlinkSync]) {
    link(target, order);
    assert.equal(read(DELIVERY_CHAIN), undefined);
    rmSync(order);
  }
});
