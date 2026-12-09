import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deliveryScopeViolations, describeDirtyPaths, listedPaths, pathWithinScope,
  scopeViolationDetail,
} from "../src/pushReviewPolicy.ts";

test("脏路径与越界清单的截断", () => {
  assert.equal(describeDirtyPaths(["a", "b"]), "a、b");
  assert.equal(describeDirtyPaths(["1", "2", "3", "4", "5", "6", "7"]), "1、2、3、4、5 等 7 个路径");
  const many = Array.from({ length: 23 }, (_, i) => `f${i}`);
  assert.ok(listedPaths(many).endsWith(" 等 23 个"));
  assert.equal(listedPaths(["x"]), "x");
});

test("越界判定:前缀按路径段闭合、豁免与流程规格不算;裁决话术点名外来提交", () => {
  assert.ok(pathWithinScope("src/filter/A.java", ["src/filter"]));
  assert.ok(pathWithinScope("src/filter", ["src/filter/"]), "尾斜杠不影响");
  assert.ok(!pathWithinScope("src/filterX/B.java", ["src/filter"]), "裸 startsWith 会把邻居目录错认成面内");
  const violations = deliveryScopeViolations({
    committed: ["docs/specs/index.md", "src/filter/A.java", "src/filterX/B.java", "pom.xml"],
    scopePaths: ["src/filter"], exempt: new Set(["pom.xml"]),
    processArtifact: (path) => path.startsWith("docs/specs/"),
  });
  assert.deepEqual(violations, ["src/filterX/B.java"]);
  const detail = scopeViolationDetail("接口模块", "src/filterX/B.java", 2);
  assert.match(detail, /^本单元\(接口模块\)的提交改动越出负责文件面:src\/filterX\/B\.java。/);
  assert.match(detail, /本分支上有 2 条别人直接推的提交/);
  assert.doesNotMatch(scopeViolationDetail("接口模块", "x", 0), /别人直接推/);
});
