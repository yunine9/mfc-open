/**
 * 提单模板与转正退役的路由契约(ADR-0048):模板读路由登录即可
 * (登记人只读可复制),缺席 404;关联转正显式 410 指引存量挂起取消
 * 收口(手动归档亦退役,ADR-0057)。
 * 验证模板的读取协议，以及确认结论后经过终态回收仍能下载全文。
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { IssueFlowService } from "../src/issueFlow/service.ts";
import { handleIssueRoutes } from "../src/issueFlow/routes.ts";
import { MockDtsGateway } from "../src/issueFlow/gateways.ts";
import { ANALYSIS_DOC_NAME } from "../src/issueFlow/documents.ts";
import { ISSUE_METRICS_FILE } from "../src/issueFlow/metricsSnapshot.ts";
import { saveState, type IssueSessionState } from "../src/issueFlow/state.ts";
import { TICKET_TEMPLATE_FILE } from "../src/issueFlow/ticketTemplate.ts";
import { EventLog } from "../src/semanticEvents.ts";

function issueCall(
  method: string,
  parts: string[],
  service: IssueFlowService,
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    let status = 0;
    void handleIssueRoutes(
      { method, url: `/${parts.join("/")}` } as any,
      {
        writeHead: (code: number) => { status = code; },
        end: (payload?: string) => resolve({ status, text: payload ?? "" }),
      } as any,
      parts,
      { issueFlow: service, authEnabled: false },
    ).catch(reject);
  });
}

function seedIssue(dataDir: string, id: string, kind: "issue" | "non_issue") {
  const root = join(dataDir, "issues", id);
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "issue.json"), JSON.stringify({
    id, account: "dev", reporter: "tester",
    created_at: "2026-09-21T00:00:00Z", updated_at: "2026-09-21T00:00:00Z",
    title: `会话 ${id}`, description: "现象描述", source: "manual",
    scenario: "no_ticket", status: "archived", stage: "conclude", stage_note: "",
    conclusion: { kind, summary: kind === "issue" ? "是问题" : "非问题",
      at: "2026-09-21T00:00:00Z" },
  }));
}

test("提单模板读路由与转正退役 410(ADR-0048)", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-ticket-tpl-"));
  // 种子在服务构造前落盘:live 表在构造时装载,构造后补写不进表。
  seedIssue(dataDir, "issue-ok", "issue");
  writeFileSync(
    join(dataDir, "issues", "issue-ok", TICKET_TEMPLATE_FILE),
    "单据标题:会话 issue-ok\n参考:问题根因\n说明:不应直接采信");
  seedIssue(dataDir, "issue-no", "non_issue");
  const service = new IssueFlowService({
    dataDir, provider: "p", model: "m", modelsJson: {},
    dts: new MockDtsGateway(),
  });
  try {
    const ok = await issueCall("GET",
      ["issues", "issue-ok", "ticket-template"], service);
    assert.equal(ok.status, 200, "确认是问题闭环的会话模板在场");
    assert.match(ok.text, /单据标题:会话 issue-ok/);

    const absent = await issueCall("GET",
      ["issues", "issue-no", "ticket-template"], service);
    assert.equal(absent.status, 404, "非问题闭环没有模板,404 如实");

    const missing = await issueCall("GET",
      ["issues", "issue-missing", "ticket-template"], service);
    assert.equal(missing.status, 404, "不存在的会话同样 404");

    const retired = await issueCall("POST",
      ["issues", "issue-ok", "associate"], service);
    assert.equal(retired.status, 410, "关联转正显式退役");
    assert.match(retired.text, /提单模板.*DTS 列表.*接续登记/);
  } finally {
    await service.shutdown().catch(() => undefined);
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test("上线前发起的登记确认是问题后仍归档回收，提单模板可完整下载", async t => {
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-ticket-tpl-reclaim-"));
  const id = "issue-1", root = join(dataDir, "issues", id);
  mkdirSync(root, { recursive: true });
  const now = new Date().toISOString();
  const state: IssueSessionState = {
    id, account: "dev", reporter: "tester", title: "导出后任务卡住", description: "点击导出后无响应",
    created_at: now, updated_at: now, source: "manual", scenario: "no_ticket", status: "waiting_user",
    stage: "conclude", stage_at: now, stage_note: "等待确认", round: 1,
    gate: { id: "conclude-1", kind: "conclude", state_version: 1, created_at: now,
      question: { questions: [{ question: "分析结论是否为问题？", options: [{ code: "issue", label: "确认是问题" }] }] } },
  };
  saveState(root, state);
  writeFileSync(join(root, ANALYSIS_DOC_NAME),
    "# 分析报告\n\n## 问题现象\n导出任务卡住。\n\n## 问题根因\n队列未处理超时。\n\n## 修改方案\n为导出任务设置超时。\n");
  writeFileSync(join(root, "scratch.txt"), "本轮临时文件");
  const logs: string[] = [];
  const service = new IssueFlowService({ dataDir, provider: "p", model: "m", modelsJson: {},
    dts: new MockDtsGateway(), settings: { models: () => ({}), runtime: () => ({ workspace_retention_days: 1 }) },
    log: message => logs.push(message) });
  t.after(async () => { await service.shutdown(); rmSync(dataDir, { recursive: true, force: true }); });

  const archived = service.answer(id, { state_version: 1, code: "issue" });
  assert.equal(archived.status, "archived");
  assert.equal(archived.conclusion?.kind, "issue");
  const written = readFileSync(join(root, TICKET_TEMPLATE_FILE), "utf8");
  assert.match(written, /单据标题:导出后任务卡住/);
  assert.match(written, /参考:问题根因\n队列未处理超时。/);
  assert.match(written, /参考:修改方案\n为导出任务设置超时。/);
  const metrics = readFileSync(join(root, ISSUE_METRICS_FILE), "utf8");
  assert.equal(JSON.parse(metrics).terminal_status, "archived");

  // 归档动作已安排后台回收，无交付仓的夹具在下个 immediate 完成。
  await new Promise<void>(resolve => setImmediate(resolve));
  const removed = new EventLog(join(root, "events.jsonl")).replay()
    .find(event => event.kind === "workspace_reclaimed" && event.payload.scope === "loose");
  assert.ok(removed, "真实回收已运行");
  assert.ok(Array.isArray(removed.payload.entries));
  const names = removed.payload.entries.map((entry: { name: string }) => entry.name);
  assert.ok(names.includes("scratch.txt"), "临时文件已回收");
  const downloaded = await issueCall("GET", ["issues", id, "ticket-template"], service);
  assert.equal(downloaded.status, 200, `回收条目: ${JSON.stringify(removed.payload.entries)}`);
  assert.equal(downloaded.text, written);
  assert.ok(!names.includes(TICKET_TEMPLATE_FILE));
  const stats = await issueCall("GET", ["issues", "stats"], service);
  assert.equal(stats.status, 200);
  assert.ok(!logs.some(message => message.includes("统计回退现算")), "归档统计读取冻结快照");
  assert.equal(readFileSync(join(root, ISSUE_METRICS_FILE), "utf8"), metrics);
  assert.ok(!names.includes(ISSUE_METRICS_FILE));
});
