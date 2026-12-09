import { REPAIR_CROSS_REPO_SEARCH } from "./repairCrossRepoSearch.ts";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { materializeHostSkills, validateHostSkillSnapshotPackage } from "./hostSkillRuntime.ts";
import { runSafeWorktreeGitAsync } from "./safeGit.ts";
import { withCodecheckProgress, type CodecheckScanActivity } from "./codecheckProgress.ts";
import { excludeCodecheckArtifacts, restoreCodecheckIgnore, snapshotCodecheckIgnore } from "./codecheckArtifacts.ts";
import { codecheckToolchainStats, prepareCodecheckToolchain, seedCodecheckToolchain,
  type CodecheckToolchainPreparation } from "./codecheckToolchain.ts";

export const CODECHECK_SKILL = "codecheck-prepush";
export interface CodecheckRequest {
  repo: string;
  base: string;
  head: string;
  skillPath: string;
  prompt: string;
  onScan?: CodecheckScanActivity;
}
export type CodecheckRunner = (request: CodecheckRequest) => Promise<string>;
export interface CodecheckResult {
  base: string;
  head: string;
  summary: string;
  reused?: boolean;
}
interface CompletedCheck extends CodecheckResult {
  tree: string;
  skill: string;
}
interface Options {
  repo: string;
  workspace: string;
  recordRoot: string;
  sourceRoot?: string;
  moduleDataDir?: string;
  context?: Parameters<typeof materializeHostSkills>[0]["context"];
  scope?: "task" | "issue";
  base?: string;
  target?: string;
  ticket?: string;
  commitConvention?: string;
  run: CodecheckRunner;
  onProgress?: (text: string, recordEvent: boolean) => void;
  log?: (message: string) => void;
}
const active = new Map<string, Promise<CodecheckResult>>();
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
function save(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(value));
  renameSync(`${file}.tmp`, file);
}
function read<T>(file: string): T | undefined {
  try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return undefined; }
}
async function git(repo: string, args: string[]): Promise<string> {
  const result = await runSafeWorktreeGitAsync(repo, args, { timeoutMs: 30_000 });
  if (result.status !== 0) throw new Error(`CodeCheck 范围读取失败：${result.stderr.trim().slice(0, 240)}`);
  return result.stdout.trim();
}
function recordDir(root: string, repo: string): string { return join(root, hash(repo).slice(0, 20)); }

/** 克隆完成、业务修改前调用。旧仓不能用当前 HEAD 冒充起点。 */
export async function rememberCodecheckBase(root: string, repo: string): Promise<void> {
  const file = join(recordDir(root, repo), "base.json");
  if (!existsSync(file)) save(file, { base: await git(repo, ["rev-parse", "HEAD"]) });
}

/** 显式调用上传技能，保存完成结果供推送重试复用；不推进任务阶段。 */
export function runCodecheckPrepush(options: Options): Promise<CodecheckResult> {
  const key = `${options.recordRoot}\0${options.repo}`;
  const existing = active.get(key);
  if (existing) return existing;
  const work = runOnce(options).finally(() => { if (active.get(key) === work) active.delete(key); });
  active.set(key, work);
  return work;
}
async function targetMergeBase(repo: string, head: string, target: string, branch: string): Promise<string | undefined> {
  await git(repo, ["check-ref-format", `refs/heads/${target}`]);
  const refs = [`refs/remotes/origin/${target}`];
  if (target !== branch) refs.push(`refs/heads/${target}`);
  for (const ref of refs) {
    const lookup = await runSafeWorktreeGitAsync(repo, ["show-ref", "--verify", "--quiet", ref], { timeoutMs: 30_000 });
    if (lookup.status === 1) continue;
    if (lookup.status !== 0) throw new Error(`CodeCheck 无法读取目标分支 ${ref}`);
    const result = await runSafeWorktreeGitAsync(repo, ["merge-base", "--all", head, ref], { timeoutMs: 30_000 });
    if (result.status === 1) return undefined;
    if (result.status !== 0) throw new Error(`CodeCheck 无法读取目标分支提交历史：${result.stderr.trim().slice(0, 240)}`);
    const bases = result.stdout.trim().split(/\s+/);
    return bases.length === 1 ? bases[0] : undefined;
  }
  return undefined;
}

