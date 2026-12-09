import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { buildPlGroupAnalytics, exportPlGroupAnalytics, plKnowledgePublications, type PlAnalyticsInput, type PlDeliveryFact, type PlIssueFact } from "../src/plGroupAnalytics.ts";
import { buildDeliveryAnalysis } from "../src/deliveryAnalytics.ts";
import type { TaskSummary } from "../src/taskService.ts";
import type { BusinessModule } from "../src/businessModuleLibrary.ts";
import { createBusinessModule, migrateBusinessModule } from "../src/businessModuleLibrary.ts";
import { savePlGroup } from "../src/teamConfiguration.ts";
import type { DomainKnowledgeJob, DomainArchiveBatch } from "../src/domainKnowledgeTypes.ts";
import type { KnowledgeTaskRow } from "../src/knowledgeTaskCenterTypes.ts";
import { LocalAuth } from "../src/auth.ts";
import { TaskService } from "../src/taskService.ts";
import { createTaskServer } from "../src/server.ts";
import type { PlGroupAnalyticsReport } from "../src/plGroupAnalyticsTypes.ts";

const from = "2026-11-01T00:00:00.000Z", before = "2026-12-01T00:00:00.000Z";
const people = [{ username: "dev", display_name: "张明" }, { username: "zero", display_name: "零成果成员" }];
function delivery(id: string, module = "access", account = "dev", first?: number, total = 100): PlDeliveryFact {
  return { id, title: id, delivery_id: "initial", account, repo: "repo", modules: [], business_module: { id: module, name: module },
    merged: true, at: from, completed_at: from, ...(first === undefined ? {} : { metric: { retained: { first, pipeline: total - first, review: 0, other: 0 }, rework: { first: 0, pipeline: 0, review: 0, other: 0 } } as PlDeliveryFact["metric"] }) };
}
function issue(id: string, state: PlIssueFact["state"] = "ok"): PlIssueFact {
  return { id, title: id, module: "同名模块", module_id: "access", account: "dev", concluded_at: from, state, solved_pass: state === "ok" };
}
function input(overrides: Partial<PlAnalyticsInput> = {}): PlAnalyticsInput {
  return { groups: [{ id: "pl", name: "接入组", members: ["dev", "zero"], updated_at: from, updated_by: "dev" }],
    modules: ["access", "empty"].map(id => ({ id, name: id, owner: "dev", assets: [], status: "active" } as unknown as BusinessModule)),
    people, deliveries: [], issues: [], issuesAvailable: true, formalModuleIds: [], knowledgeTasks: [], publications: [], range: { from, before }, ...overrides };
}

test("PL 成果归到责任人所在组，保留零成果成员，按交付轮次去重并加权", () => {
  const a = delivery("a", "access", "dev", 90), b = delivery("b", "access", "external", 1, 10);
  const report = buildPlGroupAnalytics(input({ deliveries: [a, b, delivery("missing"), delivery("cross", "other"), { ...a, metric: undefined }, { ...a, delivery_id: "next" }],
    issues: [{ ...issue("ok"), module_id: "other" }, issue("cancel", "canceled"), { ...issue("outside"), account: "external" }], formalModuleIds: ["access"] }));
  assert.equal(report.summary.requirements.completed, 4);
  assert.equal(report.summary.requirements.measured, 2);
  assert.equal(report.summary.requirements.first_percent, 90, "重复的缺统计行不覆盖已有统计");
  assert.equal(report.summary.formal_modules, 1);
  assert.equal(report.members[0].requirements.completed, 4);
  assert.equal(report.members[0].requirements.records.some(row => row.id.startsWith("b:")), false, "组外协作者的成果按责任人归属");
  assert.deepEqual(report.members.map(row => row.account), ["dev", "zero"]);
  assert.equal(report.members[1].requirements.completed, 0);
  assert.equal(report.summary.issues.completed, 1); assert.equal(report.summary.issues.solved, 1); assert.equal(report.summary.issues.total, 2); assert.equal(report.summary.issues.rate, 50);
  assert.equal(report.summary.issues.records.find(row => row.id === "cancel")?.terminated, true);
  assert.equal(report.modules[1].requirements.first_percent, null);
});

