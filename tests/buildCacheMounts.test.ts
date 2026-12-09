import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { perRepoBuildCacheMounts } from "../src/buildCacheMounts.ts";
import { buildCacheKey, cacheKeyFromPath, reclaimBuildCaches, touchBuildCache } from "../src/buildCache.ts";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const remote = "/cache/maven/repository/.mfc-remote";
test("#612 CodeCheck 运行目录可写、按仓复用，活跃缓存保留，闲置与容量策略统一回收", async t => {
  const cacheRoot = mkdtempSync(join(tmpdir(), "mfc-codecheck-mounts-"));
  t.after(() => rmSync(cacheRoot, { recursive: true, force: true }));
  const make = (repo: string) => perRepoBuildCacheMounts({ cacheRoot, cacheKeySource: repo, volumes: [] });
  const destination = "/usr1/codecheck/codecheckcli";
  const volume = make("a").volumes.find(value => value.split(":")[1] === destination);
  assert.ok(volume, "CodeCheck 的规范运行目录必须有可写挂载");
  const [source, , mode] = volume.split(":");
  assert.notEqual(mode, "ro");
  assert.equal(cacheKeyFromPath(cacheRoot, source), buildCacheKey("a"));
  assert.ok(existsSync(join(source, "logs")));
  writeFileSync(join(source, "user.properties"), "keep=existing\n");
  assert.ok(make("a").volumes.includes(volume), "新容器复用同仓缓存");
  assert.equal(readFileSync(join(source, "user.properties"), "utf8"), "keep=existing\n");
  assert.ok(!make("b").volumes.includes(volume), "不同仓库隔离");
  for (const path of [destination, `${destination}/logs`, "/usr1/codecheck", "/usr1"]) {
    assert.throws(() => perRepoBuildCacheMounts({ cacheRoot, cacheKeySource: "a", volumes: [`/custom:${path}`] }), /不能覆盖/);
  }
  touchBuildCache(cacheRoot, "a", Date.now() - 31 * 86400000);
  const options = { cacheRoot, retentionDays: 30, maxBytes: 100 * 1024 ** 3 };
  const active = await reclaimBuildCaches({ ...options, activeKeys: () => new Set([buildCacheKey("a")]) });
  assert.equal(active.status.active, 1); assert.ok(existsSync(source));
  let checks = 0;
  const race = await reclaimBuildCaches({ ...options, activeKeys: () => ++checks === 1 ? new Set() : new Set([buildCacheKey("a")]) });
  assert.equal(race.skipped_active, 1); assert.ok(existsSync(source));
  await reclaimBuildCaches({ ...options, activeKeys: () => new Set() });
  assert.ok(!existsSync(source));
  const rebuilt = make("a").volumes.find(value => value.split(":")[1] === destination)!.split(":")[0];
  await reclaimBuildCaches({ ...options, retentionDays: 0, maxBytes: 1, activeKeys: () => new Set() });
  assert.ok(!existsSync(rebuilt));
});

