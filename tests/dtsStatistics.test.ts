import assert from "node:assert/strict";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { LocalAuth } from "../src/auth.ts";
import { createBusinessModule } from "../src/businessModuleLibrary.ts";
import { dtsStatisticsAccounts } from "../src/dtsStatistics.ts";
import { DtsStatisticsCollector } from "../src/dtsStatisticsCollector.ts";
import type { DtsStatisticsDetail, DtsStatisticsDetailPage, DtsStatisticsReport } from "../src/dtsStatisticsTypes.ts";
import type { PlGroupAnalyticsReport } from "../src/plGroupAnalyticsTypes.ts";
import { McpDtsGateway, McpGateway } from "../src/issueFlow/gateways.ts";
import type { IssueOnceGeneratedSession, IssueOnceGeneratedStats } from "../src/issueFlow/codeOrigin.ts";
import { IssueFlowService } from "../src/issueFlow/service.ts";
import { VERIFY_FAIL_NOTE_PREFIX } from "../src/issueFlow/state.ts";
import { createTaskServer } from "../src/server.ts";
import { TaskService } from "../src/taskService.ts";
import { listPlGroups, savePlGroup } from "../src/teamConfiguration.ts";
import { mfcTemp } from "./mfcTmp.ts";

const day = 86_400_000;
const from = "2026-11-01T00:00:00.000Z";
const before = "2026-11-08T00:00:00.000Z";

function row(dtsBizNo: string, created = "2026-11-01 08:00:00", dtsStatusName = "已关闭") {
  return { dtsBizNo, briefDesc: `问题 ${dtsBizNo}`, dtsStatusName, fixtureCreated: created };
}

interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

function gatewayWith(call: (params: ToolCall) => { value: unknown } | { limited: boolean }) {
  const fetchImpl: typeof fetch = async (_url, options) => {
    const { id, method, params } = JSON.parse(String(options?.body));
    if (method === "initialize") return Response.json({ id, result: {} });
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    assert.equal(method, "tools/call");
    const answer = call(params);
    if ("limited" in answer) return new Response("too many requests", { status: 429, headers: { "Retry-After": "3" } });
    return Response.json({ id, result: { content: [{ type: "text", text: JSON.stringify({ status: "success", result: answer.value }) }] } });
  };
  return new McpDtsGateway(new McpGateway({ url: "http://dts.test", fetchImpl }));
}

test("按最后实施修改人分页，含关闭单，429 退避且旧数据不重复认领已转交的问题单", async () => {
  const dir = mfcTemp("mfc-dts-statistics-");
  let now = Date.parse("2026-11-10T10:00:00Z");
  const calls: Array<{ account: string; page: number; at: number }> = [];
  let phase = 0;
  const gateway = gatewayWith(({ name, arguments: args }) => {
    if (name === "getAllField") {
      assert.deepEqual(args, {});
      return { value: [{ fieldCode: "fixtureUpdated", label: "更新时间" }, { fieldCode: "fixtureCreated", label: "创建时间" }] };
    }
    assert.equal(name, "listByVersionAndHead");
    assert.equal(args.arg1, 200);
    assert.deepEqual(args.arg8, []);
    assert.deepEqual(args.arg11, ["fixtureCreated", "sFeatureNoName"]);
    const [condition] = args.arg12 as [{ fieldName: string; operator: string; value: [string] }];
    const [account] = condition.value;
    assert.deepEqual(condition, { fieldName: "last_dts009_handler", operator: "EqualName", value: [account] });
    const page = Number(args.arg0);
    calls.push({ account, page, at: now });
    if (account === "009" && phase) return { limited: true };
    if (account === "009") return { value: { datas: [row("DTS-ONE"), row("DTS-009")], total: "2" } };
    if (phase) return { value: { datas: [row("DTS-ONE")], total: "1" } };
    if (page === 1) return { value: { datas: Array.from({ length: 200 }, (_, index) => row(`DTS-${index}`)), total: 201 } };
    if (calls.filter(call => call.account === account && call.page === 2).length === 1) return { limited: true };
    return { value: { datas: [row("DTS-200")], total: 201 } };
  });
  const options = {
    dataDir: dir, gateway, accounts: () => ["008", "009", "008"], now: () => now,
    wait: async (ms: number) => { now += ms; }, intervalMs: 0, retentionDays: 2,
  };
  const collector = new DtsStatisticsCollector(options);
  const run = collector.refresh();
  assert.ok(run);
  assert.equal(collector.refresh(), run);
  assert.equal(collector.status().collecting, true);
  await run;
  assert.deepEqual(calls.map(call => [call.account, call.page]), [["008", 1], ["008", 2], ["008", 2], ["009", 1]]);
  assert.equal(calls[1].at - calls[0].at, 1000);
  assert.equal(calls[2].at - calls[1].at, 3000);
  const first = collector.snapshot()!;
  assert.equal(first.members["008"].tickets!.length, 201);
  assert.deepEqual(first.members["008"].tickets!.at(-1), { ticket: "DTS-200", title: "问题 DTS-200", status: "已关闭", created_at: from });

  phase = 1;
  now += day;
  await collector.refresh();
  const second = new DtsStatisticsCollector(options).snapshot()!;
  assert.equal(second.members["008"].tickets!.length, 1);
  assert.equal(second.members["008"].tickets![0].ticket, "DTS-ONE");
  assert.equal(second.members["009"].collected_at, first.members["009"].collected_at);
  assert.deepEqual(second.members["009"].tickets?.map(ticket => ticket.ticket), ["DTS-009"]);
  assert.match(second.members["009"].warning!, /限流/);
  const failures = calls.filter(call => call.account === "009").slice(1);
  assert.equal(failures.length, 4);
  assert.deepEqual(failures.slice(1).map((call, index) => call.at - failures[index].at), [3000, 4000, 8000]);

  now += 2 * day;
  await collector.refresh();
  assert.deepEqual(readdirSync(join(dir, "dts-statistics")), ["2026-11-13.json"]);
  assert.equal(collector.snapshot()!.members["009"].tickets, undefined);
});

