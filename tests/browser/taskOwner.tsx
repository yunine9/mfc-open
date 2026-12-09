import React, { useState } from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { TaskInspector } from "../../web/src/TaskInspector";
import { PeopleProvider } from "../../web/src/People";
import type { TaskSummary } from "../../web/src/api";

const people = [{ username: "alice", display_name: "张明" }, { username: "bob", display_name: "李雪" }];
let current: TaskSummary = { id: "task-owner-1", title: "接入管理新增批量设备查询", requirement: "支持批量查询设备状态",
  status: "running", luban_account: "alice", ticket: "REQ20261112001", created_at: "2026-11-12T01:00:00Z", detail: "正在实现批量查询接口" };
let fail = true, changes = 0;
window.fetch = async (input, init) => {
  const path = String(input);
  if (path === "/auth/people") return Response.json(people);
  if (path === `/tasks/${current.id}/owner`) {
    if (init?.method !== "PUT") throw new Error("变更责任人请求方法错误");
    if (fail) { fail = false; return Response.json({ error: "保存失败，请重试" }, { status: 400 }); }
    current = { ...current, luban_account: JSON.parse(String(init.body)).account }; changes++;
    return Response.json(current);
  }
  throw new Error(`未知请求：${path}`);
};
function App() {
  const [task, setTask] = useState(current);
  return <PeopleProvider known={people}><TaskInspector task={task} kind="details" canOperate={false}
    onChanged={() => setTask({ ...current })} onClose={() => {}} onInspect={() => {}} /></PeopleProvider>;
}
createRoot(document.getElementById("app")!).render(<App />);
const pause = () => new Promise(resolve => setTimeout(resolve, 40));
const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find(element => (element.getAttribute("aria-label") ?? element.textContent?.trim()) === name);
async function until(test: () => unknown) { for (let i = 0; i < 100; i++) { if (test()) return; await pause(); } throw new Error("等待界面超时"); }
async function click(name: string) { await until(() => button(name) && !button(name)!.disabled); button(name)!.click(); await pause(); }
function layout() {
  const bounds = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
  check(bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight, "任务详情超出桌面窗口");
  check(document.documentElement.scrollWidth <= innerWidth, "页面横向溢出");
}
async function run() {
  const scene = new URLSearchParams(location.search).get("scene");
  await until(() => button("变更责任人"));
  if (scene === "details") { layout(); return; }
  await click("变更责任人"); await click("选择任务责任人");
  await until(() => document.querySelector('[role="option"]'));
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent?.includes("李雪"));
  check(option, "人员列表未显示姓名"); option!.click(); await pause();
  if (scene === "edit") { layout(); return; }
  await click("保存"); await until(() => document.body.innerText.includes("保存失败，请重试"));
  check(button("选择任务责任人")?.textContent?.includes("李雪"), "失败后丢失选择");
  await click("保存"); await until(() => changes === 1 && !button("选择任务责任人"));
  check(document.querySelector('[aria-label="任务责任人"]')?.textContent?.includes("李雪"), "任务详情未显示新责任人");
  check(current.status === "running", "变更责任人改变了任务状态");
  layout();
}
void run().then(() => { document.getElementById("result")!.textContent = JSON.stringify({ passed: true }); })
  .catch(error => { document.getElementById("result")!.textContent = JSON.stringify({ error: String(error?.stack ?? error) }); });
