import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { createBusinessModule, updateBusinessModule } from "../src/businessModuleLibrary.ts";
import { listProductVersions, saveProductVersion } from "../src/configurationCenter.ts";
import { setDtsModuleBinding } from "../src/dtsModuleBindings.ts";
import { IssueEnvironmentVault } from "../src/issueEnvironment.ts";
import { MockDtsGateway } from "../src/issueFlow/gateways.ts";
import type { IssueOnceRateSummary } from "../src/issueFlow/onceRates.ts";
import { handleIssueRoutes } from "../src/issueFlow/routes.ts";
import { IssueFlowService } from "../src/issueFlow/service.ts";
import { loadState, saveState, type IssueSessionState, type IssueSummary } from "../src/issueFlow/state.ts";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { bareOrigin, MODULE_ID, seedModule, until } from "./issueFlowFixed.helpers.ts";
import { mfcTemp } from "./mfcTmp.ts";

const TICKET = "DTS-CONTINUATION";
const BASELINE = "br_V100R026C10_release";
const VERSION = "V100R026C10";
const CONCLUDED_AT = "2026-11-01T10:00:00.000Z";
const SETTINGS = { provider: "maeflow", model: "scripted-v1", modelsJson: {}, maxConcurrentTurns: 0 };
const launchInput = { title: "支付问题", source: "dts", ticket: TICKET, module_id: MODULE_ID };
const registrationInput = { ...launchInput, registration_source_id: "issue-registration" };

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(complete => { resolve = complete; });
  return { promise, resolve };
}

function setup() {
  const dataDir = mfcTemp("mfc-dts-continuation-");
  const origin = bareOrigin(dataDir);
  seedModule(dataDir, origin);
  createBusinessModule(dataDir, {
    id: "other", name: "其他模块", description: "另一条产品线", owner: "dev", repositories: [origin],
  }, "dev");
  saveProductVersion(dataDir, { version: VERSION, branch: BASELINE });
  const dts = new MockDtsGateway();
  dts.detail = async ticket => ({
    ticket, title: "支付超时", version: VERSION + "B001", featureName: "支付核心",
    content: "导出支付记录超时",
  });

  function registration(id: string, overrides: Partial<IssueSessionState> = {}, clone = true) {
    const root = join(dataDir, "issues", id);
    mkdirSync(root, { recursive: true });
    const state: IssueSessionState = {
      id, account: "dev", reporter: "tester", title: "支付超时登记", description: "",
      source: "manual", scenario: "no_ticket", status: "waiting_dts_continuation",
      stage: "conclude", stage_note: "", stage_at: CONCLUDED_AT,
      created_at: "2026-10-31T10:00:00.000Z", updated_at: CONCLUDED_AT,
      module_id: MODULE_ID, baseline: BASELINE, repo_url: origin, repo_urls: [origin],
      keep_workspace_for_dts: true, conclusion: { kind: "issue", at: CONCLUDED_AT, summary: "索引缺失" },
      ...overrides,
    };
    const report = "# 问题分析\n\n## 问题现象\n支付记录导出超时。\n"
      + "\n## 问题根因\n索引缺失。\n\n## 置信度\n高。\n\n## 修改方案\n补索引。\n";
    writeFileSync(join(root, "issue-analysis.md"), report);
    if (clone) {
      mkdirSync(join(root, "repo"), { recursive: true });
      execFileSync("git", ["clone", "-q", "-b", state.baseline!, origin, join(root, "repo", "origin")]);
    }
    saveState(root, state, { preserveUpdatedAt: true });
    return { root, checkout: join(root, "repo", "origin"), report };
  }

  async function serve(issueFlow: IssueFlowService) {
    const server = createServer((req, res) => {
      const parts = req.url!.split("?")[0].split("/").filter(Boolean);
      void handleIssueRoutes(req, res, parts, {
        issueFlow, dts, authEnabled: true,
        viewer: { username: String(req.headers["x-test-user"] ?? "dev"), role: "developer" },
      }).catch(error => { res.writeHead(500); res.end(String(error)); });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    return {
      request: (path: string, body?: object, user = "dev") =>
        fetch(`http://127.0.0.1:${address.port}${path}`, {
          headers: { "x-test-user": user, "content-type": "application/json" },
          ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
        }),
      stop: () => new Promise<void>(resolve => server.close(() => resolve())),
    };
  }

  return { dataDir, origin, dts, registration, serve };
}

test("候选只含当前发起人负责、模块和基线匹配的待接续登记，查询不会占用现场", async () => {
  const fixture = setup();
  fixture.registration("issue-matching");
  fixture.registration("issue-other-owner", { account: "other", reporter: "dev" });
  fixture.registration("issue-other-module", { module_id: "other" });
  fixture.registration("issue-other-baseline", { baseline: "master" });
  fixture.registration("issue-archived", { status: "archived" });
  fixture.registration("issue-gone", {}, false);
  const service = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS });
  const http = await fixture.serve(service);
  try {
    const path = `/issues/dts/${TICKET}/registration-candidates`;
    for (let i = 0; i < 2; i++) {
      const response = await http.request(path);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        registrations: [{ id: "issue-matching", title: "支付超时登记", concluded_at: CONCLUDED_AT }],
      });
    }
    const outsider = await http.request(path, undefined, "tester");
    assert.deepEqual(await outsider.json(), { registrations: [] });
    setDtsModuleBinding(fixture.dataDir, TICKET, "other", "dev");
    const bound = await http.request(path);
    assert.deepEqual((await bound.json() as { registrations: Array<{ id: string }> }).registrations.map(row => row.id),
      ["issue-other-module"]);
  } finally {
    await http.stop();
    await service.shutdown();
  }
});