test("缺失创建时间与网关异常显示不可用，零张的成功响应保留为零", async () => {
  const dir = mfcTemp("mfc-dts-statistics-missing-");
  const gateway = gatewayWith(({ arguments: args }) => {
    const [{ value: [account] }] = args.arg12 as [{ value: [string] }];
    return { value: { datas: account === "bad" ? [{ dtsBizNo: "DTS-MISSING" }] : [], total: account === "bad" ? 1 : 0 } };
  });
  const collector = new DtsStatisticsCollector({
    dataDir: dir, accounts: () => ["bad", "empty"], gateway, createdField: "fixtureCreated",
    intervalMs: 0, wait: async () => {}, retentionDays: 30,
  });
  await collector.refresh();
  assert.equal(collector.snapshot()!.members.bad.tickets, undefined);
  assert.match(collector.snapshot()!.members.bad.warning!, /创建时间字段 fixtureCreated/);
  assert.deepEqual(collector.snapshot()!.members.empty.tickets, []);
});

test("定时采集按间隔运行，重启读取最近快照，停止后取消定时器", async t => {
  const dataDir = mfcTemp("mfc-dts-statistics-scheduler-");
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date("2026-11-10T10:00:00Z") });
  let runs = 0;
  const options = {
    dataDir, accounts: () => ["008"], intervalMs: day, retentionDays: 30, createdField: "fixtureCreated",
    gateway: {
      statisticsCreatedField: async () => "fixtureCreated",
      listStatisticsPage: async () => { runs++; return { tickets: [], total: 0 }; },
    },
  };
  const collector = new DtsStatisticsCollector(options);
  collector.start();
  t.mock.timers.tick(29_999);
  assert.equal(runs, 0);
  t.mock.timers.tick(1);
  assert.equal(runs, 1);
  await collector.refresh();
  collector.stop();
  const restarted = new DtsStatisticsCollector(options);
  restarted.start();
  t.mock.timers.tick(day - 1);
  assert.equal(runs, 1);
  t.mock.timers.tick(1);
  assert.equal(runs, 2);
  await restarted.refresh();
  restarted.stop();
  t.mock.timers.tick(day);
  assert.equal(runs, 2);
});