test("PL 成果：日期左闭右开、只计合入交付，知识建设保持当前状态，DTS 未接入不伪装为零", () => {
  const report = buildPlGroupAnalytics(input({ issuesAvailable: false, deliveries: [delivery("start"), { ...delivery("end"), completed_at: before }, { ...delivery("unknown"), completed_at: undefined }, { ...delivery("open"), merged: false }],
    knowledgeTasks: [
      { id: "building", kind: "domain", module_id: "access", title: "更新知识", group: "attention", status_label: "待审查", created_at: "2025-01-01" },
      { id: "done", kind: "domain", module_id: "access", title: "已完成", group: "completed", status_label: "已完成" },
      { id: "pending", kind: "domain", module_id: "access", title: "待合入", group: "completed", status_label: "MR 待合入", production: { archive: { state: "opened" } } },
    ] as KnowledgeTaskRow[] }));
  assert.equal(report.summary.requirements.completed, 1); assert.equal(report.summary.requirements.first_percent, null);
  assert.deepEqual(report.modules[0].knowledge.tasks.map(row => row.id), ["building", "pending"]);
  assert.equal(report.members[0].issues.available, false); assert.equal(report.summary.issues.rate, null);
  assert.throws(() => buildPlGroupAnalytics(input({ range: { from: before, before: from } })), /开始日期/);
  assert.throws(() => buildPlGroupAnalytics(input({ range: { from: "yesterday" } })), /范围无效/);
  assert.throws(() => buildPlGroupAnalytics(input({ groupId: "deleted" })), /不存在/);
  const empty = buildPlGroupAnalytics(input({ groups: [] })); assert.equal(empty.group_id, undefined); assert.deepEqual(empty.members, []);
});

test("模块建设按当前 Owner 归属，旧配置中同一成员只归最近更新的组", () => {
  const data = input();
  data.groups[0].members = ["dev"];
  data.groups.push({ id: "second", name: "第二组", members: ["zero"], updated_at: before, updated_by: "dev" });
  data.modules[1].owner = "zero";
  for (const module of data.modules) module.repositories = ["https://code.example/shared.git"];
  const report = buildPlGroupAnalytics(data);
  assert.deepEqual(report.modules.map(row => row.id), ["access"]);
  assert.deepEqual(report.groups.map(row => row.module_count), [1, 1]);
  data.modules[0].owner = "zero";
  assert.deepEqual(buildPlGroupAnalytics(data).modules, [], "原 Owner 的组不再保留已转出的模块");
  data.groups[0].members.push("zero");
  assert.deepEqual(buildPlGroupAnalytics(data).groups.map(row => row.module_count), [0, 2]);
});

function batch(at: string, operator = "dev", mr_state: "merged" | "opened" | "closed" = "merged"): DomainArchiveBatch {
  return { id: at, operator, created_at: at, documents: [{ id: "d", title: "设备发现知识" }], publications: [{ mr_state, url: "https://code.example/knowledge/merge_requests/1", documents: [{ id: "d", path: "guide.md" }, { id: "gone", path: "deleted.md", deleted: true }] }] } as DomainArchiveBatch;
}
test("知识发布：已确认合入、实际批次提交人及时间，排除未合入、删除和缺失归属的历史；不把轮询时间当发布日期", () => {
  const job = { id: "job", module_id: "access", operator: "creator", created_at: from, deleted_at: before,
    archive_batches: [batch("2026-11-20T00:00:00Z", "syncer"), batch(from), { ...batch(before), publications: [{ ...batch(before).publications[0], url: "https://code.example/knowledge/merge_requests/2", checked_at: from }] },
      { ...batch(from, "", "merged"), id: "unknown" }, batch(from, "dev", "opened"), batch(from, "dev", "closed")], publications: batch(from).publications } as DomainKnowledgeJob;
  const rows = plKnowledgePublications([job, { ...job, archive_batches: undefined }]);
  assert.equal(rows.length, 2, "同一 MR 的同一文档重试不重复计数，已删除任务的历史发布仍保留");
  assert.equal(rows.find(row => row.at === from)?.account, "dev", "取实际最早提交批次而非任务创建者或后续同步人");
  const report = buildPlGroupAnalytics(input({ publications: rows }));
  assert.equal(report.members[0].publications.length, 1); assert.equal(report.members[0].publications[0].title, "设备发现知识");
  assert.equal(plKnowledgePublications([{ ...job, archive_batches: [{ ...batch(from), publications: [{ ...batch(from).publications[0], url: "javascript:alert(1)" }] }] }]).length, 0);
  const removed = batch("2026-11-25T00:00:00Z"); removed.publications[0].documents[0].deleted = true;
  assert.equal(plKnowledgePublications([{ ...job, archive_batches: [removed, batch(from)] }]).length, 0, "同一 MR 后续删除的文稿不能用早期批次冒充发布成果");
});

