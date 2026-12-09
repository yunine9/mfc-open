import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { TaskWorkspace } from "../../web/src/TaskWorkspace";
import { TaskCard } from "../../web/src/TaskCard";

const pause = () => new Promise(resolve => setTimeout(resolve, 80));
const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
async function until(probe: () => unknown, message: string) {
  for (let i = 0; i < 70 && !probe(); i++) await pause();
  check(probe(), message);
}
const ts = "2026-11-17T09:30:00.000Z";
const pending = { kind: "card", id: "card-w2", ts, waiting_id: "w2", step: "cloud_requirement_analysis_confirm",
  purpose: "confirmation", annotation_ids: [], questions: [{ question: "确认需求?", options: ["确认"] }], status: "waiting" };
const resolved = { ...pending, id: "card-old", waiting_id: "old", step: "other", status: "resolved",
  questions: [{ question: "已完成的历史决定", options: [] }] };
let conversationRequests = 0;
window.fetch = async input => {
  const path = String(input);
  if (path.endsWith("/conversation")) {
    conversationRequests++;
    return Response.json({ items: [pending, resolved], problems: [], events_seen: 1 });
  }
  if (path.endsWith("/annotations")) return Response.json({ items: [], checks: [], closures: [] });
  if (/\/artifacts(?:\?|$)/.test(path) || path.endsWith("/reviews") || path === "/auth/people"
      || path === "/auth/committers") return Response.json([]);
  if (path.endsWith("/developer-assistant")) return Response.json({ state: "idle", messages: [], tools: [],
    availability: { available: false, code: "core_unavailable", mode: "unavailable", reason: "暂不可用" } });
  return new Response("{}", { status: 404 });
};
const task: any = { id: "task-640", title: "需求检视", requirement: "需要确认的需求", status: "waiting_for_human",
  luban_account: "owner", created_at: ts, updated_at: ts,
  waiting: { waiting_id: "w2", step: "cloud_requirement_analysis_confirm", state_version: 1, status: "waiting",
    created_at: ts, question: { questions: [{ question: "确认需求?", options: ["确认"] }] } },
  requirement_revision: { id: "revision", state: "running", annotation_ids: ["a-1"], started_at: ts } };
const root = createRoot(document.getElementById("app")!);
function workspace() {
  root.render(<TaskWorkspace task={{ ...task }} viewerUsername="owner" canOperate canCollaborate
    canOverride={false} canRequestReview={false} onChanged={() => {}} onClose={() => {}} />);
}
async function run() {
  workspace();
  await until(() => document.querySelector('[aria-label="与 Agent 协作"]')?.textContent?.includes("Agent 正在修改需求文档"), "处理中状态未显示");
  const side = document.querySelector('[aria-label="与 Agent 协作"]')!;
  await until(() => conversationRequests > 0 && side.textContent?.includes("已完成的历史决定"), "聊天记录未加载");
  check(!side.querySelector(".decision-card"), "修改中不应展示确认卡");
  check(!side.querySelector(".ws-reply-dock:not([hidden])"), "修改中不应展示确认提交区");
  check(!side.querySelector("#conv-card-w2"), "旧聊天记录不应显示确认卡");
  task.requirement_revision = undefined;
  workspace();
  await until(() => side.querySelector(".decision-card"), "修改结束后确认卡未恢复");
  const confirm = [...side.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === "确认并开始分析");
  check(confirm && !confirm.disabled && confirm.getClientRects().length > 0, "修改结束后应恢复可点击的确认提交按钮");
  task.requirement_revision = { id: "revision", state: "running", annotation_ids: ["a-1"], started_at: ts };
  root.render(<TaskCard task={{ ...task }} focused onChanged={() => {}} />);
  await until(() => document.getElementById("app")?.textContent?.includes("正在修改需求"), "任务卡未显示处理中");
  check(!document.querySelector(".decision-card"), "任务卡不应提前显示确认卡");
  return { passed: true };
}
run().then(result => { document.getElementById("result")!.textContent = JSON.stringify(result); })
  .catch(error => { document.getElementById("result")!.textContent = JSON.stringify({ error: String(error) }); });
