import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { ConfigurationCenter } from "../../web/src/ConfigurationCenter";
import { ConfirmDialogHost } from "../../web/src/ConfirmDialog";

const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
const pause = () => new Promise(resolve => setTimeout(resolve, 45));
const shared = "https://code.example/team/shared-sdk.git";
let modules = [
  { id: "access", name: "接入管理", owner: "dev", repositories: ["https://code.example/team/access-service.git", shared] },
  { id: "device", name: "设备管理", owner: "expert", repositories: ["https://code.example/team/device-service.git", shared] },
  { id: "alarm", name: "告警管理", owner: "reviewer", repositories: ["https://code.example/team/alarm-service.git"] },
].map(module => ({ ...module, description: module.name, status: "active", knowledge_path: `domains/${module.id}`, assets: [], maintainers: [], mr_participants: { reviewers: ["reviewer"], approval_approvers: [] } }));
let groups = [
  { id: "access-pl", name: "接入 PL 组", members: ["dev", "engineer"] },
  { id: "stable-pl", name: "稳定性 PL 组", members: ["reviewer"] },
];
let owners = [{ module_id: "access", repository: shared, owner: "dev" }, { module_id: "device", repository: shared, owner: "dev" },
  { module_id: "access", repository: modules[0].repositories[0], owner: "expert" }];
