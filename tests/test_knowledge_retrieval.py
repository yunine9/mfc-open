"""Deterministic boundary tests; actual model quality is tested by the local probe."""
import importlib.util
import json
import unittest
import sys
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0, str(Path(__file__).parents[1] / "harness"))

spec = importlib.util.spec_from_file_location("retrieval", Path(__file__).parents[1] / "harness/knowledge_retrieval.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class RetrievalTests(unittest.IsolatedAsyncioTestCase):
    async def run_search(self, query, dense, keywords, sources, model=m.BGE_MODEL, sections=False):
        calls = []
        class Client:
            def get_collection_stats(self, _): return {"row_count": 20}
            def search(self, **kwargs):
                calls.append(kwargs)
                return [dense if kwargs['anns_field'] == 'embedding' else keywords]
        async def embed(_): return [[1, 0]]
        ms = SimpleNamespace(_embedder=SimpleNamespace(model_name=model, embed=embed),
                             _store=SimpleNamespace(_client=Client(), _collection='test'))
        hits = await m.retrieve(ms, query, sources, 5, sections=sections)
        for call in calls:
            self.assertEqual(json.loads(call['filter'].removeprefix('source in ')), list(sources))
        return hits

    def hit(self, source, score, content, chunk='1'):
        return {'distance': score, 'entity': {'source': source, 'content': content,
                                               'heading': '', 'chunk_hash': source + chunk}}

    async def test_irrelevant_nearest_neighbor_is_not_an_answer(self):
        hits = await self.run_search('盆栽浇水', [self.hit('a', .38, 'C++ 回调')], [], {'a': {}})
        self.assertEqual(hits, [])

    async def test_no_cross_scope_rank_tie_and_one_asset_per_result(self):
        dense = [self.hit('global', .8, '正确结论'), self.hit('global', .79, '正确结论的例外', '2'), self.hit('repo', .51, '其他内容')]
        hits = await self.run_search('具体问题', dense, [], {'global': {}, 'repo': {}})
        self.assertEqual([h['source'] for h in hits], ['global', 'repo'])

    async def test_unified_search_keeps_distinct_sections_of_one_manual(self):
        dense = [self.hit('manual', .8, '规则', '1'), self.hit('manual', .79, '例外', '2')]
        hits = await self.run_search('规则及例外', dense, [], {'manual': {}}, sections=True)
        self.assertEqual([h['content'] for h in hits], ['规则', '例外'])

    async def test_language_name_does_not_overrule_cross_language_semantics(self):
        good = self.hit('manual', .8, 'Header dependencies', 'good')
        noise = self.hit('manual', .51, 'C++ version', 'noise')
        hits = await self.run_search('C++ 头文件依赖', [good, noise], [noise], {'manual': {}}, sections=True)
        self.assertEqual(hits[0]['content'], 'Header dependencies')

    async def test_exact_code_identifier_is_not_lost_to_semantic_floor(self):
        row = self.hit('a', .2, 'ResolveFmaFileKey 返回文件标识')
        hits = await self.run_search('ResolveFmaFileKey', [row], [row], {'a': {}})
        self.assertEqual([h['source'] for h in hits], ['a'])
        # A generic English term alone is not a reason to bypass the floor.
        self.assertEqual(await self.run_search('callback', [self.hit('a', .2, 'callback')], [], {'a': {}}), [])

    async def test_other_model_does_not_borrow_bge_threshold(self):
        hits = await self.run_search('问题', [self.hit('a', .4, '候选')], [], {'a': {}}, model='another-model')
        self.assertEqual(len(hits), 1)


class IndexReplacementTests(unittest.IsolatedAsyncioTestCase):
    async def test_partial_batch_error_is_preserved_and_retry_does_not_lose_chunks(self):
        import tempfile
        if importlib.util.find_spec('memsearch') is None:
            self.skipTest('requires memsearch environment')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'guide.md'
            path.write_text('# Manual\n' + ''.join(f'\n## Rule {index}\nKeep rule {index}.\n' for index in range(70)))
            stored, writes, deleted = {'legacy': {}}, [], []
            fail = True
            async def embed(texts): return [[1, 0] for _ in texts]
            def upsert(records):
                writes.append(len(records))
                if fail and len(writes) == 2:
                    stored.update({row['chunk_hash']: row for row in records[:5]})
                    raise RuntimeError('original database allocation error')
                stored.update({row['chunk_hash']: row for row in records})
                return len(records)
            def delete(keys):
                deleted.extend(keys)
                for key in keys:
                    stored.pop(key)
            store = SimpleNamespace(hashes_by_source=lambda _: set(stored), upsert=upsert, delete_by_hashes=delete)
            ms = SimpleNamespace(_embedder=SimpleNamespace(model_name='test', embed=embed), _store=store)
            with self.assertRaisesRegex(RuntimeError, '^original database allocation error$'):
                await m.index_document(ms, path)
            self.assertEqual(len(stored), 38)
            self.assertEqual(deleted, [])
            fail = False
            self.assertEqual(await m.index_document(ms, path), 33)
            self.assertEqual(writes, [32, 32, 32, 1])
            self.assertEqual(deleted, ['legacy'])
            self.assertEqual(len(stored), 70)
            self.assertEqual({row['heading'] for row in stored.values()}, {f'Manual > Rule {index}' for index in range(70)})

    async def test_interrupted_long_index_reuses_completed_chunks_and_keeps_old_until_done(self):
        import tempfile
        if importlib.util.find_spec('memsearch') is None:
            self.skipTest('requires memsearch environment')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'guide.md'
            path.write_text('# 规则\n```cpp\n' + ''.join(f'int value_{i} = {i};\n' for i in range(4000)) + '```\n尾部例外必须保留。')
            stored, calls, deleted = {'legacy'}, [], []
            interrupted = True
            embedded = []
            async def embed(texts):
                if interrupted and len(embedded) == 40:
                    raise TimeoutError('本次预算用完')
                embedded.extend(texts)
                return [[1, 0] for _ in texts]
            def upsert(records):
                self.assertLessEqual(len(records), 32)
                for row in records:
                    calls.append(row['chunk_hash'])
                    stored.add(row['chunk_hash'])
                return len(records)
            store = SimpleNamespace(hashes_by_source=lambda _: set(stored), upsert=upsert,
                                    delete_by_hashes=lambda keys: deleted.extend(keys))
            ms = SimpleNamespace(_embedder=SimpleNamespace(model_name='test', embed=embed), _store=store)
            with self.assertRaises(TimeoutError):
                await m.index_document(ms, path)
            self.assertEqual(deleted, [])
            completed = calls[0]
            self.assertEqual(len(calls), 32, '只保留已提交批次，未提交向量可重新推理')
            interrupted = False
            await m.index_document(ms, path)
            self.assertEqual(calls.count(completed), 1, '完成的片段不重复推理')
            self.assertEqual(embedded.count(embedded[0]), 1)
            self.assertGreater(len(calls), 1)
            self.assertEqual(deleted, ['legacy'])

    async def test_reindex_drops_stale_titles_only_after_success(self):
        import tempfile
        if importlib.util.find_spec('memsearch') is None:
            self.skipTest('requires memsearch environment')
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'guide.md'
            path.write_text('# 手册\n\n## 规则\n必须关闭自有句柄。\n\n## 例外\n借用句柄不能关闭。')
            embedded=[];deleted=[]
            async def embed(texts): return [[1, 0] for _ in texts]
            def upsert(records):
                embedded.extend(records)
                return len(records)
            store=SimpleNamespace(hashes_by_source=lambda _: {'old-title','old-body'},upsert=upsert,delete_by_hashes=lambda hashes:deleted.extend(hashes))
            ms=SimpleNamespace(_embedder=SimpleNamespace(model_name='test',embed=embed),_store=store)
            await m.index_document(ms,path)
            self.assertEqual(set(deleted),{'old-title','old-body'})
            self.assertEqual(len(embedded),2)
            self.assertTrue(all(c['heading'].startswith('手册 > ') for c in embedded))
            self.assertEqual(embedded[0]['content'].split('\n',2)[2], '\n'.join(path.read_text().splitlines()[embedded[0]['start_line']-1:embedded[0]['end_line']]))
            deleted.clear()
            async def fail(_):raise RuntimeError('embedding unavailable')
            ms._embedder.embed=fail
            with self.assertRaises(RuntimeError):await m.index_document(ms,path)
            self.assertEqual(deleted,[])

if __name__ == '__main__': unittest.main()
