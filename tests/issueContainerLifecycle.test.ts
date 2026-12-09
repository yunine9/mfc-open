/**
 * 问题流容器生命周期契约(2026-09-01 拍板,对齐需求流"随任务起、
 * 随收口停"):容器随会话存活到终态——回合收口(idle)与等人
 * (waiting_user)都保持原实例,续聊/作答直接复用;真正的停点只在
 * 终态(取消/归档/挂起/转正/关停)。用 isolation.containerFactory
 * 窄注入口在无 daemon 环境钉死这套时机。
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync, lstatSync, readdirSync, chmodSync, existsSync, writeFileSync } from "node:fs";
import { buildCacheKey, reclaimBuildCaches } from "../src/buildCache.ts";
import { ScriptedModelServer, type Scene } from "../src/scriptedModel.ts";
import { DockerCommandError, TaskContainer } from "../src/containerRuntime.ts";
import { IssueFlowService, type IssueContainerBuild } from "../src/issueFlow/service.ts";
import { TaskService } from "../src/taskService.ts";
import { mfcTemp } from "./mfcTmp.ts";
import { bareOrigin, MODULE_ID, seedModule, NO_TICKET_ENV } from "./issueFlowFixed.helpers.ts";

function removeFixture(root: string): void {
  // 平台 Skill 快照目录是 0555；先还原测试目录权限，否则 rm 会留下 ENOTEMPTY。
  const writable = (path: string): void => {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      chmodSync(path, 0o700);
      for (const name of readdirSync(path)) writable(join(path, name));
    }
  };
  writable(root);
  rmSync(root, { recursive: true, force: true });
}

/** 无 daemon 假容器:只记生命周期事件,不碰 Docker CLI。 */
class FakeTaskContainer extends TaskContainer {
  readonly events: string[] = [];
  private stopped = false;

  constructor() {
    super("fake-image", "/tmp/fake-ws", "fake-container");
  }

  override get isAlive(): boolean {
    return !this.stopped;
  }

  override async start(): Promise<void> {
    this.events.push("start");
  }

  override async stop(): Promise<void> {
    this.events.push("stop");
    this.stopped = true;
  }

  override async exec(_command: string, _cwd: string, _options: {
    onData: (data: Buffer) => void;
  }): Promise<{ exitCode: number | null }> {
    this.events.push("exec");
    return { exitCode: 0 };
  }
}

