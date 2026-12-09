import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { DeliveryAnalytics } from "../../web/src/DeliveryAnalytics";
import { KnowledgeModuleHome } from "../../web/src/KnowledgeModuleHome";
import type { IssueOnceGenerated, IssueOnceGeneratedSessionRow } from "../../web/src/api";

const pause = () => new Promise(resolve => setTimeout(resolve, 90));
const check = (ok: unknown, message: string) => { if (!ok) throw new Error(message); };
const errors: string[] = [], calls: string[] = [];
window.addEventListener("error", event => errors.push(event.message));
window.addEventListener("unhandledrejection", event => errors.push(String(event.reason)));
const local = (day: string) => new Date(day).toISOString();
const rows = [
  { id: "task-start", title: "旧任务本日完成", completed_at: local("2026-10-08T00:00:00"), at: "2025-01-01T00:00:00Z" },
  { id: "task-end", title: "当日末尾完成", completed_at: local("2026-10-08T23:59:59.999"), at: "2025-01-01T00:00:00Z" },
  { id: "task-next", title: "次日完成", completed_at: local("2026-10-09T00:00:00"), at: "2026-10-08T12:00:00Z" },
  { id: "task-open", title: "当日创建仍未完成", at: local("2026-10-08T12:00:00") },
].map(row => ({ ...row, repo: "orders", modules: [], merged: row.id !== "task-open", unavailable: "测试记录无代码统计" }));
const dts = new URLSearchParams(location.search).has("dts");
const feature = "DTS 夹具特性";
const apiRepo = "https://git.example.test/orders/api.git";
const uiRepo = "https://git.example.test/orders/ui.git";
const delivered = {
  module: feature, concluded_at: "2026-11-01T12:00:00Z",
  solved_pass: true, localization_pass: true, verify_pass: true,
};
const dtsRows: IssueOnceGeneratedSessionRow[] = [
  { ...delivered, id: "issue-ready", title: "已算出代码行", state: "ok", share: 80,
    lines: { first: 8, rework: 2, external: 0 }, by_repo: [
      { repo: apiRepo, first: 2, rework: 2, external: 0 },
      { repo: uiRepo, first: 6, rework: 0, external: 0 },
    ] },
  { ...delivered, id: "issue-pending", title: "归档后正在统计", state: "pending" },
  { ...delivered, id: "issue-no-lines", title: "没有可用行数", state: "no_code",
    solved_pass: false, localization_pass: false },
  { ...delivered, id: "issue-early", title: "早于行数统计起算日", state: "unsupported",
    concluded_at: "2026-09-20T12:00:00Z" },
  { id: "issue-stopped", title: "因速度太慢终止", module: feature, state: "canceled",
    concluded_at: "2026-11-02T12:00:00Z", cancel_reason: "slow" },
  { ...delivered, id: "issue-other", title: "另一个特性的会话", module: "另一个特性", state: "pending" },
];
const dtsStats: IssueOnceGenerated = {
  threshold_percent: 90, supported_since: "2026-09-21", total: 1, delivered: 5,
  terminated: 1, passed: 0, rate: 0, pending: 2, unsupported: 1, no_code: 1,
  by_repo: [
    { repo: uiRepo, sessions: 1, first: 6, rework: 0, external: 0, total: 6, share: 100 },
    { repo: apiRepo, sessions: 1, first: 2, rework: 2, external: 0, total: 4, share: 50 },
  ],
  per_session: dtsRows,
  localization: { total: 5, passed: 4, rate: 80 }, verify: { total: 5, passed: 5, rate: 100 },
  solved: { total: 6, passed: 4, rate: 66.7 },
};
const dtsStatsAfterCalculation: IssueOnceGenerated = {
  ...dtsStats, total: 2, pending: 1,
  by_repo: [
    { repo: uiRepo, sessions: 2, first: 6, rework: 0, external: 2, total: 8, share: 75 },
    dtsStats.by_repo[1],
  ],
  per_session: dtsRows.map(row => row.id === "issue-pending" ? {
    ...row, state: "ok", share: 0, lines: { first: 0, rework: 0, external: 2 },
    by_repo: [{ repo: uiRepo, first: 0, rework: 0, external: 2 }],
  } : row),
};
window.fetch = async url => {
  const path = String(url); calls.push(path); let data: unknown;
  if (path === "/delivery-analytics" || path.startsWith("/delivery-analytics?")) {
    const range = new URL(path, "https://test.invalid").searchParams;
    const from = range.get("from"), before = range.get("before");
    data = { rows: rows.filter(row => (!from || (row.completed_at ?? "") >= from)
      && (!before || (!!row.completed_at && row.completed_at < before))), generated_at: new Date().toISOString() };
  }
  else if (path.startsWith("/issues/once-generated")) {
    data = dts
      ? (path.includes("from=") ? dtsStatsAfterCalculation : dtsStats)
      : { threshold_percent: 90, supported_since: "2026-01-01", total: 0, delivered: 0, passed: 0, rate: null, pending: 0, unsupported: 0, no_code: 0, by_repo: [], per_session: [], localization: { total: 0, passed: 0, rate: null }, verify: { total: 0, passed: 0, rate: null }, solved: { total: 0, passed: 0, rate: null } };
  }
  else if (path.startsWith("/issues/registration-stats")) data = { total: 0, non_issue: 0, issue_confirmed: 0, localization: { passed: 0, total: 0, rate: null }, per_session: [], by_module: [], by_reporter: [] };
  else if (path === "/knowledge-documents?view=directory") data = { documents: [] };
  else if (path === "/business-modules") data = { modules: [{ id: "orders", name: "订单业务", status: "active", description: "订单生命周期", repositories: [], assets: [] }], warnings: [], operations: [] };
  else if (path === "/component-repositories") data = { components: [] };
  else if (path === "/skills?view=directory") data = { skills: [], warnings: [], operations: [] };
  else throw new Error(`unexpected ${path}`);
  return new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } });
};
const root = createRoot(document.getElementById("app")!);
const visible = (element: Element) => !!element.getClientRects().length;
async function until(test: () => unknown, message: string) { for (let i = 0; i < 60 && !test(); i++) await pause(); check(test(), message); }
async function click(text: string) { const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(b => visible(b) && b.textContent?.trim() === text); check(button, `missing ${text}`); button!.click(); await pause(); }
async function clickLabeled(label: string) {
  const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  check(button, `找不到「${label}」按钮`);
  button!.click();
  await pause();
}
async function date(label: string, value: string) { const field = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!; check(field, label); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value); field.dispatchEvent(new Event("input", { bubbles: true })); await pause(); }
function tableText() { return [...document.querySelectorAll("tbody")].map(el => el.textContent).join(" "); }
function tableRows() { return [...document.querySelectorAll<HTMLTableRowElement>("tbody tr")]; }
function rowWith(text: string) { return tableRows().find(row => row.textContent?.includes(text)); }
function cell(row: HTMLTableRowElement | undefined, label: string) {
  const headers = row?.closest("table")?.tHead?.rows[0]?.cells ?? [];
  const index = [...headers].findIndex(th => th.textContent?.trim() === label);
  return row?.cells[index]?.textContent?.trim();
}

