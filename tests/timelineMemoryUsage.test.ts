import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildTimeline } from "../src/timeline.ts";

test("过程时间线不展示 0 条或不可用的记忆检索", () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-timeline-memory-"));
  try {
    writeFileSync(join(dir, "memory-usage.jsonl"), [
      { moment: "context", status: "ready", ids: [], query: "空命中", ts: "2026-11-11T00:00:00Z" },
      { moment: "search", status: "ready", ids: [], query: "空检索", ts: "2026-11-11T00:01:00Z" },
      { moment: "context", status: "unavailable", ids: [], query: "不可用", ts: "2026-11-11T00:02:00Z" },
      { moment: "context", status: "ready", ids: ["a", "b"], query: "有命中", ts: "2026-11-11T00:03:00Z" },
      { moment: "edit", ids: [], digest: true, dir: "src", ts: "2026-11-11T00:04:00Z" },
    ].map((row) => JSON.stringify(row)).join("\n") + "\n");
    const memory = buildTimeline(dir, dir).filter((entry) => entry.kind === "memory");
    assert.equal(memory.length, 2);
    assert.ok(memory.some((entry) => /本轮提供 2 条相关记忆/.test(entry.title)));
    assert.ok(memory.some((entry) => /目录摘要/.test(entry.title)));
    assert.ok(!memory.some((entry) => /本轮提供 0 条|命中 0 条/.test(entry.title)));
    assert.ok(!memory.some((entry) => /暂不可用/.test(entry.title)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