test("发起接管同一 Git 检出，DTS 和登记均保留报告历史，再发起不能重复接管", async () => {
  const fixture = setup();
  const source = fixture.registration("issue-registration");
  const originalInode = statSync(join(source.checkout, ".git")).ino;
  writeFileSync(join(source.checkout, "local-evidence.txt"), "保留未提交的现场");
  mkdirSync(join(source.root, "reviews"));
  writeFileSync(join(source.root, "reviews", "issue-analysis@20261101T020000Z.md"), "# 初版报告\n初步怀疑导出任务。");
  mkdirSync(join(source.root, "local-logs"));
  writeFileSync(join(source.root, "local-logs", "query.log"), "slow query");
  mkdirSync(join(source.root, "local-logs-k8s"));
  writeFileSync(join(source.root, "local-logs-k8s", "pod.log"), "output from pod");
  const service = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS });
  const http = await fixture.serve(service);
  const create = (ticket: string) => http.request("/issues", {
    title: "支付问题", source: "dts", ticket, module_id: MODULE_ID, registration_source_id: "issue-registration",
    cleancode: true,
  });
  try {
    const [first, second] = await Promise.all([create(TICKET), create(TICKET + "-OTHER")]);
    const [success, failure] = [first, second].sort((a, b) => a.status - b.status);
    assert.equal(success.status, 201);
    assert.equal(failure.status, 409);
    assert.match((await failure.json() as { error: string }).error, /登记/);
    const target = await success.json() as IssueSummary;
    assert.equal(target.stage, "analyze");
    assert.equal(target.registration_source_id, "issue-registration");
    assert.equal(target.cleancode, true);
    assert.equal(target.converted_from, undefined);
    const targetRoot = join(fixture.dataDir, "issues", target.id);
    const checkout = join(targetRoot, "repo", "origin");
    assert.equal(statSync(join(checkout, ".git")).ino, originalInode);
    assert.equal(existsSync(source.checkout), false);
    const branch = `${BASELINE}_dev_${target.ticket}_cleancode`;
    assert.equal(execFileSync("git", ["-C", checkout, "branch", "--show-current"], { encoding: "utf8" }).trim(), branch);
    assert.equal(loadState(targetRoot)?.fix_branch, branch);
    assert.equal(readFileSync(join(checkout, "local-evidence.txt"), "utf8"), "保留未提交的现场");
    assert.equal(readFileSync(join(targetRoot, "local-logs", "query.log"), "utf8"), "slow query");
    assert.equal(readFileSync(join(targetRoot, "local-logs-k8s", "pod.log"), "utf8"), "output from pod");
    assert.equal((await (await http.request("/issues/issue-registration")).json() as IssueSummary).status, "archived");
    for (const id of [target.id, "issue-registration"]) {
      const response = await http.request(`/issues/${id}/analysis-versions`);
      assert.equal((await response.json() as { versions: unknown[] }).versions.length, 2);
    }
    writeFileSync(join(targetRoot, "issue-analysis.md"), "# DTS 修订");
    await service.sweepTerminalRepos();
    assert.equal(readFileSync(join(source.root, "local-logs-k8s", "pod.log"), "utf8"), "output from pod");
    assert.equal(readFileSync(join(source.root, "issue-analysis.md"), "utf8"), source.report);
    assert.equal(statSync(join(checkout, ".git")).ino, originalInode);
    const stats = await (await http.request("/issues/registration-stats?completed_from=2026-11-01T00:00:00Z&completed_before=2026-11-02T00:00:00Z")).json() as {
      total: number; per_session: Array<{ concluded_at: string }>;
    };
    assert.equal(stats.total, 1);
    assert.equal(stats.per_session[0].concluded_at, CONCLUDED_AT);

    await service.shutdown();
    const delivered = loadState(targetRoot)!;
    saveState(targetRoot, {
      ...delivered, status: "archived",
      conclusion: { kind: "delivered", summary: "完成交付", at: CONCLUDED_AT },
    });
    const restarted = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS });
    const restartedHttp = await fixture.serve(restarted);
    try {
      const rates = await (await restartedHttp.request("/issues/stats")).json() as IssueOnceRateSummary;
      assert.equal(rates.delivered, 1);
      assert.deepEqual(rates.localization, { passed: 0, total: 1, rate: 0 });
      assert.deepEqual(rates.per_session.map(row => row.id), [target.id]);
    } finally {
      await restartedHttp.stop();
      await restarted.shutdown();
    }
  } finally {
    await http.stop();
    await service.shutdown();
  }
});

