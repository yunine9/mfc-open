import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_PLATFORM_LOCAL_EXCLUDES, FLOW_RUNTIME_LOCAL_EXCLUDES, removeLegacyDeliveryExcludes } from "./agentPlatformPaths.ts";
import { normalizedDeliveryPaths } from "./pushReviewPolicy.ts";
import { createSafeGitView, safeGitEnvironment } from "./safeGit.ts";
import type { TaskSummary } from "./taskSummary.ts";

/** 把 Coding Agent / 中心能力服务注入目录登记为当前 clone 的本地
 * 运行资产。只写 .git/info/exclude，不改业务仓 .gitignore；仓库原本
 * 已跟踪的 Skill 不受 exclude 影响，仍可按目录发现与读取。 */
export function registerAgentPlatformLocalExcludes(
  cwd: string,
  deliveryExcludedPaths: string[],
  readSelection: () => TaskSummary["delivery_selection"],
  log?: (message: string) => void,
): void {
  try {
    const view = createSafeGitView(cwd);
    const gitDir = view.repositoryGitDir;
    view.cleanup();
    const infoDir = join(gitDir, "info");
    if (!existsSync(infoDir)) mkdirSync(infoDir, { mode: 0o700 });
    const info = lstatSync(infoDir);
    if (!info.isDirectory() || info.isSymbolicLink()
        || realpathSync(infoDir) !== infoDir) {
      throw new Error("Git info 目录不是任务仓内的真实目录");
    }
    const excludePath = join(infoDir, "exclude");
    if (existsSync(excludePath)) {
      const exclude = lstatSync(excludePath);
      if (!exclude.isFile() || exclude.isSymbolicLink()
          || realpathSync(excludePath) !== excludePath) {
        throw new Error("Git 本地排除文件不是普通文件");
      }
    }
    const original = existsSync(excludePath) ? readFileSync(excludePath, "utf-8") : "";
    const selection = readSelection();
    const current = removeLegacyDeliveryExcludes(original, normalizedDeliveryPaths([
      ...deliveryExcludedPaths, ...(selection?.paths ?? []), ...(selection?.excluded_paths ?? []),
    ]));
    const lines = new Set(current.split("\n").map((line) => line.trim()));
    const missing = [
      ...AGENT_PLATFORM_LOCAL_EXCLUDES,
      ...FLOW_RUNTIME_LOCAL_EXCLUDES,
      "docs/req/",
    ]
      .filter((entry) => !lines.has(entry));
    if (!missing.length && current === original) return;
    writeFileSync(excludePath,
      `${current}${current && !current.endsWith("\n") ? "\n" : ""}`
      + (missing.length ? "# mae-flow: local runtime assets\n" + missing.join("\n") + "\n" : ""));
  } catch (error) {
    // 本地 ignore 是第一道减噪，不是唯一安全边界；push 前提交历史
    // 仍会硬校验。这里说清楚但不阻塞任务启动。
    log?.(
      `[git-exclude] Agent 平台目录登记失败(推送硬闸仍生效): ${String(error)}`);
  }
}

/** 新任务和旧任务恢复都执行：清掉历史版本留在 agentDir / repo config
 * 的 helper，并把 origin pushurl 改成必失败地址。Agent 可以读写/提交，
 * 但拿不到凭据也无法传输；宿主 push 使用显式干净 URL，不走 pushurl。 */
export function hardenAgentGitBoundary(
  agentDir: string,
  cwd: string | undefined,
  registerLocalExcludes: (repository: string) => void,
  repairOwnership?: (repository: string) => void,
): void {
  for (const name of ["git-credential", "git-credential.sh"]) {
    rmSync(join(agentDir, name), { force: true });
  }
  if (!cwd || !existsSync(join(cwd, ".git"))) return;
  const view = createSafeGitView(cwd);
  const configPath = join(view.repositoryGitDir, "config");
  view.cleanup();
  const configInfo = lstatSync(configPath);
  if (!configInfo.isFile() || configInfo.isSymbolicLink()
      || realpathSync(configPath) !== configPath) {
    throw new Error("Git config 不是任务仓内的普通文件，拒绝宿主改写");
  }
  // `git config --file` 不做仓库发现，也不读取 include；相比 --local /
  // `git remote`，不会触发 Agent 写入的 fsmonitor/filter/url.* 配置。
  const config = (...args: string[]) => spawnSync(
    "git", ["config", "--file", configPath, ...args], {
      encoding: "utf-8",
      env: safeGitEnvironment(),
    });
  try {
    config("--unset-all", "credential.helper");
    // clone 会照录带 userinfo 的 URL；即便部署误把 token 写进 repo_url，
    // 也必须在 Agent 进入前从 repo config 擦掉。
    const origin = config("--get", "remote.origin.url");
    const rawOrigin = String(origin.stdout ?? "").trim();
    if (origin.status === 0 && rawOrigin) {
      const cleanOrigin = cleanRemoteUrl(rawOrigin);
      if (cleanOrigin !== rawOrigin) {
        config("--replace-all", "remote.origin.url", cleanOrigin);
      }
    }
    const existingPush = config("--get-all", "remote.origin.pushurl");
    // 跨仓分析克隆已有更强的只读标记；不能用“宿主可推”的普通执行
    // 标记覆盖它。两者都指向 /dev/null，但语义必须保留下来供恢复和
    // 部署自检区分。
    if (!String(existingPush.stdout ?? "").includes("mae-flow-readonly")) {
      config("--replace-all", "remote.origin.pushurl",
        "/dev/null/mae-flow-host-owned");
    }
    registerLocalExcludes(cwd);
  } finally {
    repairOwnership?.(cwd);
  }
}

export function cleanRemoteUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    parsed.username = "";
    parsed.password = "";
    return parsed.toString();
  } catch {
    return raw;
  }
}