async function runDts() {
  root.render(<div className="tw-root" style={{ padding: 24 }}><DeliveryAnalytics initialTab="issue" role="admin" /></div>);
  await until(() => rowWith(feature), "特性汇总已加载");
  check(!document.querySelector('.delivery-filters [aria-label="PL 组"]')
    && calls.every(path => path !== "/pl-groups" && !path.startsWith("/delivery-analytics/dts-statistics")),
  "DTS 直接展示全量统计，不读取 PL 组筛选");
  const summary = rowWith(feature)!;
  const sessionCount = Number(cell(summary, "会话数"));
  check(sessionCount === 5 && cell(summary, "一次解决率") === "60.0%", "特性汇总包括四个已交付会话和一个终止会话");
  check(cell(summary, "首次生成占比") === "80.0%" && cell(summary, "首轮/返工/平台外(行)") === "8 / 2 / 0", "特性代码统计只汇总已有结果的会话");
  await click(feature);
  check(tableRows().length === sessionCount, "特性明细与汇总的会话数一致");
  check(!rowWith("另一个特性的会话"), "只显示点开的特性会话");
  const pending = rowWith("归档后正在统计");
  check(cell(pending, "一次解决") === "✓" && cell(pending, "一次定位") === "✓"
    && cell(pending, "一次验证") === "✓", "待算会话保留已知交付判定");
  check(cell(rowWith("没有可用行数"), "一次定位") === "✗", "未一次定位的会话只显示叉号");
  check(cell(pending, "首次生成占比") === "待算" && cell(pending, "首轮/返工/平台外(行)") === "—", "待算会话显示待算和行数缺值");
  for (const title of ["没有可用行数", "早于行数统计起算日"]) {
    const row = rowWith(title);
    check(cell(row, "首次生成占比") === "—" && cell(row, "首轮/返工/平台外(行)") === "—", `${title}仍在明细，代码统计显示缺值`);
  }
  const terminated = rowWith("因速度太慢终止");
  check(cell(terminated, "一次解决") === "✗" && cell(terminated, "终止原因") === "速度太慢", "终止会话保留终止原因");
  check(["一次定位", "一次验证", "首次生成占比", "首轮/返工/平台外(行)"]
    .every(label => cell(terminated, label) === "—"), "终止会话缺少的判定和行数显示横杠");

  await click("按特性");
  await clickLabeled(`展开${feature}的代码仓`);
  const repoSummary = rowWith("orders/api");
  check(cell(repoSummary, "会话数") === "1" && cell(repoSummary, "首次生成占比") === "50.0%", "仓汇总使用该仓数据");
  await click("orders/api");
  check(tableRows().length === 1, "按仓只保留有该仓数据的会话");
  const ready = rowWith("已算出代码行");
  check(cell(ready, "首次生成占比") === "80.0%" && cell(ready, "首轮/返工/平台外(行)") === "8 / 2 / 0", "按仓筛选后的明细仍显示全会话的占比和行数");

  await clickLabeled("筛选 代码仓");
  await click("清除此列筛选");
  await click("自定义");
  await date("完成开始日期", "2026-09-19");
  await date("完成结束日期", "2026-11-30");
  await click("应用");
  await until(() => cell(rowWith("归档后正在统计"), "首次生成占比") === "0.0%", "刷新后使用实际首次生成占比 0.0%");
  const calculated = rowWith("归档后正在统计");
  check(cell(calculated, "首轮/返工/平台外(行)") === "0 / 0 / 2" && cell(calculated, "一次解决") === "✓", "计算完成后显示真实行数并保留交付判定");
  check(!errors.length, errors.join("; "));
  return { passed: true, width: innerWidth };
}