test("#586 Maven 和 SDK 下载共享，install 与 SDK 解压仍按仓隔离", t => {
  const cacheRoot = mkdtempSync(join(tmpdir(), "mfc-cache-mounts-"));
  t.after(() => rmSync(cacheRoot, { recursive: true, force: true }));
  const make = (repo: string) => perRepoBuildCacheMounts({
    cacheRoot, cacheKeySource: repo, volumes: [],
    cppSdkDestination: "/work/cpp_sdk_repository",
    seedEnvironment: { MAVEN_OPTS: "-Xmx2g -Dmaven.ext.class.path=/tools/other.jar", npm_config_registry: "https://npm.example" },
  });
  const a = make("a");
  const b = make("b");
  const source = (mounts: typeof a, destination: string) =>
    mounts.volumes.find(volume => volume.split(":")[1] === destination)?.split(":")[0];
  assert.ok(source(a, remote));
  assert.equal(source(a, remote), source(b, remote));
  assert.equal(cacheKeyFromPath(cacheRoot, source(a, remote)!), "shared-maven");
  for (const path of ["/cache/maven", "/cache/npm", "/cache/ccache", "/cache/xdg", "/work/cpp_sdk_repository"]) {
    assert.notEqual(source(a, path), source(b, path), path);
  }
  assert.match(a.environment.MAVEN_OPTS!, /-Xmx2g/);
  assert.match(a.environment.MAVEN_OPTS!, /-Dmaven.repo.local=\/cache\/maven\/repository/);
  assert.match(a.environment.MAVEN_OPTS!, /named.factory=file-lock/);
  assert.match(a.environment.MAVEN_OPTS!, /-Dmaven.ext.class.path=\/tools\/other.jar:\/opt\/mae-flow-cache\/extension.jar/);
  assert.ok(a.volumes.some(volume => volume.endsWith(":/opt/mae-flow-cache:ro")));
  assert.equal(a.environment.npm_config_registry, "https://npm.example");
  for (const destination of [remote, `${remote}/locks`, "/cache/maven/repository/../repository/.mfc-remote/", "/cache", "/opt/mae-flow-cache/extension.jar"]) {
    assert.throws(() => perRepoBuildCacheMounts({
      cacheRoot, cacheKeySource: "a", volumes: [`/custom:${destination}`],
    }), /不能覆盖/);
  }
});

test("分发的 Maven 扩展与已审阅源码、构建记录一致", () => {
  const assets = fileURLToPath(new URL("../assets/maven-shared-cache", import.meta.url));
  const manifest = JSON.parse(readFileSync(join(assets, "manifest.json"), "utf8"));
  const sourceHash = createHash("sha256");
  for (const name of ["SharedCacheSpy.java", "components.xml"]) sourceHash.update(readFileSync(join(assets, "src", name)));
  assert.equal(manifest.source_sha256, sourceHash.digest("hex"), "源码修改后须重新构建 JAR");
  assert.equal(manifest.jar_sha256, createHash("sha256").update(readFileSync(join(assets, "extension.jar"))).digest("hex"));
});

test("未配置平台缓存时不改变用户环境或挂载", () => {
  const volumes = ["/custom:/tools:ro"];
  assert.deepEqual(perRepoBuildCacheMounts({ cacheKeySource: "a", volumes,
    seedEnvironment: { MAVEN_OPTS: "-Xmx1g" } }),
  { volumes, environment: { MAVEN_OPTS: "-Xmx1g" } });
});

test("#649 预置工具只读挂载并设置发现变量，缺失目录不影响容器", t => {
  const root = mkdtempSync(join(tmpdir(), "mfc-tool-mounts-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const arthas = join(root, "arthas");
  const missing = join(root, "missing");
  mkdirSync(arthas);
  const file = join(root, "file");
  writeFileSync(file, "not a directory");
  const toolMounts = [
    { source: arthas, destination: "/opt/arthas", homeEnv: "ARTHAS_HOME" },
    { source: missing, destination: "/opt/missing", homeEnv: "MISSING_HOME" },
    { source: file, destination: "/opt/file", homeEnv: "FILE_HOME" },
  ];
  for (const cacheRoot of [undefined, join(root, "cache")]) {
    const input = {
      cacheRoot,
      cacheKeySource: "repo",
      volumes: ["/custom:/tools:ro"],
      seedEnvironment: { MAVEN_OPTS: "-Xmx1g" },
    };
    const baseline = perRepoBuildCacheMounts(input);
    assert.deepEqual(perRepoBuildCacheMounts({ ...input, toolMounts: [] }), baseline);
    assert.deepEqual(perRepoBuildCacheMounts({ ...input, toolMounts }), {
      volumes: [...baseline.volumes, `${arthas}:/opt/arthas:ro`],
      environment: { ...baseline.environment, ARTHAS_HOME: "/opt/arthas" },
    });
  }
  assert.equal(existsSync(missing), false);
});
