import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, renameSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import { listBusinessModules } from "./businessModuleLibrary.ts";
import { assertRepositoryCloneAddress, validateRepositoryAddress } from "./repositoryAddress.ts";
import { runSafeWorktreeGit, safeGitEnvironment } from "./safeGit.ts";
import { runGitProcess, type HostGitSandbox, type PreparedHostGit } from "./hostGitSandbox.ts";
import { repositoryIdentity } from "./knowledgeAssetModel.ts";
import type { TaskSummary } from "./taskSummary.ts";

export type PullRepositoryMode = "reference" | "auxiliary";
export interface AuxiliaryRepository {
  url: string;
  branch: string;
  target_branch: string;
  base_sha: string;
}

export function analysisRepositories(summary: TaskSummary): string[] {
  const repositories = summary.repositories ?? [];
  if (!summary.auxiliary_repositories?.length) return repositories;
  const auxiliary = new Set(summary.auxiliary_repositories.map(repo => repo.url));
  return repositories.filter(url => !auxiliary.has(url));
}

function repositoryName(url: string): string {
  return basename(url.replace(/\/+$/, "")).replace(/\.git$/i, "");
}

function selectRepository(value: string, candidates: string[]): string | undefined {
  if (candidates.includes(value)) return value;
  const matches = [...new Set(candidates.filter(url => repositoryName(url) === value))];
  if (matches.length > 1) throw new Error(`有多个代码仓名为「${value}」，请指定模块或完整克隆地址`);
  return matches[0];
}

