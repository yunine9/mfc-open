import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { LocalAuth } from "../src/auth.ts";
import { createBusinessModule } from "../src/businessModuleLibrary.ts";
import { DATA_INTEGRITY_NOTICE, publicIntegrityFields } from "../src/dataIntegrity.ts";
import { saveKnowledgeDocument } from "../src/knowledgeDocuments.ts";
import { createTaskServer } from "../src/server.ts";
import { TaskService } from "../src/taskService.ts";
import { savePlGroup } from "../src/teamConfiguration.ts";
import { mfcTemp } from "./mfcTmp.ts";

test("共享读取接口隔离坏记录，管理员诊断和服务日志保留路径及原因", async t => {
  const dataDir = mfcTemp("mfc-data-integrity-");
  const auth = new LocalAuth(join(dataDir, "auth.json"));
  auth.bootstrapAdmin("admin", "test-admin-password");
  auth.createUser("developer", "test-user-password", "developer");
  savePlGroup(dataDir, undefined, { name: "验证组", members: ["developer"] }, auth.listUsers(), "admin");
  createBusinessModule(dataDir, { id: "healthy", name: "可用模块", description: "正常模块仍可读取", owner: "developer", repositories: ["https://example.test/healthy.git"] }, "admin");
  const doc = saveKnowledgeDocument(dataDir, { scope: "platform", title: "正常知识", content: "# 正常的文档" }, "developer");
  const domainId = `dkx-${randomUUID()}`, componentId = `cr-${randomUUID()}`, docId = `kd-${randomUUID()}`;
  const bad = [
    `domain-extraction/${domainId}/job.json`,
    `component-research/${componentId}/record.json`,
    `knowledge-documents/${docId}.json`,
    "business-modules/broken/module.json",
    "workflow-assets/wf-broken/asset.json",
    "skill-submissions/demo/submission-broken/submission.json",
    "component-governance/rule-policy.json",
    "knowledge-extract/ke-broken/job.json",
  ];
  for (const path of bad) {
    const file = join(dataDir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '{"private":"DO_NOT_EXPOSE');
  }

  const logs: string[] = [];
  t.mock.method(console, "warn", (message: string) => { logs.push(message); });
  const service = new TaskService({ dataDir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const server = createTaskServer(service, { auth });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  async function signIn(username: string, password: string) {
    const login = await fetch(base + "/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
    assert.equal(login.status, 200);
    return login.headers.get("set-cookie")!.split(";")[0];
  }

  try {
    const developer = await signIn("developer", "test-user-password");
    const admin = await signIn("admin", "test-admin-password");
    const check = async (path: string, status = 200, cookie = developer) => {
      const response = await fetch(base + path, { headers: { cookie } });
      const body = await response.text();
      assert.equal(response.status, status, `${path}: ${body}`);
      assert.doesNotMatch(body, /请检查|请修复|DO_NOT_EXPOSE|(?:domain-extraction|component-research|knowledge-documents|skill-submissions|business-modules|workflow-assets|component-governance|knowledge-extract)\/[^"\s]*\.json/, path);
      assert.ok(!body.includes(dataDir), path);
      return JSON.parse(body);
    };
    for (const path of ["/delivery-analytics/pl-groups", "/knowledge-tasks", "/business-modules", "/workflow-assets", "/workflow-assets/catalog", "/skills/submissions", "/component-knowledge"]) {
      assert.deepEqual((await check(path)).warnings, [DATA_INTEGRITY_NOTICE], path);
    }
    assert.equal((await check("/business-modules", 200, "")).modules[0].name, "可用模块");
    assert.equal((await check("/knowledge-documents?view=directory")).documents[0].id, doc.id);
    assert.equal((await check(`/knowledge-documents/${doc.id}`)).content, "# 正常的文档");
    await check(`/knowledge-documents/${docId}/versions`, 400);
    await check(`/domain-extraction/${domainId}`, 404);
    await check("/component-research");
    await check("/skills?view=directory");
    await check("/admin/data-integrity", 403);
    await check("/admin/data-integrity", 401, "");
    assert.deepEqual((await check("/knowledge-tasks", 200, admin)).warnings, [DATA_INTEGRITY_NOTICE]);

    const response = await fetch(base + "/admin/data-integrity", { headers: { cookie: admin } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const { records } = await response.json() as { records: Array<{ path: string; reason: string; task_id?: string; module_id?: string }> };
    for (const path of bad) {
      const record = records.find(record => record.path === path);
      assert.ok(record, path);
      assert.match(record.reason, /JSON/);
      assert.ok(logs.some(message => message.startsWith("[data-integrity]") && message.includes(path) && message.includes("JSON")), path);
      assert.equal(readFileSync(join(dataDir, path), "utf8"), '{"private":"DO_NOT_EXPOSE');
    }
    assert.equal(records.find(record => record.path === bad[0])?.task_id, domainId);
    assert.equal(records.find(record => record.path === bad[3])?.module_id, "broken");
    assert.ok(logs.every(message => !message.includes("DO_NOT_EXPOSE")));
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await service.shutdown();
  }
});

test("历史响应中的运维告警被替换，文档内容、仓内路径和业务告警保持原样", () => {
  const legacy = "请检查损坏的知识记录：domain-extraction/dkx-old/job.json";
  const inputs = {
    items: [{ error: "读取失败 knowledge-documents/kd-old.json", warning: "ENOENT: open '/srv/maeflow/data/private.json'" }],
    warnings: [legacy, "请核对当前仓库版本", legacy],
    source: { path: "docs/src.java" },
    content: legacy,
  };
  assert.deepEqual(JSON.parse(JSON.stringify(inputs, publicIntegrityFields)), {
    items: [{ error: DATA_INTEGRITY_NOTICE, warning: DATA_INTEGRITY_NOTICE }],
    warnings: [DATA_INTEGRITY_NOTICE, "请核对当前仓库版本"],
    source: inputs.source,
    content: legacy,
  });
});