test("接续重新校验发起人与服务端映射，失败后可清空并普通发起", async () => {
  const fixture = setup();
  const source = fixture.registration("issue-registration");
  const service = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS });
  const http = await fixture.serve(service);
  try {
    assert.equal((await http.request("/issues", registrationInput, "tester")).status, 409);
    setDtsModuleBinding(fixture.dataDir, TICKET, "other", "dev");
    assert.equal((await http.request("/issues", registrationInput)).status, 409);
    assert.equal((await http.request("/issues", { ...registrationInput, module_id: "other" })).status, 409);
    setDtsModuleBinding(fixture.dataDir, TICKET, MODULE_ID, "dev");
    fixture.dts.detail = async ticket => ({
      ticket, title: "支付超时", version: "V100R025C10", featureName: "支付核心", content: "",
    });
    saveProductVersion(fixture.dataDir, { version: "V100R025C10", branch: "master" });
    assert.equal((await http.request("/issues", {
      ...registrationInput, baseline: BASELINE, product_version: VERSION,
    })).status, 409, "传入旧基线和旧版本不能绕过单据的现行映射");
    const ordinary = await http.request("/issues", launchInput);
    assert.equal(ordinary.status, 201);
    const launched = await ordinary.json() as IssueSummary;
    assert.equal(launched.stage, "dts_info");
    assert.equal(launched.registration_source_id, undefined);
    assert.ok(existsSync(source.checkout));
    assert.equal(service.get("issue-registration").status, "waiting_dts_continuation");
  } finally {
    await http.stop();
    await service.shutdown();
  }
});

test("移交期间变更 DTS 模块或版本映射会撤回原检出，保留登记", async () => {
  for (const change of ["module", "version"] as const) {
    const fixture = setup();
    const source = fixture.registration("issue-registration");
    let mappingChanged = false;
    let detailCalls = 0;
    const readDetail = fixture.dts.detail;
    fixture.dts.detail = async ticket => { detailCalls += 1; return readDetail(ticket); };
    const service = new IssueFlowService({
      dataDir: fixture.dataDir, ...SETTINGS,
      isolation: {
        image: "unused", user: "10001:10001", volumes: [], network: "none",
        cpus: "1", memory: "1g", pidsLimit: 100,
      },
      ownershipRuntime: {
        platform: "linux",
        get effectiveUid() {
          // 属主检查发生在异步建分支、移动检出后，提交 DTS 会话状态前。
          if (!mappingChanged) {
            mappingChanged = true;
            if (change === "module") setDtsModuleBinding(fixture.dataDir, TICKET, "other", "dev");
            else {
              const [row] = listProductVersions(fixture.dataDir);
              saveProductVersion(fixture.dataDir, { ...row, branch: "master" });
            }
          }
          return 1000;
        },
      },
    });
    const http = await fixture.serve(service);
    try {
      const response = await http.request("/issues", registrationInput);
      assert.equal(response.status, 409);
      assert.match((await response.json() as { error: string }).error, /模块或基线分支已变更/);
      assert.equal(detailCalls, 1);
      assert.deepEqual(service.list().map(row => row.id), ["issue-registration"]);
      assert.equal(service.get("issue-registration").status, "waiting_dts_continuation");
      assert.equal(execFileSync("git", ["-C", source.checkout, "branch", "--list"], { encoding: "utf8" }).trim(),
        `* ${BASELINE}`);
    } finally {
      await http.stop();
      await service.shutdown();
    }
  }
});

