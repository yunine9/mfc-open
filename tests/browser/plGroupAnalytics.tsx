import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { App } from "../../web/src/App";
import { PlGroupAnalytics } from "../../web/src/PlGroupAnalytics";
import type { DtsSessionReport } from "../../web/src/dtsStatisticsView";
import { emptyOrigins, type DeliveryAnalysisReport } from "../../src/deliveryAnalyticsTypes";
import type { PlGroupAnalyticsReport, PlRequirementResult, PlIssueResult, PlKnowledgePublication } from "../../src/plGroupAnalyticsTypes";

const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
const pause = () => new Promise(resolve => setTimeout(resolve, 40));
const at = new Date().toISOString();
const requirementTasks = Array.from({ length: 12 }, (_, i) => ({ id: `task-${i + 1}`, title: `接入需求 ${i + 1}`,
  account: i < 5 ? "dev0" : i === 11 ? "dev11" : "dev3", module: i < 8 ? "网元接入" : "告警管理",
  state: i === 0 || (i >= 2 && i <= 4) ? "in_progress" as const : "completed" as const }));
const requirementDelivery: DeliveryAnalysisReport = {
  generated_at: at,
  rows: requirementTasks.map(({ id, title, account, module, state }, index) => ({
    id, title, account, at, task_state: state, merged: state === "completed",
    repo: "access", modules: [], languages: ["typescript"], business_module: { id: index < 8 ? "access" : "alarm", name: module },
    ...(index < 2 && { parent_id: "requirement-root", parent_title: "接入改造" }),
    final_code_lines: [160, 120, 150, 100, 200, 100, 110, 160, 100, 130, 200, 300][index],
    ...(index === 0 && { metric: { version: 1, base: "base", head: "head", first: "first", collected_at: at,
      retained: { ...emptyOrigins(), first: 136, review: 24 }, rework: emptyOrigins(), deleted: 0, excluded_files: 0, commits: [] } }),
  })),
  task_tokens: [
    { id: "requirement-root", usage: { input_tokens: 80, output_tokens: 20, total_tokens: 100 } },
    { id: "task-1", parent_id: "requirement-root", usage: { input_tokens: 200, output_tokens: 50, total_tokens: 250 } },
    { id: "task-2", parent_id: "requirement-root", usage: { input_tokens: 350, output_tokens: 50, total_tokens: 400 } },
  ],
};
const requirements = (count: number, percent = 86.2, measured = count): PlRequirementResult => ({ completed: count, first_percent: count ? percent : null, measured,
  records: Array.from({ length: count }, (_, i) => ({ id: `task-${i}`, title: `设备接入改进 ${i + 1}`, href: `/work/task-${i}`, at })) });
const issues = (count: number, solved = count, total = count): PlIssueResult => ({ completed: count, solved, total, rate: total ? solved / total * 100 : null, available: true,
  records: Array.from({ length: total }, (_, i) => ({ id: `issue-${i}`, title: `设备连接异常 ${i + 1}`, href: `/issues/issue-${i}`, at, ...(i >= count ? { terminated: true } : {}) })) });
