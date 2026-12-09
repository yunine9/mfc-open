import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { duplicateReadBatchEntries } from "../src/readBatchCompaction.ts";
import { shortenWorkspaceReadOutput } from "../src/readCompaction.ts";
import { mfcTemp } from "./mfcTmp.ts";

const assistant = {
  role: "assistant" as const, api: "anthropic-messages" as const, provider: "maeflow", model: "scripted-v1",
  timestamp: 1,
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
};

type Result = {
  path: string; text: string; name?: string; offset?: number; limit?: number; error?: boolean;
  note?: string; recovery?: boolean; pending?: boolean;
};

function appendBatch(manager: SessionManager, label: string, results: Result[], finding?: string): string[] {
  const ids = [manager.appendMessage({ ...assistant, stopReason: "toolUse", content: [
    ...(finding ? [{ type: "text" as const, text: finding }] : []),
    ...results.map(({ name, path, offset, limit }, index) => ({
      type: "toolCall" as const, id: `${label}-${index}`, name: name ?? "read",
      arguments: { path, ...(offset === undefined ? {} : { offset }), ...(limit === undefined ? {} : { limit }) },
    })),
  ] })];
  for (const [index, result] of results.entries()) {
    if (result.pending) continue;
    ids.push(manager.appendMessage({ role: "toolResult", toolCallId: `${label}-${index}`,
      toolName: result.name ?? "read", timestamp: 1, isError: Boolean(result.error), content: [
        { type: "text", text: result.text }, ...(result.note ? [{ type: "text" as const, text: result.note }] : []),
      ], ...(result.recovery ? { details: { recovery: "durable-receipt" } } : {}),
    }));
  }
  return ids;
}

function fixture() {
  const root = mfcTemp("mfc-read-batch-");
  const manager = SessionManager.create(root, join(root, "sessions"));
  manager.appendMessage({ role: "user", content: "先核对两个文件，保留已有结论。", timestamp: 1 });
  return { root, manager, plan: () => duplicateReadBatchEntries(manager.buildSessionProjection().entries) };
}

test("只有完整、逐字相同且有较晚保留结果的整个 Read 批次能被移除", () => {
  const { manager, plan } = fixture();
  const a = { path: "src/a.ts", offset: 2, limit: 3, text: "a\n\n[2 more lines in file. Use offset=5 to continue.]" };
  const b = { path: "src/b.ts", text: "b" };
  const old = appendBatch(manager, "old", [a, b]);
  const one = appendBatch(manager, "single", [a]);
  manager.appendMessage({ ...assistant, stopReason: "stop", content: [{ type: "text", text: "已有核对结论。" }] });
  const laterA = appendBatch(manager, "later-a", [a]);
  const laterB = appendBatch(manager, "later-b", [b]);
  const count = manager.getEntryCount();

  assert.deepEqual(plan(), [old, one]);
  assert.equal(manager.getEntryCount(), count, "规划不改原始会话或投影");
  assert.ok([...laterA, ...laterB].every(id => manager.getEntry(id)));
});

test("保留变动、范围差异、宿主附注、读取失败、恢复回执、思考结论和混合写入批次", () => {
  const { manager, plan } = fixture();
  const source = { path: "src/a.ts", offset: 2, text: "same\n[Use offset=8]" };
  appendBatch(manager, "changed", [{ ...source, text: "same\n[Use offset=9]" }]);
  appendBatch(manager, "different-range", [{ ...source, offset: 3 }]);
  appendBatch(manager, "different-path", [{ ...source, path: "src/b.ts" }]);
  appendBatch(manager, "note", [{ ...source, note: "HOST-READ-NOTE" }]);
  appendBatch(manager, "error", [{ ...source, error: true }]);
  appendBatch(manager, "recovered", [{ ...source, recovery: true }]);
  appendBatch(manager, "finding", [source], "文件使用同一缓存键，已验证。");
  appendBatch(manager, "mixed-write", [source, { name: "write", path: "src/b.ts", text: "已保存" }]);
  appendBatch(manager, "unique-in-batch", [source, { path: "src/only-once.ts", text: "独有正文" }]);
  const old = appendBatch(manager, "complete-duplicate", [source]);
  appendBatch(manager, "latest-complete", [source]);
  appendBatch(manager, "pending", [{ ...source, pending: true }]);
  assert.deepEqual(plan(), [old]);
});

test("相同轻量引用可以去重，只有引用的后来读取不能替代较早的可见完整正文", () => {
  const { root, manager, plan } = fixture();
  const source = { path: "source.ts", text: "const source = 1;\n" };
  writeFileSync(join(root, source.path), source.text);
  const reference = shortenWorkspaceReadOutput(root, { path: source.path }, source.text);
  assert.ok(reference);
  const raw = appendBatch(manager, "raw", [source]);
  const old = appendBatch(manager, "old-ref", [source]);
  const later = appendBatch(manager, "later-ref", [source]);
  appendBatch(manager, "latest-other", [{ path: "another.ts", text: "独有正文" }]);
  for (const id of [old[1], later[1]]) manager.appendContextEdit(id, { content: [{ type: "text", text: reference }] });

  assert.deepEqual(plan(), [old]);
  assert.match(JSON.stringify(manager.getEntry(raw[1])), /const source = 1/);
  const anotherVersion = reference.replace(/("version":")([a-f0-9])/, (_, prefix: string, first: string) =>
    `${prefix}${first === "0" ? "1" : "0"}`);
  manager.appendContextEdit(later[1], { content: [{ type: "text", text: anotherVersion }] });
  assert.deepEqual(plan(), [], "正文相同但引用版本有差别时保留两次读取");
});

test("被改写的后来调用参数不能为较早的读取作证", () => {
  const { manager, plan } = fixture();
  appendBatch(manager, "old", [{ path: "source.ts", text: "内容相同" }]);
  const later = appendBatch(manager, "later", [{ path: "different.ts", text: "内容相同" }]);
  manager.appendContextEdit(later[0], { content: [
    { type: "toolCall", id: "later-0", name: "read", arguments: { path: "source.ts" } },
  ] });
  assert.deepEqual(plan(), []);
});