test("统计 API 按最后实施修改人归组，模块只看平台会话，沿用 DTS 取消判定", async () => {
  const dir = mfcTemp("mfc-dts-statistics-api-");
  const auth = new LocalAuth(join(dir, "auth.json"));
  auth.bootstrapAdmin("admin", "admin-password");
  auth.createUser("008", "dev-password", "developer", "陈明");
  auth.createUser("009", "dev-password", "developer", "刘敏");
  const old = { username: "010" };
  const groupA = savePlGroup(dir, undefined, { name: "接入 PL", members: [old.username] }, [...auth.listUsers(), old], "admin");
  const groupB = savePlGroup(dir, undefined, { name: "网络 PL", members: ["008"] }, auth.listUsers(), "admin");
  for (const [id, name, owner] of [["network", "网络管理", "010"], ["access", "网元接入", "010"], ["other", "其他模块", "008"]]) {
    createBusinessModule(dir, { id, name, owner, description: "DTS 统计样本",
      repositories: ["https://code.example/team/" + id + ".git"] }, "admin");
  }
  const outcomes = [
    ["DTS-CANCELED", "canceled", "terminated"], ["DTS-WAITING", "waiting_user", "ongoing"], ["DTS-RESTART", "running", "ongoing"],
    ["DTS-FAILED", "failed", "failed"], ["DTS-ARCHIVED-NON-ISSUE", "archived", "archived"],
  ] as const;
  const rows = [
    { ...row("DTS-ONE"), sFeatureNoName: "平台外手填 / 别名", solutionHandlers: ["008", "010"], last_dts009_handler: "010" },
    { ...row("DTS-THREE"), sFeatureNoName: "网元接入", solutionHandlers: ["010"], last_dts009_handler: "010" },
    { ...row("DTS-SEPARATE", "2026-11-08 07:59:59"), sFeatureNoName: "网络管理", solutionHandlers: ["008"], last_dts009_handler: "008" },
    { ...row("DTS-CUTOFF", "2026-11-08 08:00:00"), solutionHandlers: ["008"], last_dts009_handler: "008" },
    { ...row("DTS-OLDER", "2026-11-01 07:59:59"), solutionHandlers: ["008"], last_dts009_handler: "008" },
    { ...row("DTS-TWO", "2026-11-08 07:59:59", "实施中"), solutionHandlers: ["009"], last_dts009_handler: "009" },
    ...["DTS-COMPLETE", "DTS-WRONG", "DTS-LEGACY", ...outcomes.map(([ticket]) => ticket)]
      .map(ticket => ({ ...row(ticket), sFeatureNoName: "网络管理", solutionHandlers: ["008"], last_dts009_handler: "008" })),
    { ...row("DTS-UNMATCHED-TEXT"), solutionHandlers: ["008"], last_dts009_handler: "008" },
  ];
  const legacyDate = "2026-11-09T00:00:00.000Z";
  const legacyMember = { collected_at: legacyDate, tickets: [{ ticket: "DTS-ONE", title: "协作单", created_at: from }] };
  const snapshotDir = join(dir, "dts-statistics");
  mkdirSync(snapshotDir);
  writeFileSync(join(snapshotDir, "2026-11-09.json"), JSON.stringify({ collected_at: legacyDate, members: { "008": legacyMember, "010": legacyMember } }));
  const collectedAccounts = new Set<string>();
  const gateway = gatewayWith(({ arguments: args }) => {
    const [{ fieldName, value: [account] }] = args.arg12 as [{ fieldName: string; value: [string] }];
    collectedAccounts.add(account);
    const datas = rows.filter(ticket => fieldName === "last_dts009_handler" ? ticket.last_dts009_handler === account : ticket.solutionHandlers.includes(account));
    return { value: { datas, total: datas.length } };
  });
  const collector = new DtsStatisticsCollector({
    dataDir: dir, accounts: () => dtsStatisticsAccounts(listPlGroups(dir)),
    gateway, createdField: "fixtureCreated", intervalMs: 0, wait: async () => {}, retentionDays: 30,
    now: () => Date.parse("2026-11-10T10:00:00Z"),
  });
  const service = new TaskService({ dataDir: dir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 });
  const laterStart = "2026-11-07T10:00:00Z";
  const earlierStart = "2026-11-03T10:00:00Z";
  for (const [id, ticket, status, at, kind, startedAt] of [
    ["issue-older", "DTS-OLDER", "archived", "2026-11-05T13:00:00Z", "delivered"],
    ["issue-one-after", "DTS-ONE", "archived", before, "delivered", laterStart],
    ["issue-one-canceled", "DTS-ONE", "canceled", legacyDate, undefined, earlierStart],
    ["issue-complete", "DTS-COMPLETE", "completed", before, undefined],
    ["issue-canceled-old-success", "DTS-CANCELED", "archived", legacyDate, "delivered", earlierStart],
    ["issue-wrong-old-success", "DTS-WRONG", "archived", legacyDate, "delivered", earlierStart],
    ["issue-wrong", "DTS-WRONG", "canceled", legacyDate, undefined, laterStart],
    ["issue-legacy", "DTS-LEGACY", "canceled", legacyDate, undefined, laterStart],
    ["issue-unbound", undefined, "archived", before, "delivered"],
    ...outcomes.map(([ticket, status], index) =>
      [`issue-run-${index}`, ticket, status, before, status === "archived" ? "non_issue" : undefined,
        status === "waiting_user" ? laterStart : undefined] as const),
  ] as const) {
    const root = join(dir, "issues", id);
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, "issue.json"), JSON.stringify({ id, account: "008", ticket, title: "统计样本", description: "",
      module: id === "issue-canceled-old-success" ? "旧模块" : "网络管理", module_id: id === "issue-canceled-old-success" ? undefined : "network", execution_started_at: startedAt,
      source: "dts", scenario: "ticket", stage: "mr_green", stage_at: at, created_at: "2026-10-31T00:00:00Z", updated_at: at,
      status, cancel_reason: id === "issue-wrong" ? "wrong_module" : id === "issue-legacy" ? undefined : status === "canceled" ? "slow" : undefined, conclusion: kind ? { kind, at } : undefined,
      transitions: id === "issue-complete" ? [{ at, source: "platform", note: VERIFY_FAIL_NOTE_PREFIX }] : undefined,
    }));
    if (id === "issue-run-0") writeFileSync(join(root, "events.jsonl"), JSON.stringify({
      eventId: 1, taskId: id, sessionId: "main", kind: "session_started", ts: laterStart, payload: { resume: false },
    }) + "\n");
  }
  const issues = new IssueFlowService({ dataDir: dir, provider: "test", model: "test", modelsJson: {}, maxConcurrentTurns: 0 });
  issues.create({ account: "009", title: "已拉入平台", ticket: "dts-one" });
  const canceledBeforeRun = issues.create({ account: "008", title: "排队时终止", ticket: "DTS-SEPARATE" });
  await issues.control(canceledBeforeRun.id, { action: "cancel", reason: "slow" });
  issues.create({ account: "008", title: "平台独有", ticket: "DTS-PLATFORM-ONLY" });
  const server = createTaskServer(service, { auth, issueFlow: issues, dtsStatistics: collector });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const path = origin + "/delivery-analytics/dts-statistics";
  try {
    assert.equal((await fetch(path)).status, 401);
    async function login(username: string, password: string) {
      const response = await fetch(origin + "/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
      return response.headers.get("set-cookie")!.split(";")[0];
    }
    const dev = await login("008", "dev-password");
    const admin = await login("admin", "admin-password");
    const get = (suffix = "") => fetch(path + suffix, { headers: { cookie: dev } });
    const refresh = (cookie: string) => fetch(path + "/refresh", { method: "POST", headers: { cookie } });
    assert.equal((await refresh(dev)).status, 403);
    assert.equal(collector.snapshot(), null);
    assert.equal((await (await get()).json() as DtsStatisticsReport).summary.total, undefined);
    assert.equal((await refresh(admin)).status, 202);
    await collector.refresh();
    assert.deepEqual([...collectedAccounts], ["008", "010"]);
    const range = `from=${from}&before=${before}`;
    const report = await (await get(`?${range}`)).json() as DtsStatisticsReport;
    assert.equal(report.can_refresh, false);
    const dts = await fetch(origin + "/issues/once-generated", { headers: { cookie: dev } });
    assert.equal(dts.status, 200);
    const dtsReport = await dts.json() as IssueOnceGeneratedStats;
    assert.deepEqual(report.summary, { total: 12, platform: 7, solved: 1, member_count: 2, collected_members: 2, stale_members: 0 });
    assert.deepEqual(report.members, []);
    assert.deepEqual(report.groups, [groupA, groupB].map(({ id, name }) => ({ id, name })));
    assert.deepEqual(report.by_group.map(group => group.id), [groupA.id, groupB.id]);
    const groupReport = async (id: string) => (await (await get(`?${range}&group_id=${id}&sessions=1`)).json()) as DtsStatisticsReport<IssueOnceGeneratedSession>;
    const filtered = await groupReport(groupA.id);
    const network = await groupReport(groupB.id);
    assert.deepEqual(filtered.by_group.map(row => [row.id, row.member_count, row.total]), [[groupA.id, 1, 2]]);
    assert.deepEqual(filtered.members.map(row => [row.account, row.total, row.platform, row.solved]), [["010", 2, 1, 1]]);
    assert.deepEqual(network.members.map(row => [row.account, row.total, row.platform, row.solved, row.group_names]), [["008", 10, 6, 0, ["网络 PL"]]]);
    assert.deepEqual(report.by_group.filter(row => row.id === groupB.id).map(row => [row.total, row.platform, row.solved]), [[10, 6, 0]]);
    assert.deepEqual(filtered.modules, [{ key: "id:network", name: "网络管理", platform: 1, solved: 1 }]);
    assert.deepEqual(network.modules, [{ key: "id:network", name: "网络管理", platform: 6, solved: 0 }]);
    const details = (await Promise.all([groupA, groupB].map(async group =>
      (await (await get(`/details?${range}&group_id=${group.id}`)).json()) as DtsStatisticsDetail[]))).flat();
    const byTicket = new Map(details.map(detail => [detail.ticket, detail]));
    assert.deepEqual([byTicket.get("DTS-ONE")?.issue_id, byTicket.get("DTS-ONE")?.outcome], ["issue-one-after", "solved"]);
    assert.equal(byTicket.get("DTS-ONE")?.module, "平台外手填 / 别名");
    assert.deepEqual([byTicket.get("DTS-COMPLETE")?.issue_id, byTicket.get("DTS-COMPLETE")?.outcome], ["issue-complete", "completed"]);
    for (const [index, [ticket, , outcome]] of outcomes.entries()) {
      assert.deepEqual([byTicket.get(ticket)?.issue_id, byTicket.get(ticket)?.outcome], [`issue-run-${index}`, outcome], ticket);
    }
    assert.equal(byTicket.get("DTS-SEPARATE")?.issue_id, undefined);
    assert.equal(byTicket.get("DTS-WRONG")?.issue_id, undefined);
    assert.equal(byTicket.get("DTS-LEGACY")?.issue_id, undefined);
    assert.equal(byTicket.has("DTS-UNMATCHED-TEXT"), true);
    assert.equal((await get(`?${range}&group_id=unclassified`)).status, 400);
    assert.equal((await get(`/details?${range}&group_id=unclassified`)).status, 400);
    const sessions = [...(filtered.sessions?.rows ?? []), ...(network.sessions?.rows ?? [])];
    assert.equal(sessions.length, report.summary.platform);
    assert.equal(sessions.find(row => row.id === "issue-run-0")?.cancel_reason, "slow");
    assert.equal(sessions.find(row => row.id === "issue-one-after")?.solved_pass, true);
    assert.equal(sessions.find(row => row.id === "issue-one-after")?.implementation_account, "010");
    assert.equal(sessions.find(row => row.id === "issue-one-after")?.module, "网络管理");
    assert.equal(sessions.find(row => row.id === "issue-one-after")?.reporter, "008");
    assert.equal(sessions.some(row => row.id.includes("wrong") || row.id === "issue-legacy"), false);
    const legacyReport = async (id: string) => (await (await fetch(`${origin}/delivery-analytics/pl-groups?group_id=${id}`,
      { headers: { cookie: dev } })).json()) as PlGroupAnalyticsReport;
    assert.ok((await legacyReport(groupA.id)).summary.issues.records.some(row => row.id === "issue-one-after"));
    assert.ok(!(await legacyReport(groupB.id)).summary.issues.records.some(row => row.id === "issue-one-after"));
    assert.equal(details.filter(row => row.issue_id).length, report.summary.platform);
    assert.equal(details.filter(row => row.outcome === "solved").length, report.summary.solved);
    assert.equal(byTicket.has("DTS-OLDER"), false);
    assert.equal(byTicket.has("DTS-CUTOFF"), false);
    const laterConclusion = dtsReport.per_session.find(session => session.id === "issue-one-after");
    assert.equal(laterConclusion?.concluded_at, before);
    assert.equal(laterConclusion?.solved_pass, true);
    assert.equal(dtsReport.per_session.find(session => session.id === "issue-canceled-old-success")?.solved_pass, true);
    const moduleQuery = `/details?${range}&group_id=${groupA.id}&module=${encodeURIComponent("网络管理")}&limit=7`;
    const modulePage = await (await get(`${moduleQuery}&category=platform`)).json() as DtsStatisticsDetailPage;
    assert.deepEqual(modulePage.tickets, [byTicket.get("DTS-ONE")]);
    assert.equal((await (await get(`${moduleQuery}&category=outside`)).json() as DtsStatisticsDetailPage).total, 0);
    const firstHandler = await (await get(`/details?${range}&group_id=${groupB.id}&account=008`)).json() as DtsStatisticsDetail[];
    assert.equal(firstHandler.some(row => row.ticket === "DTS-ONE"), false);
    assert.equal(firstHandler[0].ticket, "DTS-SEPARATE");
    const detailQuery = `/details?${range}&group_id=${groupA.id}&account=010`;
    const firstPage = await (await get(`${detailQuery}&limit=1`)).json() as DtsStatisticsDetailPage;
    assert.equal(firstPage.total, 2);
    assert.deepEqual(firstPage.tickets, [byTicket.get("DTS-ONE")]);
    const nextPage = await (await get(`${detailQuery}&limit=1&offset=1&snapshot_at=${encodeURIComponent(firstPage.snapshot_at!)}`)).json() as DtsStatisticsDetailPage;
    assert.deepEqual(nextPage.tickets, [byTicket.get("DTS-THREE")]);
    assert.equal(nextPage.snapshot_at, firstPage.snapshot_at);
    assert.equal((await get(`${detailQuery}&limit=101`)).status, 400);
    assert.equal((await get(`${detailQuery}&limit=1&offset=1&snapshot_at=stale`)).status, 400);
    const platform = await (await get(`${detailQuery}&category=platform&limit=1`)).json() as DtsStatisticsDetailPage;
    const outside = await (await get(`${detailQuery}&category=outside&limit=1`)).json() as DtsStatisticsDetailPage;
    assert.deepEqual([platform.total, platform.tickets], [1, [byTicket.get("DTS-ONE")]]);
    assert.deepEqual([outside.total, outside.tickets], [1, [byTicket.get("DTS-THREE")]]);
    assert.equal((await get(`${detailQuery}&category=all`)).status, 400);
    assert.equal((await get(`/details?${range}&account=009`)).status, 400);
    assert.equal((await get("?from=invalid")).status, 400);
    assert.equal((await get("?group_id=missing")).status, 400);
    assert.deepEqual(await (await get(`/details?group_id=${groupA.id}&account=009`)).json(), []);
    savePlGroup(dir, groupB.id, { name: groupB.name, members: [] }, auth.listUsers(), "admin");
    savePlGroup(dir, groupA.id, { name: groupA.name, members: ["008"] }, auth.listUsers(), "admin");
    savePlGroup(dir, groupB.id, { name: groupB.name, members: [old.username] }, [...auth.listUsers(), old], "admin");
    const changed = await (await get(`?${range}`)).json() as DtsStatisticsReport;
    assert.equal(changed.by_group.find(group => group.id === groupA.id)?.total, 10);
    assert.equal(changed.by_group.find(group => group.id === groupB.id)?.total, 2);
    savePlGroup(dir, groupB.id, { name: groupB.name, members: [] }, auth.listUsers(), "admin");
    const removed = await (await get(`?${range}`)).json() as DtsStatisticsReport;
    assert.equal(removed.summary.total, 10, "旧快照中的退组人员不会流入 PL 总览");
    writeFileSync(join(dir, "team-configuration.json"), JSON.stringify({ repository_owners: [], groups: [
      { ...groupA, members: ["008"], updated_at: legacyDate },
      { ...groupB, members: ["008"], updated_at: laterStart },
    ] }));
    assert.deepEqual((await groupReport(groupA.id)).members.map(member => member.account), ["008"]);
    assert.deepEqual((await groupReport(groupB.id)).members, [], "旧配置一人多组只计入最后更新的组");
    assert.equal(collector.snapshot()?.collected_at, firstPage.snapshot_at);
  } finally {
    collector.stop();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await issues.shutdown();
    await service.shutdown();
  }
});