test("模块新增同名代码仓后，接续保留原知识仓并在另一目录拉取代码", async () => {
  const fixture = setup();
  const name = "payments-docs";
  const origin = join(fixture.dataDir, "module", `${name}.git`);
  mkdirSync(join(fixture.dataDir, "module"));
  execFileSync("git", ["clone", "-q", "--bare", fixture.origin, origin]);
  const source = fixture.registration("issue-registration", {
    knowledge_repo: { url: `file:///knowledge/${name}.git`, name, status: "ready", at: CONCLUDED_AT },
  });
  const knowledge = join(source.root, "repo", name);
  execFileSync("git", ["clone", "-q", "-b", "master", fixture.origin, knowledge]);
  const knowledgeInode = statSync(join(knowledge, ".git")).ino;
  writeFileSync(join(knowledge, "README.md"), "知识仓现场");
  const url = `file://${origin}`;
  updateBusinessModule(fixture.dataDir, MODULE_ID, { repositories: [fixture.origin, url] }, "dev");
  const model = new ScriptedModelServer([
    { tool: { name: "pull_repo", input: { url } } },
    { text: "已补齐代码仓。" },
  ]);
  await model.start();
  const service = new IssueFlowService({
    dataDir: fixture.dataDir, ...SETTINGS, maxConcurrentTurns: 1, modelsJson: model.modelsJson(),
  });
  const http = await fixture.serve(service);
  try {
    const response = await http.request("/issues", registrationInput);
    assert.equal(response.status, 201);
    const { id } = await response.json() as IssueSummary;
    const targetRepo = join(fixture.dataDir, "issues", id, "repo");
    await until(() => {
      const issue = service.get(id);
      if (issue.status === "failed") throw new Error(issue.error ?? "failed");
      return issue.status === "idle" || undefined;
    }, "接续后补拉业务模块新增仓");
    const movedKnowledge = join(targetRepo, name);
    assert.equal(statSync(join(movedKnowledge, ".git")).ino, knowledgeInode);
    assert.equal(execFileSync("git", ["-C", movedKnowledge, "branch", "--show-current"], { encoding: "utf8" }).trim(),
      "master");
    assert.equal(readFileSync(join(movedKnowledge, "README.md"), "utf8"), "知识仓现场");
    const newCheckout = join(targetRepo, `${name}-2`);
    assert.equal(execFileSync("git", ["-C", newCheckout, "remote", "get-url", "origin"], { encoding: "utf8" }).trim(),
      url);
    const materials = await (await http.request(`/issues/${id}/materials`)).json() as { changes: Array<{ path: string }> };
    assert.equal(materials.changes.some(change => change.path.startsWith(`${name}/`)), false);
  } finally {
    await http.stop();
    await service.shutdown();
    await model.stop();
  }
});

test("建分支失败时撤回已写入的 Git 分支，原登记可重新发起接续", async () => {
  const fixture = setup();
  const source = fixture.registration("issue-registration");
  const service = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS });
  const http = await fixture.serve(service);
  const lock = join(source.checkout, ".git", "HEAD.lock");
  try {
    writeFileSync(lock, "");
    const failed = await http.request("/issues", registrationInput);
    assert.equal(failed.status, 409);
    const issue = await (await http.request("/issues/issue-registration")).json() as IssueSummary;
    assert.equal(issue.status, "waiting_dts_continuation");
    assert.equal(execFileSync("git", ["-C", source.checkout, "branch", "--list"], { encoding: "utf8" }).trim(),
      `* ${BASELINE}`);
    assert.deepEqual(service.list().map(row => row.id), ["issue-registration"]);
    rmSync(lock);
    assert.equal((await http.request("/issues", registrationInput)).status, 201);
  } finally {
    await http.stop();
    await service.shutdown();
  }
});