async function isAncestor(repo: string, base: string, head: string): Promise<boolean> {
  const result = await runSafeWorktreeGitAsync(repo, ["merge-base", "--is-ancestor", base, head], { timeoutMs: 30_000 });
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  const detail = (result.stderr || result.error?.message || "Git 命令未完成").trim().slice(0, 240);
  throw new Error(`CodeCheck 无法读取提交历史：${detail}；请检查本地 Git 对象库`);
}

async function runOnce(options: Options): Promise<CodecheckResult> {
  const { repo } = options;
  excludeCodecheckArtifacts(repo);
  const head = await git(repo, ["rev-parse", "HEAD"]);
  const root = recordDir(options.recordRoot, repo);
  const baselineFile = join(root, "base.json");
  const recorded = read<{ base: string }>(baselineFile)?.base ?? options.base;
  const skillSet = materializeHostSkills({ sourceRoot: options.sourceRoot,
    workspaceRoot: options.workspace, snapshotRoot: join(repo, ".codecheckcli", "skills"),
    moduleDataDir: options.moduleDataDir, context: options.context, knowledgeScope: options.scope });
  const skillPath = skillSet.paths[skillSet.names.indexOf(CODECHECK_SKILL)];
  const branch = await git(repo, ["branch", "--show-current"]);
  let common: string | undefined;
  if (options.target && (skillPath || !recorded)) {
    try { common = await targetMergeBase(repo, head, options.target, branch); }
    catch (error) { if (skillPath) throw error; }
  }
  if (!skillPath) return { base: recorded ?? common ?? "", head, summary: "CodeCheck 未执行：当前任务没有可用的已发布 codecheck-prepush Skill。" };
  const original = recorded || common;
  if (!original || !/^[0-9a-f]{40,64}$/i.test(original)) throw new Error("CodeCheck 无法确定修改前基点，未拿当前 HEAD 代替");
  if (!await isAncestor(repo, original, head)) throw new Error("CodeCheck 原基点不在当前提交历史中，需核对范围");
  // 目标分支合进任务后，从双方共有的提交比较，仍覆盖合并前的任务代码及冲突处理。
  const base = common && common !== original && await isAncestor(repo, original, common) ? common : original;
  const source = base !== original ? `已合入目标分支 ${options.target}，由开工基点 ${original} 更新`
    : recorded ? "任务已记录的基点" : `从目标分支 ${options.target} 的共同祖先恢复`;
  save(baselineFile, { base: original, scanBase: base, source });
  const tree = await git(repo, ["rev-parse", "HEAD^{tree}"]);
  const skill = validateHostSkillSnapshotPackage({ sourceRoot: dirname(skillPath),
    sourceFile: skillPath, packageRoot: dirname(skillPath) }).package_digest;
  const file = join(root, "result.json");
  const previous = read<CompletedCheck>(file);
  if (previous?.base === base && previous.tree === tree && previous.skill === skill) {
    return { base, head, summary: previous.summary, reused: true };
  }
  const body = readFileSync(skillPath, "utf8");
  const prompt = [
    "执行本次推送前的 codecheck-prepush Skill，完成后返回检查结论。",
    `代码仓：${repo}\n首轮扫描基点：${base}（${source}）\n进入检查时 HEAD：${head}\nSkill 文件：${skillPath}`,
    `当前分支：${branch}${options.ticket ? `\n单号：${options.ticket}` : ""}`,
    ...(options.commitConvention ? [`当前任务提交规范：${options.commitConvention}`] : []),
    "下面是本次已装载的 Skill 正文，附件路径相对该文件目录解析：", body,
    `宿主已按本次目标分支核对范围，以下范围约定也适用于旧版 Skill。首轮在仓库根目录执行：\ncodecheck increcheck --range ${base},${head} --mode json`,
    '每轮保存有效结果和该轮实际扫描的完整提交号。提交普通修复后，设置 last_checked_head 为上一轮成功扫描的完整提交号，执行：\ncodecheck increcheck --range "${last_checked_head},$(git rev-parse HEAD)" --mode json',
    "合并各轮结果：保留仍未解决的告警及未改文件的结论。结果失效、历史改写、合并新上游、规则或跨文件依赖变化使增量不足时，从首轮基点重新覆盖受影响范围。检查失败或结果过期时不得推进上次成功扫描的位置。",
    REPAIR_CROSS_REPO_SEARCH,
    "使用已发布包的实际 CLI 路径和环境，本地提交沿用仓库规范。",
    "保留业务仓 .gitignore 原有内容及暂存状态；CLI 自行追加的 .codecheckcli 忽略行交给宿主处理，不随修复提交。",
    ".codecheckcli 仅存本地检查产物，绝不暂存或提交。禁止 push、创建 MR、修改任务阶段或启动另一套流程，后续推送由宿主负责。",
    "完成后返回实际检查到的最终提交、检查结果、修复内容和验证结果，宿主继续当前交付流程。",
  ].join("\n\n");
  return withCodecheckProgress(options.onProgress, async onScan => {
    const summary = await executeCodecheck(options, { repo, base, head, skillPath, prompt, onScan });
    // 使用修复后的树，不能因本轮 B → C 的提交变化再检查一次。
    const result: CompletedCheck = { base, skill, summary,
      head: await git(repo, ["rev-parse", "HEAD"]), tree: await git(repo, ["rev-parse", "HEAD^{tree}"]) };
    save(file, result);
    options.log?.(summary);
    return { base, head: result.head, summary };
  });
}