async function until<T>(
  probe: () => T | undefined,
  what: string,
  timeoutMs = 30_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = probe();
    if (value !== undefined) return value;
    if (Date.now() >= deadline) throw new Error(`等待超时:${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test("创建容器超时后自动重试，恢复时继续问题处理", async () => {
  const dataDir = mfcTemp("mfc-issue-container-retry-");
  const model = new ScriptedModelServer([{ text: "已收到问题。" }]);
  await model.start();
  let starts = 0;
  let build: IssueContainerBuild | undefined;
  class TimeoutOnceContainer extends FakeTaskContainer {
    override async start(): Promise<void> {
      starts += 1;
      if (starts === 1) {
        throw new DockerCommandError(["run"], "Docker 创建超时", null, true);
      }
      await super.start();
    }
  }
  const service = new IssueFlowService({
    dataDir,
    provider: "maeflow",
    model: "scripted-v1",
    modelsJson: model.modelsJson(),
    isolation: {
      image: "fake-image",
      volumes: [],
      memory: "1g",
      cpus: "1",
      pidsLimit: 100,
      network: "none",
      containerFactory: (input) => {
        build = input;
        return new TimeoutOnceContainer();
      },
    },
  });
  try {
    const created = service.create({
      account: "dev", title: "容器超时", description: "容器创建超时后恢复",
      ticket: "DTS-RETRY1",
    });
    const issue = await until(() => {
      const state = service.get(created.id);
      if (state.status === "failed") throw new Error(state.error ?? "failed");
      return state.status === "idle" ? state : undefined;
    }, "首轮结束");
    assert.equal(starts, 2, "一次创建超时后应自动重试");
    assert.doesNotMatch(issue.stage_note ?? "", /基础设施暂不可用/);
    assert.equal(build?.options.runTimeoutMs, 60_000);
  } finally {
    await service.shutdown().catch(() => undefined);
    await model.stop();
    removeFixture(dataDir);
  }
});

test("容器随会话存活:回合收口不停、续聊复用原实例,取消才停", async () => {
  const dataDir = mfcTemp("mfc-issue-container-");
  // 无工具的纯文本剧本:非 linear 索引按工具回执数取幕,两轮都落第 0 幕。
  const script: Scene[] = [{ text: "已收到问题,先做初步分析。" }];
  const model = new ScriptedModelServer(script);
  await model.start();
  const containers: FakeTaskContainer[] = [];
  const service = new IssueFlowService({
    dataDir,
    provider: "maeflow",
    model: "scripted-v1",
    modelsJson: model.modelsJson(),
    isolation: {
      image: "fake-image",
      volumes: [],
      memory: "1g",
      cpus: "1",
      pidsLimit: 100,
      network: "none",
      containerFactory: () => {
        const container = new FakeTaskContainer();
        containers.push(container);
        return container;
      },
    },
  });
  try {
    const created = service.create({
      account: "dev", title: "容器生命周期", description: "验证随会话存活",
      ticket: "DTS-CT1",
    });
    await until(() => {
      const issue = service.get(created.id);
      if (issue.status === "failed") throw new Error(issue.error ?? "failed");
      return issue.status === "idle" ? issue : undefined;
    }, "首轮收口到 idle");

    assert.equal(containers.length, 1, "首轮恰好拉起一个容器");
    const container = containers[0];
    assert.ok(container.events.includes("start"));
    assert.ok(!container.events.includes("stop"),
      "回合收口不得停容器(对齐需求流:容器随会话存活)");
    assert.ok(container.isAlive, "回合结束后容器仍在场");

    // idle 续聊:复用同一实例,不重建(旧世界这里会停了再起)。
    service.reply(created.id, "补充:现象还能复现");
    await until(() => {
      const issue = service.get(created.id);
      if (issue.status === "failed") throw new Error(issue.error ?? "failed");
      return issue.status === "idle" ? issue : undefined;
    }, "续聊收口");
    assert.equal(containers.length, 1, "续聊复用原容器,不得重建");
    assert.ok(container.isAlive);

    // 终态停点:取消必须同步停净(用户可见的"已取消"以容器消失为前提)。
    await service.control(created.id, { action: "cancel" });
    assert.ok(container.events.includes("stop"), "取消必须停容器");
    assert.ok(!container.isAlive);
  } finally {
    await service.shutdown().catch(() => undefined);
    await model.stop();
    removeFixture(dataDir);
  }
});

for (const failFirstStop of [false, true]) {
  test(failFirstStop ? "待接续登记的容器停止失败后由定期清扫重试"
    : "登记确认是问题后停止容器并保留代码检出", async () => {
    const dataDir = mfcTemp("mfc-registration-container-");
    const origin = bareOrigin(dataDir);
    seedModule(dataDir, origin);
    const model = new ScriptedModelServer([
      { tool: { name: "pull_repo", input: { url: origin } } },
      { tool: { name: "complete_stage", input: { note: "已准备代码仓" } } },
      { tool: { name: "submit_analysis", input: { conclusion: "issue", summary: "导出超时" } } },
      { text: "等待责任人确认结论。" },
    ]);
    await model.start();
    const container = new FakeTaskContainer();
    const stop = container.stop.bind(container);
    let stopAttempts = 0;
    let stopFailed = false;
    container.stop = async () => {
      stopAttempts += 1;
      if (failFirstStop && stopAttempts === 1) throw new Error("容器运行时暂不可用");
      await stop();
    };
    const service = new IssueFlowService({
      dataDir, provider: "maeflow", model: "scripted-v1", modelsJson: model.modelsJson(),
      log: message => { if (message.includes("容器运行时暂不可用")) stopFailed = true; },
      isolation: {
        image: "fake-image", volumes: [], memory: "1g", cpus: "1", pidsLimit: 100,
        network: "none", containerFactory: () => container,
      },
    });
    try {
      const { id } = service.create({
        account: "dev", title: "导出超时", moduleId: MODULE_ID, environment: NO_TICKET_ENV,
      });
      const workspace = join(dataDir, "issues", id);
      writeFileSync(join(workspace, "issue-analysis.md"),
        "# 初步定位\n\n## 问题现象\n导出超时。\n\n## 问题根因\n索引缺失。\n\n## 置信度\n高。\n\n## 修改方案\n添加索引。\n");
      const gate = await until(() => {
        const issue = service.get(id);
        if (issue.status === "failed") throw new Error(issue.error ?? "failed");
        return issue.status === "waiting_user" && issue.gate?.kind === "conclude" ? issue.gate : undefined;
      }, "登记结论确认卡");
      assert.ok(service.hasRunningContainer(id));
      service.answer(id, { state_version: gate.state_version, code: "issue" });
      if (failFirstStop) {
        await until(() => stopFailed || undefined, "首次停止失败");
        assert.ok(service.hasRunningContainer(id));
        await Promise.all([service.sweepTerminalRepos(), service.sweepTerminalRepos()]);
        assert.equal(service.hasRunningContainer(id), false);
        await service.sweepTerminalRepos();
        assert.equal(stopAttempts, 2);
      } else {
        await until(() => !service.hasRunningContainer(id) ? true : undefined, "等待期间停止容器");
      }
      assert.deepEqual(container.events.filter(event => event === "stop"), ["stop"]);
      assert.equal(service.get(id).status, "waiting_dts_continuation");
      assert.ok(existsSync(join(workspace, "repo", "origin", ".git")));
    } finally {
      await service.shutdown();
      await model.stop();
      removeFixture(dataDir);
    }
  });
}

test("容器 npm 源(#75):isolation.environment 进问题流创建环境,缺省绝不出现", async () => {
  // --isolate-npm-registry 在 serve 层落进 isolation.environment;问题流
  // 侧的合并点在 ensureContainer(先继承 environment 再追加缓存变量)。
  // 用生产形态(cacheRoot 在场)钉:registry 必须在合并后幸存。
  async function boot(environment?: NodeJS.ProcessEnv) {
    const dataDir = mfcTemp("mfc-issue-registry-");
    const model = new ScriptedModelServer(
      [{ text: "已收到问题,先做初步分析。" }]);
    await model.start();
    const builds: IssueContainerBuild[] = [];
    const service = new IssueFlowService({
      dataDir,
      provider: "maeflow",
      model: "scripted-v1",
      modelsJson: model.modelsJson(),
      isolation: {
        image: "fake-image",
        volumes: [],
        cacheRoot: join(dataDir, "cache"),
        memory: "1g",
        cpus: "1",
        pidsLimit: 100,
        network: "none",
        ...(environment ? { environment } : {}),
        containerFactory: (build) => {
          builds.push(build);
          return new FakeTaskContainer();
        },
      },
    });
    return { dataDir, model, builds, service };
  }
  const registry = "https://npm.intra.example/repository/npm-group/";

  const configured = await boot({ npm_config_registry: registry });
  try {
    const created = configured.service.create({
      account: "dev", title: "容器 npm 源", description: "验证注入",
      ticket: "DTS-REG1",
    });
    await until(() => {
      const issue = configured.service.get(created.id);
      if (issue.status === "failed") throw new Error(issue.error ?? "failed");
      return issue.status === "idle" ? issue : undefined;
    }, "首轮收口到 idle");
    assert.equal(configured.builds.length, 1, "首轮恰好拉起一个容器");
    assert.equal(configured.builds[0].options.environment?.npm_config_registry,
      registry, "registry 必须进容器创建环境,私有网络 npm 才不打公网");
    assert.equal(configured.builds[0].options.environment?.npm_config_cache,
      "/cache/npm", "registry 与缓存变量共存,合并顺序没被破坏");
  } finally {
    await configured.service.shutdown().catch(() => undefined);
    await configured.model.stop();
    removeFixture(configured.dataDir);
  }

  const bare = await boot();
  try {
    const created = bare.service.create({
      account: "dev", title: "容器 npm 源缺省", description: "验证缺省不注入",
      ticket: "DTS-REG2",
    });
    await until(() => {
      const issue = bare.service.get(created.id);
      if (issue.status === "failed") throw new Error(issue.error ?? "failed");
      return issue.status === "idle" ? issue : undefined;
    }, "首轮收口到 idle");
    assert.ok(!("npm_config_registry" in (bare.builds[0].options.environment ?? {})),
      "缺省不注入:没配 registry 时容器创建环境不得出现该键");
  } finally {
    await bare.service.shutdown().catch(() => undefined);
    await bare.model.stop();
    removeFixture(bare.dataDir);
  }
});

test("#586 辅助仓准备期间回收缓存，容器创建时仍取得完整挂载源", async () => {
  const dataDir = mfcTemp("mfc-issue-cache-start-");
  const cacheRoot = join(dataDir, "cache");
  const model = new ScriptedModelServer([{ text: "已收到问题。" }]);
  await model.start();
  let checked = false;
  const service = new IssueFlowService({ dataDir, provider: "maeflow", model: "scripted-v1",
    modelsJson: model.modelsJson(), isolation: { image: "fake", volumes: [], cacheRoot,
      memory: "1g", cpus: "1", pidsLimit: 100, network: "none",
      containerFactory: build => {
        const shared = build.volumes.find(volume => volume.includes("shared-maven/remote:"))!;
        assert.ok(shared, "应接入共享下载区");
        assert.ok(existsSync(shared.split(":")[0]), "不能把准备辅助仓前已被清理的路径交给 Docker");
        checked = true;
        return new FakeTaskContainer();
      } } });
  (service as any).prepareMaeBuild = async () => {
    await reclaimBuildCaches({ cacheRoot, activeKeys: () => new Set(), retentionDays: 0, maxBytes: 0, allUnused: true });
  };
  try {
    const created = service.create({ account: "dev", title: "共享缓存启动竞态", description: "检查启动前准备", ticket: "DTS-CACHE" });
    await until(() => {
      const issue = service.get(created.id);
      if (issue.status === "failed") throw new Error(issue.error ?? "failed");
      return issue.status === "idle" ? issue : undefined;
    }, "容器准备完成");
    assert.equal(checked, true);
  } finally {
    await service.shutdown().catch(() => {});
    await model.stop();
    removeFixture(dataDir);
  }
});

test("#632 问题会话的容器仍在使用缓存时不能回收挂载源", async () => {
  const dataDir = mfcTemp("mfc-issue-632-cache-");
  const cacheRoot = join(dataDir, "cache");
  const repo = "https://code.example/team/issue-632.git";
  const model = new ScriptedModelServer([{ text: "已收到问题。" }]);
  await model.start();
  const issues = new IssueFlowService({ dataDir, provider: "maeflow", model: "scripted-v1",
    modelsJson: model.modelsJson(), isolation: { image: "fake", volumes: [], cacheRoot,
      memory: "1g", cpus: "1", pidsLimit: 100, network: "none",
      containerFactory: () => new FakeTaskContainer() } });
  (issues as any).prepareMaeBuild = async () => undefined;
  const tasks = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {},
    isolation: { image: "fake", cacheRoot }, buildCacheRetentionDays: 1, buildCacheMaxGb: 0.000000001,
    externalBuildCacheKeys: () => issues.activeBuildCacheKeys() });
  try {
    const { id } = issues.create({ account: "dev", title: "检查挂载", ticket: "DTS-632", repoUrl: repo });
    await until(() => issues.get(id).status === "idle" ? true : undefined, "问题会话启动");
    assert.ok(issues.hasRunningContainer(id));
    const cli = join(cacheRoot, buildCacheKey(repo), "codecheck-cli");
    const shared = join(cacheRoot, "shared-maven", "remote");
    writeFileSync(join(cli, "server.jar"), "缓存工具");
    writeFileSync(join(shared, "artifact.jar"), "共享缓存");
    const status = await tasks.buildCacheStatus();
    assert.equal(status.entries.find(entry => entry.key === buildCacheKey(repo))?.active, true);
    assert.equal(status.entries.find(entry => entry.key === "shared-maven")?.active, true);
    await tasks.reclaimIdleBuildCaches();
    assert.ok(existsSync(join(cli, "server.jar")), "容量超限不能删除活跃挂载");
    await tasks.reclaimIdleBuildCaches({ now: Date.now() + 90 * 24 * 60 * 60_000 });
    assert.ok(existsSync(join(cli, "server.jar")), "超期及容量回收不能删除活跃挂载");
    assert.ok(existsSync(join(shared, "artifact.jar")));
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.ok(existsSync(join(cli, "server.jar")), "运行中容器的 CodeCheck 挂载源被回收");
    assert.ok(existsSync(join(shared, "artifact.jar")), "运行中容器的共享缓存挂载源被回收");
    await issues.control(id, { action: "cancel" });
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.equal(existsSync(cli), false, "容器停止后闲置分区应可回收");
    assert.equal(existsSync(shared), false, "最后一个容器停止后共享缓存应可回收");
  } finally {
    await issues.shutdown().catch(() => undefined);
    await tasks.shutdown().catch(() => undefined);
    await model.stop();
    removeFixture(dataDir);
  }
});

test("#632 容器启动期间和停止失败后仍保护缓存", async () => {
  const dataDir = mfcTemp("mfc-issue-632-start-stop-");
  const cacheRoot = join(dataDir, "cache");
  const repo = "https://code.example/team/starting.git";
  const model = new ScriptedModelServer([{ text: "已收到问题。" }]);
  await model.start();
  const container = new FakeTaskContainer();
  const start = container.start.bind(container);
  const stop = container.stop.bind(container);
  let startEntered = false;
  let allowStart!: () => void;
  const startGate = new Promise<void>(resolve => { allowStart = resolve; });
  container.start = async () => { startEntered = true; await startGate; await start(); };
  let stopAttempts = 0;
  container.stop = async () => {
    if (++stopAttempts === 1) throw new Error("容器停止失败");
    await stop();
  };
  const issues = new IssueFlowService({ dataDir, provider: "maeflow", model: "scripted-v1",
    modelsJson: model.modelsJson(), isolation: { image: "fake", volumes: [], cacheRoot,
      memory: "1g", cpus: "1", pidsLimit: 100, network: "none", containerFactory: () => container } });
  (issues as any).prepareMaeBuild = async () => undefined;
  const tasks = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {},
    isolation: { image: "fake", cacheRoot }, externalBuildCacheKeys: () => issues.activeBuildCacheKeys() });
  try {
    const { id } = issues.create({ account: "dev", title: "启动和停止", ticket: "DTS-START", repoUrl: repo });
    await until(() => startEntered ? true : undefined, "容器正在启动");
    const base = join(cacheRoot, buildCacheKey(repo));
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.ok(existsSync(join(base, "codecheck-cli")), "容器启动途中不能回收挂载源");
    assert.ok(existsSync(join(cacheRoot, "shared-maven", "remote")));
    allowStart();
    await until(() => issues.get(id).status === "idle" ? true : undefined, "容器启动完成");
    await assert.rejects(issues.control(id, { action: "cancel" }), /容器停止失败/);
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.ok(existsSync(join(base, "codecheck-cli")), "停止失败时不能释放缓存");
    await issues.control(id, { action: "cancel" });
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.equal(existsSync(base), false);
  } finally {
    allowStart();
    await issues.shutdown().catch(() => undefined);
    await tasks.shutdown().catch(() => undefined);
    await model.stop();
    removeFixture(dataDir);
  }
});

test("#632 启动失败且清理未确认时保留缓存，停止成功后释放", async () => {
  const dataDir = mfcTemp("mfc-issue-632-failed-start-");
  const cacheRoot = join(dataDir, "cache");
  const repo = "https://code.example/team/failed-start.git";
  const model = new ScriptedModelServer([]);
  await model.start();
  const container = new FakeTaskContainer();
  const stop = container.stop.bind(container);
  container.start = async () => { throw new Error("容器启动失败"); };
  let stops = 0;
  container.stop = async () => {
    if (++stops === 1) throw new Error("容器清理未确认");
    await stop();
  };
  const issues = new IssueFlowService({ dataDir, provider: "maeflow", model: "scripted-v1",
    modelsJson: model.modelsJson(), isolation: { image: "fake", volumes: [], cacheRoot,
      memory: "1g", cpus: "1", pidsLimit: 100, network: "none", containerFactory: () => container } });
  (issues as any).prepareMaeBuild = async () => undefined;
  const tasks = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {},
    isolation: { image: "fake", cacheRoot }, externalBuildCacheKeys: () => issues.activeBuildCacheKeys() });
  try {
    const { id } = issues.create({ account: "dev", title: "启动失败", ticket: "DTS-FAIL", repoUrl: repo });
    await until(() => stops === 1 ? true : undefined, "启动失败后的清理失败");
    const base = join(cacheRoot, buildCacheKey(repo));
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.ok(existsSync(join(base, "codecheck-cli")));
    await issues.control(id, { action: "cancel" });
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.equal(existsSync(base), false);
  } finally {
    await issues.shutdown().catch(() => undefined);
    await tasks.shutdown().catch(() => undefined);
    await model.stop();
    removeFixture(dataDir);
  }
});

test("#632 流水线修复会话与问题会话共同保护缓存", async () => {
  const dataDir = mfcTemp("mfc-issue-632-repair-");
  const cacheRoot = join(dataDir, "cache");
  const repo = "https://code.example/team/repair.git";
  const url = "https://code.example/team/repair/merge_requests/632";
  const model = new ScriptedModelServer([{ text: "已收到问题。" }]);
  await model.start();
  const issues = new IssueFlowService({ dataDir, provider: "maeflow", model: "scripted-v1",
    modelsJson: model.modelsJson(), platformUrl: "http://127.0.0.1:1",
    gitCredential: () => ({ username: "dev", password: "fixture", email: "dev@example.com" }),
    mrDetails: async () => ({ url, iid: "632", title: "修复检查", repo,
      source_branch: "feature", target_branch: "master", sha: "a".repeat(40), state: "opened" }),
    isolation: { image: "fake", volumes: [], cacheRoot, memory: "1g", cpus: "1", pidsLimit: 100,
      network: "none", containerFactory: () => new FakeTaskContainer() } });
  const repairs = issues.createPipelineRepairTool();
  (issues as any).prepareMaeBuild = (repairs as any).prepareMaeBuild = async () => undefined;
  const tasks = new TaskService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {},
    isolation: { image: "fake", cacheRoot },
    externalBuildCacheKeys: () => [...issues.activeBuildCacheKeys(), ...repairs.activeBuildCacheKeys()] });
  try {
    const issue = issues.create({ account: "dev", title: "问题会话", ticket: "DTS-632", repoUrl: repo });
    const repair = await repairs.importMr(url, "dev");
    await until(() => issues.get(issue.id).status === "idle" && repairs.get(repair.id).status === "idle"
      ? true : undefined, "两个会话启动完成");
    const base = join(cacheRoot, buildCacheKey(repo));
    await issues.control(issue.id, { action: "cancel" });
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.ok(existsSync(base), "流水线修复容器仍在使用同一仓库缓存");
    assert.ok(existsSync(join(cacheRoot, "shared-maven", "remote")));
    await repairs.control(repair.id, { action: "cancel" });
    await tasks.reclaimIdleBuildCaches({ allUnused: true });
    assert.equal(existsSync(base), false);
  } finally {
    await issues.shutdown().catch(() => undefined);
    await repairs.shutdown().catch(() => undefined);
    await tasks.shutdown().catch(() => undefined);
    await model.stop();
    removeFixture(dataDir);
  }
});

test("#632 检查容器启动期间停止会话，等待启动结束后回收并释放缓存", async () => {
  const dataDir = mfcTemp("mfc-issue-632-check-start-");
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const main = new FakeTaskContainer();
  const check = new FakeTaskContainer();
  check.start = async () => { await pending; check.events.push("start"); };
  const service = new IssueFlowService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {},
    deferRecovery: true, isolation: { image: "fake", volumes: [], memory: "1g", cpus: "1",
      pidsLimit: 100, network: "none", containerFactory: () => check } });
  const live: any = { id: "issue-1", root: dataDir, state: { status: "running" }, controlEpoch: 0,
    container: main, containerBuild: { image: "fake", workspace: dataDir, name: "mfc-check-test",
      volumes: [], limits: {}, options: { network: "none", runTimeoutMs: 60_000, labels: {} } } };
  (service as any).containerCacheKeys.set(main, new Set(["check-cache"]));
  try {
    const starting = (service as any).startCodecheckContainer(live, 0) as Promise<TaskContainer>;
    const rejected = assert.rejects(starting, /会话已停止/);
    assert.ok(service.activeBuildCacheKeys().has("check-cache"));
    live.controlEpoch++;
    const stopping = (service as any).stopContainer(live) as Promise<void>;
    await Promise.resolve();
    assert.equal(check.events.includes("stop"), false);
    release();
    await rejected;
    await stopping;
    assert.ok(check.events.includes("stop"));
    assert.equal(service.activeBuildCacheKeys().size, 0);
  } finally {
    release();
    await service.shutdown().catch(() => undefined);
    removeFixture(dataDir);
  }
});

test("#632 检查容器停止失败时继续保护其缓存，成功重试后释放", async () => {
  const dataDir = mfcTemp("mfc-issue-632-check-stop-");
  const main = new FakeTaskContainer();
  const check = new FakeTaskContainer();
  const stop = check.stop.bind(check);
  let attempts = 0;
  check.stop = async () => { if (++attempts === 1) throw new Error("停止失败"); await stop(); };
  const service = new IssueFlowService({ dataDir, provider: "fixture", model: "fixture", modelsJson: {},
    deferRecovery: true, isolation: { image: "fake", volumes: [], memory: "1g", cpus: "1",
      pidsLimit: 100, network: "none", containerFactory: () => check } });
  const live: any = { id: "issue-1", root: dataDir, state: { status: "running" }, controlEpoch: 0,
    container: main, containerBuild: { image: "fake", workspace: dataDir, name: "mfc-check-test",
      volumes: [], limits: {}, options: { network: "none", runTimeoutMs: 60_000, labels: {} } } };
  (service as any).containerCacheKeys.set(main, new Set(["check-cache"]));
  (service as any).live.set(live.id, live);
  try {
    await (service as any).startCodecheckContainer(live, 0);
    (service as any).containerCacheKeys.delete(main);
    live.container = undefined;
    await assert.rejects((service as any).stopCodecheckContainer(live, check), /停止失败/);
    assert.ok(service.activeBuildCacheKeys().has("check-cache"));
    assert.equal(service.hasRunningContainer(live.id), true);
    await (service as any).stopCodecheckContainer(live, check);
    assert.equal(service.activeBuildCacheKeys().size, 0);
    assert.equal(service.hasRunningContainer(live.id), false);
  } finally {
    await service.shutdown().catch(() => undefined);
    removeFixture(dataDir);
  }
});