test("移交先记录意图，撤回检出后即使目标清理失败仍可重试", async () => {
  const fixture = setup();
  const source = fixture.registration("issue-registration");
  const lock = join(source.checkout, ".git", "HEAD.lock");
  writeFileSync(lock, "");
  const targetRoot = join(fixture.dataDir, "issues", "issue-1");
  const journal = join(fixture.dataDir, "issue-registration-transfers", "issue-1.json");
  let recordedBeforeEnvironment = false;
  let failCleanup = true;
  const vault = new IssueEnvironmentVault(fixture.dataDir);
  const store = vault.store.bind(vault);
  const remove = vault.remove.bind(vault);
  vault.store = (id, rows) => {
    recordedBeforeEnvironment = existsSync(journal);
    return store(id, rows);
  };
  vault.remove = id => {
    if (id === "issue-1" && failCleanup) throw new Error("凭据暂时无法清理");
    remove(id);
  };
  const service = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS, vault });
  const http = await fixture.serve(service);
  try {
    const failure = await http.request("/issues", {
      ...registrationInput,
      environment: { hosts: ["192.0.2.1"], env_type: "virtualized", backend_password: "test-password" },
    });
    assert.equal(failure.status, 409);
    assert.equal(recordedBeforeEnvironment, true);
    assert.match((await failure.json() as { error: string }).error, /现场仍保留/);
    assert.ok(existsSync(journal));
    assert.deepEqual(vault.ids(), ["issue-1"]);
    assert.equal(execFileSync("git", ["-C", source.checkout, "branch", "--list"], { encoding: "utf8" }).trim(),
      `* ${BASELINE}`);
    const candidates = await http.request(`/issues/dts/${TICKET}/registration-candidates`);
    assert.deepEqual((await candidates.json() as { registrations: Array<{ id: string }> }).registrations.map(row => row.id),
      ["issue-registration"]);
    rmSync(lock);
    const retry = await http.request("/issues", registrationInput);
    assert.equal(retry.status, 201);
    const { id } = await retry.json() as IssueSummary;
    assert.notEqual(id, "issue-1");
    await service.shutdown();

    const cleanupStillBlocked = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS, vault });
    try {
      assert.ok(existsSync(journal));
      assert.equal(cleanupStillBlocked.get(id).registration_source_id, "issue-registration");
    } finally {
      await cleanupStillBlocked.shutdown();
    }

    failCleanup = false;
    const restarted = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS, vault });
    try {
      assert.equal(existsSync(journal), false);
      assert.equal(existsSync(targetRoot), false);
      assert.deepEqual(vault.ids(), []);
      assert.ok(existsSync(join(fixture.dataDir, "issues", id, "repo", "origin", ".git")));
      assert.equal(restarted.get("issue-registration").status, "archived");
    } finally {
      await restarted.shutdown();
    }
  } finally {
    await http.stop();
    await service.shutdown();
  }
});

test("结束等待与同一登记发起互斥，单据查询期间结束等待可先归档", async () => {
  const fixture = setup();
  const source = fixture.registration("issue-registration");
  const service = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS });
  const http = await fixture.serve(service);
  const detail = fixture.dts.detail.bind(fixture.dts);
  const entered = deferred();
  const unblock = deferred();
  fixture.dts.detail = async ticket => {
    entered.resolve();
    await unblock.promise;
    return detail(ticket);
  };
  try {
    const launch = http.request("/issues", registrationInput);
    await entered.promise;
    const ended = await http.request("/issues/issue-registration/end-registration-wait", {});
    assert.equal(ended.status, 200);
    unblock.resolve();
    assert.equal((await launch).status, 409);
    await until(() => !existsSync(source.checkout) || undefined, "结束等待回收原登记检出");
    assert.equal(service.get("issue-registration").status, "archived");
    assert.deepEqual(service.list().map(row => row.id), ["issue-registration"]);
  } finally {
    unblock.resolve();
    await http.stop();
    await service.shutdown();
  }
});

