import { test } from "node:test";
import assert from "node:assert/strict";
import { CompactionCacheUsage } from "../src/compactionCacheUsage.ts";

test("按网关实报的缓存读取解释缺口，区分压缩、请求间隔和未知原因", () => {
  const logs: string[] = [];
  const usage = new CompactionCacheUsage(line => logs.push(line));
  for (const [at, input, read] of [[0, 6000, 0], [100, 6000, 0], [200, 5000, 4800]]) {
    usage.requestPrepared(1, at);
    usage.observe(input, read);
  }
  assert.deepEqual(logs, []);
  usage.historyChanged();
  usage.requestPrepared(1, 300);
  usage.observe(4000, 1000);
  usage.requestPrepared(2, 301_000);
  usage.observe(4000, 0);
  usage.requestPrepared(3, 302_000);
  usage.observe(4000, 0);
  assert.match(logs[0], /3000 tokens.*改写了历史/);
  assert.match(logs[1], /超过五分钟/);
  assert.match(logs[2], /原因待确认/);
});

test("同一次请求多次改写只计一次，频繁改写只统计最近十轮", () => {
  const logs: string[] = [];
  const usage = new CompactionCacheUsage(line => logs.push(line));
  for (const turn of [1, 2, 11, 12]) {
    usage.historyChanged();
    usage.historyChanged();
    usage.requestPrepared(turn);
  }
  assert.deepEqual(logs, []);
  usage.historyChanged();
  usage.requestPrepared(12);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /三次请求/);
});
