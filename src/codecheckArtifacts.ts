import { appendFileSync, closeSync, constants, existsSync, fstatSync, ftruncateSync, openSync, unlinkSync, lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { createSafeGitView, runSafeWorktreeGit, runSafeWorktreeGitAsync } from "./safeGit.ts";
import { writeDeliveryDocument } from "./deliveryUnitDocuments.ts";

export const CODECHECK_PATHSPECS = [":(exclude).codecheckcli", ":(exclude).codecheckcli/**", ":(exclude,glob)**/.codecheckcli/**"];
export function isCodecheckPath(path: string): boolean {
  return path.replace(/\\/g, "/").replace(/^"|"$/g, "").split("/").includes(".codecheckcli");
}

/** 只修改本地 ignore，工具结果留在原地；不污染业务仓 .gitignore。 */
export function excludeCodecheckArtifacts(repo: string): void {
  excludeLocalRules(repo, [".codecheckcli/"]);
}

function excludeLocalRules(repo: string, rules: string[]): void {
  const view = createSafeGitView(repo);
  const gitDir = view.repositoryGitDir;
  view.cleanup();
  const info = join(gitDir, "info");
  mkdirSync(info, { recursive: true });
  if (lstatSync(info).isSymbolicLink() || realpathSync(info) !== info) throw new Error("Git info 目录无效");
  const file = join(info, "exclude");
  let original = "";
  if (existsSync(file)) {
    const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!fstatSync(fd).isFile()) throw new Error("Git exclude 文件无效");
      original = readFileSync(fd, "utf8");
    } finally { closeSync(fd); }
  }
  const present = new Set(original.split(/\r?\n/));
  const missing = [...new Set(rules)].filter(rule => !present.has(rule));
  if (!missing.length) return;
  const fd = openSync(file, constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error("Git exclude 文件无效");
    appendFileSync(fd, `${original && !original.endsWith("\n") ? "\n" : ""}${missing.join("\n")}\n`);
  } finally { closeSync(fd); }
}

const ignoreLimit = 1024 * 1024;
interface IgnoreSnapshot { content: Buffer | null; index: string }

function ignoreIndex(repo: string): string | undefined {
  const entry = runSafeWorktreeGit(repo, ["ls-files", "--stage", "--", ".gitignore"]);
  if (entry.status !== 0) return undefined;
  return entry.stdout === "" || /^100(?:644|755) [0-9a-f]+ 0\t\.gitignore\n$/.test(entry.stdout)
    ? entry.stdout : undefined;
}