async function run() {
  root.render(<div className="tw-root" style={{ padding: 24 }}><DeliveryAnalytics initialTab="requirement" /></div>);
  await until(() => tableText().includes("当日创建仍未完成"), "all-time list loaded");
  check(!document.querySelector('.delivery-filters [aria-label="PL 组"]')
    && !!document.querySelector('.delivery-filters [aria-label="代码仓"]')
    && !!document.querySelector('.delivery-filters [aria-label="业务模块"]'),
  "需求交付保留代码仓和模块筛选，移除 PL 组筛选");
  await click("近一个月");
  await until(() => calls.at(-1)?.startsWith("/delivery-analytics?from="), "requirement presets query the API");
  await click("自定义");
  await date("完成开始日期", "2026-10-08"); await date("完成结束日期", "2026-10-08");
  await until(() => [...document.querySelectorAll('input[type="date"]')].every(input => input.getBoundingClientRect().right <= innerWidth + 0.5 && input.offsetWidth >= 136), "date controls fit desktop width");
  await click("应用");
  await until(() => tableText().includes("旧任务本日完成") && tableText().includes("当日末尾完成"), "completion range includes both boundaries of the local day");
  check(!tableText().includes("次日完成") && !tableText().includes("仍未完成"), "creation time and the next day are excluded");
  await click("自定义");
  await date("完成结束日期", "2026-10-07");
  check(document.querySelector('[role="alert"]')?.textContent?.includes("开始日期不能"), "invalid range explained");
  await click("自定义");
  await click("全部时间"); await until(() => tableText().includes("仍未完成"), "clear dates restores full scope");
  for (const [tab, endpoint] of [["DTS", "/issues/once-generated"], ["登记问题", "/issues/registration-stats"]]) {
    await click(tab);
    const requests = () => calls.filter(path => path.startsWith(endpoint));
    const latestRange = () => new URL(requests().at(-1)!, "https://test.invalid").searchParams;
    const [from, before] = tab === "DTS" ? ["from", "before"] : ["completed_from", "completed_before"];
    for (const [label, days] of [["近两周", 14], ["近一个月", 30]] as const) {
      await click(label);
      const firstDay = new Date(latestRange().get(from)!);
      firstDay.setDate(firstDay.getDate() + days);
      check(firstDay.toISOString() === latestRange().get(before), `${tab} 的 ${label} 按本地日历查询`);
    }
    await click("自定义");
    const beforeDraft = requests().length;
    await date("完成开始日期", "2026-10-08"); await date("完成结束日期", "2026-10-08");
    await until(() => [...document.querySelectorAll('input[type="date"]')].every(input => input.getBoundingClientRect().right <= innerWidth + 0.5 && input.offsetWidth >= 136), `${tab} date controls fit desktop width`);
    check(requests().length === beforeDraft, `${tab} 编辑日期时不查询`);
    await click("应用");
    const query = latestRange();
    check(query.get(from) === local("2026-10-08T00:00:00") && query.get(before) === local("2026-10-09T00:00:00"), `${tab} sends completion dates including the whole end day`);
    await click("全部时间");
    check(!latestRange().has(from) && !latestRange().has(before), `${tab} 全部时间清除日期范围`);
  }
  let opened = "";
  root.render(<div style={{ padding: 24 }}><KnowledgeModuleHome onOpenModule={id => { opened = id; }} /></div>);
  const openModule = () => document.querySelector<HTMLButtonElement>('[aria-label="打开订单业务知识目录"]');
  await until(openModule, "空业务模块仍可打开正式知识目录");
  openModule()!.click();
  check(opened === "business:orders", "打开正确的业务模块");
  check(!calls.some(path => path.startsWith("/domain-extraction") || path.startsWith("/knowledge-tasks")), "目录无需加载任务或启动萃取");
  check(!errors.length, errors.join("; "));
  return { passed: true, width: innerWidth };
}
(dts ? runDts() : run()).then(value => { document.getElementById("result")!.textContent = JSON.stringify(value); }).catch(error => { document.getElementById("result")!.textContent = JSON.stringify({ error: String(error) }); });