async function executeCodecheck(options: Options, request: CodecheckRequest): Promise<string> {
  const { repo } = request;
  let prepared: CodecheckToolchainPreparation | undefined;
  try { prepared = await prepareCodecheckToolchain(options.moduleDataDir, repo); }
  catch (error) { options.log?.(`CodeCheck 工具链准备失败，继续原检查：${String(error)}`); }
  let summary: string;
  let ignore: ReturnType<typeof snapshotCodecheckIgnore>;
  try {
    try { ignore = snapshotCodecheckIgnore(repo); }
    catch (error) { options.log?.(`无法核对扫描前的 .gitignore，保留该文件：${String(error)}`); }
    summary = (await options.run(request)).trim();
    if (!summary) throw new Error("CodeCheck 执行会话没有返回检查结果");
    try {
      await seedCodecheckToolchain(options.moduleDataDir, repo);
      if (options.moduleDataDir) {
        const stats = codecheckToolchainStats(options.moduleDataDir, repo);
        options.log?.(`CodeCheck 工具链占用：母本 ${stats.masters} 份 / ${stats.bytes} 字节；`
          + `当前任务 ${stats.taskBytes} 字节，增量 ${stats.taskIncrementalBytes} 字节`);
      }
    } catch (error) { options.log?.(`CodeCheck 工具链保存或统计失败，保留检查结果：${String(error)}`); }
  } finally {
    try { prepared?.release?.(); }
    catch (error) { options.log?.(`CodeCheck 工具链锁释放失败：${String(error)}`); }
    try {
      if (ignore && restoreCodecheckIgnore(repo, ignore)) options.log?.("已移除 CodeCheck 追加到 .gitignore 的本地规则");
    } catch (error) { options.log?.(`无法清理 CodeCheck 的 .gitignore 修改：${String(error)}`); }
  }
  return summary;
}
