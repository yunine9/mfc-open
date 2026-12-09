import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { KnowledgeModuleHome } from "../../web/src/KnowledgeModuleHome";
import { HistoryBoard } from "../../web/src/HistoryBoard";
import type { TaskSummary, TaskHistoryEntry } from "../../web/src/api";

const scene = new URLSearchParams(location.search).get("scene") ?? "home";
const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
const pause = () => new Promise(resolve => setTimeout(resolve, 50));
async function until(predicate: () => unknown, message: string) { for (let i = 0; i < 100 && !predicate(); i++) await pause(); check(predicate(), message); }
const errors: string[] = [];
addEventListener("error", event => errors.push(event.message));
addEventListener("unhandledrejection", event => errors.push(String(event.reason)));
const modules = [
  { id: "empty", name: "待建模块", description: "尚未开始知识建设" },
  { id: "trade", name: "交易业务", description: "订单取消、支付回调与库存回补" },
  { id: "archived", name: "告警管理", description: "告警订阅、收敛与恢复" },
  { id: "research", name: "数据采集", description: "能力盘点与边界核对" },
  { id: "published", name: "设备管理", description: "现有知识已发布，等待 Git 归档" },
].map(module => ({ ...module, status: "active", repositories: [], assets: [] }));
const saved = (id: string, title: string, parent_task_id?: string): TaskHistoryEntry => ({ id, title, parent_task_id, requirement: title, status: "completed", created_at: "2026-10-01", updated_at: "2026-10-16", workspace: `/w/${id}`, luban_account: "alice", event_count: 4 } as TaskHistoryEntry);
const entries = [saved("child-a", "订单服务变更", "parent"), saved("other", "单仓独立需求"), saved("parent", "跨仓订单能力优化"), saved("child-b", "库存服务变更", "parent"), saved("orphan", "已回收主任务的子任务", "removed-parent")];
const current = scene === "archive-pg" ? [] : entries;
const calls: string[] = [], opened: string[] = [];
window.fetch = async url => {
  const path = String(url); calls.push(path);
  let result: unknown;
  if (path === "/knowledge-documents?view=directory") result = { documents: [{
    id: "kd-alarm", title: "告警收敛规则", form: "document", scope: "module", active: true,
    module_ids: ["archived"], repositories: [], technologies: [], product_versions: [], revision: "formal-1",
    source: { repository: "https://example.test/knowledge.git", branch: "main", path: "alarm/告警收敛规则.md", revision: "git-1" },
    history: [{ at: new Date().toISOString(), action: "同步正式分支", operator: "dev" }],
  }] };
  else if (path === "/business-modules") result = { modules, warnings: [], operations: [] };
  else if (path === "/skills?view=directory") result = { skills: [], warnings: [], operations: [] };
  else if (path === "/technology-stacks") result = { stacks: [] };
  else if (path === "/component-repositories") result = { components: [] };
  else if (path === "/history") {
    if (scene === "archive-local") return new Response(JSON.stringify({ error: "未启用历史投影" }), { status: 404, headers: { "content-type": "application/json" } });
    result = entries;
  } else throw new Error(`unexpected request ${path}`);
  return new Response(JSON.stringify(result), { headers: { "content-type": "application/json" } });
};
const root = createRoot(document.getElementById("app")!);
const frame = (child: React.ReactNode) => <div className="tw-root"><header style={{ padding: "20px 32px", borderBottom: "1px solid var(--line)", background: "var(--surface)" }}><strong>MAE-Flow Cloud</strong><span style={{ marginLeft: 30, color: "var(--muted)" }}>{scene === "home" ? "知识库" : "成果档案 · 需求交付"}</span></header><main style={{ margin: "28px auto", padding: "0 32px", maxWidth: 1560 }}>{child}</main></div>;
async function run() {
  if (scene === "home") {
    root.render(frame(<KnowledgeModuleHome onOpenModule={key => opened.push(key)} onOpenDocument={(id, key) => opened.push(`${key}/${id}`)} />));
    const cards = () => [...document.querySelectorAll<HTMLButtonElement>('[aria-label="业务模块"] .km-module-open')];
    await until(() => cards().length === modules.length, "正式目录显示每个已启用的业务模块");
    check(cards()[0].textContent?.includes("告警管理"), "最近维护的正式文档使对应模块排在空目录之前");
    for (const module of modules) {
      const card = cards().find(button => button.getAttribute("aria-label") === `打开${module.name}知识目录`);
      check(card?.textContent?.includes(module.description), "目录保留模块名称和范围");
      card!.click();
      check(opened.at(-1) === `business:${module.id}`, "空目录和已有目录都进入对应的正式模块");
    }
    const search = document.querySelector<HTMLInputElement>('[aria-label="搜索目录或文稿"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "告警收敛规则");
    search.dispatchEvent(new Event("input", { bubbles: true })); await pause();
    check(cards().length === 1, "按正式文件名检索只保留所属模块");
    const result = [...document.querySelectorAll<HTMLButtonElement>(".km-module-card button")].find(button => button.textContent?.includes("告警收敛规则"));
    check(result, "搜索结果提供正式文档入口"); result!.click();
    check(opened.at(-1) === "business:archived/kd-alarm", "打开命中的正式文档及所属模块");
    check(!calls.some(path => path.startsWith("/domain-extraction") || path.startsWith("/knowledge-tasks")), "正式目录不依赖未合入的任务");
  } else {
    root.render(frame(<HistoryBoard tasks={current as TaskSummary[]} viewer={{ username: "viewer", role: "user" } as any} onChanged={() => {}} onOpenTask={task => opened.push(task.id)} />));
    await until(() => document.querySelectorAll("[data-task-id]").length === 5, "归档列表加载");
    const rows = [...document.querySelectorAll<HTMLElement>("[data-task-id]")];
    check(rows.map(row => row.dataset.taskId).join(",") === "other,parent,child-a,child-b,orphan", "主子任务连续展示");
    check(rows[1].textContent?.includes("主任务 · 2 个子任务"), "显示主任务与子任务数");
    check(rows[2].textContent?.includes("子任务") && rows[2].textContent?.includes("跨仓订单能力优化"), "子任务标明所属主任务");
    check(rows[2].getBoundingClientRect().left > rows[1].getBoundingClientRect().left, "子任务缩进");
    check(rows[4].textContent?.includes("removed-parent"), "主任务不在列表时保留来源编号");
    const parent = rows[2].querySelector<HTMLButtonElement>('[aria-label="返回主任务：parent"]')!;
    if (scene === "archive-local") { check(!parent.disabled, "本地父任务可打开"); parent.click(); check(opened[0] === "parent", "点击返回正确主任务"); }
    else check(parent.disabled, "现场回收后不提供不可用的跳转");
  }
  check(document.documentElement.scrollWidth <= innerWidth, "桌面无横向溢出");
  check(!errors.length, errors.join("; "));
  return { passed: true, scene, width: innerWidth, opened };
}
run().then(result => { document.getElementById("result")!.textContent = JSON.stringify(result); }).catch(error => { document.getElementById("result")!.textContent = JSON.stringify({ error: String(error) }); });
