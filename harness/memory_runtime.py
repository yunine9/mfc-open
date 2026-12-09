"""Single database owner, bounded priority queue and per-request diagnostics."""
import contextvars
import itertools
import heapq
import hashlib
import math
import json
import queue
import threading
import time
from collections import OrderedDict
from contextlib import contextmanager, nullcontext
from pathlib import Path
from memory_limits import MAX_ACTIVE_SECONDS

CURRENT = contextvars.ContextVar("memory_request", default=None)
INDEX_FAILURE_CACHE_LIMIT = 1024


def index_path(path):
    try:
        return str(Path(str(path)).expanduser().resolve())
    except (OSError, RuntimeError, ValueError):
        return str(path)


def index_version(path):
    try:
        info = Path(path).stat()
        return info.st_mtime_ns, info.st_size
    except (OSError, ValueError):
        return None


class Request:
    def __init__(self, payload, guard=None, log=None):
        self.payload = payload
        self.started = time.monotonic()
        budget = 600 if payload.get('op') in ('ingest', 'reindex') else MAX_ACTIVE_SECONDS
        self.deadline = min(float(payload.get("deadline_ms", (time.time() + budget) * 1000)) / 1000,
                            time.time() + budget)
        self.guard, self.log = guard, log
        self.progress_at, self.progress_count = self.started, 0
        self.timings = {}

    def remaining(self):
        seconds = self.deadline - time.time()
        if seconds <= 0:
            raise TimeoutError("request deadline exceeded")
        return seconds


@contextmanager
def phase(name):
    started = time.monotonic()
    try:
        yield
    finally:
        request = CURRENT.get()
        if request:
            request.timings[name] = request.timings.get(name, 0) + round((time.monotonic() - started) * 1000, 2)


def check_deadline():
    request = CURRENT.get()
    if request:
        request.remaining()


@contextmanager
def work_window():
    """整文件期限持续计时；每次实际工作另受最多60秒保护。"""
    request = CURRENT.get()
    seconds = min(request.remaining(), MAX_ACTIVE_SECONDS) if request else MAX_ACTIVE_SECONDS
    with request.guard.active(seconds) if request and request.guard else nullcontext():
        yield
    check_deadline()


def index_progress(processed, written, batches):
    request = CURRENT.get()
    if not request:
        return
    metrics = {'index_chunks': processed, 'index_chunks_written': written, 'index_batches': batches}
    request.timings.update(metrics)
    now = time.monotonic()
    # 只随实际工作汇报，不新增定时器；长文件最多32条，每条至少间隔15秒。
    if request.log and request.progress_count < 32 and now - request.progress_at >= 15:
        request.log(json.dumps({'event': 'memory_index_progress', 'id': request.payload.get('id'),
                                'source_key': request.timings.get('source_key'), **metrics}))
        request.progress_at, request.progress_count = now, request.progress_count + 1


class BoundedClient:
    """Apply an RPC deadline even to memsearch's internal store calls."""
    def __init__(self, client):
        self.client = client

    def __getattr__(self, name):
        method = getattr(self.client, name)
        if name not in {"create_collection", "delete", "describe_collection", "drop_collection",
                        "get_collection_stats", "has_collection", "hybrid_search", "load_collection",
                        "query", "search", "upsert"}:
            return method
        def call(*args, **kwargs):
            request = CURRENT.get()
            timeout = min(10.0, request.remaining()) if request else 10.0
            if kwargs.get("timeout") is not None:
                timeout = min(timeout, kwargs["timeout"])
            kwargs["timeout"] = timeout
            with phase("database_ms"):
                return method(*args, **kwargs)
        return call


@contextmanager
def local_client_options():
    # memsearch 0.4.19 doesn't expose grpc_options. Scope the factory override
    # strictly to startup in this isolated, single-threaded child; restore it
    # before accepting requests. Never edit installed dependency files.
    import pymilvus
    original = pymilvus.MilvusClient
    def create(*args, **kwargs):
        options = dict(kwargs.pop("grpc_options", {}) or {})
        options.update({"grpc.keepalive_permit_without_calls": False,
                        "grpc.keepalive_time_ms": 300_000})
        kwargs["grpc_options"] = options
        kwargs.setdefault("timeout", 10.0)
        return BoundedClient(original(*args, **kwargs))
    pymilvus.MilvusClient = create
    try:
        yield
    finally:
        pymilvus.MilvusClient = original