/** 单独打开普通文件；所有读写走同一描述符，保留原权限和属主。 */
function openIgnore(file: string, write: boolean): number | undefined {
  const pathStat = lstatSync(file, { throwIfNoEntry: false });
  if (!pathStat?.isFile() || pathStat.nlink !== 1 || pathStat.size > ignoreLimit) return undefined;
  const fd = openSync(file, (write ? constants.O_RDWR : constants.O_RDONLY) | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  const stat = fstatSync(fd);
  if (stat.dev === pathStat.dev && stat.ino === pathStat.ino && stat.nlink === 1 && stat.size <= ignoreLimit) return fd;
  closeSync(fd);
  return undefined;
}

export function snapshotCodecheckIgnore(repo: string): IgnoreSnapshot | undefined {
  const index = ignoreIndex(repo);
  if (index === undefined) return undefined;
  const file = join(repo, ".gitignore");
  if (!lstatSync(file, { throwIfNoEntry: false })) return { content: null, index };
  const fd = openIgnore(file, false);
  if (fd === undefined) return undefined;
  try { return { content: readFileSync(fd), index }; }
  finally { closeSync(fd); }
}

/** 仅撤销在原有字节之后新增的独立工具规则。其他工作区或暂存修改一律保留。 */
export function restoreCodecheckIgnore(repo: string, before: IgnoreSnapshot): boolean {
  return restoreToolIgnore(repo, before, /^\/?\.codecheckcli\/?$/);
}

function restoreToolIgnore(repo: string, before: IgnoreSnapshot, allowed: RegExp, migrate = false): boolean {
  const file = join(repo, ".gitignore");
  const fd = openIgnore(file, false);
  if (fd === undefined) return false;
  let current: Buffer;
  try { current = readFileSync(fd); } finally { closeSync(fd); }
  const length = before.content?.length ?? 0;
  const appended = !before.content || current.subarray(0, length).equals(before.content);
  const suffix = current.subarray(length).toString("latin1");
  const separateLine = length === 0 || current[length - 1] === 10 || /^\r?\n/.test(suffix);
  const rules = appended && separateLine
    ? suffix.replace(/^\r?\n|\r?\n$/g, "").split(/\r?\n/)
    : migrate && before.content ? insertedIgnoreRules(before.content, current, allowed) : [];
  if (!rules.length || !rules.every(rule => allowed.test(rule)) || ignoreIndex(repo) !== before.index) return false;
  const writable = openIgnore(file, true);
  if (writable === undefined) return false;
  try {
    if (!readFileSync(writable).equals(current)) return false;
    const stat = fstatSync(writable);
    const path = lstatSync(file, { throwIfNoEntry: false });
    if (!path || path.ino !== stat.ino || path.dev !== stat.dev || stat.nlink !== 1 || stat.size !== current.length) return false;
    if (migrate) excludeLocalRules(repo, rules);
    const latest = lstatSync(file, { throwIfNoEntry: false });
    if (ignoreIndex(repo) !== before.index || !latest || latest.ino !== stat.ino
        || latest.dev !== stat.dev || latest.ctimeMs !== stat.ctimeMs || latest.size !== stat.size) return false;
    if (before.content === null) unlinkSync(file);
    else if (appended) ftruncateSync(writable, length);
    else writeDeliveryDocument(file, current.toString("utf8"), before.content.toString("utf8"));
    return true;
  } finally { closeSync(writable); }
}

function insertedIgnoreRules(before: Buffer, current: Buffer, allowed: RegExp): string[] {
  const lines = (value: Buffer) => value.toString("utf8").match(/[^\n]*\n|[^\n]+$/g) ?? [];
  // If decoding would change original bytes, only the truncation path is safe.
  if (![before, current].every(value => Buffer.from(value.toString("utf8")).equals(value))) return [];
  const original = lines(before);
  let offset = 0;
  const added: string[] = [];
  for (const line of lines(current)) {
    if (line === original[offset]) { offset++; continue; }
    const rule = line.replace(/\r?\n$/, "");
    if (!allowed.test(rule)) return [];
    added.push(rule);
  }
  return offset === original.length ? added : [];
}

/** 只迁移相对 HEAD 新增的已知平台规则，保留业务修改和暂存区。 */
export function healPlatformToolGitignoreDirt(repo: string): boolean {
  const index = ignoreIndex(repo);
  if (!index) return false;
  const staged = runSafeWorktreeGit(repo, ["diff", "--cached", "--quiet", "HEAD", "--", ".gitignore"]);
  if (staged.status !== 0) return false;
  const content = runSafeWorktreeGit(repo, ["cat-file", "--filters", "--path=.gitignore", "HEAD:.gitignore"], { maxBuffer: ignoreLimit });
  if (content.status !== 0) return false;
  const platformRules = /^\/?(?:\.codecheckcli|\.mae-flow(?:\*|-work|-need-reload|-history\.jsonl|-order\.json|-unit\.md|-chain\.md|-dependencies\.md|-requirement\.md|-defaults\.json|\.json(?:\.\*)?)?)\/?$/;
  return restoreToolIgnore(repo, { content: Buffer.from(content.stdout), index }, platformRules, true);
}

export class CodecheckArtifactCommitError extends Error {}

/** 最终树删掉了也不够：中间提交仍会随 push 发布。这里只检查新增历史。 */
export async function assertNoCodecheckCommits(repo: string, base?: string): Promise<void> {
  const result = await runSafeWorktreeGitAsync(repo, ["log", "--format=", "--name-only", "-z",
    ...(base ? [`${base}..HEAD`] : ["HEAD", "--not", "--remotes"]),
    "--", ".codecheckcli", ":(glob)**/.codecheckcli/**"], { timeoutMs: 30_000 });
  if (result.status !== 0) throw new Error("无法核对 CodeCheck 本地文件是否进入提交历史");
  if (result.stdout.split("\0").some(path => isCodecheckPath(path.trim()))) {
    throw new CodecheckArtifactCommitError(".codecheckcli 是本地检查产物，已进入待推送提交历史。请移除该目录的提交记录后继续；仅在后续提交删除文件不能避免发布。");
  }
}