test("重启时按 DTS 会话是否已保存恢复登记的现场归属", async () => {
  for (const recoveredStatus of ["uncommitted", "committed", "archived"] as const) {
    const committed = recoveredStatus !== "uncommitted";
    const fixture = setup();
    const source = fixture.registration("issue-registration");
    writeFileSync(join(source.root, "temporary.txt"), "可回收的临时文件");
    const head = execFileSync("git", ["-C", source.checkout, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    const fixBranch = `${BASELINE}_dev_${TICKET}_20261101180000`;
    execFileSync("git", ["-C", source.checkout, "switch", "-q", "-c", fixBranch]);
    const targetRoot = join(fixture.dataDir, "issues", "issue-1");
    mkdirSync(targetRoot);
    renameSync(join(source.root, "repo"), join(targetRoot, "repo"));
    const journalRoot = join(fixture.dataDir, "issue-registration-transfers");
    mkdirSync(journalRoot);
    writeFileSync(join(journalRoot, "issue-1.json"), JSON.stringify({
      sourceId: "issue-registration", baseline: BASELINE, fixBranch,
      checkouts: [{ name: "origin", head }],
    }));
    if (committed) {
      saveState(targetRoot, {
        id: "issue-1", account: "dev", title: "支付超时", description: "", ticket: TICKET,
        source: "dts", registration_source_id: "issue-registration", scenario: "ticket",
        status: "queued", stage: "analyze", stage_note: "", stage_at: CONCLUDED_AT,
        created_at: CONCLUDED_AT, updated_at: CONCLUDED_AT,
        baseline: BASELINE, fix_branch: fixBranch, module_id: MODULE_ID, repo_urls: [fixture.origin],
      });
    }
    if (recoveredStatus === "archived") {
      const state = loadState(source.root)!;
      saveState(source.root, { ...state, status: "archived" });
    }
    const service = new IssueFlowService({ dataDir: fixture.dataDir, ...SETTINGS });
    const http = await fixture.serve(service);
    try {
      const issue = await (await http.request("/issues/issue-registration")).json() as IssueSummary;
      if (committed) {
        assert.equal(issue.status, "archived");
        assert.ok(existsSync(join(source.root, "metrics.json")));
        await until(() => !existsSync(join(source.root, "temporary.txt")) || undefined,
          "恢复后当场清理归档登记");
        assert.equal(existsSync(source.checkout), false);
        assert.ok(existsSync(join(targetRoot, "repo", "origin", ".git")));
        assert.equal((await http.request("/issues", registrationInput)).status, 409);
      } else {
        assert.equal(issue.status, "waiting_dts_continuation");
        assert.equal(existsSync(targetRoot), false);
        assert.equal(execFileSync("git", ["-C", source.checkout, "branch", "--list"], { encoding: "utf8" }).trim(),
          `* ${BASELINE}`);
        assert.equal((await http.request("/issues", registrationInput)).status, 201);
      }
    } finally {
      await http.stop();
      await service.shutdown();
    }
  }
});

test("带入的报告走现有确认和补充意见流程，全自动档由平台确认", async () => {
  for (const tier of ["2", "1"] as const) {
    const fixture = setup();
    fixture.registration("issue-registration");
    const submit = { tool: { name: "submit_analysis", input: { summary: "索引缺失，补索引" } } };
    const wait = { text: "已提交登记的分析报告" };
    const model = new ScriptedModelServer(tier === "2"
      ? [submit, wait, submit, wait, { text: "进入修复" }]
      : [submit, wait, { text: "进入修复" }], "scripted-v1", { linear: true });
    await model.start();
    const service = new IssueFlowService({
      dataDir: fixture.dataDir, ...SETTINGS, maxConcurrentTurns: 2, modelsJson: model.modelsJson(),
    });
    const http = await fixture.serve(service);
    try {
      const response = await http.request("/issues", { ...registrationInput, intervention_tier: tier });
      assert.equal(response.status, 201);
      const { id, stage } = await response.json() as IssueSummary;
      assert.equal(stage, "analyze");
      const getGate = (prior?: string) => until(() => {
        const issue = service.get(id);
        if (issue.status === "failed") throw new Error(issue.error ?? "failed");
        if (issue.status !== "waiting_user" || issue.gate?.kind !== "analysis_confirm"
            || issue.gate.id === prior) return;
        return issue.gate;
      }, "确认带入的分析报告", 12_000);
      if (tier === "2") {
        const gate = await getGate();
        const supplement = await http.request(`/issues/${id}/decision`, {
          state_version: gate.state_version, code: "supplement", notes: "补查慢查询证据",
        });
        assert.equal(supplement.status, 200);
        assert.equal((await supplement.json() as IssueSummary).stage, "analyze");
        const revised = await getGate(gate.id);
        assert.equal((await http.request(`/issues/${id}/decision`, {
          state_version: revised.state_version, code: "confirm",
        })).status, 200);
      }
      await until(() => {
        const issue = service.get(id);
        if (issue.status === "failed") throw new Error(issue.error ?? "failed");
        return issue.stage === "fix" || undefined;
      }, "报告确认后进入修复");
      assert.match(JSON.stringify(model.requests[0]), /先读工作区根目录的 issue-analysis.md/);
    } finally {
      await http.stop();
      await service.shutdown();
      await model.stop();
    }
  }
});
