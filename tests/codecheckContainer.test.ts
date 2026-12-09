import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DockerCliRunner, TaskContainer } from "../src/containerRuntime.ts";
import { perRepoBuildCacheMounts, CODECHECK_CLI_DESTINATION } from "../src/buildCacheMounts.ts";
import { prepareContainerHostPaths } from "../src/containerOwnership.ts";

test("#612 排障说明区分只读挂载和磁盘满，并核对本轮检查结果", () => {
  const skill = readFileSync(new URL("../skills/codecheck-prepush/SKILL.md", import.meta.url), "utf8");
  for (const text of ["容器内 `/usr1` 只读", "ENOENT", "EROFS", "ENOSPC", "df -h", "df -i", "checkTime", "仅修改 HOME 无法绕过"]) {
    assert.ok(skill.includes(text), text);
  }
});

test("#612 真实只读容器：初始化保留镜像配置，日志、jar、结果可写，重建后复用", {
  skip: process.env.MFC_CODECHECK_CONTAINER_TEST !== "1" && "设置 MFC_CODECHECK_CONTAINER_TEST=1 使用本机 Docker 和 alpine:latest 验证",
}, async () => {
  // 仅模拟 CLI 的文件写入行为；不代替私有网络 CodeCheck 扫描验收。
  const parent = join(homedir(), ".cache", "mae-flow-cloud-tests");
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(join(parent, "codecheck-container-"));
  const repo = join(root, "repo"), cacheRoot = join(root, "cache");
  mkdirSync(repo); chmodSync(root, 0o755);
  const runner = new DockerCliRunner();
  const image = `mfc-codecheck-612:${process.pid}`;
  const containers: TaskContainer[] = [];
  try {
    writeFileSync(join(root, "codecheck"), `#!/bin/sh
set -eu
runtime=/usr1/codecheck/codecheckcli
mkdir -p "$runtime/logs"
test -s "$runtime/user.properties"
printf 'initialized\\n' > "$runtime/logs/current.log"
printf 'downloaded jar\\n' > "$runtime/server.jar"
if [ "$1" = --version ]; then echo fixture-1; exit 0; fi
mkdir -p .codecheckcli
printf '{"checkTime":"%s"}\\n' "$2" > .codecheckcli/codecheck-result.json
`);
    writeFileSync(join(root, "Dockerfile"), `FROM alpine:latest
RUN mkdir -p /usr1/codecheck/codecheckcli/templates /usr1/node_prefix/bin && printf 'image-default=true\\n' > /usr1/codecheck/codecheckcli/user.properties && chmod 444 /usr1/codecheck/codecheckcli/user.properties && echo template > /usr1/codecheck/codecheckcli/templates/default.properties
COPY codecheck /usr1/node_prefix/bin/codecheck
RUN chmod 755 /usr1/node_prefix/bin/codecheck && ln -s /usr1/node_prefix/bin/codecheck /usr/local/bin/codecheck
USER 10001:10001
`);
    await runner.command(["build", "--pull=false", "-t", image, root], { timeoutMs: 60000 });
    const uid = process.getuid?.() || 10001, gid = process.getgid?.() || 10001;
    const user = `${uid}:${gid}`;
    const make = (name: string, mounted: boolean) => {
      const mounts = perRepoBuildCacheMounts({ cacheRoot: mounted ? cacheRoot : undefined, cacheKeySource: "test-repo", volumes: [] });
      prepareContainerHostPaths({ workspace: repo, volumes: mounts.volumes, cacheRoot, markerRoot: join(root, "owners"), user });
      const subject = new TaskContainer(image, repo, `mfc-codecheck-612-${process.pid}-${name}`, undefined,
        mounts.volumes, { user }, { environment: mounts.environment });
      containers.push(subject); return { subject, mounts };
    };
    const execute = async (subject: TaskContainer, command: string) => {
      let output = "";
      const result = await subject.exec(command, repo, { timeout: 30, onData: data => { output += data; } });
      return { ...result, output };
    };
    const before = make("before", false).subject;
    await before.start();
    const broken = await execute(before, "codecheck --version");
    assert.notEqual(broken.exitCode, 0); assert.match(broken.output, /Read-only file system/);
    await before.stop();
    const { subject, mounts } = make("fixed", true);
    const cache = mounts.volumes.find(volume => volume.split(":")[1] === CODECHECK_CLI_DESTINATION)!.split(":")[0];
    await subject.start();
    assert.equal(readFileSync(join(cache, "user.properties"), "utf8"), "image-default=true\n");
    assert.equal(readFileSync(join(cache, "templates/default.properties"), "utf8"), "template\n");
    assert.equal((await execute(subject, "test -w /usr1/codecheck/codecheckcli/user.properties")).exitCode, 0);
    assert.equal((await execute(subject, "codecheck --version")).exitCode, 0);
    assert.equal((await execute(subject, "codecheck increcheck first")).exitCode, 0);
    assert.equal(JSON.parse(readFileSync(join(repo, ".codecheckcli/codecheck-result.json"), "utf8")).checkTime, "first");
    assert.ok(existsSync(join(cache, "logs/current.log"))); assert.ok(existsSync(join(cache, "server.jar")));
    assert.notEqual((await execute(subject, "touch /usr1/node_prefix/must-stay-readonly")).exitCode, 0);
    writeFileSync(join(cache, "user.properties"), "keep=custom\n");
    await subject.stop();
    rmSync(join(cache, ".mae-flow-codecheck-seeded"));
    const again = make("again", true).subject;
    await again.start();
    assert.equal(readFileSync(join(cache, "user.properties"), "utf8"), "keep=custom\n");
    assert.equal((await execute(again, "codecheck increcheck second")).exitCode, 0);
    assert.equal(JSON.parse(readFileSync(join(repo, ".codecheckcli/codecheck-result.json"), "utf8")).checkTime, "second");
  } finally {
    for (const subject of containers) await subject.stop();
    await runner.command(["image", "rm", "-f", image]);
    rmSync(root, { recursive: true, force: true });
  }
});