const people = [{ username: "dev", display_name: "张明" }, { username: "expert", display_name: "李雪" }, { username: "reviewer", display_name: "王晨" }, { username: "engineer", display_name: "陈宇" }];
let failSave = true, savedGroups = 0, exports = 0, downloads = 0;
window.fetch = async (input, init) => {
  const path = String(input), method = init?.method || "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  if (path === "/auth/people") return Response.json(people);
  if (path === "/business-modules") return Response.json({ modules, warnings: [], operations: [] });
  if (path.startsWith("/business-modules/") && method === "PUT") {
    const id = path.split("/").pop()!; modules = modules.map(module => module.id === id ? { ...module, ...body } : module); return Response.json(modules.find(module => module.id === id));
  }
  if (path === "/repository-owners") {
    if (method === "GET") return Response.json({ owners });
    check(body.module_id, "保存仓负责人时缺少业务模块");
    owners = [...owners.filter(row => row.module_id !== body.module_id || row.repository !== body.repository), body]; return Response.json(body);
  }
  if (path === "/pl-groups/export") { exports++; return new Response(new Blob(["PK workbook"], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); }
  if (path === "/pl-groups" && method === "GET") return Response.json({ groups });
  if (path.startsWith("/pl-groups")) {
    const id = path.split("/")[2];
    if (method === "DELETE") { groups = groups.filter(group => group.id !== id); return Response.json({ ok: true }); }
    if (failSave) { failSave = false; return Response.json({ error: "保存失败，请重试" }, { status: 400 }); }
    check(!("module_ids" in body), "PL 组不应保存手动模块关联");
    savedGroups++; const group = { ...body, id: id || "new-pl" };
    groups = id ? groups.map(row => row.id === id ? group : row) : [...groups, group]; return Response.json(group);
  }
  throw new Error(`未知请求：${method} ${path}`);
};
HTMLAnchorElement.prototype.click = function () { check(this.download === "PL组配置.xlsx", "导出文件名错误"); downloads++; };
createRoot(document.getElementById("app")!).render(<main className="tw-root mx-auto max-w-[1640px] p-8"><h1 className="mb-6 text-2xl font-semibold">配置中心</h1><ConfigurationCenter /><ConfirmDialogHost /></main>);

const visible = (element: Element) => element.getClientRects().length > 0;
function button(label: string) { return [...document.querySelectorAll<HTMLButtonElement>("button")].find(element => visible(element) && (element.getAttribute("aria-label") ?? element.textContent?.trim()) === label); }
async function until(predicate: () => unknown) { for (let i = 0; i < 140; i++) { if (predicate()) return; await pause(); } throw new Error(`等待超时：${document.body.innerText}`); }
async function click(label: string) { await until(() => button(label) && !button(label)!.disabled); button(label)!.click(); await pause(); }
async function choosePerson(label: string, name: string, multiple = false) {
  await click(label); await until(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].some(option => visible(option) && option.textContent?.includes(name)));
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option => visible(option) && option.textContent?.includes(name))!.click(); await pause();
  if (multiple) await click(label);
}
function fill(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
function checkLayout() {
  check(document.documentElement.scrollWidth <= innerWidth, "页面存在横向溢出");
  const dialog = document.querySelector('[role="dialog"]');
  if (dialog) { const bounds = dialog.getBoundingClientRect(); check(bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight, "弹窗超出桌面窗口"); }
}
async function run() {
  const scene = new URLSearchParams(location.search).get("scene");
  await until(() => document.body.innerText.includes("接入 PL 组"));
  if (scene === "groups") { checkLayout(); return; }
  if (scene === "edit") { await click("编辑 接入 PL 组"); check(!document.querySelector('[role="dialog"] [role="checkbox"]'), "仍显示模块选择控件"); checkLayout(); return; }
  if (scene === "modules" || scene === "repo") {
    await click("模块与代码仓"); await click("展开 接入管理的代码仓");
    if (scene === "repo") await click("配置 shared-sdk的 Owner");
    checkLayout(); return;
  }
  await click("＋ 新增 PL 组");
  const input = document.querySelector<HTMLInputElement>('[role="dialog"] input:not([type="checkbox"])')!;
  fill(input, "跨模块 PL 组"); await pause();
  check(!document.querySelector('[aria-label="搜索可关联模块"]'), "PL 组仍要求手动关联模块");
  await click("选择 PL 组成员");
  const assigned = [...document.querySelectorAll('[role="option"]')].find(option => option.textContent?.includes("王晨"));
  check(assigned?.getAttribute("aria-disabled") === "true" && assigned.textContent?.includes("稳定性 PL 组"), "已属于其他组的人不可重复选择");
  await click("选择 PL 组成员");
  await choosePerson("选择 PL 组成员", "李雪", true);
  await click("保存"); await until(() => document.body.innerText.includes("保存失败，请重试"));
  check(document.querySelector<HTMLInputElement>('[role="dialog"] input')!.value === "跨模块 PL 组", "失败后丢失组名");
  await click("保存"); await until(() => !document.querySelector('[role="dialog"] form'));
  check(savedGroups === 1, "保存次数错误");
  check(groups.find(group => group.id === "new-pl")?.members.includes("expert"), "人员多选没有保存");
  const groupRow = [...document.querySelectorAll('table[aria-label="PL 组列表"] tr')].find(row => row.textContent?.includes("跨模块 PL 组"));
  check(groupRow?.textContent?.includes("设备管理") && !groupRow?.textContent?.includes("接入管理"), "业务模块没有按整体 Owner 的组员归属映射");
  await click("导出全部"); await until(() => downloads === 1); check(exports === 1, "未请求导出");
  await click("模块与代码仓"); await click("展开 接入管理的代码仓");
  await click("配置 shared-sdk的 Owner");
  check(document.querySelector('[role="dialog"]')?.textContent?.includes("接入管理 / shared-sdk"), "弹窗没有标明当前业务模块");
  check(!document.body.innerText.includes("同步显示"), "仍提示修改其他模块的共享仓");
  await choosePerson("选择代码仓 Owner", "李雪");
  check(document.querySelector('[role="dialog"]')?.textContent?.includes("跨模块 PL 组"), "未预览 Owner 对应的仓 PL 组");
  await click("保存"); await until(() => !document.querySelector('[role="dialog"] form'));
  const accessRepository = [...document.querySelectorAll('table[aria-label="接入管理的代码仓"] tr')].find(row => row.textContent?.includes("shared-sdk"));
  check(accessRepository?.textContent?.includes("李雪") && accessRepository?.textContent?.includes("跨模块 PL 组") && !accessRepository?.textContent?.includes("稳定性 PL 组"), "仓按 Owner 的所在组展示");
  await click("展开 设备管理的代码仓");
  const sharedRow = [...document.querySelectorAll('table[aria-label="设备管理的代码仓"] tr')].find(row => row.textContent?.includes("shared-sdk"));
  check(sharedRow?.textContent?.includes("张明") && sharedRow?.textContent?.includes("接入 PL 组") && !sharedRow?.textContent?.includes("稳定性 PL 组"), "修改影响了其他模块的共享仓 Owner 或 PL 组");
  const moduleRow = [...document.querySelectorAll("tr")].find(row => row.firstElementChild?.textContent?.startsWith("接入管理"))!;
  [...moduleRow.querySelectorAll<HTMLButtonElement>("button")].find(item => item.textContent?.trim() === "编辑")!.click(); await pause();
  await choosePerson("选择模块整体 Owner", "李雪"); await click("保存"); await until(() => !document.querySelector('[role="dialog"] form'));
  check(modules.find(module => module.id === "access")?.owner === "expert", "模块负责人未保存");
  check(modules.find(module => module.id === "access")?.mr_participants.reviewers[0] === "reviewer", "负责人修改破坏 MR 人员配置");
  const updatedModuleRow = [...document.querySelectorAll("tr")].find(row => row.firstElementChild?.textContent?.startsWith("接入管理"))!;
  check(updatedModuleRow.textContent?.includes("跨模块 PL 组") && !updatedModuleRow.textContent?.includes("稳定性 PL 组"), "修改模块 Owner 后 PL 组没有更新");
  await click("PL 组"); await click("删除 跨模块 PL 组"); await click("删除"); await until(() => !groups.some(group => group.id === "new-pl"));
  check(modules.length === 3 && owners.find(row => row.module_id === "access" && row.repository === shared)?.owner === "expert", "删除组误改模块或仓库负责人");
  await click("编辑 稳定性 PL 组"); await choosePerson("选择 PL 组成员", "李雪", true); await click("保存"); await until(() => !document.querySelector('[role="dialog"] form'));
  check(groups.find(group => group.id === "stable-pl")?.members.includes("expert"), "移出原组后可加入其他组");
  await click("编辑 稳定性 PL 组"); await choosePerson("选择 PL 组成员", "李雪", true); await click("保存"); await until(() => !document.querySelector('[role="dialog"] form'));
  await click("模块与代码仓"); await click("展开 接入管理的代码仓");
  const afterMembershipChange = [...document.querySelectorAll('table[aria-label="接入管理的代码仓"] tr')].find(row => row.textContent?.includes("shared-sdk"));
  check(afterMembershipChange?.textContent?.includes("未关联") && afterMembershipChange?.textContent?.includes("李雪"), "移出组员后仓归属未更新或 Owner 丢失");
  const moduleAfterMembershipChange = [...document.querySelectorAll("tr")].find(row => row.firstElementChild?.textContent?.startsWith("接入管理"))!;
  check(moduleAfterMembershipChange.textContent?.includes("未关联") && !moduleAfterMembershipChange.textContent?.includes("稳定性 PL 组"), "移出组员后模块归属未更新");
  checkLayout();
}
void run().then(() => { document.getElementById("result")!.textContent = JSON.stringify({ passed: true }); })
  .catch(error => { document.getElementById("result")!.textContent = JSON.stringify({ error: String(error?.stack ?? error) }); });
