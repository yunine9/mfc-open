import {
  existsSync, lstatSync, readdirSync, renameSync, rmSync,
} from "node:fs";
import { cp, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { durableWriteFileSync } from "../durableWrite.ts";
import { runSafeWorktreeGit, runSafeWorktreeGitAsync } from "../safeGit.ts";
import { ANALYSIS_DOC_NAME } from "./documents.ts";
import { IssueControlError } from "./errors.ts";
import { ISSUE_LOG_DIRECTORIES } from "./logDirectories.ts";
import { issueRepoWorkspaces, type IssueSessionState } from "./state.ts";

export const REGISTRATION_TRANSFERS_DIR = "issue-registration-transfers";

export interface RegistrationTransfer {
  sourceId: string;
  baseline: string;
  fixBranch: string;
  checkouts: Array<{ name: string; head: string }>;
  ownershipRestored?: true;
}

function directory(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function file(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

export function registrationHasWorkspace(root: string, state: IssueSessionState): boolean {
  return file(join(root, ANALYSIS_DOC_NAME)) && directory(join(root, "repo"))
    && issueRepoWorkspaces(state, root).some(({ dir }) =>
      directory(dir) && directory(join(dir, ".git")));
}

const gitOptions = { timeoutMs: 10_000, maxBuffer: 1024 * 1024 };

function gitOutput(result: Pick<ReturnType<typeof runSafeWorktreeGit>, "status" | "error" | "stderr" | "stdout">): string {
  if (result.status !== 0) throw new Error(result.stderr?.trim() || result.error?.message || "Git 操作失败");
  return result.stdout.trim();
}

function git(dir: string, args: string[]): string {
  return gitOutput(runSafeWorktreeGit(dir, args, gitOptions));
}

async function gitAsync(dir: string, args: string[]): Promise<string> {
  return gitOutput(await runSafeWorktreeGitAsync(dir, args, gitOptions));
}

const ref = (branch: string) => `refs/heads/${branch}`;

function validateBranchPath(dir: string, branch: string): void {
  let parent = join(dir, ".git", "refs");
  for (const component of ["heads", ...branch.split("/").slice(0, -1)]) {
    parent = join(parent, component);
    const info = lstatSync(parent, { throwIfNoEntry: false });
    if (info && !info.isDirectory()) throw new Error("代码仓的分支目录不可用");
  }
  const path = join(dir, ".git", ref(branch));
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (info && !info.isFile()) throw new Error("代码仓的分支引用不可用");
}

export async function planRegistrationTransfer(
  sourceRoot: string, source: IssueSessionState, fixBranch: string,
): Promise<RegistrationTransfer> {
  const baseline = source.baseline!;
  const checkouts: RegistrationTransfer["checkouts"] = [];
  for (const { dir } of issueRepoWorkspaces(source, sourceRoot)) {
    if (!existsSync(dir)) continue;
    const name = basename(dir);
    if (!directory(dir) || !directory(join(dir, ".git"))) {
      throw new IssueControlError(`登记的代码仓「${name}」检出不完整，请重新选择登记或清空选择`);
    }
    if (await gitAsync(dir, ["symbolic-ref", "HEAD"]) !== ref(baseline)) {
      throw new IssueControlError(`登记的代码仓「${name}」没有检出基线分支「${baseline}」`);
    }
    await gitAsync(dir, ["check-ref-format", ref(fixBranch)]);
    validateBranchPath(dir, fixBranch);
    if (await gitAsync(dir, ["for-each-ref", "--format=%(refname)", ref(fixBranch)])) {
      throw new IssueControlError(`修复分支「${fixBranch}」已存在，请稍后重试`);
    }
    checkouts.push({ name, head: await gitAsync(dir, ["rev-parse", "--verify", "HEAD"]) });
  }
  if (!checkouts.length) throw new IssueControlError("登记的代码检出已不可用，请重新选择登记或清空选择");
  return { sourceId: source.id, baseline, fixBranch, checkouts };
}

/** 两个分支指向同一提交，只切换 HEAD；现有索引及未提交的材料原样保留。 */
function switchBranch(dir: string, branch: string): void {
  const head = join(dir, ".git", "HEAD");
  if (existsSync(head + ".lock")) throw new Error("代码检出正在切换分支，请稍后重试");
  const temporary = `${head}.mfc-${randomUUID()}`;
  try {
    durableWriteFileSync(temporary, `ref: ${ref(branch)}\n`);
    renameSync(temporary, head);
  } finally {
    rmSync(temporary, { force: true });
    rmSync(temporary + ".tmp", { force: true });
  }
}

export async function moveRegistrationWorkspace(
  sourceRoot: string, targetRoot: string, transfer: RegistrationTransfer,
): Promise<void> {
  for (const { name, head } of transfer.checkouts) {
    const dir = join(sourceRoot, "repo", name);
    await gitAsync(dir, ["update-ref", ref(transfer.fixBranch), head, ""]);
    switchBranch(dir, transfer.fixBranch);
  }
  renameSync(join(sourceRoot, "repo"), join(targetRoot, "repo"));
}

/** 没有 DTS 会话状态时，登记仍拥有现场。重复恢复允许分支已撤回或仓已移回。 */
export function rollBackRegistrationWorkspace(
  sourceRoot: string, targetRoot: string, transfer: RegistrationTransfer,
): void {
  const from = join(sourceRoot, "repo");
  const to = join(targetRoot, "repo");
  if (directory(to)) {
    if (existsSync(from)) throw new Error("登记和 DTS 均存在代码检出，无法恢复归属");
    renameSync(to, from);
  }
  for (const { name, head } of transfer.checkouts) {
    const dir = join(from, name);
    validateBranchPath(dir, transfer.fixBranch);
    const current = git(dir, ["symbolic-ref", "HEAD"]);
    if (current === ref(transfer.fixBranch)) switchBranch(dir, transfer.baseline);
    else if (current !== ref(transfer.baseline)) throw new Error("登记的代码分支已变化，无法恢复");
    if (git(dir, ["for-each-ref", "--format=%(refname)", ref(transfer.fixBranch)])) {
      git(dir, ["update-ref", "-d", ref(transfer.fixBranch), head]);
    }
  }
}

export async function copyRegistrationAnalysis(sourceRoot: string, targetRoot: string): Promise<void> {
  const reviewRoot = join(sourceRoot, "reviews");
  const snapshots = directory(reviewRoot) ? readdirSync(reviewRoot)
    .filter(name => /^issue-analysis@.*\.md$/.test(name))
    .map(name => join("reviews", name)) : [];
  const entries = [ANALYSIS_DOC_NAME, ...snapshots, "attachments", "issue-images",
    "ticket-images", ...ISSUE_LOG_DIRECTORIES, "pipeline", "feedback"];
  for (const path of entries) {
    const from = join(sourceRoot, path);
    if (!file(from) && !directory(from)) continue;
    const to = join(targetRoot, path);
    if (path.startsWith("reviews/")) await mkdir(join(targetRoot, "reviews"), { recursive: true });
    await cp(from, to, {
      recursive: true, force: false, preserveTimestamps: true,
      filter: item => basename(item) !== ".git" && (file(item) || directory(item)),
    });
  }
}