test("需求责任人来自交付任务，父任务不重复统计，历史轮次沿用当前责任人", () => {
  const task = { id: "child", title: "交付单元", requirement: "需求", parent_task_id: "parent", luban_account: "dev", status: "completed", created_at: from, completed_at: from,
    delivery: { mr_state: "merged" }, delivery_generation: "next", delivery_history: [{ id: "initial", completed_at: from, started_at: from, delivery: { mr_state: "merged" } }] } as TaskSummary;
  const parent = { ...task, id: "parent", parent_task_id: undefined, luban_account: "owner", business_module: { id: "access", name: "接入" } };
  const rows = buildDeliveryAnalysis([parent, task]).rows;
  assert.equal(rows.length, 2); assert.ok(rows.every(row => row.account === "dev" && row.business_module?.id === "access"));
});

test("导出包含全部成员、数据边界和有效 Excel XML", () => {
  const bytes = exportPlGroupAnalytics(buildPlGroupAnalytics(input({ deliveries: [delivery("a")] })));
  const parsed = spawnSync("python3", ["-c", "import io,sys,zipfile,xml.etree.ElementTree as E\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\nassert z.testzip() is None\nfor f in z.namelist(): E.fromstring(z.read(f))\ns=''.join(z.read(f).decode() for f in z.namelist())\nassert '零成果成员' in s and '首次提交批次时间' in s\nprint('ok')"], { input: bytes, encoding: "utf8" });
  assert.equal(parsed.status, 0, parsed.stderr); assert.equal(parsed.stdout.trim(), "ok");
});

test("PL 成果 API：登录保护、普通成员读取和导出、非法范围、迁移模块、空组及未接入 DTS", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-pl-results-api-"));
  const auth = new LocalAuth(join(dir, "auth.json")); auth.bootstrapAdmin("admin", "admin-password"); auth.createUser("dev", "dev-password", "developer");
  const service = new TaskService({ dataDir: dir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const server = createTaskServer(service, { auth });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, path = "/delivery-analytics/pl-groups";
  try {
    assert.equal((await fetch(base + path)).status, 401); assert.equal((await fetch(base + path + "/export")).status, 401);
    const login = await fetch(base + "/auth/login", { method: "POST", body: JSON.stringify({ username: "dev", password: "dev-password" }) });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const call = (suffix = "") => fetch(base + path + suffix, { headers: { cookie } });
    assert.deepEqual((await (await call()).json() as PlGroupAnalyticsReport).groups, []);
    for (const id of ["old", "new"]) createBusinessModule(dir, { id, name: id, description: id, owner: "dev", repositories: ["https://code.example/repo.git"] }, "dev");
    const group = savePlGroup(dir, undefined, { name: "接入 PL", members: ["dev"] }, people, "dev");
    migrateBusinessModule(dir, "old", "new", "dev");
    const result = await call(`?group_id=${group.id}&from=${from}&before=${before}`); assert.equal(result.status, 200);
    const report = await result.json() as PlGroupAnalyticsReport;
    assert.deepEqual(report.modules.map(row => row.id), ["new"]); assert.equal(report.members[0].account, "dev"); assert.equal(report.summary.issues.available, false);
    assert.equal((await call("?from=no")).status, 400); assert.equal((await call("?group_id=missing")).status, 400);
    const download = await call(`/export?group_id=${group.id}&from=${from}&before=${before}`); assert.equal(download.status, 200);
    assert.match(download.headers.get("content-type")!, /spreadsheetml.sheet/); assert.equal(Buffer.from(await download.arrayBuffer()).subarray(0, 2).toString(), "PK");
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); await service.shutdown(); rmSync(dir, { recursive: true, force: true }); }
});
