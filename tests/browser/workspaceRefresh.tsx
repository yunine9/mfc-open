import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { TaskWorkspace } from "../../web/src/TaskWorkspace";

// 真组件 + 延迟接口：轮询期间不能卸载正在阅读的节点，更新仍须到达。
const scenario = new URL(location.href).searchParams.get("mode") ?? "diff";
const waitingReview = scenario === "waiting-review";
const mode = waitingReview ? "doc" : scenario;
const materialName = waitingReview ? "task-materials/chain-plan.md" : "material";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const nativeInterval = window.setInterval.bind(window);
window.setInterval = ((fn: TimerHandler, ms: number) =>
  nativeInterval(fn, ms >= 1000 ? 300 : ms)) as typeof window.setInterval;
const nativeTimeout = window.setTimeout.bind(window);
window.setTimeout = ((fn: TimerHandler, ms = 0, ...args: unknown[]) =>
  nativeTimeout(fn, ms === 4000 ? 300 : ms, ...args)) as typeof window.setTimeout;
let reads = 0;
let conversations = 0;
let changed = false;
let diffListRequests = 0;
let docListRequests = 0;
const errors: string[] = [];
window.addEventListener("error", (e) => errors.push(e.message));
window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
const diff = () => "diff --git a/main.ts b/main.ts\n--- a/main.ts\n+++ b/main.ts\n@@ -1 +1 @@\n-old\n+"
  + (changed ? "new-version" : "new") + "\n";
const doc = () => "# Story\n" + (changed ? "new-version" : "design")
  + "\n```plantuml\nAlice -> Bob: hello\n```\n"
  + Array.from({ length: 90 }, (_, i) => `row ${i}`).join("\n\n");
window.fetch = async (input) => {
  const path = String(input);
  let value: unknown;
  if (/\/artifacts(?:\?|$)/.test(path)) {
    const kind = new URL(path, "http://fixture").searchParams.get("kind");
    if (kind === "diff") diffListRequests++;
    if (kind === "doc") docListRequests++;
    value = kind && kind !== mode ? (kind === "diff" ? [{ name: "__workspace_diff__", kind: "diff", label: "代码改动", bytes: 100,
      modified_at: "2026-09-09", file_count: 1, change_files: [{ path: "main.ts", stage: "unstaged", additions: 1, deletions: 1 }] }] : []) : [{ name: materialName, kind: mode, label: waitingReview ? "需求设计" : "Story", bytes: 100,
      modified_at: waitingReview && changed ? "2026-09-09" : "2026-09-08", ...(mode === "diff" ? {
        change_files: [{ path: "main.ts", stage: "unstaged", additions: 1, deletions: 1 }],
      } : {}) }];
    if (mode === "doc" && kind === "doc") (value as unknown[]).push({
      name: "other", kind: "doc", label: "Other", bytes: 100, modified_at: "2026-09-07",
    });
  } else if (path.includes("/artifacts/")) {
    reads++;
    await pause(100);
    value = { content: mode === "diff" ? diff() : doc(), branch: "main" };
  } else if (path.endsWith("/conversation")) {
    conversations++;
    value = { items: [], problems: [] };
  } else if (path.endsWith("/annotations")) {
    value = { items: [], checks: [], closures: [] };
  } else if (path === "/diagrams/plantuml") {
    value = { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><text y="40">Diagram</text></svg>' };
  } else {
    return new Response("{}", { status: 404 });
  }
  return new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
};
const task = { id: "task-refresh", requirement: "Requirement", status: waitingReview ? "waiting_for_human" : "running",
  created_at: "2026-09-08T00:00:00Z", updated_at: "2026-09-08T00:00:00Z",
  waiting: { waiting_id: "card", recommended_view: mode }, luban_account: "dev" };
const root = createRoot(document.getElementById("app")!);
function render() {
  root.render(<TaskWorkspace task={{ ...task } as any} viewerUsername="dev"
    canOperate={false} canOverride={false} canCollaborate={false}
    canRequestReview={false} onChanged={() => {}} onClose={() => {}} />);
}
async function run() {
  render();
  const selector = mode === "diff" ? ".diff-review-canvas" : ".plantuml-viewport img";
  let original: Element | null = null;
  for (let i = 0; i < 40 && !original; i++) { await pause(50); original = document.querySelector(selector); }
  if (!original) throw new Error("initial material missing: " + errors.join(";"));
  const readAt = reads;
  if (waitingReview) {
    const opened = () => document.querySelector(`.ws-doc[data-artifact="${materialName}"]`);
    if (!opened()?.textContent?.includes("design")) throw new Error("初始设计正文未显示");
    const listedAt = docListRequests;
    task.updated_at = "2026-09-08T00:01:00Z";
    render();
    await pause(200);
    if (docListRequests <= listedAt || reads !== readAt) throw new Error("任务变化、文档未变时重复读取了正文，或未刷新材料列表");
    changed = true;
    task.updated_at = "2026-09-08T00:02:00Z";
    render();
    for (let i = 0; i < 20 && !opened()?.textContent?.includes("new-version"); i++) await pause(50);
    if (!opened()?.textContent?.includes("new-version")) throw new Error("等待人工操作时，已打开的需求设计仍展示旧版");
    if (errors.length) throw new Error(errors.join(";"));
    return { stable: true, updated: true, diffListRequests };
  }
  let detached = false;
  const observer = new MutationObserver(() => { if (!original!.isConnected) detached = true; });
  observer.observe(document.getElementById("app")!, { childList: true, subtree: true });
  for (let i = 0; i < 12; i++) { render(); await pause(70); }
  observer.disconnect();
  if (detached) throw new Error("unchanged material was unmounted during polling");
  if (reads < readAt + 2 || conversations < 2) throw new Error("both polling paths must run");
  changed = true;
  for (let i = 0; i < 20 && !document.querySelector(".ws-doc")?.textContent?.includes("new-version"); i++) await pause(80);
  if (!document.querySelector(".ws-doc")?.textContent?.includes("new-version")) throw new Error("real update did not reach reader");
  let storyFullscreen: boolean | undefined;
  if (mode === "doc") {
    const other = [...document.querySelectorAll<HTMLButtonElement>(".ws-tab")].find(button => button.textContent?.includes("Other"));
    if (!other) throw Error("second document missing");
    other.click(); await pause(150);
    if (document.querySelector(".ws-doc")?.getAttribute("data-artifact") !== "other") throw Error("切换后未显示所选文档");
    if (!document.querySelector(".ws-doc")?.textContent?.includes("new-version")) throw Error("所选文档没有更新");
    const open = [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent?.includes("查看大图"));
    if (!open) throw new Error("Story PlantUML 缺少原地查看大图入口");
    open.click();
    await pause(50);
    storyFullscreen = Boolean(document.querySelector(".plantuml-figure.is-presenting"));
    if (!storyFullscreen) throw new Error("Story PlantUML 未原地进入全屏");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await pause(50);
    if (document.querySelector(".plantuml-figure.is-presenting")) throw new Error("Story PlantUML 无法退出全屏");
  }
  if (mode === "doc" ? diffListRequests !== 0 : diffListRequests === 0) {
    throw new Error(`材料页签发出了错误的代码清单请求数：${diffListRequests}`);
  }
  if (errors.length) throw new Error(errors.join(";"));
  return { mode, reads, conversations, diffListRequests, stable: true, updated: true, storyFullscreen };
}
run().then((value) => { document.getElementById("result")!.textContent = JSON.stringify(value); })
  .catch((error) => { document.getElementById("result")!.textContent = JSON.stringify({ error: String(error) }); });
