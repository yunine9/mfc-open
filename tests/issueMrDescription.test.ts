import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBusinessModule } from "../src/businessModuleLibrary.ts";
import { MockDtsGateway } from "../src/issueFlow/gateways.ts";
import type { IssueSessionState } from "../src/issueFlow/state.ts";
import { createIssueTools } from "../src/issueFlow/tools.ts";
import { PlatformAdapter } from "../src/platformAdapter.ts";

const REPO = "https://codehub.example/team/front.git";
const OTHER_REPO = "https://codehub.example/team/back.git";
const DESCRIPTION = "## 根因\n连接池耗尽：{title} 与 {token} 是原文。\n\n## 修改\n处理 $(touch /tmp/should-not-run) 和 '引号'。";

async function fixture(t: TestContext, {
  flag = "--description", legacyResponse = false, existingMr = false, conflicting = false, repos = [REPO],
}: { flag?: string | null; legacyResponse?: boolean; existingMr?: boolean; conflicting?: boolean; repos?: string[] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "mfc-issue-mr-description-"));
  const calls = join(dir, "calls.jsonl");
  const cli = join(dir, "cli.mjs");
  writeFileSync(cli, `import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(calls)}, JSON.stringify(args) + '\\n');
console.log(JSON.stringify({ url: 'https://codehub.example/mr/7', iid: 7 }));`);
  const config = join(dir, "adapter.json");
  writeFileSync(config, JSON.stringify({
    token: "service-token",
    mr_create: { command: [process.execPath, cli, "--repo", "{repo}", "--title", "{title}", "--issue", "{dts_no}",
      ...(conflicting ? ["--body", "原模板"] : [])],
      description_flag: flag, participant_flags: { reviewers: "--reviewers" },
      url: { json: "url" }, id: { json: "iid" } },
    ...(existingMr ? { mr_lookup: {
      command: [process.execPath, "-e", "console.log(JSON.stringify({url:'https://codehub.example/mr/8',iid:8}))"],
      url: { json: "url" }, id: { json: "iid" },
    } } : {}),
    pipeline_trigger: { observe_only: true }, pipeline_status: { command: [process.execPath, cli] },
  }));
  const adapter = new PlatformAdapter(config, () => {});
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", chunk => chunks.push(chunk));
    request.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      if (legacyResponse) delete body.description;
      adapter.handle(request.method!, request.url!, new URLSearchParams(), body, request.headers)
        .then(result => {
          const payload = result.payload as Record<string, unknown>;
          if (legacyResponse) delete payload.description;
          response.writeHead(result.status, { "content-type": "application/json" });
          response.end(JSON.stringify(payload));
        })
        .catch(error => { response.writeHead(502, { "content-type": "application/json" }); response.end(JSON.stringify({ error: error.message })); });
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  });

  createBusinessModule(dir, { id: "module-a", name: "模块 A", description: "测试", owner: "owner",
    repositories: repos, mr_participants: { reviewers: ["reviewer1"], approval_approvers: [] } }, "owner");
  const now = new Date().toISOString();
  const state: IssueSessionState = {
    id: "issue-mr", account: "owner", reporter: "owner", module_id: "module-a",
    created_at: now, updated_at: now, title: "问题", description: "", source: "dts",
    ticket: "DTS-2026-1001", repo_url: repos[0], repo_urls: repos, baseline: "master",
    scenario: "ticket", round: 1, stage_states: ["done", "done", "done", "done", "in_progress"],
    status: "idle", stage: "mr_green", stage_note: "", stage_at: now,
    pushes: repos.map(repo => ({ repo, branch: "fix-branch", sha: "a".repeat(40), at: now })),
  };
  const tools = createIssueTools({
    state, dataRoot: dir, workspace: dir,
    platformUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    persist: () => undefined, dts: new MockDtsGateway(),
    pullRepo: async () => ({ dir, cloned: false, head: "a".repeat(40) }),
  }) as Array<{ name: string; execute(id: string, params: Record<string, string>): Promise<unknown> }>;
  const tool = tools.find(item => item.name === "create_mr")!;
  return { run: (params: Record<string, string>) => tool.execute("test", params),
    calls: () => existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n").map(line => JSON.parse(line) as string[]) : [] };
}

test("问题 MR 将助手提供的描述和人员原样传给创建命令，即使没有分析报告", async t => {
  const f = await fixture(t);
  const result = await f.run({ description: DESCRIPTION });
  assert.deepEqual(f.calls(), [["--repo", REPO, "--title", "【DEV·模拟】订单列表导出超时(数据量大时必现)",
    "--issue", "DTS-2026-1001", "--description", DESCRIPTION, "--reviewers", "reviewer1"]]);
  assert.doesNotMatch(JSON.stringify(result), /描述.*未确认/);
});

test("问题 MR 必须提供非空描述，缺少或全为空白时不创建", async t => {
  const f = await fixture(t);
  const invalid: Array<Record<string, string>> = [{}, { description: " \n\t" }];
  for (const params of invalid) {
    await assert.rejects(() => f.run(params), /描述.*非空/);
  }
  assert.deepEqual(f.calls(), []);
});

test("适配器缺少有效的描述参数配置时提示升级，不创建无描述的 MR", async t => {
  for (const flag of [null, "", "--description {description}"]) {
    const f = await fixture(t, { flag });
    await assert.rejects(() => f.run({ description: DESCRIPTION }), /描述.*配置.*description_flag/);
    assert.deepEqual(f.calls(), []);
  }
});

test("旧适配器不回报描述结果时保留 MR 链接，并提示描述尚未确认", async t => {
  const f = await fixture(t, { legacyResponse: true });
  const result = await f.run({ description: DESCRIPTION });
  assert.match(JSON.stringify(result), /codehub\.example\/mr\/7/);
  assert.match(JSON.stringify(result), /描述.*未确认/);
  assert.ok(!f.calls()[0].includes("--description"));
});

test("多仓逐个创建 MR，分别使用助手给每个仓的描述", async t => {
  const f = await fixture(t, { repos: [REPO, OTHER_REPO] });
  await f.run({ repo: REPO, description: "前端修复：{显示}" });
  await f.run({ repo: OTHER_REPO, description: "后端修复：\n调整连接池" });
  const calls = f.calls();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(args => [args[args.indexOf("--repo") + 1], args[args.indexOf("--description") + 1]]),
    [[REPO, "前端修复：{显示}"], [OTHER_REPO, "后端修复：\n调整连接池"]]);
  assert.ok(calls.every(args => args[args.indexOf("--reviewers") + 1] === "reviewer1"));
});

test("描述超过操作系统单个参数限制时报告失败，不截断后创建", async t => {
  const f = await fixture(t);
  await assert.rejects(() => f.run({ description: "描述".repeat(1_000_000) }), /E2BIG|argument list too long/i);
  assert.deepEqual(f.calls(), []);
});

test("已有 MR 直接复用并提示保留原描述，即使旧配置没有描述参数", async t => {
  const f = await fixture(t, { flag: null, existingMr: true });
  const result = await f.run({ description: DESCRIPTION });
  assert.match(JSON.stringify(result), /codehub\.example\/mr\/8/);
  assert.match(JSON.stringify(result), /复用已有 MR.*未修改原描述/);
  assert.deepEqual(f.calls(), []);
});

test("创建命令已有互斥的正文参数时，提示配置冲突并停止创建", async t => {
  const f = await fixture(t, { conflicting: true });
  await assert.rejects(() => f.run({ description: DESCRIPTION }), /描述.*参数.*冲突/);
  assert.deepEqual(f.calls(), []);
});