const publication = (title: string, account: string): PlKnowledgePublication => ({ id: account, title, account, module_id: "access", at, href: `https://code.example/knowledge/merge_requests/${account}` });
const names = ["陈明", "王磊", "刘敏", "赵宇", "李欣", "周宁", "郑晨", "孙嘉", "吴凡", "杨帆", "何锐", "许峰"];
const source: PlGroupAnalyticsReport = {
  generated_at: at, range: {}, group_id: "access-pl", group_name: "接入业务 PL 组",
  groups: [{ id: "access-pl", name: "接入业务 PL 组", module_count: 5, member_count: 12 }, { id: "new-pl", name: "待建设 PL 组", module_count: 0, member_count: 0 }], warnings: [],
  modules: ["网元接入", "配置管理", "告警管理", "性能采集", "拓扑管理"].map((name, i) => ({ id: `module-${i}`, name, owner: `dev${i}`, owner_name: names[i === 4 ? 5 : i], archived: false,
    knowledge: { formal: i < 3, href: `/?kbPage=module&kbModule=business%3Amodule-${i}`, tasks: i > 0 && i < 4 ? [{ id: `knowledge-${i}`, title: ["", "配置变更知识更新", "告警定位知识更新", "性能采集领域知识"][i],
      status: ["", "修改中", "MR 待合入", "待审查"][i], attention: i > 1, href: `/?kbPage=task&kbKind=domain&kbTask=knowledge-${i}` }] : [] },
    requirements: requirements([4, 3, 1, 0, 0][i], [86.2, 78.4, 91, 0, 0][i], [4, 2, 1, 0, 0][i]), issues: issues([7, 5, 3, 0, 0][i], [6, 4, 3, 0, 0][i], [7, 6, 3, 0, 0][i]) })),
  members: names.map((name, i) => ({ account: `dev${i}`, name, requirements: requirements([4, 3, 1][i] ?? 0), issues: issues([4, 4, 3, 4][i] ?? 0),
    publications: i < 3 || i === 4 ? [publication(["网元接入与设备发现", "配置变更与回滚规则", "常见告警定位方法", "", "配置与告警检视规则"][i], `dev${i}`)] : [] })),
  summary: { formal_modules: 3, requirements: requirements(8), issues: issues(15, 13, 16) },
};
const calls: URL[] = [];
let fail = false, noGroups = false, unavailable = false, failExport = false, exports = 0;
let delayNext = false, delayed: (() => void) | undefined;
const dtsCalls: URL[] = [];
const requirementCalls: URL[] = [];
let dtsRefreshes = 0;
const dtsGroups = [{ id: "access-pl", name: "接入业务 PL 组" }, { id: "network-pl", name: "网络业务 PL 组" }];
const dtsMembers = [...names, "林悦", "徐航", "陆洋"].map((name, i) => ({ account: `dev${i}`, name,
  group_names: [dtsGroups[i === 11 ? 1 : 0].name],
  member_count: 1, collected_members: i === 5 ? 0 : 1, stale_members: i === 3 ? 1 : 0,
  ...(i === 5 ? {} : { total: i === 0 ? 37 : 20 - i, platform: i === 0 ? 24 : Math.max(1, 12 - i), collected_at: at }),
}));
const dtsCounts = (members: typeof dtsMembers) => ({ member_count: members.length,
  collected_members: members.reduce((sum, member) => sum + member.collected_members, 0),
  stale_members: members.reduce((sum, member) => sum + member.stale_members, 0),
  total: members.reduce((sum, member) => sum + (member.total ?? 0), 0),
  platform: members.reduce((sum, member) => sum + (member.platform ?? 0), 0),
  solved: members.reduce((sum, member) => sum + Math.ceil((member.platform ?? 0) / 2), 0),
});
const dtsSummary = dtsCounts(dtsMembers);
const dtsModule = (account: string) => account === "dev0" ? "网元接入" : "告警管理";
window.fetch = async (input, init) => {
  const url = new URL(String(input), "http://fixture");
  if (url.pathname.startsWith("/delivery-analytics/dts-statistics")) {
    dtsCalls.push(url);
    const status = { available: true, collecting: false, collected_at: at };
    if (url.pathname.endsWith("/refresh")) {
      check(init?.method === "POST", "采集必须为 POST");
      dtsRefreshes++;
      return Response.json({ ...status, collecting: true }, { status: 202 });
    }
    if (url.pathname.endsWith("/status")) return Response.json(status);
    const groupId = url.searchParams.get("group_id");
    const selectedGroup = dtsGroups.find(group => group.id === groupId);
    const members = selectedGroup ? dtsMembers.filter(member => member.group_names.includes(selectedGroup.name)).map(member => ({
      ...member, solved: member.platform === undefined ? undefined : Math.ceil(member.platform / 2),
    })) : [];
    if (url.pathname.endsWith("/details")) {
      const account = url.searchParams.get("account"), module = url.searchParams.get("module");
      const tickets = members.flatMap((member, memberIndex) => {
        if ((account && member.account !== account) || (module && dtsModule(member.account) !== module)) return [];
        return Array.from({ length: member.total ?? 0 }, (_, i) => ({
          ticket: `DTS-DEMO-${1001 + memberIndex * 100 + i}`,
          title: ["批量更新配置后设备状态未刷新", "升级期间采集日志缺失", "查询网元列表时部分字段显示为空"][i % 3],
          status: i % 2 === 0 ? "已关闭" : "实施修改中", created_at: at,
          issue_id: i < (member.platform ?? 0) ? `issue-${memberIndex * 100 + i + 1}` : undefined,
          module: dtsModule(member.account),
        }));
      }).filter(ticket => Boolean(ticket.issue_id) === (url.searchParams.get("category") === "platform"));
      const offset = Number(url.searchParams.get("offset")), limit = Number(url.searchParams.get("limit"));
      return Response.json({ tickets: tickets.slice(offset, offset + limit), total: tickets.length, snapshot_at: at });
    }
    const by_group = (selectedGroup ? [selectedGroup] : dtsGroups).map(group => ({ ...group,
      ...dtsCounts(dtsMembers.filter(member => member.group_names.includes(group.name))),
    }));
    const modules = [...new Set(members.filter(member => member.platform).map(member => dtsModule(member.account)))].map(name => {
      const { platform, solved } = dtsCounts(members.filter(member => dtsModule(member.account) === name));
      return { key: name, name, platform, solved };
    });
    const report: DtsSessionReport = { ...status, can_refresh: true, groups: dtsGroups, by_group, modules, members,
      summary: groupId ? by_group[0] : dtsSummary };
    if (url.searchParams.get("sessions") === "1") {
      let index = 0;
      report.sessions = { threshold_percent: 90, rows: members.flatMap(member =>
        Array.from({ length: member.platform ?? 0 }, (_, i) => {
          index++;
          const tokens = index === 1 ? { input_tokens: 1_271_000, output_tokens: 85_000, total_tokens: 1_356_000 }
            : index === 2 ? { input_tokens: 45_000, output_tokens: 5_000, total_tokens: 50_000 }
            : member.account === "dev3" && i === 0 ? { input_tokens: 10_000, output_tokens: 4_000, total_tokens: 14_000 } : undefined;
          return { id: `issue-${index}`, module: dtsModule(member.account), module_key: dtsModule(member.account), concluded_at: at, title: `接入会话 ${index}`,
            state: index === 1 ? "ok" : index === 2 ? "canceled" : "pending",
            ...(index === 1 && { share: 93.4, lines: { first: 99, rework: 7, external: 0 },
              by_repo: [{ repo: "https://code.example/team/preview-multiple.git", first: 99, rework: 7, external: 0 }] }),
            ...(index === 2 && { cancel_reason: "slow", improvement: { status: "completed", available: true, finished_at: at } }),
            ...(index === 4 && { improvement: { status: "running", available: false } }),
            reporter: "dev10", implementation_account: member.account, solved_pass: i % 2 === 0,
            token_usage: tokens && { actual: tokens, total: tokens, history_status: "none", input_tokens_per_minute: 0, output_tokens_per_minute: 0 },
            localization_pass: index === 2 ? undefined : true, verify_pass: index === 2 ? undefined : i % 2 === 0 };
        })) };
    }
    return Response.json(report);
  }
  if (url.pathname.startsWith("/issues/") && url.pathname.endsWith("/improvement/evidence")) {
    return Response.json({ citation: "analysis://issue/issue.json", text: "【终止原因】slow · 预热与编译耗时过长，卡顿 30 分钟后用户放弃" });
  }
  if (url.pathname.startsWith("/issues/") && url.pathname.endsWith("/improvement")) {
    const issueId = url.pathname.split("/")[2];
    const hash = "e".repeat(64);
    return Response.json({
      state: { status: "completed", available: true, started_at: at, finished_at: at, scenario: issueId === "issue-2" ? "abandoned" : "human_guided" },
      markdown: `# 问题单未一次解决初步分析\n\n会话：${issueId} · 特性：网元接入\n\n## 初步结论\n\n本单属于**性能/耗时阻塞导致的放弃**，卡在编译预热阶段 [查看证据](analysis://evidence/${hash})。\n\n## 改进方向建议\n\n### PL 组可自建方向（业务知识 / Skill / 排查指引 / 用例）\n\n- **【排查指引】拆分最小可验证子模块构建命令**：避免全仓编译耗时过久 [查看证据](analysis://evidence/${hash})。\n\n### 需平台侧改进方向（工具 / 流程 / 环境）\n\n- **【构建耗时】检查预热缓存命中率**：减少问题单阶段冷启动编译时长 [查看证据](analysis://evidence/${hash})。\n\n## 人工介入 / 放弃过程与证据\n\n- **放弃前阻塞**：用户在构建耗时超 30 分钟后主动终止会话 [查看证据](analysis://evidence/${hash})。\n\n## 初步归因与待 PL 核实\n\n### 初步归因\n\n- **主因（已证实）· 本地全量编译耗时过长**：无增量构建缓存导致反馈周期不可接受。\n\n### 待 PL 进一步核实\n\n- 确认该仓是否可提供单模块快速编译命令并写入排查指引。`,
    });
  }
  if (url.pathname === "/delivery-analytics/pl-groups/requirements") {
    requirementCalls.push(url);
    const summary = { tasks: 11, ongoing: 4, code_lines: 1530 };
    const tasks = requirementTasks.slice(0, -1);
    return Response.json({ summary,
      groups: dtsGroups.map(group => ({ ...group, ...summary })),
      members: [
        { account: "dev0", name: "陈明", tasks: 5, ongoing: 4, code_lines: 730, task_list: tasks.slice(0, 5) },
        { account: "dev3", name: "赵宇", tasks: 6, ongoing: 0, code_lines: 800, task_list: tasks.slice(5, 11) },
        { account: "dev1", name: "王磊", tasks: 0, ongoing: 0, task_list: [] },
      ],
      modules: [
        { id: "access", name: "网元接入", tasks: 8, ongoing: 4, code_lines: 1100, task_list: tasks.slice(0, 8) },
        { id: "alarm", name: "告警管理", tasks: 3, ongoing: 0, code_lines: 430, task_list: tasks.slice(8) },
        { id: "empty", name: "配置管理", tasks: 0, ongoing: 0, task_list: [] },
      ],
      tasks,
      delivery: { ...requirementDelivery, rows: requirementDelivery.rows.slice(0, -1) },
    });
  }
  if (url.pathname.startsWith("/delivery-analytics/pl-groups")) {
    calls.push(url);
    if (url.pathname.endsWith("/export")) { if (failExport) { failExport = false; return Response.json({ error: "导出失败，请重试" }, { status: 500 }); } exports++; return new Response("PK workbook"); }
    if (fail) { fail = false; return Response.json({ error: "统计暂不可用，请刷新" }, { status: 503 }); }
    const result = structuredClone(source), group = url.searchParams.get("group_id");
    result.range = { from: url.searchParams.get("from") ?? undefined, before: url.searchParams.get("before") ?? undefined };
    if (noGroups) { result.group_id = undefined; result.groups = []; result.modules = []; result.members = []; }
    else if (group === "new-pl") { result.group_id = group; result.group_name = "待建设 PL 组"; result.modules = []; result.members = []; result.summary = { formal_modules: 0, requirements: requirements(0), issues: issues(0) }; }
    if (unavailable) { for (const row of [...result.modules, ...result.members]) row.issues.available = false; result.summary.issues.available = false; }
    if (delayNext) { delayNext = false; await new Promise<void>(resolve => { delayed = resolve; }); }
    return Response.json(result);
  }
  if (url.pathname === "/auth/me") return Response.json({ username: "pl-leader", display_name: "PL 负责人", role: "admin" });
  if (url.pathname === "/build-info") return Response.json({ build_hash: null });
  if (url.pathname === "/auth/people") return Response.json(names.map((display_name, i) => ({ username: `dev${i}`, display_name })));
  if (["/tasks", "/issues", "/reviews/mine", "/auth/users"].includes(url.pathname)) return Response.json([]);
  if (url.pathname === "/technology-stacks") return Response.json({ stacks: [{ id: "typescript", name: "TypeScript", enabled: true }] });
  if (url.pathname === "/delivery-analytics") return Response.json(requirementDelivery);
  const emptyRate = { passed: 0, total: 0, rate: null };
  if (url.pathname === "/delivery-analytics/issue-improvement-policy") {
    return Response.json({ enabled: true, backfill_days: 30, can_configure: true });
  }
  if (url.pathname === "/issues/once-generated") return Response.json({ per_session: [], solved: emptyRate, localization: emptyRate, verify: emptyRate });
  if (url.pathname === "/issues/registration-stats") return Response.json({ per_session: [], by_module: [], by_reporter: [], total: 0, non_issue: 0, issue_confirmed: 0, localization: emptyRate });
  if (url.pathname === "/business-modules") return Response.json({ modules: [], warnings: [], operations: [] });
  return Response.json({ error: `未模拟：${init?.method ?? "GET"} ${url.pathname}` }, { status: 404 });
};
let downloads = 0;
HTMLAnchorElement.prototype.click = function () { check(this.download === "PL组建设与结果.xlsx", "导出文件名错误"); downloads++; };
const root = createRoot(document.getElementById("app")!);
const visible = (element: Element) => element.getClientRects().length > 0;
const body = () => document.body.innerText;
function button(label: string, root: ParentNode = document) { return [...root.querySelectorAll<HTMLButtonElement>("button")].find(el => visible(el) && (el.getAttribute("aria-label") ?? el.textContent?.trim()) === label); }
async function until(predicate: () => unknown) { for (let i = 0; i < 200; i++) { if (predicate()) return; await pause(); } throw new Error(`等待超时：${body()}`); }
async function click(label: string, root: ParentNode = document) { await until(() => button(label, root) && !button(label, root)!.disabled); button(label, root)!.click(); await pause(); }
function fill(label: string, value: string) { const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!; check(input, `没有输入框 ${label}`); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); }
async function selectGroup(name: string, wait = true) { await click("选择 PL 组"); await until(() => [...document.querySelectorAll('[role="option"]')].some(el => visible(el) && el.textContent?.trim() === name)); ([...document.querySelectorAll('[role="option"]')].find(el => visible(el) && el.textContent?.trim() === name) as HTMLElement).click(); await pause(); if (wait) await until(() => !document.querySelector('[aria-busy="true"]')); }
function layout() {
  check(document.documentElement.scrollWidth <= innerWidth, "桌面页面横向溢出");
  for (const el of document.querySelectorAll<HTMLElement>(".pl-card,.pl-toolbar,[role=dialog]")) {
    // 抽屉的位移动画不改变布局宽度，检查它在窗口里的最终位置。
    const rect = el.getBoundingClientRect();
    const dialog = el.getAttribute("role") === "dialog";
    const left = dialog ? el.offsetLeft : rect.left;
    const right = dialog ? left + el.offsetWidth : rect.right;
    check(left >= -0.5 && right <= innerWidth + 0.5, "面板超出窗口");
  }
}
const tabs = ["需求交付", "DTS", "登记问题", "PL 组建设与结果"];
function verifyDeliveryNavigation(active: string) {
  const heading = document.querySelector(".delivery-page-header h1");
  check(heading && visible(heading) && heading.textContent === "交付分析", "交付分析页头必须保留");
  const nav = document.querySelector(".delivery-tabs")!;
  check(nav && [...nav.children].filter(visible).map(tab => tab.textContent?.trim()).join("|") === tabs.join("|"), "交付分析显示四个页签");
  check(nav.querySelector("strong")?.textContent === active, `当前页签应为 ${active}`);
}
async function dtsStatistics(scene?: string | null) {
  const section = document.querySelector(".dts-statistics")!;
  await until(() => section.querySelector(".dts-statistics-summary dd")?.textContent === String(dtsSummary.total));
  check(section.querySelectorAll(".dts-overview-table tbody tr").length === 2, "总览须仅展示 PL 组");
  check(!document.querySelector(".pl-overview,.pl-modules,.pl-members") && calls.length === 0 && !requirementCalls.length && button("采集 DTS 数据", section), "PL 组页签默认读取和展示问题单统计");
  check(button("近一个月", section)?.getAttribute("aria-pressed") === "true" && button("近两周", section) && button("自定义", section), "日期快捷选项应直接可见");
  check(section.querySelector("thead")?.textContent?.includes("DTS 创建单平台使用率一次解决率"), "总览使用三列，平台使用率与一次解决率同屏");
  const summaryRates = [...section.querySelectorAll(".dts-statistics-summary dd")].slice(1);
  check(summaryRates.every(rate => /^\d+\.\d%（\d+ \/ \d+）$/.test(rate.textContent ?? "")), "两个比率统一显示百分比、分子和分母");
  check(getComputedStyle(summaryRates[0]).color === getComputedStyle(summaryRates[1]).color, "两个比率使用相同的强调样式");
  const month = dtsCalls.at(-1)!.searchParams;
  const monthEnd = new Date(month.get("from")!);
  monthEnd.setDate(monthEnd.getDate() + 30);
  check(monthEnd.toISOString() === month.get("before"), "默认近一个月包含当天在内的 30 个日历日");
  if (scene === "dts-overview") return;

  await click("查看 接入业务 PL 组 的明细", section);
  await until(() => section.querySelector('table[aria-label="按会话"] tbody tr'));
  const sessionTable = section.querySelector('table[aria-label="按会话"]')!;
  const detail = () => section.querySelector("#dts-session-results")!;
  const sessionRows = () => section.querySelectorAll('table[aria-label="按会话"] tbody tr');
  const kpis = section.querySelector(".pl-detail-kpis")!;
  const tokenKpi = () => section.querySelector(".pl-detail-kpis > div:last-child")?.textContent;
  const back = button("返回 PL 组总览", section)!;
  const heading = section.querySelector("h2")!;
  const dateFilter = section.querySelector(".dts-date-control")!;
  const centerY = (element: Element) => element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2;
  check(back.textContent?.trim() === "" && back.getBoundingClientRect().right < heading.getBoundingClientRect().left
    && [back, dateFilter, section.querySelector(".pl-delivery-switch")!].every(element => Math.abs(centerY(element) - centerY(heading)) < 1),
  "返回图标、组名、统计类型及日期须同处一行");
  const sidebar = () => section.querySelector(".dts-scope-panel")!;
  const outsideRows = () => detail().querySelectorAll("[data-outside-ticket]");
  const kpiValues = () => [...section.querySelectorAll(".pl-detail-kpis dd")].map(item => item.textContent);
  const checkChenKpis = () => check(kpiValues().slice(0, 3).join("|") === "37|64.9%（24 / 37）|50.0%（12 / 24）"
    && tokenKpi()?.includes("1.41M"), "四张指标卡应统一显示陈明的统计");
  check([...kpis.querySelectorAll("dt")].map(node => node.textContent).join("|") === "DTS 创建单|平台使用率|一次解决率|Token 总用量"
    && tokenKpi()?.includes("1.42M"), "四张指标卡独立展示，Token 合计使用缩写");
  const totalButton = sidebar().querySelector<HTMLButtonElement>('[aria-label="全组汇总"]')!;
  check(totalButton.getAttribute("aria-pressed") === "true" && totalButton.textContent?.includes(dtsCounts(dtsMembers.filter(member => member.group_names.includes(dtsGroups[0].name))).total + "单"),
    "全组汇总固定在首项，默认选中并显示总单量");
  const sidebarWidth = sidebar().getBoundingClientRect().width;
  check(sidebarWidth === 224 && sidebar().getBoundingClientRect().right < detail().getBoundingClientRect().left
    && !detail().querySelector(".delivery-issue-views"), "在左侧选择维度，右侧直接显示明细");
  check(detail().querySelector(".dts-ticket-tabs button")?.getAttribute("aria-pressed") === "true"
    && button("平台外问题单 103", detail()), "进组默认显示全部问题单");
  check([...sessionTable.querySelectorAll("thead th")].map(cell => cell.textContent?.trim()).join("|") ===
    "会话|Token 消耗|代码仓 / 特性|一次达标|代码生成|发起 / 完成",
  "PL 组会话表合并为六列");
  await until(() => outsideRows().length === 103);
  check(!!sessionTable.querySelector('a[href="/issues/issue-1"]') && !!sessionTable.querySelector('a[href*="/DTSPortal/ticket/"]'),
    "全部同时展示会话控制台入口和平台外原单");
  const detailCalls = () => dtsCalls.filter(call => call.pathname.endsWith("/details"));
  check(detailCalls().map(call => call.searchParams.get("offset")).join("|") === "0|100"
    && detailCalls().every(call => call.searchParams.get("snapshot_at") === at), "合并全部分页时必须使用同一采集快照");
  const sessionScroll = detail().querySelector<HTMLElement>(".delivery-table-scroll")!;
  check(sessionScroll.clientHeight >= innerHeight - 350 && sessionScroll.scrollHeight > sessionScroll.clientHeight
    && sessionScroll.getBoundingClientRect().bottom <= innerHeight, "会话表在桌面窗口内独立滚动");
  check(sessionScroll.scrollWidth === sessionScroll.clientWidth, `${innerWidth}px 宽度应完整显示六列，无需横向滚动`);
  const first = sessionRows()[0] as HTMLTableRowElement;
  const stopped = sessionRows()[1] as HTMLTableRowElement;
  check(first.cells[2].textContent?.includes("team/preview-multiple网元接入")
    && first.cells[3].querySelector("strong")?.textContent === "✓ 一次解决"
    && first.cells[3].querySelector("small")?.textContent === "定位 ✓ · 验证 ✓"
    && first.cells[4].textContent === "93.4%99 / 7 / 0 行", "仓、特性、达标结论和代码生成信息分别合列");
  check(first.cells[5].querySelector("time")?.textContent?.match(/^\d{2}\/\d{2}$/)
    && first.cells[5].querySelector("time")?.title.match(/^\d{4}\/\d{2}\/\d{2}$/), "短日期悬停显示完整日期");
  check(stopped.cells[0].querySelector(".dts-session-termination")?.textContent === "速度太慢"
    && stopped.cells[3].querySelector("strong")?.textContent === "✗ 未一次解决"
    && stopped.cells[3].querySelector("small")?.textContent === "定位 — · 验证 —", "终止原因贴在会话 ID 旁，缺失状态继续显示横杠");
  check(outsideRows()[0].childElementCount === 6 && outsideRows()[0].querySelector(".dts-outcome-summary")?.textContent === "—"
    && outsideRows()[0].querySelector(".dts-outcome-cell small")?.textContent === "定位 — · 验证 —",
    "平台外记录也对齐六列并保留缺失状态");
  layout();
  if (scene === "dts-detail" || scene === "dts-compact") return;
  if (scene === "dts-improvement") {
    await click("未一次解决 39", detail());
    await until(() => sessionRows().length === 39 && !outsideRows().length);
    (sessionRows()[0] as HTMLElement).click();
    await until(() => document.querySelector('[role="dialog"]')?.textContent?.includes("PL 组可自建方向"));
    layout();
    return;
  }

  check(sessionRows()[0].querySelector(".issue-token-compact")?.textContent === "合计 1.36M入 1.27M / 出 85K", "会话 Token 使用两行缩写");
  await click("一次达标", sessionTable);
  const sortOption = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent?.trim() === "一次定位");
  await until(sortOption);
  sortOption()!.click();
  await until(() => sessionTable.querySelector("th[aria-sort=descending]")?.textContent?.trim() === "一次达标");
  check([...sessionRows()].at(-1)?.hasAttribute("data-outside-ticket"), "合并列仍可按原的一次定位字段排序");
  await click("Token 消耗", sessionTable);
  await click("Token 消耗", sessionTable);
  const sortedRows = [...sessionRows()];
  check(sortedRows[0].querySelector(".issue-token-compact strong")?.textContent === "合计 14K"
    && sortedRows[1].querySelector("a")?.getAttribute("href") === "/issues/issue-2"
    && sortedRows.at(-1)?.hasAttribute("data-outside-ticket"), "平台外空值沉底，Token 列按数值排序");
  await click("Token 消耗", sessionTable);
  await click("筛选 会话", sessionTable);
  fill("按会话过滤", "DTS-DEMO-1025");
  await until(() => sessionRows().length === 1 && outsideRows()[0]?.textContent?.includes("DTS-DEMO-1025"));
  check(tokenKpi()?.includes("1.42M"), "表头筛选只更新明细，四张 KPI 保持同一汇总范围");
  await click("清除此列筛选");
  await until(() => sessionRows().length > 103);

  const rosterScroll = sidebar().querySelector<HTMLElement>(".dts-scope-list")!;
  rosterScroll.scrollTop = 100;
  check(rosterScroll.scrollTop > 0 && totalButton.getBoundingClientRect().bottom <= rosterScroll.getBoundingClientRect().top
    && sessionScroll.scrollTop === 0, "人员列表独立滚动，全组汇总保持可见");
  rosterScroll.scrollTop = 0;
  fill("搜索人员", "陆洋");
  await until(() => rosterScroll.querySelectorAll("li").length === 1 && !!button("陆洋", rosterScroll));
  check(!!button("全组汇总", sidebar()), "搜索时仍可回到全组");
  fill("搜索人员", "");
  await until(() => rosterScroll.querySelectorAll("li").length === 14);
  check(button("陈明", sidebar())?.textContent?.includes("使用 64.9%·解决 50%"), "人员列表精简展示使用率和解决率");
  await click("陈明", sidebar());
  await until(() => sessionRows().length === 37);
  check(button("陈明", sidebar())?.getAttribute("aria-pressed") === "true"
    && section.querySelector("#dts-sessions-title")?.textContent === "陈明", "点人留在左栏并直接联动明细");
  checkChenKpis();

  const personRequest = detailCalls().at(-1)?.searchParams;
  check(personRequest?.get("group_id") === "access-pl" && personRequest.get("account") === "dev0"
    && personRequest.get("category") === "outside", "平台外原单请求使用最后实施修改人和同一 PL 组");
  await click("平台会话 24", detail());
  await until(() => sessionRows().length === 24 && !outsideRows().length);
  checkChenKpis();
  await click("未一次解决 12", detail());
  await until(() => sessionRows().length === 12 && !outsideRows().length);
  (sessionRows()[0] as HTMLElement).click();
  await until(() => document.querySelector('[role="dialog"]')?.textContent?.includes("PL 组可自建方向"));
  check(!!button("下一单") && !!button("复制 Markdown"), "未一次解决抽屉默认展示初步分析报告并支持连翻与复制");
  const evLink = document.querySelector<HTMLAnchorElement>('[role="dialog"] a[href*="/improvement/evidence"]');
  check(!!evLink, "报告内应渲染可点击的证据链接");
  evLink!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  await until(() => document.body.textContent?.includes("证据原文") && document.body.textContent?.includes("卡顿 30 分钟"));
  const dialogCloseButtons = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].filter(b => b.textContent?.trim() === "Close");
  dialogCloseButtons.at(-1)?.click();
  await pause();
  await click("终止详情");
  await until(() => document.querySelector('[role="dialog"]')?.textContent?.includes("速度太慢"));
  await click("下一单");
  await until(() => document.querySelector('[role="dialog"]')?.textContent?.includes("初步分析报告"));
  await click("Close");
  await click("平台外问题单 13", detail());
  await until(() => sessionRows().length === 13 && outsideRows().length === 13);
  check([...detail().querySelectorAll('[title="DTS 单据状态"]')].some(status => status.textContent === "实施修改中")
    && !!detail().querySelector('[title="DTS 创建日期"]'), "保留原单状态和创建日期");
  checkChenKpis();
  await click("全部 37", detail());
  await until(() => sessionRows().length === 37);
  checkChenKpis();

  const expandedWidth = detail().getBoundingClientRect().width;
  await click("收起维度栏", sidebar());
  check(!sidebar() && detail().getBoundingClientRect().width >= expandedWidth + sidebarWidth, "折叠维度栏为右侧表格释放宽度");
  checkChenKpis();
  await click("展开维度栏", detail());
  check(button("陈明", sidebar())?.getAttribute("aria-pressed") === "true", "展开维度栏保留选中人");
  await click("平台外问题单 13", detail());
  await click("赵宇", sidebar());
  await until(() => section.querySelector("#dts-sessions-title")?.textContent === "赵宇" && outsideRows().length === 8);
  check(detailCalls().at(-1)?.searchParams.get("account") === "dev3" && button("平台外问题单 8", detail())?.getAttribute("aria-pressed") === "true",
    "切换成员时保留过滤 Tab");
  check(kpiValues()[0] === "17" && tokenKpi()?.includes("14K"), "切换人员时同步切换 Token 和总单量");
  await click("周宁", sidebar());
  await until(() => detail().textContent?.includes("当前范围的 DTS 创建单尚未采集"));
  check(kpiValues().every(value => value === "—"), "未采集的范围应同时显示四个缺失值");

  await click("按模块 (2)", sidebar());
  fill("搜索模块", "网元");
  await until(() => sidebar().querySelectorAll(".dts-scope-list li").length === 1 && !!button("网元接入", sidebar()));
  const beforeModule = detailCalls().length;
  await click("网元接入", sidebar());
  await until(() => section.querySelector("#dts-sessions-title")?.textContent === "网元接入" && sessionRows().length === 24);
  check(!outsideRows().length && !detail().textContent?.includes("平台外问题单") && !!button("未一次解决 12", detail()) && detailCalls().length === beforeModule,
    "业务模块只展示平台会话与未一次解决筛选，也不发起平台外问题单请求");
  check([...section.querySelectorAll(".pl-detail-kpis dt")].map(node => node.textContent).join("|") === "平台会话|一次解决率|Token 总用量"
    && kpiValues().slice(0, 2).join("|") === "24|50.0%（12 / 24）" && tokenKpi()?.includes("1.41M"), "模块指标只统计平台会话");
  await click("全组汇总", sidebar());
  await until(() => section.querySelector("#dts-sessions-title")?.textContent === "全组" && outsideRows().length === 103);
  check(tokenKpi()?.includes("1.42M"), "全组选项恢复四项汇总");
  verifyDeliveryNavigation("PL 组建设与结果");
  check(!document.querySelector('[role="dialog"]'), "组详情应直接显示在主区");
  layout();

  await click("近两周", section);
  await until(() => sessionRows().length > 0);
  const recent = dtsCalls.at(-1)!;
  const twoWeeksEnd = new Date(recent.searchParams.get("from")!);
  twoWeeksEnd.setDate(twoWeeksEnd.getDate() + 14);
  check(twoWeeksEnd.toISOString() === recent.searchParams.get("before"), "近两周含当天共 14 个日历日");
  const beforeDraft = dtsCalls.length;
  await click("自定义", section);
  fill("创建开始日期", "2026-11-01");
  fill("创建结束日期", "2026-11-20");
  await pause();
  check(dtsCalls.length === beforeDraft, "编辑日期时不应提交草稿");
  await click("应用");
  await until(() => dtsCalls.at(-1)?.searchParams.get("before") === new Date("2026-11-21T00:00:00").toISOString());
  await click("返回 PL 组总览", section);
  await until(() => section.querySelectorAll(".dts-overview-table tbody tr").length === 2);
  check(button("自定义", section)?.getAttribute("aria-pressed") === "true" && section.querySelector(".dts-date-range")?.textContent?.includes("11.01–11.20"), "返回总览应保留自定义日期");
  const previousReports = dtsCalls.length;
  await click("采集 DTS 数据", section);
  await until(() => dtsCalls.length >= previousReports + 3 && button("采集 DTS 数据", section));
  check(dtsRefreshes === 1 && dtsCalls.at(-1)?.searchParams.get("before") === new Date("2026-11-21T00:00:00").toISOString(), "采集完成后应更新统计并保留日期");

  await click("需求任务", section);
  await until(() => section.querySelector('[aria-label="PL 组需求任务统计"]'));
  check(requirementCalls.at(-1)?.searchParams.get("before") === dtsCalls.at(-1)?.searchParams.get("before"), "切换统计类型应保留日期区间");
  await click("查看 接入业务 PL 组 的需求明细", section);
  await until(() => section.querySelectorAll('[aria-label="需求任务清单"] tbody tr').length === 12);
  check(requirementCalls.at(-1)?.searchParams.get("group_id") === "access-pl", "需求明细使用当前 PL 组");
  const requirementSidebar = section.querySelector('[aria-label="需求任务范围"]')!;
  const requirementDetail = section.querySelector("#pl-requirement-results")!;
  const requirementKpis = () => [...section.querySelectorAll(".pl-detail-kpis dd")].map(card => card.textContent).join("|");
  const requirementRows = () => [...requirementDetail.querySelectorAll<HTMLTableRowElement>("tbody tr")]
    .filter(row => !row.cells[0].textContent?.includes("主任务汇总"));
  check([...requirementDetail.querySelectorAll("thead th")].map(cell => cell.textContent).join("|") ===
    "需求 / 任务|语言|状态|交付代码行数|首次实现占比|Token 消耗|统计覆盖", "需求任务清单复用交付任务明细的七列");
  await until(() => requirementRows()[0].cells[1].textContent === "TypeScript");
  const taskMetrics = [...requirementRows()[0].cells].slice(2).map(cell => cell.textContent).join("|");
  check(taskMetrics === "进行中 · 暂计|160 行|85.0%|250|行数 1/1来源 1/1",
    `展示交付状态、代码量、占比、Token 和覆盖率（${taskMetrics}）`);
  const parent = requirementDetail.querySelector("tbody tr") as HTMLTableRowElement;
  check(parent.cells[0].textContent?.includes("主任务汇总") && parent.cells[3].textContent === "280 行"
    && parent.cells[5].textContent === "750", "主任务汇总包含子任务用量及自身用量");
  check(requirementSidebar.getBoundingClientRect().right < requirementDetail.getBoundingClientRect().left
    && requirementKpis() === "11|4|1,530", "需求任务与问题单共用左右分栏，默认全组统计");
  const beforeScope = requirementCalls.length;
  check(button("按人 (3)", requirementSidebar) && !button("许峰", requirementSidebar), "按人显示配置成员，组外责任人不加入名单");
  check(!requirementRows().some(row => row.cells[0].textContent?.includes("task-12")), "组外责任人的任务不出现在当前组");
  await click("王磊", requirementSidebar);
  check(requirementDetail.textContent?.includes("当前范围暂无需求任务") && requirementKpis() === "0|0|0", "无任务的组员仍可选择，展示零值");
  await click("陈明", requirementSidebar);
  check(button("陈明", requirementSidebar)?.getAttribute("aria-pressed") === "true"
    && requirementDetail.querySelector("h3")?.textContent === "陈明" && requirementKpis() === "5|4|730"
    && requirementRows().length === 5 && requirementRows().every(row => row.cells[0].querySelector("button")?.title.includes("陈明")), "按人同步筛选任务清单与三项统计");
  await click("task-1接入需求 1", requirementDetail);
  await until(() => document.querySelector('[role="dialog"] a[href="/work/task-1"]'));
  check(document.querySelector('[role="dialog"]')?.textContent?.includes("已统计行数 1/1"), "点击任务打开同一交付详情");
  await click("Close");
  await click("按模块 (3)", requirementSidebar);
  fill("搜索模块", "告警");
  await until(() => !button("网元接入", requirementSidebar));
  await click("告警管理", requirementSidebar);
  check(requirementKpis() === "3|0|430" && requirementRows().length === 3
    && requirementRows().every(row => row.cells[0].querySelector("button")?.title.includes("告警管理")), "模块清单与三项统计使用同一范围");
  fill("搜索模块", "");
  await click("配置管理", requirementSidebar);
  check(requirementDetail.textContent?.includes("当前范围暂无需求任务") && requirementKpis() === "0|0|0", "配置模块无任务时显示空清单和零值");
  await click("全组汇总", requirementSidebar);
  check(requirementKpis() === "11|4|1,530" && requirementRows().length === 11
    && requirementCalls.length === beforeScope, "全组恢复统计与清单，切换范围不额外请求");
  await click("问题单", section);
  await until(() => section.querySelector('table[aria-label="按会话"]'));
  check(section.querySelector("h2")?.textContent === "接入业务 PL 组", "切换统计类型应保留当前组");
}
async function previousPlReport(scene: string | null) {
  root.render(<div className="delivery-analysis delivery-pl-analysis"><div id="delivery-analysis-actions" /><PlGroupAnalytics /></div>);
  await until(() => document.querySelector(".pl-members tbody tr"));
  check(document.querySelector("#delivery-analysis-actions")?.textContent?.includes("导出概览"), "操作未放进页面标题栏");
  check(document.querySelectorAll(".pl-modules tbody tr").length === 5 && document.querySelectorAll(".pl-members tbody tr").length === 6, "表格行数错误");
  check(body().includes("周宁") && body().includes("暂无本期发布"), "零成果成员未保留"); layout();
  if (scene === "overview") return;
  await click("查看 配置管理 的明细"); await until(() => document.querySelector('[role="dialog"]'));
  check(document.querySelector('[role="dialog"] a[href="/work/task-0"]'), "需求明细缺少真实跳转");
  check(body().includes("负面原因终止"), "DTS 分母里的终止记录未展示");
  layout();
  if (scene === "detail") return;
  await click("Close");
  await click("下一页"); check(body().includes("许峰") && !document.querySelector(".pl-members tbody")?.textContent?.includes("陈明"), "分页未生效");
  fill("搜索成员", "dev5"); await until(() => document.querySelectorAll(".pl-members tbody tr").length === 1); check(document.querySelector(".pl-members tbody")?.textContent?.includes("周宁"), "按账号搜索失败");
  fill("搜索成员", "不存在"); await until(() => body().includes("未找到匹配的成员"));
  fill("搜索成员", ""); await until(() => document.querySelectorAll(".pl-members tbody tr").length === 6);
  await click("近 7 天"); await until(() => !button("导出概览")?.disabled); const recent = calls.at(-1)!;
  check(Date.parse(recent.searchParams.get("before")!) - Date.parse(recent.searchParams.get("from")!) === 7 * 86400000, "7 天范围错误");
  (document.querySelector('.pl-date-picker summary') as HTMLElement).click();
  fill("成果开始日期", "2026-10-01"); await pause(); fill("成果结束日期", "2026-10-31"); await pause();
  await until(() => calls.at(-1)?.searchParams.get("before") === new Date("2026-11-01T00:00:00").toISOString());
  check(calls.at(-1)?.searchParams.get("from") === new Date("2026-10-01T00:00:00").toISOString(), "自定义开始日期未生效");
  await click("收起"); await until(() => !button("导出概览")?.disabled);
  const selected = calls.at(-1)!.searchParams; failExport = true; await click("导出概览"); await until(() => body().includes("导出失败"));
  await click("导出概览"); await until(() => downloads === 1);
  check(exports === 1 && calls.at(-1)!.searchParams.get("group_id") === "access-pl" && calls.at(-1)!.searchParams.get("from") === selected.get("from") && calls.at(-1)!.searchParams.get("before") === selected.get("before"), "导出没有沿用当前日期和组");
  await selectGroup("待建设 PL 组"); await until(() => body().includes("尚未关联特性")); check(body().includes("尚未配置成员"), "空组没有明确状态");
  delayNext = true; await selectGroup("接入业务 PL 组", false); await until(() => delayed);
  await selectGroup("待建设 PL 组"); delayed!(); await pause();
  check(body().includes("尚未关联特性") && !document.querySelector(".pl-members tbody tr"), "迟到的旧请求覆盖当前 PL 组");
  await selectGroup("接入业务 PL 组");
  fail = true; await click("刷新"); await until(() => body().includes("统计暂不可用"));
  await click("刷新"); await until(() => document.querySelector(".pl-members tbody tr"));
  unavailable = true; await click("刷新"); await until(() => body().includes("未接入"));
  noGroups = true; await click("刷新"); await until(() => body().includes("尚未配置 PL 组"));
  check(document.querySelector('a[href="/configuration?tab=pl-groups"]'), "空配置缺少有效入口"); layout();
}
async function run() {
  const scene = new URLSearchParams(location.search).get("scene");
  if (scene === "overview" || scene === "detail") return previousPlReport(scene);
  root.render(<App />);
  await until(() => document.querySelector(".delivery-requirement-table"));
  verifyDeliveryNavigation("需求交付");
  await click("PL 组建设与结果", document.querySelector(".delivery-tabs")!);
  await until(() => document.querySelector(".dts-statistics"));
  verifyDeliveryNavigation("PL 组建设与结果");
  await dtsStatistics(scene);
  if (scene?.startsWith("dts-")) return;
  const nav = document.querySelector(".delivery-tabs")!;
  for (const [tab, selector] of [
    ["需求交付", ".delivery-requirement-table"],
    ["DTS", ".delivery-dts-overview"],
    ["登记问题", ".delivery-registration-overview"],
  ]) {
    await click(tab, nav);
    await until(() => document.querySelector(selector));
    verifyDeliveryNavigation(tab);
    check(!document.querySelector(".dts-statistics,.delivery-error"), `${tab} 应展示原有统计内容`);
    layout();
  }
  await click("PL 组建设与结果", nav);
  await until(() => document.querySelector(".dts-overview-table"));
  verifyDeliveryNavigation("PL 组建设与结果");
  await previousPlReport(scene);
}
void run().then(() => { document.getElementById("result")!.textContent = JSON.stringify({ passed: true }); }).catch(error => { document.getElementById("result")!.textContent = JSON.stringify({ error: String(error.stack ?? error) }); });
