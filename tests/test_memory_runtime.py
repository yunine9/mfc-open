import os
import asyncio
import importlib.util
import io
import json
import sys
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / "harness"))
from memory_runtime import Scheduler, Request, CURRENT, BoundedClient, local_client_options, index_progress
spec = importlib.util.spec_from_file_location("sidecar", Path(__file__).parents[1] / "harness/memsearch-sidecar.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class RuntimeTests(unittest.IsolatedAsyncioTestCase):
    def scheduler(self, side=None, capacity=128):
        replies, logs = [], []
        side = side or SimpleNamespace()
        return Scheduler(side, replies.append, logs.append, capacity), replies, logs

    async def test_long_ingest_keeps_work_windows_and_file_deadline_separate(self):
        if importlib.util.find_spec('memsearch') is None:
            self.skipTest('requires memsearch environment')
        from memsearch import MemSearch
        from memory_limits import ResourceGuard
        with tempfile.TemporaryDirectory() as tmp:
            side = m.Sidecar.__new__(m.Sidecar)
            side.corpus = Path(tmp).resolve()
            path = side.corpus / 'large.md'
            path.write_text('---\nknowledge_id: large\nasset_status: published\n---\n# Manual\n' +
                            ''.join(f'\n## Rule {index}\nRetain rule {index} and its exception.\n' for index in range(4)))
            now, exits, stored, order = [0.0], [], {}, []
            guard = ResourceGuard(lambda _: None, sample=lambda: 1024, terminate=exits.append, grace_seconds=0)
            async def embed(texts):
                order.append('embed')
                now[0] += 20
                guard.check()
                return [[1.0, 0.0] for _ in texts]
            def upsert(records):
                self.assertTrue(guard.deadlines, '数据库写入也必须有工作窗口')
                stored.update({row['chunk_hash']: row for row in records})
                return len(records)
            store = SimpleNamespace(hashes_by_source=lambda _: set(stored), upsert=upsert,
                                    delete_by_hashes=lambda hashes: [stored.pop(key) for key in hashes])
            side.ms = SimpleNamespace(_embedder=SimpleNamespace(model_name='test', batch_size=1, embed=embed), _store=store)
            side.ms._embed_and_store = MemSearch._embed_and_store.__get__(side.ms)
            async def search(req):
                order.append('search')
                return {'hits': []}
            side.search = search
            replies, logs = [], []
            scheduler = Scheduler(side, replies.append, logs.append, guard=guard)
            scheduler.submit({'id': 2, 'op': 'search'})
            with patch('memory_runtime.time.monotonic', side_effect=lambda: now[0]), \
                    patch('memory_runtime.time.time', side_effect=lambda: 1000 + now[0]):
                await scheduler.execute({'id': 1, 'op': 'ingest', 'path': str(path), 'deadline_ms': 1_600_000})
            self.assertGreater(now[0], 60)
            self.assertEqual(exits, [], '整文件超过60秒不能误触发工作窗口保护')
            self.assertTrue(replies[-1].get('ok'), replies)
            self.assertEqual(len(stored), 4)
            self.assertIn('search', order[:-1])
            self.assertEqual(json.loads(logs[-1])['chunks'], 4)

    async def test_background_ingest_defaults_to_ten_minute_file_budget(self):
        with patch('memory_runtime.time.time', return_value=1000):
            request = Request({'op': 'ingest', 'background': True})
            self.assertEqual(request.remaining(), 600)
            self.assertEqual(Request({'op': 'ingest', 'deadline_ms': 9_000_000}).remaining(), 600)

    async def test_file_deadline_stops_between_batches_and_retry_keeps_every_chunk(self):
        if importlib.util.find_spec('memsearch') is None:
            self.skipTest('requires memsearch environment')
        from memory_limits import ResourceGuard
        with tempfile.TemporaryDirectory() as tmp:
            side = m.Sidecar.__new__(m.Sidecar)
            side.corpus = Path(tmp).resolve()
            path = side.corpus / 'large.md'
            path.write_text('---\nknowledge_id: large\nasset_status: published\n---\n# Manual\n' +
                            ''.join(f'\n## Rule {index}\nKeep rule {index} and its exception.\n' for index in range(41)))
            now, duration, exits, stored, writes = [0.0], [15], [], {'legacy': {}}, []
            guard = ResourceGuard(lambda _: None, sample=lambda: 1024, terminate=exits.append, grace_seconds=0)
            def hashes(_):
                self.assertTrue(guard.deadlines)
                return set(stored)
            def tokens(text):
                self.assertTrue(guard.deadlines, '分段与分词必须在工作窗口内')
                return len(text)
            async def embed(texts):
                self.assertTrue(guard.deadlines)
                now[0] += duration[0]
                guard.check()
                return [[1.0, 0.0] for _ in texts]
            def upsert(records):
                self.assertTrue(guard.deadlines)
                self.assertLessEqual(len(records), 32)
                writes.append(len(records))
                stored.update({row['chunk_hash']: row for row in records})
                return len(records)
            def delete(keys):
                self.assertTrue(guard.deadlines)
                for key in keys:
                    stored.pop(key)
            side.ms = SimpleNamespace(_embedder=SimpleNamespace(model_name='test', token_count=tokens, embed=embed),
                                      _store=SimpleNamespace(hashes_by_source=hashes, upsert=upsert, delete_by_hashes=delete))
            replies, logs = [], []
            scheduler = Scheduler(side, replies.append, logs.append, guard=guard)
            with patch('memory_runtime.time.monotonic', side_effect=lambda: now[0]), \
                    patch('memory_runtime.time.time', side_effect=lambda: 1000 + now[0]):
                await scheduler.execute({'id': 1, 'op': 'ingest', 'path': str(path)})
                self.assertIn('TimeoutError', replies[-1]['error'])
                self.assertEqual(now[0], 600)
                self.assertEqual(exits, [])
                self.assertEqual(writes, [32])
                self.assertIn('legacy', stored, '整篇未完成时不删除旧片段')
                self.assertNotIn(str(path), getattr(side, '_indexed_files', {}))
                duration[0] = 1
                await scheduler.execute({'id': 2, 'op': 'ingest', 'path': str(path)})
                self.assertTrue(replies[-1]['ok'], replies)
                self.assertEqual(replies[-1]['chunks'], 9, '重试复用已经提交的32条')
                self.assertEqual(writes, [32, 9])
                self.assertNotIn('legacy', stored)
                self.assertEqual(len(stored), 41)
            final = json.loads(logs[-1])
            self.assertEqual((final['index_chunks'], final['index_chunks_written'], final['index_batches']), (41, 9, 1))
            self.assertRegex(final['source_key'], r'^[a-f0-9]{16}$')

    async def test_index_progress_is_rate_limited_and_bounded(self):
        now, logs = [0.0], []
        with patch('memory_runtime.time.monotonic', side_effect=lambda: now[0]):
            request = Request({'id': 7, 'op': 'ingest'}, log=logs.append)
            request.timings['source_key'] = 'safe-source-key'
            token = CURRENT.set(request)
            try:
                for count in range(1100):
                    now[0] += .5
                    index_progress(count, count, count // 32)
            finally:
                CURRENT.reset(token)
        self.assertEqual(len(logs), 32)
        self.assertEqual(json.loads(logs[0])['index_chunks'], 29, '不能逐片刷日志')
        self.assertEqual(request.timings['index_chunks'], 1099)

    async def test_expired_request_never_runs_and_next_search_works(self):
        calls = []
        async def search(req):
            calls.append(req['id'])
            return {'ok': True, 'hits': []}
        scheduler, replies, logs = self.scheduler(SimpleNamespace(search=search))
        await scheduler.execute({'id': 1, 'op': 'search', 'deadline_ms': time.time()*1000-1})
        await scheduler.execute({'id': 2, 'op': 'search'})
        self.assertEqual(calls, [2])
        self.assertIn('TimeoutError', replies[0]['error'])
        self.assertTrue(replies[1]['ok'])
        self.assertEqual(json.loads(logs[0])['outcome'], 'TimeoutError')

    async def test_search_runs_between_index_batches_with_parent_deadline_restored(self):
        order = []
        async def search(req):
            order.append('search')
            self.assertEqual(CURRENT.get().payload['id'], 2)
            return {'hits': []}
        side = SimpleNamespace(search=search)
        scheduler, replies, logs = self.scheduler(side)
        async def ingest(req):
            order.append('index-1')
            scheduler.submit({'id': 2, 'op': 'search'})
            await side.yield_reads()
            self.assertEqual(CURRENT.get().payload['id'], 1)
            order.append('index-2')
            return {'ok': True}
        side.ingest = ingest
        await scheduler.execute({'id': 1, 'op': 'ingest'})
        self.assertEqual(order, ['index-1', 'search', 'index-2'])
        self.assertEqual([r['id'] for r in replies], [2, 1])

    async def test_queue_is_bounded_and_background_index_deduplicated(self):
        scheduler, replies, _ = self.scheduler(capacity=2)
        scheduler.schedule_index(Path('/a'))
        scheduler.schedule_index(Path('/a'))
        scheduler.submit({'id': 1, 'op': 'search'})
        scheduler.submit({'id': 2, 'op': 'search'})
        self.assertEqual(scheduler.queue.qsize(), 2)
        self.assertIn('繁忙', replies[0]['error'])
        self.assertEqual(scheduler.queue.get()[2]['id'], 1)

    async def test_background_index_failure_cools_one_hundred_repeated_searches(self):
        for raised in (False, True):
            with self.subTest(raised=raised), tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / 'a.md'
                path.write_text('source')
                calls = []
                async def ingest(req):
                    calls.append(req)
                    if raised:
                        raise RuntimeError('database allocation failed')
                    return {'error': 'database allocation failed'}
                scheduler, _, _ = self.scheduler(SimpleNamespace(ingest=ingest))
                scheduler.schedule_index(path)
                await scheduler.execute(scheduler.queue.get_nowait()[2])
                for _ in range(100):
                    scheduler.schedule_index(path)
                    if not scheduler.queue.empty():
                        await scheduler.execute(scheduler.queue.get_nowait()[2])
                self.assertEqual(len(calls), 1)
                self.assertFalse(scheduler.indexing)

    async def test_index_cooldown_expires_backs_off_and_new_revision_retries(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'a.md'
            path.write_text('source')
            async def ingest(req): return {'error': 'unavailable'}
            scheduler, _, _ = self.scheduler(SimpleNamespace(ingest=ingest))
            now = 100.0
            with patch('memory_runtime.time.monotonic', side_effect=lambda: now):
                for delay in (600, 1200, 2400, 3600, 3600):
                    scheduler.schedule_index(path)
                    await scheduler.execute(scheduler.queue.get_nowait()[2])
                    now += delay - 1
                    scheduler.schedule_index(path)
                    self.assertTrue(scheduler.queue.empty())
                    now += 1
                path.write_text('changed source')
                # 新版本不继承旧版本的一小时冷却。
                now -= 100
                scheduler.schedule_index(path)
                self.assertEqual(scheduler.queue.qsize(), 1)
                await scheduler.execute(scheduler.queue.get_nowait()[2])
                now += 600
                scheduler.schedule_index(path)
                self.assertEqual(scheduler.queue.qsize(), 1)

    async def test_explicit_ingest_bypasses_cooldown_and_success_clears_it(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'a.md'
            path.write_text('source')
            calls = []
            async def ingest(req):
                calls.append(req)
                return {'error': 'unavailable'} if len(calls) == 1 else {'ok': True}
            scheduler, replies, _ = self.scheduler(SimpleNamespace(ingest=ingest))
            await scheduler.execute({'id': 1, 'op': 'ingest', 'path': str(path)})
            scheduler.schedule_index(path)
            self.assertTrue(scheduler.queue.empty())
            await scheduler.execute({'id': 2, 'op': 'ingest', 'path': str(path)})
            self.assertEqual(len(calls), 2)
            self.assertTrue(replies[-1]['ok'])
            scheduler.schedule_index(path)
            self.assertEqual(scheduler.queue.qsize(), 1)

    async def test_index_failure_cache_is_bounded(self):
        async def ingest(req): return {'error': 'unavailable'}
        scheduler, _, _ = self.scheduler(SimpleNamespace(ingest=ingest))
        with patch('memory_runtime.INDEX_FAILURE_CACHE_LIMIT', 3):
            for index in range(5):
                await scheduler.execute({'op': 'ingest', 'path': f'/missing-{index}.md'})
        self.assertEqual(len(scheduler.index_failures), 3)

    async def test_restored_source_can_search_without_ingest_after_restart(self):
        with tempfile.TemporaryDirectory() as tmp:
            side = m.Sidecar.__new__(m.Sidecar)
            side.corpus = Path(tmp).resolve()
            side.schedule_index = lambda path: self.fail(f"unexpected index {path}")
            side.ms = object()
            source = side.corpus / 'a.md'
            source.write_text('---\nknowledge_id: a\nasset_status: published\n---\n# 规范\n资料\n')
            request = {'query': '规范', 'schedule_missing': False, 'sources': [
                {'id': 'a', 'path': str(source), 'indexed_file': m.indexed_file_stamp(source.stat())}]}
            seen = []

            async def retrieve(_ms, _query, sources, *_args, **_kwargs):
                seen.extend(sources)
                return []

            with patch.object(m, 'retrieve', retrieve):
                self.assertTrue((await side.search(request))['ok'])
                stat = source.stat()
                source.write_text(source.read_text().replace('资料', '新文'))
                os.utime(source, ns=(stat.st_atime_ns, stat.st_mtime_ns))
                self.assertEqual((await side.search(request))['pending_sources'], 1)
            self.assertEqual(seen, [str(source)])

    async def test_search_does_not_index_or_return_edited_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            side = m.Sidecar.__new__(m.Sidecar)
            side.corpus = Path(tmp).resolve()
            side._indexed_files = {}
            queued = []
            side.schedule_index = queued.append
            side.ms = object()
            old, ready = side.corpus/'a.md', side.corpus/'b.md'
            for path in [old, ready]:
                path.write_text(f'---\nknowledge_id: {path.stem}\nasset_status: published\n---\n# 规范\n资料\n')
            stat = ready.stat()
            side._indexed_files[str(ready)] = m.indexed_file_stamp(stat)
            seen = []
            async def retrieve(ms, query, sources, *args, **kwargs):
                seen.extend(sources)
                return []
            with patch.object(m, 'retrieve', retrieve):
                result = await side.search({'query': '规范', 'sources': [{'id': p.stem, 'path': str(p)} for p in [old, ready]]})
            self.assertEqual(seen, [str(ready)])
            self.assertEqual(queued, [old])
            self.assertEqual(result['pending_sources'], 1)
            result = await side.search({'query': '规范', 'sources': [{'id': 'a', 'path': str(old)}]})
            self.assertIn('索引正在准备', result['error'])

    async def test_rpc_uses_remaining_deadline_and_expired_call_not_sent(self):
        calls = []
        client = BoundedClient(SimpleNamespace(search=lambda **kw: calls.append(kw), create_schema=lambda: 'schema'))
        req = Request({'deadline_ms': time.time()*1000+500})
        token = CURRENT.set(req)
        try:
            client.search(collection_name='test')
            self.assertGreater(calls[0]['timeout'], 0)
            self.assertLessEqual(calls[0]['timeout'], .5)
            self.assertEqual(client.create_schema(), 'schema')
            req.deadline = time.time()-1
            with self.assertRaises(TimeoutError):
                client.search()
            self.assertEqual(len(calls), 1)
        finally:
            CURRENT.reset(token)
        self.assertIn('database_ms', req.timings)

    async def test_logs_do_not_include_query_and_eof_drains_requests(self):
        async def search(req): return {'ok': True, 'hits': []}
        scheduler, replies, logs = self.scheduler(SimpleNamespace(search=search))
        await scheduler.run(io.StringIO(json.dumps({'id': 1, 'op': 'search', 'query': 'SECRET'})+'\n'))
        self.assertEqual(len(replies), 1)
        self.assertNotIn('SECRET', logs[0])
        self.assertIn('queue_ms', json.loads(logs[0]))

    async def test_client_options_are_scoped_to_startup(self):
        seen = []
        def original(**kwargs):
            seen.append(kwargs)
            return object()
        fake = SimpleNamespace(MilvusClient=original)
        with patch.dict(sys.modules, {'pymilvus': fake}):
            with local_client_options():
                fake.MilvusClient(uri='/test.db')
            self.assertIs(fake.MilvusClient, original)
        self.assertFalse(seen[0]['grpc_options']['grpc.keepalive_permit_without_calls'])
        self.assertEqual(seen[0]['grpc_options']['grpc.keepalive_time_ms'], 300_000)
        self.assertEqual(seen[0]['timeout'], 10)

    async def test_expired_read_is_skipped_between_index_batches(self):
        calls = []
        async def search(req):
            calls.append(req['id'])
            return {'hits': []}
        scheduler, replies, _ = self.scheduler(SimpleNamespace(search=search))
        scheduler.submit({'id': 1, 'op': 'search', 'deadline_ms': time.time()*1000-1})
        scheduler.submit({'id': 2, 'op': 'search'})
        await scheduler.yield_reads()
        self.assertEqual(calls, [2])
        self.assertIn('TimeoutError', replies[0]['error'])

    async def test_health_checks_database_not_just_process(self):
        side = m.Sidecar.__new__(m.Sidecar)
        side.corpus = Path('/unused')
        def broken(_): raise RuntimeError('database unavailable')
        side.ms = SimpleNamespace(_store=SimpleNamespace(_collection='test', _client=SimpleNamespace(get_collection_stats=broken)))
        with self.assertRaisesRegex(RuntimeError, 'database unavailable'):
            await side.health({})

if __name__ == '__main__': unittest.main()
