import assert from "node:assert/strict";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { test, type TestContext } from "node:test";
import { MemorySidecar } from "../src/memorySidecar.ts";
import { KnowledgeSearch } from "../src/knowledgeSearch.ts";
import { saveKnowledgeDocument } from "../src/knowledgeDocuments.ts";
import { TaskService } from "../src/taskService.ts";
import { RuntimeSettings } from "../src/settings.ts";

const allKnowledge = { repo: "", repositories: [], moduleIds: [] };

function fixture(t: TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-index-progress-"));
  const milvusPath = join(dataDir, "milvus.db");
  writeFileSync(milvusPath, "persistent fixture");
  const calls: Record<string, unknown>[] = [];
  t.mock.method(MemorySidecar.prototype, "start", async () => true);
  t.mock.method(MemorySidecar.prototype as any, "request", async (request: Record<string, unknown>) => {
    calls.push(request);
    return request.op === "search" ? { ok: true, hits: [] } : { ok: true, sections: 1 };
  });
  const sides: MemorySidecar[] = [];
  t.after(() => {
    for (const side of sides) side.stop();
    rmSync(dataDir, { recursive: true, force: true });
  });
  const create = (busy?: () => boolean, model?: string) => {
    const side = new MemorySidecar({ corpusDir: join(dataDir, "corpus"), milvusPath, python: "mock", script: "mock", model });
    sides.push(side);
    return { side, search: new KnowledgeSearch(dataDir, side, busy) };
  };
  const save = (content: string, id?: string) =>
    saveKnowledgeDocument(dataDir, { title: content, content: "# " + content }, "tester", id);
  return { dataDir, milvusPath, calls, create, save };
}

test("重新启动后 1000 个未变更来源在一分钟内就绪，零次调用 ingest，且可以检索", async t => {
  const f = fixture(t);
  const sample = f.save("文档 0");
  for (let i = 1; i < 1000; i++) f.save("文档 " + i);
  const first = f.create();
  await first.search.prepare();
  assert.equal(f.calls.filter(call => call.op === "ingest").length, 1000);
  first.side.stop();
  f.calls.length = 0;
  const ingest = t.mock.method(MemorySidecar.prototype, "ingest");
  const prepare = KnowledgeSearch.prototype.prepare;
  let startupPrepared!: (run: Promise<void>) => void;
  const prepared = new Promise<void>(resolve => { startupPrepared = resolve; });
  t.mock.method(KnowledgeSearch.prototype, "prepare", function (this: KnowledgeSearch) {
    const run = prepare.call(this);
    startupPrepared(run);
    return run;
  });
  const started = performance.now();
  const service = new TaskService({
    dataDir: f.dataDir, provider: "mock", model: "mock", modelsJson: {}, maxConcurrent: 0,
    memory: { python: "mock", script: "mock", milvusPath: f.milvusPath },
  });
  const keepAlive = setTimeout(() => {}, 60_000);
  try {
    await prepared;
    const elapsed = performance.now() - started;
    const search = service.getKnowledgeSearch();
    assert.ok(elapsed < 60_000);
    assert.equal(ingest.mock.callCount(), 0);
    assert.equal(search.documentStatus(search.read(allKnowledge, sample.id, true)!).state, "ready");
    await search.searchDocuments(allKnowledge, "文档 0", { all: true, documentId: sample.id });
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].op, "search");
    assert.ok((f.calls[0].sources as { indexed_file?: string }[])[0].indexed_file);
    t.diagnostic(`1000 sources resumed in ${Math.round(elapsed)} ms, ingest=0`);
  } finally {
    clearTimeout(keepAlive);
    await service.shutdown();
  }
});

test("内容变化或新增时只入库变化项，台账损坏、索引库替换和模型变更后重建", async t => {
  const f = fixture(t);
  const first = f.save("旧正文");
  f.save("不变");
  await f.create().search.prepare();
  f.calls.length = 0;
  f.save("新正文", first.id);
  f.save("新增");
  await f.create().search.prepare();
  assert.equal(f.calls.length, 2);
  f.calls.length = 0;
  writeFileSync(join(f.dataDir, "knowledge-index-progress.json"), "{");
  await f.create().search.prepare();
  assert.equal(f.calls.length, 3);
  f.calls.length = 0;
  renameSync(f.milvusPath, f.milvusPath + ".old");
  writeFileSync(f.milvusPath, "new DB");
  await f.create().search.prepare();
  assert.equal(f.calls.length, 3);
  f.calls.length = 0;
  await f.create(undefined, "changed-model").search.prepare();
  assert.equal(f.calls.length, 3);
});

test("等待前台任务结束才开始入库，下一份资料遇到新请求再次让路", async t => {
  const f = fixture(t);
  f.save("第一份");
  f.save("第二份");
  let busy = true;
  const { side, search } = f.create(() => busy);
  const ingest = side.ingest.bind(side);
  let ingests = 0;
  t.mock.method(side, "ingest", async (...args: Parameters<MemorySidecar["ingest"]>) => {
    if (++ingests === 1) busy = true;
    return ingest(...args);
  });
  const run = search.prepare();
  await delay(120);
  assert.equal(ingests, 0);
  busy = false;
  await delay(150);
  assert.equal(ingests, 1);
  busy = false;
  await Promise.all([run, delay(150)]);
  assert.equal(ingests, 2);
});

test("关闭知识索引后重启不拉侧车，不创建索引队列", async t => {
  const f = fixture(t);
  f.save("仍可阅读的文档");
  const saved = new RuntimeSettings(f.dataDir);
  saved.updateRuntime({ knowledge_index_enabled: 0 });
  const start = t.mock.method(MemorySidecar.prototype, "start", async () => true);
  const service = new TaskService({
    dataDir: f.dataDir, provider: "mock", model: "mock", modelsJson: {}, maxConcurrent: 0,
    settings: new RuntimeSettings(f.dataDir),
    memory: { python: "mock", script: "mock", milvusPath: f.milvusPath },
  });
  try {
    service.prepareKnowledgeIndex();
    const search = service.getKnowledgeSearch();
    await search.prepare();
    assert.equal(search.catalog(allKnowledge, true).assets.length, 1);
    assert.equal(start.mock.callCount(), 0);
    assert.equal(f.calls.length, 0);
    assert.equal(search.indexHealth().queued_sources, 0);
  } finally {
    await service.shutdown();
  }
});
