import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { CODECHECK_CLI_DESTINATION } from "../src/buildCacheMounts.ts";
import { TaskContainer } from "../src/containerRuntime.ts";
import { createCodecheckBashOperations, probeCodecheckRuntime } from "../src/issueFlow/codecheckContainer.ts";

test("目录探测区分失败和无法确认，不把检查异常当成功", async () => {
  for (const [exitCode, expected] of [[0, undefined], [1, /无法创建或删除/],
    [124, /无法确认/], [137, /无法确认/], [null, /无法确认/]] as const) {
    const container = { exec: async () => ({ exitCode }) } as unknown as TaskContainer;
    if (expected) await assert.rejects(probeCodecheckRuntime(container, "/work"), expected);
    else await probeCodecheckRuntime(container, "/work");
  }
  const inaccessible = { exec: async () => { throw new Error("transport"); } } as unknown as TaskContainer;
  await assert.rejects(probeCodecheckRuntime(inaccessible, "/work"), /无法确认/);
});

test("检查命令超时后停止检查容器，后续调用及最终结果都不能伪装成功", async () => {
  let stopped = 0;
  const container = { exec: async () => ({ exitCode: 124 }) } as unknown as TaskContainer;
  const check = createCodecheckBashOperations(container, async () => { stopped++; });
  await assert.rejects(check.operations.exec("codecheck", "/work", { onData: () => {}, timeout: 1 }), /本次检查和推送已停止/);
  assert.equal(stopped, 1);
  await assert.rejects(check.operations.exec("echo ok", "/work", { onData: () => {} }), /本次检查和推送已停止/);
  assert.throws(check.assertComplete, /本次检查和推送已停止/);
});

const image = "mae-flow-task-builder:dev";
const dockerReady = spawnSync("docker", ["image", "inspect", image], { stdio: "ignore", timeout: 3_000 }).status === 0
  && spawnSync("docker", ["info"], { stdio: "ignore", timeout: 3_000 }).status === 0;

function fixture(t: { after: (fn: () => void | Promise<void>) => void }) {
  const parent = join(homedir(), ".cache", "mae-flow-cloud-tests");
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(join(parent, "mfc-632-real-container-"));
  const workspace = join(root, "work"); mkdirSync(workspace, { mode: 0o777 }); chmodSync(workspace, 0o777);
  const cache = join(root, "cache"); mkdirSync(cache, { mode: 0o777 }); chmodSync(cache, 0o777);
  const buildCache = join(root, "build-cache"); mkdirSync(buildCache, { mode: 0o777 }); chmodSync(buildCache, 0o777);
  writeFileSync(join(cache, ".mae-flow-codecheck-seeded"), "");
  const containers: TaskContainer[] = [];
  t.after(async () => {
    for (const container of containers) await container.stop().catch(() => undefined);
    rmSync(root, { recursive: true, force: true });
  });
  const make = (suffix: string, withCache = false, customDirectory?: string) => {
    const container = new TaskContainer(image, workspace, `mfc-632-test-${process.pid}-${suffix}`,
      undefined, [`${buildCache}:/cache`, ...(withCache ? [`${cache}:${CODECHECK_CLI_DESTINATION}`] : [])],
      { user: "builder:builder", memory: "256m", cpus: "0.5", pidsLimit: 64 },
      { network: "none", stopGraceSeconds: 0, environment: { MFC_BUILD_UMASK: "0000",
        ...(customDirectory ? { CODECHECK_CLI_DIR: customDirectory } : {}) } });
    containers.push(container);
    return container;
  };
  return { workspace, cache, make };
}

test("真实非 root 容器中，删除挂载源后实际写入探测立即失败", { skip: !dockerReady }, async t => {
  const f = fixture(t);
  const container = f.make("mount", true);
  await container.start();
  assert.equal(await probeCodecheckRuntime(container, f.workspace), "passed");
  rmSync(f.cache, { recursive: true });
  const started = Date.now();
  await assert.rejects(probeCodecheckRuntime(container, f.workspace), /无法创建或删除/);
  assert.ok(Date.now() - started < 8_000);
  assert.equal(container.isAlive, true);
});

test("指定其他 CLI 目录时不把默认目录探测结果当作该目录的状态", { skip: !dockerReady }, async t => {
  const f = fixture(t);
  const container = f.make("custom", true, "/work/custom-codecheck");
  await container.start();
  rmSync(f.cache, { recursive: true });
  assert.equal(await probeCodecheckRuntime(container, f.workspace), "custom_directory");
});

for (const shellTimeout of [false, true]) {
  test(`真实容器中${shellTimeout ? "命令自身" : "平台"}超时清理前台和脱离进程组的后台程序`, { skip: !dockerReady }, async t => {
    const f = fixture(t);
    const container = f.make(shellTimeout ? "shell" : "platform");
    const unrelated = f.make(shellTimeout ? "other-shell" : "other-platform");
    await Promise.all([container.start(), unrelated.start()]);
    // 两个进程各自持有共享文件锁。另一个容器可在 Docker 所在的机器上确认
    // 它们是否仍存活，Docker 跑在虚拟机里也能观察到超时后的后台进程。
    const command = "setsid flock -F detached.lock sleep 120 </dev/null >/dev/null 2>&1 & "
      + "exec flock -F foreground.lock sleep 120";
    const check = createCodecheckBashOperations(container, () => container.stop());
    const work = check.operations.exec(shellTimeout ? `timeout 5 sh -c ${JSON.stringify(command)}` : command,
      f.workspace, { onData: () => {}, ...(shellTimeout ? {} : { timeout: 5 }) });
    const failed = assert.rejects(work, /本次检查和推送已停止/);
    const observed = await unrelated.exec(
      "until test -f detached.lock && test -f foreground.lock "
      + "&& ! flock -n detached.lock true && ! flock -n foreground.lock true; do sleep 0.05; done",
      f.workspace, { onData: () => {}, timeout: 8 });
    assert.equal(observed.exitCode, 0, "前台和后台进程均已持锁");
    await failed;
    const released = await unrelated.exec("flock -n detached.lock true && flock -n foreground.lock true",
      f.workspace, { onData: () => {} });
    assert.equal(released.exitCode, 0, "两个进程退出后才能重新取得两把锁");
    assert.equal(container.isAlive, false);
    assert.equal(unrelated.isAlive, true);
    assert.equal((await unrelated.exec("true", f.workspace, { onData: () => {} })).exitCode, 0);
    assert.throws(check.assertComplete, /本次检查和推送已停止/);
  });
}
