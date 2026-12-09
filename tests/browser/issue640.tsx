import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { IssueConversationStream } from "../../web/src/issues/IssueConversationStream";
import type { IssueConversationItem, IssueStatus } from "../../web/src/api";

const pause = () => new Promise(resolve => setTimeout(resolve, 70));
const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
async function until(probe: () => unknown, message: string) {
  for (let i = 0; i < 60 && !probe(); i++) await pause();
  check(probe(), message);
}
const ts = "2026-11-17T09:30:00.000Z";
const projected: IssueConversationItem[] = [
  { kind: "card", id: "old", ts, waiting_id: "old", step: "", purpose: "confirmation",
    annotation_ids: [], questions: [{ question: "已完成的历史决定", options: [] }], status: "resolved" },
  { kind: "card", id: "superseded", ts, waiting_id: "superseded", step: "", purpose: "confirmation",
    annotation_ids: [], questions: [{ question: "已作废的历史问题", options: [] }], status: "superseded" },
  { kind: "card", id: "pending-agent", ts, waiting_id: "pending-agent", step: "", purpose: "clarification",
    annotation_ids: [], questions: [{ question: "之前的 Agent 问题", options: [] }], status: "waiting" },
  { kind: "turn", id: "turn", ts, end_ts: ts, open: true,
    texts: [{ ts, text: "Agent 正在处理检视意见", role: "narration", truncated: false }],
    steps: { calls: 0, errors: 0, reads: 0, edits: 0, bash: 0, agents: 0, sample: [] } },
  { kind: "card", id: "gate-verify", ts, waiting_id: "gate-verify", step: "",
    purpose: "confirmation", annotation_ids: [], questions: [{
      question: "请到目标环境验证修复效果", options: ["验证发现问题"],
    }], status: "waiting" },
];
window.fetch = async () => Response.json({ items: projected, events_seen: 3, truncated: false });
const root = createRoot(document.getElementById("app")!);
const success = async () => true;
const text = () => document.getElementById("app")!.textContent ?? "";
function render(status: IssueStatus, waiting: boolean, current = "验证卡", kind: "env_verify" | "env_needed" = "env_verify") {
  root.render(<IssueConversationStream issueId="issue-640" status={status}
    waiting={waiting} waitingId={waiting ? "gate-verify" : undefined}
    waitingKind={waiting ? kind : undefined} canOperate busy={false}
    owner="dev" takeover={false} currentCard={waiting ? <div>{current}</div> : undefined}
    onSteer={success} onReply={success} onTakeover={success}
    onTakeoverNote={async () => {}} onResumeTakeover={success} onOpenEvents={() => {}} />);
}
async function run() {
  render("waiting_user", true);
  await until(() => text().includes("已完成的历史决定"), "聊天记录未加载");
  check(text().includes("验证卡"), "等待验证时应显示验证卡");
  render("running", false);
  await until(() => !text().includes("验证卡"), "运行状态未更新");
  check(text().includes("Agent 正在处理检视意见"), "应保留正在进行的工作");
  check(text().includes("已完成的历史决定"), "应保留历史决定");
  check(text().includes("已作废的历史问题"), "应保留已作废的问题");
  check(!text().includes("请到目标环境验证修复效果"),
    "Agent 处理中不得因聊天记录尚未刷新显示验证卡");
  check(!text().includes("之前的 Agent 问题"), "不再等待时不得显示旧的 Agent 问题");
  render("waiting_user", true);
  await until(() => text().includes("验证卡"), "处理结束后应重新显示验证卡");
  check(!text().includes("请到目标环境验证修复效果"), "当前卡不得重复显示");
  render("running", true, "填写环境配置", "env_needed");
  await until(() => text().includes("填写环境配置"), "Agent 工作时仍可填写环境配置");
  check(text().includes("已完成的历史决定"), "环境配置期间应保留历史决定");
  return { passed: true };
}
run().then(result => { document.getElementById("result")!.textContent = JSON.stringify(result); })
  .catch(error => { document.getElementById("result")!.textContent = JSON.stringify({ error: String(error) }); });
