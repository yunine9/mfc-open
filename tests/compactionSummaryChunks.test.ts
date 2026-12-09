import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateContextText, packCompactionSummaryChunks } from "../src/compactionSummaryChunks.ts";

test("摘要按实际预算装包，优先保留完整文本行和转义换行", () => {
  const first = "a".repeat(17) + "\\n";
  const second = "b".repeat(10);
  const third = "c".repeat(8);
  assert.deepEqual(packCompactionSummaryChunks([first + second, third], 7), [first, `${second}\n${third}`]);

  const literal = "abc\\\\nxy";
  assert.deepEqual(packCompactionSummaryChunks(["ZZ", literal, "end"], 3), ["ZZ\n", `${literal}\n`, "end"]);
});

test("单行大于整包时完整切分，中文、emoji 和空行不被改写", () => {
  const records = ["先核对\r\n\r\n", "中文🙂ab".repeat(27), "END\n"];
  const chunks = packCompactionSummaryChunks(records, 10);
  assert.equal(chunks.join(""), records.join("\n"));
  assert.ok(chunks.length > 2);
  for (const chunk of chunks) {
    assert.ok(estimateContextText(chunk) <= 10);
    assert.doesNotMatch(chunk, /^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
  }
  assert.deepEqual(packCompactionSummaryChunks([], 10), []);
  assert.throws(() => packCompactionSummaryChunks(["中"], 1), /预算不足/);
});
