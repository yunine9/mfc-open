import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BUSINESS_KNOWLEDGE_INDEX, businessKnowledgeContext } from "../src/businessKnowledgeContext.ts";
import type { MaterializedBusinessModuleKnowledge } from "../src/businessModuleRuntime.ts";
import { mfcTemp } from "./mfcTmp.ts";

test("目录缺失、越界或软链接时不提供无效入口", () => {
  const root = mfcTemp("mfc-knowledge-context-");
  const workspace = join(root, "repo");
  const index = join(workspace, BUSINESS_KNOWLEDGE_INDEX);
  mkdirSync(dirname(index), { recursive: true });
  const knowledge: MaterializedBusinessModuleKnowledge = {
    index_path: index, warnings: [], skill_paths: [], entries: [{
      id: "orders", module_id: "orders", module_name: "订单", module_owner: "owner",
      title: "退款", summary: "退款规则", when_to_use: "退款时", form: "document",
      repositories: [], version: 1, digest: "digest", relative_path: "refund.md", path: join(workspace, "refund.md"),
    }],
  };
  assert.equal(businessKnowledgeContext(workspace, knowledge), undefined);
  const outside = join(root, "outside.md");
  writeFileSync(outside, "OUTSIDE-SECRET");
  assert.equal(businessKnowledgeContext(workspace, { ...knowledge, index_path: outside }), undefined);
  symlinkSync(outside, index);
  assert.equal(businessKnowledgeContext(workspace, knowledge), undefined);
  assert.equal(businessKnowledgeContext(workspace), undefined);
});