class Scheduler:
    def __init__(self, sidecar, reply, log, capacity=128, guard=None):
        self.sidecar, self.reply, self.log = sidecar, reply, log
        self.guard = guard
        self.queue = queue.PriorityQueue(maxsize=capacity)
        self.sequence = itertools.count()
        self.indexing = set()
        self.index_failures = OrderedDict()
        self.closed = False
        sidecar.schedule_index = self.schedule_index
        sidecar.yield_reads = self.yield_reads

    def submit(self, req):
        for field in ("deadline_ms", "sent_at_ms"):
            if field in req and (not isinstance(req[field], (int, float)) or not math.isfinite(req[field])):
                self.reply({"id": req.get("id"), "error": "请求时间字段无效"})
                return
        priority = 0 if req.get("op") in ("search", "health", "expand") else 1
        try:
            self.queue.put_nowait((priority, next(self.sequence), req))
        except queue.Full:
            self.reply({"id": req.get("id"), "error": "检索队列繁忙，请稍后重试"})

    def schedule_index(self, path):
        key = index_path(path)
        if key in self.indexing:
            return
        failed = self.index_failures.get(key)
        if failed and failed['version'] == index_version(key) and time.monotonic() < failed['retry_at']:
            return
        try:
            self.queue.put_nowait((2, next(self.sequence), {"op": "ingest", "path": key, "background": True}))
            self.indexing.add(key)
        except queue.Full:
            pass  # A later search retries missing sources; never claim indexed.

    def record_index_result(self, key, version, succeeded):
        previous = self.index_failures.pop(key, None)
        if succeeded:
            return
        failures = previous['failures'] + 1 if previous and previous['version'] == version else 1
        self.index_failures[key] = {
            'version': version, 'failures': failures,
            'retry_at': time.monotonic() + min(3600, 600 * 2 ** min(failures - 1, 3)),
        }
        while len(self.index_failures) > INDEX_FAILURE_CACHE_LIMIT:
            self.index_failures.popitem(last=False)

    async def yield_reads(self):
        check_deadline()
        # Bound each interleave so a busy reader cannot starve indexing forever.
        for _ in range(8):
            # Peek and remove atomically; a concurrent stdin writer cannot fill
            # the slot between removing a background job and putting it back.
            with self.queue.mutex:
                if not self.queue.queue or self.queue.queue[0][0] != 0:
                    return
                item = heapq.heappop(self.queue.queue)
                self.queue.not_full.notify()
            await self.execute(item[2])
        check_deadline()

    async def execute(self, req):
        request = Request(req, self.guard, self.log)
        request.timings["queue_ms"] = max(0, round(time.time() * 1000 - req.get("sent_at_ms", time.time() * 1000), 2))
        token = CURRENT.set(request)
        outcome = "ok"
        key, version = None, None
        index_succeeded = False
        try:
            check_deadline()
            op = req.get("op")
            if op not in ("search", "ingest", "reindex", "health", "expand", "remove"):
                raise ValueError("unknown operation")
            if op == 'ingest' and req.get('path') is not None:
                with work_window():
                    key = index_path(req['path'])
                    request.timings['source_key'] = hashlib.sha256(key.encode('utf-8')).hexdigest()[:16]
                    # 保留开始索引时的版本，执行中改过的文件可以立即按新版本重试。
                    version = index_version(key)
            # 索引会在解析、分段、推理及数据库调用处开工作窗口，读请求仍整次保护。
            with nullcontext() if op in ('ingest', 'reindex') else work_window():
                result = await getattr(self.sidecar, op)(req)
            check_deadline()
            if op == 'ingest' and isinstance(result.get('chunks'), int):
                request.timings['chunks'] = result['chunks']
            if result.get("pending_sources"):
                request.timings["pending_sources"] = result["pending_sources"]
            if not req.get("background"):
                self.reply({"id": req.get("id"), **result})
            outcome = "error" if result.get("error") else "partial" if result.get("pending_sources") else "ok"
            index_succeeded = not result.get("error")
        except Exception as error:
            outcome = type(error).__name__
            if not req.get("background"):
                self.reply({"id": req.get("id"), "error": f"{type(error).__name__}: {error}"})
        finally:
            if key is not None:
                self.record_index_result(key, version, index_succeeded)
            if req.get("background"):
                self.indexing.discard(key)
            # No query, content, source path or credentials in timing logs.
            work_ms = round((time.monotonic() - request.started) * 1000, 2)
            if self.guard:
                try:
                    request.timings['rss_bytes'] = self.guard.sample()
                except OSError:
                    pass
            self.log(json.dumps({"event": "memory_request", "id": req.get("id"), "op": req.get("op"),
                                 "outcome": outcome, "work_ms": work_ms,
                                 "total_ms": round(work_ms + request.timings["queue_ms"], 2),
                                 **request.timings}, ensure_ascii=False))
            CURRENT.reset(token)

    async def run(self, stream):
        def read():
            for line in stream:
                try:
                    req = json.loads(line)
                    if not isinstance(req, dict):
                        raise ValueError("request must be an object")
                    self.submit(req)
                except (ValueError, TypeError):
                    self.reply({"id": None, "error": "请求不是 JSON 对象"})
            self.closed = True
        reader = threading.Thread(target=read, daemon=True)
        reader.start()
        while not self.closed or not self.queue.empty():
            try:
                _, _, req = self.queue.get(timeout=0.1)
            except queue.Empty:
                continue
            if self.closed and req.get("background"):
                continue
            await self.execute(req)
