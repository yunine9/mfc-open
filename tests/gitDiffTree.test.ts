import { test } from "node:test";
import assert from "node:assert/strict";
import {
  archivedFilePatch,
  changeTree,
  compactDirectory,
  displayDirectoryPaths,
  parseChanges,
} from "../web/src/gitDiffTree.ts";
import { diffReviewRows } from "../web/src/diffLines.ts";

test("从轮次差异还原短文档和长代码的两版全文、行号和增删数", () => {
  for (const [path, count] of [["spec.md", 22], ["src/example.ts", 180]] as const) {
    const before = Array.from({ length: count }, (_, i) => "line " + (i + 1));
    const after = before.slice();
    after.splice(19, 0, "## 隐私约定", "", "仅保留行号及原因。", "");
    if (path.endsWith(".ts")) after.splice(145, 1, "revised");
    const patch = archivedFilePatch(path, before.join("\n") + "\n", after.join("\n") + "\n");
    assert.ok(patch);
    assert.deepEqual([patch.additions, patch.deletions], path.endsWith(".ts") ? [5, 1] : [4, 0]);
    const rows = diffReviewRows(patch.lines);
    for (const [side, expected] of [["old", before], ["next", after]] as const) {
      assert.deepEqual(rows.flatMap(row => row.type === "line" && row[side] ? [row[side].text] : []), expected);
      assert.deepEqual(rows.flatMap(row => row.type === "line" && row[side] ? [row[side].number] : []), expected.map((_, i) => i + 1));
    }
  }
});

function changed(paths: string[]) {
  return parseChanges([
    "## 未暂存",
    ...paths.flatMap((path) => [
      `diff --git a/${path} b/${path}`,
      "@@ -1 +1 @@",
      "-old",
      "+next",
    ]),
  ].join("\n"));
}

test("单链目录合成一级缩进，深层文件名不会被目录层级吃光", () => {
  const tree = changeTree(changed([
    "src/main/java/com/acme/FooService.java",
    "src/main/java/com/acme/BarService.java",
  ]));
  const compacted = compactDirectory(tree.directories[0]);

  assert.equal(compacted.label, "src/main/java/com/acme");
  assert.equal(compacted.directory.path, "src/main/java/com/acme");
  assert.deepEqual(compacted.directory.files.map((file) => file.path), [
    "src/main/java/com/acme/BarService.java",
    "src/main/java/com/acme/FooService.java",
  ]);
});

test("存在分叉时停止合并，main 与 test 仍是可分别折叠的目录", () => {
  const tree = changeTree(changed([
    "src/main/java/com/acme/FooService.java",
    "src/test/java/com/acme/FooServiceTest.java",
  ]));
  const compacted = compactDirectory(tree.directories[0]);

  assert.equal(compacted.label, "src");
  assert.deepEqual(compacted.directory.directories.map((item) => item.name), [
    "main",
    "test",
  ]);
  assert.deepEqual(displayDirectoryPaths(tree), [
    "src",
    "src/main/java/com/acme",
    "src/test/java/com/acme",
  ], "一键展开/折叠只操作界面真正显示的压缩目录行");
});

test("变更统计包含空白新增/删除行，但不把 +++/--- 文件头算进去", () => {
  const files = parseChanges([
    "## 已提交",
    "diff --git a/src/a.ts b/src/a.ts",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -1,2 +1,2 @@",
    "-old",
    "-",
    "+next",
    "+",
  ].join("\n"));
  assert.equal(files[0].additions, 2);
  assert.equal(files[0].deletions, 2);
});

test("Git quoted UTF-8, spaces and rename headers retain their real paths", () => {
  const files = parseChanges([
    'diff --git "a/src/\\345\\221\\212\\350\\255\\246.cpp" "b/src/\\345\\221\\212\\350\\255\\246.cpp"',
    '@@ -1 +1 @@', '-before', '+after',
    'diff --git a/src/old name.cpp b/src/new name.cpp',
    'similarity index 100%', 'rename from src/old name.cpp', 'rename to src/new name.cpp',
  ].join('\n'));
  assert.deepEqual(files.map(file => file.path), ['src/告警.cpp', 'src/new name.cpp']);
  assert.equal(files[0].additions, 1);
});
