import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { TaskService } from '../src/taskService.ts';
import { createTaskServer } from '../src/server.ts';
import { saveKnowledgeDocument } from '../src/knowledgeDocuments.ts';
import { MemorySidecar } from '../src/memorySidecar.ts';

test('部署自检暴露索引积压，人工重试只恢复指定文档', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'mfc-index-health-'));
  const service = new TaskService({ dataDir, provider: 'test', model: 'test', modelsJson: {}, maxConcurrent: 0 });
  const calls: string[] = [];
  let healthy = false;
  (service as any).memorySidecar = { available: true, stop() {}, indexedSections: () => 1,
    ingest: async (path: string) => { calls.push(path); return healthy; } };
  const first = saveKnowledgeDocument(dataDir, { title: 'one', content: '# One\nSaved content' }, 'tester');
  saveKnowledgeDocument(dataDir, { title: 'two', content: '# Two\nOther content' }, 'tester');
  const search = service.getKnowledgeSearch();
  await assert.rejects(search.prepare());
  const server = createTaskServer(service);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  t.after(async () => { await new Promise<void>(done => server.close(() => done())); await service.shutdown(); rmSync(dataDir, { recursive: true, force: true }); });
  const url = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
  const check = await fetch(`${url}/settings/check`);
  assert.equal(check.status, 200);
  const before = (await check.json() as any).knowledge_index;
  assert.equal(before.available, true, '进程可用不代表索引正常');
  assert.equal(before.failed_sources, 2);
  assert.ok(before.oldest_failure_at);
  assert.ok(Date.parse(before.next_retry_at) > Date.now());
  assert.ok(before.oldest_failure_age_ms >= 0);
  healthy = true;
  const retry = await fetch(`${url}/knowledge-documents/${first.id}/retry`, { method: 'POST' });
  assert.equal(retry.status, 202);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 3, '只追加重试选中文档，不重新索引另一份失败文档');
  const after = (await service.systemCheck()).knowledge_index!;
  assert.equal(after.failed_sources, 1);
  assert.ok(after.last_success_at);
});

test('持续不可用在部署自检显示警告，恢复后自动撤下', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'mfc-index-recovery-health-'));
  const service = new TaskService({ dataDir, provider: 'test', model: 'test', modelsJson: {}, maxConcurrent: 0 });
  t.after(async () => { await service.shutdown(); rmSync(dataDir, { recursive: true, force: true }); });
  const next = new Date(Date.now() + 10 * 60_000).toISOString();
  let available = false;
  const sidecar = { stop() {}, get available() { return available; },
    recoveryStatus: () => ({ available, restart_failures: available ? 0 : 5, degraded: !available,
      next_recovery_at: available ? undefined : next }) };
  (service as any).memorySidecar = sidecar;
  t.mock.method(service as any, 'runSystemCheck', async () => ({ checked_at: new Date().toISOString(), overall: 'ok', items: [] }));
  const down = await service.systemCheck();
  assert.equal(down.knowledge_index?.recovery?.next_recovery_at, next);
  assert.equal(down.items.find(item => item.key === 'knowledge_index')?.status, 'warning');
  assert.equal(down.overall, 'warning');
  available = true;
  const up = await service.systemCheck();
  assert.equal(up.knowledge_index?.available, true);
  assert.equal(up.items.some(item => item.key === 'knowledge_index' && item.status === 'warning'), false);
  assert.equal(up.overall, 'ok');
});

test('宿主冷启动索引进程失败后，既有知识调度自动补索引', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'mfc-index-recovery-startup-'));
  const now = Date.now(), recoveryAt = now + 10 * 60_000;
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now });
  let available = false, attempts = 0, ingests = 0;
  t.mock.method(MemorySidecar.prototype, 'start', async () => {
    attempts++;
    available = Date.now() >= recoveryAt;
    return available;
  });
  t.mock.method(MemorySidecar.prototype, 'recoveryStatus', () => ({ available, degraded: !available,
    restart_failures: available ? 0 : 5, stopped: false,
    ...(available ? {} : { next_recovery_at: new Date(recoveryAt).toISOString() }) }));
  t.mock.method(MemorySidecar.prototype, 'ingest', async () => { ingests++; return true; });
  const doc = saveKnowledgeDocument(dataDir, { title: '冷启动文档', content: '# 已发布资料' }, 'tester');
  const service = new TaskService({ dataDir, provider: 'test', model: 'test', modelsJson: {}, maxConcurrent: 0,
    memory: { python: process.execPath, script: 'unused', milvusPath: join(dataDir, 'index.db') } });
  t.after(async () => { await service.shutdown(); rmSync(dataDir, { recursive: true, force: true }); });
  const settle = () => new Promise<void>(resolve => setImmediate(resolve));
  await settle();
  t.mock.timers.tick(5000);
  await settle();
  const search = service.getKnowledgeSearch();
  const asset = search.read({ repo: '', repositories: [], moduleIds: [] }, doc.id, true)!;
  assert.equal(attempts, 1);
  assert.equal(ingests, 0);
  assert.equal(search.indexHealth().queued_sources, 1);
  assert.equal(search.indexHealth().failed_sources, 0);
  t.mock.timers.tick(10 * 60_000 + 1000);
  await settle();
  assert.equal(attempts, 2);
  assert.equal(ingests, 1);
  assert.equal(search.documentStatus(asset).state, 'ready');
});