/** 从任务与业务模块解析仓名。归档模块和未登记的地址需要责任人原话。 */
export function resolvePullRepository(dataDir: string, known: string[], value: string, instruction = ""): string {
  const tokens = instruction.split(/[\s，。；、"'<>「」`]+/);
  const mentioned = tokens.includes(value) || instruction.split(/[^a-zA-Z0-9_./-]+/).includes(value);
  const modules = listBusinessModules(dataDir).modules;
  const candidates = modules.flatMap(module => module.repositories.map(url => ({
    url, name: repositoryName(url), status: module.status,
    aliases: [`${module.id}/${repositoryName(url)}`, `${module.name}/${repositoryName(url)}`],
  }))).filter(repo => repo.status === "active" || mentioned && (repo.name === value || repo.aliases.includes(value)));
  const qualified = candidates.filter(repo => repo.aliases.includes(value)).map(repo => repo.url);
  if (new Set(qualified).size > 1) throw new Error("模块内有多个同名代码仓，请指定完整克隆地址");
  const catalog = candidates.map(repo => repo.url);
  const registered = [...known, ...catalog].includes(value);
  const url = registered ? value : qualified[0] ?? selectRepository(value, [...known, ...catalog]);
  if (!url && !/^https?:\/\//i.test(value)) throw new Error(`未找到代码仓「${value}」，请核对仓名、模块或使用责任人提供的克隆地址`);
  const address = url ?? value;
  if (/[\s\\\u0000-\u001f\u007f]/.test(address)) throw new Error("代码仓地址格式不合法");
  if (/^https?:\/\//i.test(address)) {
    const parsed = new URL(address);
    if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname === "/") {
      throw new Error("请使用不含凭据与页面参数的代码仓克隆地址");
    }
    assertRepositoryCloneAddress(address);
  } else if (!isAbsolute(address) && !/^file:\/\//i.test(address)) {
    throw new Error("代码仓请使用已登记的 HTTPS 或本地 Git 克隆地址");
  }
  if (!url && !tokens.includes(address)) {
    throw new Error("未登记的代码仓需要引用责任人提供完整克隆地址的原始指令");
  }
  return address;
}

export function resolveAuxiliaryRepository(summary: TaskSummary, value: string): AuxiliaryRepository {
  const entries = summary.auxiliary_repositories ?? [];
  const repo = entries.find(item => item.url === selectRepository(value, entries.map(entry => entry.url)));
  if (!repo) throw new Error("该仓未登记为辅助交付仓，请先由责任人确认并使用 pull_repo 加入");
  return repo;
}

function checkoutDirectory(path: string, create = false): boolean {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info && !create) return false;
  if (!info) mkdirSync(path);
  else if (!info.isDirectory()) throw new Error(`代码仓目录已被占用：${path}`);
  return true;
}

export function taskRepositoryPath(cwd: string, url: string, mode: PullRepositoryMode, create = false): string {
  const name = createHash("sha256").update(url).digest("hex").slice(0, 16);
  const work = join(cwd, ".mae-flow-work");
  const root = join(work, mode === "reference" ? "reference-repos" : "auxiliary-repos");
  // Never follow an Agent-controlled symlink when reading or publishing a checkout.
  if (checkoutDirectory(work, create)) checkoutDirectory(root, create);
  return join(root, name);
}

function checkoutHead(cwd: string, url: string): string | undefined {
  if (!checkoutDirectory(cwd)) return undefined;
  const gitDir = join(cwd, ".git"), config = join(gitDir, "config");
  if (!checkoutDirectory(gitDir) || !lstatSync(config, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`代码仓目录已存在，但缺少有效的 Git 配置：${cwd}`);
  }
  const origin = spawnSync("git", ["config", "--file", config, "--no-includes", "--get-all", "remote.origin.url"],
    { encoding: "utf-8", env: safeGitEnvironment(), timeout: 10_000 });
  const expected = isAbsolute(url) ? resolve(url) : url;
  if (origin.status !== 0 || origin.stdout.trim() !== expected) {
    throw new Error(`已有克隆的 origin 与请求地址不一致：${cwd}`);
  }
  return readCheckoutGit(cwd, ["rev-parse", "--verify", "HEAD^{commit}"]);
}

export function readCheckoutGit(cwd: string, args: string[]): string {
  const result = runSafeWorktreeGit(cwd, args, { timeoutMs: 10_000 });
  if (result.status !== 0 || !result.stdout?.trim()) throw new Error(`无法读取 Git 工作区的 ${args.at(-1)}：${cwd}`);
  return result.stdout.trim();
}


export async function prepareTaskRepository(options: {
  url: string;
  mode: PullRepositoryMode;
  signal?: AbortSignal;
  cwd: string;
  summary: TaskSummary;
  main?: string;
  sandbox: HostGitSandbox;
  identity?: { username: string; password: string };
  assertActive(): void;
  clone(sandbox: PreparedHostGit): Promise<string>;
  repairOwnership(path: string): void;
  persist(): void;
}) {
  const { url, mode, signal, cwd, summary, main, assertActive } = options;
  validateRepositoryAddress(url);
  if (mode === "auxiliary" && main && repositoryIdentity(main) === repositoryIdentity(url)) {
    throw new Error("请在主仓工作区交付此仓");
  }
  const target = taskRepositoryPath(cwd, url, mode);
  const registered = mode === "auxiliary" ? summary.auxiliary_repositories?.find(repo => repo.url === url) : undefined;
  let head = checkoutHead(target, url);
  const reused = !!head;
  if (registered) {
    if (!head) throw new Error("已登记的辅助仓工作区缺失，请恢复原目录");
    return { path: target, head, branch: registered.branch, target_branch: registered.target_branch };
  }
  const branch = `mfc-${summary.id}-aux-${createHash("sha256").update(`${summary.workspace}\0${summary.created_at}`).digest("hex").slice(0, 12)}`;
  let binding: AuxiliaryRepository | undefined;
  const bind = (path: string) => {
    const targetRef = readCheckoutGit(path, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"]);
    if (!targetRef.startsWith("refs/remotes/origin/")) throw new Error("无法确定辅助仓默认目标分支");
    const base = readCheckoutGit(path, ["rev-parse", "--verify", `${targetRef}^{commit}`]);
    binding = { url, branch, target_branch: targetRef.slice("refs/remotes/origin/".length), base_sha: base };
  };
  if (!head) {
    const local = !/^(?:https?|file):\/\//i.test(url);
    if (local && (!/^(?:[a-z]:[\\/]|\/)/i.test(url)
      || (!existsSync(join(url, ".git")) && !(existsSync(join(url, "HEAD")) && existsSync(join(url, "objects")))))) {
      throw new Error("只支持 HTTP(S) 或已登记的本地 Git 仓");
    }
    const sandbox = options.sandbox.prepare(options.identity);
    try {
      const staging = await options.clone(sandbox);
      signal?.throwIfAborted();
      head = checkoutHead(staging, url);
      if (!head) throw new Error("克隆后未找到可用的代码仓");
      if (mode === "auxiliary") {
        assertActive();
        bind(staging);
        const switched = await runGitProcess([...sandbox.args, "switch", "--no-track", "-c", branch], {
          cwd: staging, env: sandbox.env, timeoutMs: 30_000, signal,
        });
        if (switched.status !== 0) throw new Error("无法创建辅助仓工作分支");
        assertActive();
      }
      taskRepositoryPath(cwd, url, mode, true);
      if (lstatSync(target, { throwIfNoEntry: false })) throw new Error("代码仓目录在克隆期间被占用，请重试");
      renameSync(staging, target);
    } finally { options.sandbox.cleanup(sandbox); }
  } else if (mode === "auxiliary") {
    // 克隆完成后、登记落盘前服务可能重启。只接续原先准备的工作分支。
    if (readCheckoutGit(target, ["symbolic-ref", "--quiet", "HEAD"]) !== `refs/heads/${branch}`) {
      throw new Error("已有克隆的工作分支与本任务绑定不一致");
    }
    bind(target);
  }
  if (binding) {
    assertActive();
    options.repairOwnership(target);
    const previous = summary.repositories, auxiliary = summary.auxiliary_repositories;
    summary.repositories = [...new Set([...(previous ?? []), ...(main ? [main] : []), url])];
    summary.auxiliary_repositories = [...(auxiliary ?? []), binding];
    try { options.persist(); }
    catch (error) { summary.repositories = previous; summary.auxiliary_repositories = auxiliary; throw error; }
  } else if (!reused) {
    options.repairOwnership(target);
  }
  return { path: target, head, branch: binding?.branch, target_branch: binding?.target_branch };
}
