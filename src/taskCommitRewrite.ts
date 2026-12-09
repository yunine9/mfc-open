import { CommitMessagePolicyError, repairedPlatformCommitSubject, type CommitSubjectRecord } from "./commitPolicy.ts";
import { preserveGitAiNotes } from "./gitAiNotes.ts";
import { runSafeWorktreeGitAsync, type SafeGitCommitIdentity } from "./safeGit.ts";
import type { PrePushRevision } from "./prePushVerification.ts";

/** 机械改写未推送的提交说明，保留作者、提交图和最终文件内容。 */
export async function rewriteTaskCommitGraph(input: {
  cwd: string;
  before: string;
  invalid: CommitSubjectRecord[];
  ticket: string;
  revisionArgs(head: string): Promise<string[]>;
  invalidSubjects(head: string): Promise<CommitSubjectRecord[]>;
  readRevision(): Promise<PrePushRevision>;
  log?: (message: string) => void;
}): Promise<{ after: PrePushRevision; repaired: string[]; tree: string }> {
  const { cwd, before, invalid } = input;
  const git = (
    args: string[],
    commitIdentity?: SafeGitCommitIdentity,
  ) => runSafeWorktreeGitAsync(cwd, args, {
    timeoutMs: 60_000,
    ...(commitIdentity ? { commitIdentity } : {}),
  });
  const branch = await git(["symbolic-ref", "-q", "HEAD"]);
  const branchRef = String(branch.stdout ?? "").trim();
  if (branch.status !== 0 || !branchRef.startsWith("refs/heads/")) {
    throw new CommitMessagePolicyError(
      "当前代码现场不在任务分支上，系统不会自动改写 detached HEAD");
  }
  const range = await input.revisionArgs(before);
  const revisions = await git(["rev-list", "--reverse", "--topo-order", ...range]);
  const commits = String(revisions.stdout ?? "").trim().split(/\s+/).filter(Boolean);
  if (revisions.status !== 0 || !commits.length) {
    throw new CommitMessagePolicyError(
      `读取待修正提交历史失败：${String(
        revisions.stderr || revisions.error || "没有找到未推送提交").trim().slice(0, 240)}`);
  }
  const pending = new Set(commits);
  if (invalid.some((item) => !pending.has(item.sha))) {
    throw new CommitMessagePolicyError(
      "待修正提交已不属于当前未推送历史，现场可能刚发生变化，请重新尝试");
  }
  const oldTreeResult = await git(["rev-parse", `${before}^{tree}`]);
  const oldTree = String(oldTreeResult.stdout ?? "").trim();
  if (oldTreeResult.status !== 0 || !oldTree) {
    throw new CommitMessagePolicyError("读取提交内容指纹失败，未自动修正提交说明");
  }

  const invalidBySha = new Map(invalid.map((item) => [item.sha, item]));
  const rewritten = new Map<string, string>();
  const repaired: string[] = [];
  for (const sha of commits) {
    const metadata = await git(["show", "-s",
      "--format=%T%x00%P%x00%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI%x00%B",
      sha]);
    if (metadata.status !== 0) {
      throw new CommitMessagePolicyError(
        `读取提交 ${sha.slice(0, 12)} 元数据失败：${String(
          metadata.stderr || metadata.error || "未知 Git 错误").trim().slice(0, 200)}`);
    }
    const fields = String(metadata.stdout ?? "").split("\0");
    if (fields.length < 9) {
      throw new CommitMessagePolicyError(
        `提交 ${sha.slice(0, 12)} 的元数据不完整，未改写历史`);
    }
    const [tree, parentsText, authorName, authorEmail, authorDate,
      committerName, committerEmail, committerDate] = fields;
    const parents = parentsText.trim().split(/\s+/).filter(Boolean);
    const mappedParents = parents.map((parent) => rewritten.get(parent) ?? parent);
    const bad = invalidBySha.get(sha);
    const parentChanged = mappedParents.some((parent, index) => parent !== parents[index]);
    if (!bad && !parentChanged) {
      rewritten.set(sha, sha);
      continue;
    }
    const originalMessage = fields.slice(8).join("\0").replace(/\n+$/, "");
    let message = originalMessage;
    if (bad) {
      const subject = repairedPlatformCommitSubject(input.ticket, bad.subject);
      const lineBreak = originalMessage.indexOf("\n");
      const body = lineBreak >= 0 ? originalMessage.slice(lineBreak + 1) : "";
      message = `${subject}${body ? `\n${body}` : ""}`;
      repaired.push(`${sha.slice(0, 12)}「${bad.subject}」→「${subject}」`);
    }
    const created = await git([
      "commit-tree", tree,
      ...mappedParents.flatMap((parent) => ["-p", parent]),
      "-m", message,
    ], {
      authorName,
      authorEmail,
      authorDate,
      committerName,
      committerEmail,
      committerDate,
    });
    const nextSha = String(created.stdout ?? "").trim();
    if (created.status !== 0 || !/^[0-9a-f]{40,64}$/i.test(nextSha)) {
      throw new CommitMessagePolicyError(
        `重建提交 ${sha.slice(0, 12)} 失败：${String(
          created.stderr || created.error || "Git 未返回新提交").trim().slice(0, 200)}`);
    }
    rewritten.set(sha, nextSha);
  }

  const nextHead = rewritten.get(before);
  if (!nextHead || nextHead === before || repaired.length !== invalid.length) {
    throw new CommitMessagePolicyError("提交说明修正结果不完整，原分支未发生变化");
  }
  const nextTreeResult = await git(["rev-parse", `${nextHead}^{tree}`]);
  const nextTree = String(nextTreeResult.stdout ?? "").trim();
  if (nextTreeResult.status !== 0 || nextTree !== oldTree) {
    throw new CommitMessagePolicyError(
      "修正提交说明后的代码内容指纹发生变化，原分支未发生变化");
  }
  const invalidAfter = await input.invalidSubjects(nextHead);
  if (invalidAfter.length) {
    throw new CommitMessagePolicyError(
      `修正后仍有 ${invalidAfter.length} 条提交说明不合规，原分支未发生变化`,
      invalidAfter);
  }
  const updated = await git(["update-ref", branchRef, nextHead, before]);
  if (updated.status !== 0) {
    throw new CommitMessagePolicyError(
      `任务分支在修正期间发生变化，未覆盖新现场：${String(
        updated.stderr || updated.error || "Git 拒绝原子更新").trim().slice(0, 200)}`);
  }
  const after = await input.readRevision();
  if (after.sha !== nextHead) {
    throw new CommitMessagePolicyError("提交说明已重建但任务分支未指向新提交，请人工检查现场");
  }
  await preserveGitAiNotes(cwd, rewritten, input.log);
  return { after, repaired, tree: oldTree };
}
