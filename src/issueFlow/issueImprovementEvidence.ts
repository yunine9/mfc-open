import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Type } from "typebox";
import {
  redactAnalysisText,
  restrictedAnalysisPathSegment as blocked,
  serializeAnalysisValue,
} from "../analysisText.ts";
import { readBusinessModule } from "../businessModuleLibrary.ts";
import { listGitKnowledgeDocumentManifest } from "../knowledgeRepositorySnapshots.ts";
import { runSafeWorktreeGitAsync } from "../safeGit.ts";
import { listAnalysisVersions } from "./analysisVersions.ts";
import {
  readCodeOriginSnapshot,
  type IssueCodeOriginRepoOk,
  type IssueCodeOriginSnapshot,
} from "./codeOrigin.ts";
import type { IssueImprovementScenario } from "./issueImprovementTypes.ts";
import { ISSUE_METRICS_FILE, type IssueMetricsSnapshot } from "./metricsSnapshot.ts";
import { issueOnceOutcome, type IssueOnceRateFacts } from "./onceRates.ts";
import { reviewStore } from "./reviews.ts";
import {
  isIssueDeliveryCompleted,
  isNegativeIssueCancellation,
  issueRepoWorkspaces,
  repoNameOf,
  type IssueCancelReason,
  type IssueSessionState,
} from "./state.ts";

export const ISSUE_IMPROVEMENT_DIR = "issue-improvement";
export const ISSUE_CODE_ARCHIVE_DIR = "code-archive";
const MAX_CODE_ARCHIVE_BYTES = 32 * 1024 * 1024;
const MAX_COMMITS_PER_REPO = 60;
const MAX_FILES_PER_REPO = 80;

const CANCEL_REASON_LABELS: Record<IssueCancelReason, string> = {
  resolved: "问题已处理",
  accidental: "无需处理",
  wrong_module: "业务模块绑错",
  inaccurate: "定位不准确",
  slow: "耗时太长",
  disobedient: "不按要求做",
  unclear_plan: "方案不清晰",
  other: "其他原因",
};

export type IssueUnsolvedClassification =
  | { eligible: false; reason: string }
  | {
      eligible: true;
      scenario: IssueImprovementScenario;
      reasons: string[];
      concluded_at: string;
      localization_pass?: boolean;
      repair_pass?: boolean;
    };

/** 与 DTS 一次解决率同源的未一次解决判定：已交付但未双一次，或负面原因主动终止。 */
export function classifyUnsolvedIssue(
  state: Pick<IssueSessionState, "ticket" | "status" | "conclusion" | "cancel_reason" | "cancel_reason_text" | "updated_at">,
  facts: Pick<IssueOnceRateFacts, "report_version_count" | "verify_fail_count">,
): IssueUnsolvedClassification {
  if (!state.ticket?.trim()) {
    return { eligible: false, reason: "仅分析关联 DTS 单号的问题单会话" };
  }
  if (state.status === "canceled") {
    if (!isNegativeIssueCancellation(state.cancel_reason)) {
      return { eligible: false, reason: "该问题单为中性原因取消，不计入未一次解决范围" };
    }
    const label = state.cancel_reason ? CANCEL_REASON_LABELS[state.cancel_reason] ?? state.cancel_reason : "负面终止";
    return {
      eligible: true,
      scenario: "abandoned",
      reasons: [`负面原因终止（${label}）`],
      concluded_at: state.updated_at,
    };
  }
  if (!isIssueDeliveryCompleted(state.status, state.conclusion?.kind)) {
    return { eligible: false, reason: "仅分析已交付但未一次解决或负面原因终止的问题单" };
  }
  const { localization_pass, repair_pass } = issueOnceOutcome(facts);
  if (localization_pass && repair_pass) {
    return { eligible: false, reason: "该问题单已一次解决，无需未一次解决初步分析" };
  }
  const reasons: string[] = [];
  if (!localization_pass) reasons.push(`定位多版（分析报告 ${facts.report_version_count} 版）`);
  if (!repair_pass) reasons.push(`验证打回（${facts.verify_fail_count} 次）`);
  return {
    eligible: true,
    scenario: "human_guided",
    reasons,
    concluded_at: state.conclusion?.at ?? state.updated_at,
    localization_pass,
    repair_pass,
  };
}

export interface FrozenRepoIndex {
  name: string;
  repo: string;
  branch?: string;
  base?: string;
  head?: string;
  commits: Array<{ sha: string; subject: string; at: string; origin?: string; adds?: number; dels?: number; overwritten?: boolean }>;
}

export interface FrozenCodeIndex {
  captured_at: string;
  repos: FrozenRepoIndex[];
  limitations: string[];
}

function readJson<T>(path: string): T | undefined {
  try { return JSON.parse(readFileSync(path, "utf8")) as T; }
  catch { return undefined; }
}

function readJsonl<T>(path: string, maxLines = 2000): T[] {
  try {
    const raw = readFileSync(path, "utf8");
    const rows: T[] = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try { rows.push(JSON.parse(line) as T); } catch { /* 跳过半写行 */ }
      if (rows.length >= maxLines) break;
    }
    return rows;
  } catch {
    return [];
  }
}

async function safeGit(cwd: string, args: string[]): Promise<string> {
  const result = await runSafeWorktreeGitAsync(cwd, args, { timeoutMs: 60_000, maxBuffer: 16 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `git 退出码 ${String(result.status)}`);
  return result.stdout;
}

function cacheFilename(repoName: string, action: string, sha: string | undefined, path: string): string {
  return `${createHash("sha256").update(JSON.stringify([repoName, action, sha ?? "overall", path])).digest("hex")}.json`;
}

function safeRelPath(path: string): boolean {
  if (!path) return true;
  if (path.startsWith("/") || path.includes("\0")) return false;
  return !path.split(/[\\/]/).some(part => part === ".." || blocked.test(part));
}

/** 终态删除 repo/ 前冻结变更提交 diff、基线/最终版源码和业务知识索引，控制体积上限且不抛错阻塞回收。 */
export async function freezeIssueImprovementCode(
  issueRoot: string,
  state: IssueSessionState,
  archiveRoot: string,
  signal?: AbortSignal,
): Promise<{ repos_frozen: number; bytes: number; limitations: string[] }> {
  const limitations: string[] = [];
  let bytes = 0;
  mkdirSync(archiveRoot, { recursive: true });

  // 顺手保存当时的业务知识目录索引（.mae-flow-work/ 不在终态保留名单内，回收前留一份）。
  const bkIndex = join(issueRoot, ".mae-flow-work", "business-modules", "INDEX.md");
  if (existsSync(bkIndex)) {
    try {
      const content = redactAnalysisText(readFileSync(bkIndex, "utf8").slice(0, 256 * 1024));
      writeFileSync(join(archiveRoot, "business-knowledge-index.md"), content, { mode: 0o600 });
    } catch {
      limitations.push("未能冻结当时的业务知识目录索引。");
    }
  }

  const codeOrigin = readCodeOriginSnapshot(issueRoot, state.id);
  const workspaces = issueRepoWorkspaces(state, issueRoot);
  const repos: FrozenRepoIndex[] = [];

  const originByRepo = new Map<string, IssueCodeOriginRepoOk>();
  for (const entry of codeOrigin?.by_repo ?? []) {
    if (!("unavailable" in entry)) originByRepo.set(entry.repo, entry);
  }

  const writeCache = (repoName: string, action: string, sha: string | undefined, path: string, text: string): boolean => {
    if (text.includes("\0")) return false;
    const redacted = redactAnalysisText(text);
    const size = Buffer.byteLength(redacted);
    if (bytes + size > MAX_CODE_ARCHIVE_BYTES) {
      limitations.push("冻结代码体积达到 32MiB 上限，其余文件仅在代码目录未回收时可读。");
      return false;
    }
    bytes += size;
    writeFileSync(
      join(archiveRoot, cacheFilename(repoName, action, sha, path)),
      JSON.stringify({ repo: repoName, action, sha, path, text: redacted }),
      { mode: 0o600 },
    );
    return true;
  };

  for (const ws of workspaces) {
    signal?.throwIfAborted();
    const name = repoNameOf(ws.url);
    const origin = originByRepo.get(ws.url);
    const push = state.pushes?.find(item => item.repo === ws.url);
    const base = origin?.base;
    const head = origin?.head ?? push?.sha;
    const commits: FrozenRepoIndex["commits"] = (origin?.commits ?? []).slice(0, MAX_COMMITS_PER_REPO).map(c => ({
      sha: c.sha, subject: c.subject, at: c.at, origin: c.origin,
      adds: c.adds, dels: c.dels, ...(c.overwritten ? { overwritten: true } : {}),
    }));
    const entry: FrozenRepoIndex = { name, repo: ws.url, branch: origin?.branch ?? push?.branch, base, head, commits };
    repos.push(entry);

    if (!existsSync(ws.dir)) {
      limitations.push(`代码仓 ${name} 目录不存在或已回收，未冻结代码差异。`);
      continue;
    }

    // 1. 整体 base..head diff
    if (base && head && /^[a-f0-9]{7,64}$/i.test(base) && /^[a-f0-9]{7,64}$/i.test(head)) {
      try {
        const namesRaw = await safeGit(ws.dir, ["--literal-pathspecs", "diff", "--name-only", "-z", base, head, "--"]);
        const paths = namesRaw.split("\0").filter(p => p && safeRelPath(p)).slice(0, MAX_FILES_PER_REPO);
        if (paths.length) {
          const overall = await safeGit(ws.dir, ["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--unified=5", base, head, "--", ...paths]);
          writeCache(name, "diff", undefined, "", overall);
          for (const path of paths) {
            signal?.throwIfAborted();
            if (bytes >= MAX_CODE_ARCHIVE_BYTES) break;
            for (const rev of [base, head]) {
              try {
                const fileText = await safeGit(ws.dir, ["show", `${rev}:${path}`]);
                if (!writeCache(name, "read", rev, path, fileText)) break;
              } catch { /* 新增或删除文件在某侧不存在属于正常情况 */ }
            }
          }
        }
      } catch {
        limitations.push(`代码仓 ${name} 整体差异冻结失败（${base.slice(0, 8)}..${head.slice(0, 8)}）。`);
      }
    }

    // 2. 逐提交 diff
    const commitShas = commits.length ? commits.map(c => c.sha) : (head ? [head] : []);
    for (const sha of commitShas.slice(0, MAX_COMMITS_PER_REPO)) {
      signal?.throwIfAborted();
      if (bytes >= MAX_CODE_ARCHIVE_BYTES) break;
      if (!/^[a-f0-9]{7,64}$/i.test(sha)) continue;
      try {
        const parents = (await safeGit(ws.dir, ["rev-list", "--parents", "-n", "1", sha])).trim().split(/\s+/).slice(1);
        const filesRaw = await safeGit(ws.dir, parents.length
          ? ["--literal-pathspecs", "diff", "--name-only", "-z", parents[0], sha, "--"]
          : ["--literal-pathspecs", "diff-tree", "--root", "--no-commit-id", "--name-only", "-z", "-r", sha, "--"]);
        const paths = filesRaw.split("\0").filter(p => p && safeRelPath(p)).slice(0, MAX_FILES_PER_REPO);
        if (!paths.length) continue;
        const diff = await safeGit(ws.dir, ["--literal-pathspecs", "show", "--format=fuller", "--first-parent", "--no-ext-diff", "--no-textconv", "--unified=5", sha, "--", ...paths]);
        writeCache(name, "diff", sha, "", diff);
      } catch {
        limitations.push(`代码仓 ${name} 提交 ${sha.slice(0, 8)} 差异未冻结。`);
      }
    }
  }

  const index: FrozenCodeIndex = { captured_at: new Date().toISOString(), repos, limitations };
  writeFileSync(join(archiveRoot, "index.json"), redactAnalysisText(JSON.stringify(index, null, 2)), { mode: 0o600 });
  return { repos_frozen: repos.length, bytes, limitations };
}

async function analysisResult(value: Record<string, unknown>, receiptRoot?: string) {
  let text = serializeAnalysisValue(value);
  if (receiptRoot) {
    const id = createHash("sha256").update(text).digest("hex");
    await mkdir(receiptRoot, { recursive: true });
    await writeFile(join(receiptRoot, `${id}.json`), text, { mode: 0o600 });
    text = serializeAnalysisValue({ ...value, source_citation: value.citation, citation: `analysis://evidence/${id}` });
  }
  return { content: [{ type: "text" as const, text }], details: {} };
}

/** 问题单多仓只读代码工具：优先读回收前冻结的代码差异，若现场未回收则回退只读 Git。 */
export function issueImprovementCodeTool(
  issueRoot: string,
  state: IssueSessionState,
  archiveRoot: string,
  receiptRoot?: string,
) {
  const index = readJson<FrozenCodeIndex>(join(archiveRoot, "index.json"));
  const codeOrigin = readCodeOriginSnapshot(issueRoot, state.id);
  const workspaces = new Map(issueRepoWorkspaces(state, issueRoot).map(ws => [repoNameOf(ws.url), ws.dir]));
  const repoIndex = new Map<string, FrozenRepoIndex>();
  for (const r of index?.repos ?? []) repoIndex.set(r.name, r);
  for (const entry of codeOrigin?.by_repo ?? []) {
    if ("unavailable" in entry) continue;
    const name = repoNameOf(entry.repo);
    if (!repoIndex.has(name)) {
      repoIndex.set(name, {
        name, repo: entry.repo, branch: entry.branch, base: entry.base, head: entry.head,
        commits: entry.commits.map(c => ({
          sha: c.sha, subject: c.subject, at: c.at, origin: c.origin, adds: c.adds, dels: c.dels,
          ...(c.overwritten ? { overwritten: true } : {}),
        })),
      });
    }
  }

  return {
    name: "issue_analysis_code",
    label: "读取问题单各仓提交差异与源码",
    description: "list 查看冻结的各仓提交清单；diff 查看单提交或整体 base..head 差异；read 读取允许提交中的变更文件。若代码目录已回收且未冻结，将如实返回缺口。",
    parameters: Type.Object({
      action: Type.Union([Type.Literal("list"), Type.Literal("diff"), Type.Literal("read")]),
      repo: Type.Optional(Type.String()),
      sha: Type.Optional(Type.String()),
      path: Type.Optional(Type.String()),
      start_line: Type.Optional(Type.Integer({ minimum: 1 })),
    }),
    execute: async (_id: string, args: { action: string; repo?: string; sha?: string; path?: string; start_line?: number }) => {
      if (args.action === "list") {
        return analysisResult({
          citation: "analysis://code/list",
          repos: [...repoIndex.values()],
          repo_reclaimed_at: state.repo_reclaimed_at ?? null,
          limitations: index?.limitations ?? (state.repo_reclaimed_at ? ["代码目录已回收，且该历史单未冻结逐提交代码差异。"] : []),
        }, receiptRoot);
      }
      const repoName = args.repo || [...repoIndex.keys()][0];
      const meta = repoName ? repoIndex.get(repoName) : undefined;
      if (!repoName || !meta) throw new Error("未找到指定代码仓的提交记录；请先用 list 查看可用 repo 名称");
      const allowed = new Set([meta.base, meta.head, ...meta.commits.map(c => c.sha)].filter((s): s is string => !!s));
      const path = args.path ?? "";
      if (!safeRelPath(path)) throw new Error("源码路径不在只读范围内");
      const sha = args.action === "read" ? (args.sha ?? meta.head) : args.sha;
      if (sha && (!allowed.has(sha) || !/^[a-f0-9]{7,64}$/i.test(sha))) {
        throw new Error("提交号不在本问题单允许范围内");
      }

      const cachedPath = join(archiveRoot, cacheFilename(repoName, args.action, sha, path));
      let text: string | undefined;
      try {
        text = (JSON.parse(await readFile(cachedPath, "utf8")) as { text?: string }).text;
      } catch {
        text = undefined;
      }

      if (text === undefined) {
        const liveDir = workspaces.get(repoName);
        if (!liveDir || !existsSync(liveDir)) {
          throw new Error("代码目录已回收，且该项未冻结代码原文；请基于会话报告、检视意见和 code-origin 提交清单分析并注明缺口");
        }
        if (args.action === "diff") {
          if (sha) {
            const parents = (await safeGit(liveDir, ["rev-list", "--parents", "-n", "1", sha])).trim().split(/\s+/).slice(1);
            const filesRaw = await safeGit(liveDir, parents.length
              ? ["--literal-pathspecs", "diff", "--name-only", "-z", parents[0], sha, "--", ...(path ? [path] : [])]
              : ["--literal-pathspecs", "diff-tree", "--root", "--no-commit-id", "--name-only", "-z", "-r", sha, "--", ...(path ? [path] : [])]);
            const paths = filesRaw.split("\0").filter(p => p && safeRelPath(p)).slice(0, MAX_FILES_PER_REPO);
            text = paths.length
              ? await safeGit(liveDir, ["--literal-pathspecs", "show", "--format=fuller", "--first-parent", "--no-ext-diff", "--no-textconv", "--unified=5", sha, "--", ...paths])
              : "无可读取的文本变更。";
          } else if (meta.base && meta.head) {
            const filesRaw = await safeGit(liveDir, ["--literal-pathspecs", "diff", "--name-only", "-z", meta.base, meta.head, "--", ...(path ? [path] : [])]);
            const paths = filesRaw.split("\0").filter(p => p && safeRelPath(p)).slice(0, MAX_FILES_PER_REPO);
            text = paths.length
              ? await safeGit(liveDir, ["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--unified=5", meta.base, meta.head, "--", ...paths])
              : "无可读取的文本变更。";
          } else {
            throw new Error("缺少基线或目标提交范围，请指定具体 sha");
          }
        } else if (args.action === "read") {
          if (!path || !sha) throw new Error("read 需要提供 path 和有效 sha");
          text = await safeGit(liveDir, ["show", `${sha}:${path}`]);
        } else {
          throw new Error("不支持的操作");
        }
        if (text.includes("\0")) throw new Error("二进制对象不能作为文本读取");
        text = redactAnalysisText(text);
      }

      const lines = text.split("\n");
      const start = (args.start_line ?? 1) - 1;
      return analysisResult({
        citation: `analysis://code/${repoName}/${sha ?? "overall"}${path ? `/${path}` : ""}#L${start + 1}`,
        repo: repoName,
        sha: sha ?? `${meta.base ?? ""}..${meta.head ?? ""}`,
        path,
        total_lines: lines.length,
        start_line: start + 1,
        next_line: start + 200 < lines.length ? start + 201 : null,
        text: lines.slice(start, start + 200).map((line, i) => `${start + i + 1}: ${line}`).join("\n"),
      }, receiptRoot);
    },
  };
}

export interface IssueDossierIntervention {
  at: string;
  channel: "user_message" | "takeover" | "human_decision" | "review_comment" | "waiting_answer" | "mr_comment";
  summary: string;
  detail: string;
}

export interface IssueCurrentModuleReference {
  captured_at: string;
  note: string;
  module_id?: string;
  module_name?: string;
  repositories?: string[];
  formal_knowledge_docs?: Array<{ title: string; path: string; when_to_use?: string; repositories?: string[] }>;
  published_assets?: Array<{ title: string; form: string; summary: string; when_to_use?: string }>;
}

/** 宿主零 Token 预整理案卷，把人工介入记录、报告演进、验证打回、终止原因、耗时和当前模块对照结构化呈现。 */
export function buildIssueDossier(input: {
  issueRoot: string;
  state: IssueSessionState;
  facts: IssueOnceRateFacts;
  classification: Extract<IssueUnsolvedClassification, { eligible: true }>;
  dataDir: string;
  archiveRoot: string;
}) {
  const { issueRoot, state, facts, classification, dataDir, archiveRoot } = input;
  const metrics = readJson<IssueMetricsSnapshot>(join(issueRoot, ISSUE_METRICS_FILE));
  const codeOrigin = readCodeOriginSnapshot(issueRoot, state.id);
  const frozenIndex = readJson<FrozenCodeIndex>(join(archiveRoot, "index.json"));
  const versions = listAnalysisVersions(issueRoot);

  // 1. 收集全部人工介入记录（对话、接管、平台闸作答/验证打回、报告检视意见、提问卡答复、MR 评论）
  const interventions: IssueDossierIntervention[] = [];

  const events = readJsonl<{ at?: string; kind?: string; payload?: Record<string, unknown> }>(join(issueRoot, "events.jsonl"), 4000);
  for (const ev of events) {
    const at = typeof ev.at === "string" ? ev.at : "";
    const payload = ev.payload ?? {};
    if (ev.kind === "user_message") {
      const text = String(payload.text ?? payload.message ?? "").trim();
      if (!text) continue;
      const isTakeover = payload.via === "takeover";
      interventions.push({
        at,
        channel: isTakeover ? "takeover" : "user_message",
        summary: isTakeover ? "人工接管记录" : "人工对话指引",
        detail: text.slice(0, 1200),
      });
    } else if (ev.kind === "human_decision") {
      const gate = String(payload.gate ?? payload.kind ?? "");
      const decision = String(payload.decision ?? payload.choice ?? payload.action ?? "");
      const note = String(payload.note ?? payload.reason ?? payload.text ?? payload.feedback ?? "").trim();
      interventions.push({
        at,
        channel: "human_decision",
        summary: `平台闸作答（${gate || "decision"}: ${decision || "已作答"}）`,
        detail: (note || JSON.stringify(payload)).slice(0, 1200),
      });
    }
  }

  try {
    const reviews = reviewStore(issueRoot).list().filter(item => item.status === "sent");
    for (const item of reviews) {
      interventions.push({
        at: String(item.sent_at ?? item.created_at ?? ""),
        channel: "review_comment",
        summary: `报告检视意见 #${item.seq ?? item.id}（行 ${item.line}）`,
        detail: [
          item.quote ? `原文摘录：${item.quote.slice(0, 300)}` : "",
          `检视意见：${item.note.slice(0, 1000)}`,
          item.response ? `Agent 回复（${item.response.outcome}）：${item.response.summary.slice(0, 500)}` : "",
        ].filter(Boolean).join("\n"),
      });
    }
  } catch { /* 无检视账 */ }

  const waiting = readJson<Record<string, unknown>>(join(issueRoot, "waiting.json"));
  if (waiting && Array.isArray(waiting.history)) {
    for (const entry of waiting.history as Array<Record<string, unknown>>) {
      const answer = String(entry.answer ?? entry.response ?? "").trim();
      const question = String(entry.question ?? entry.title ?? "").trim();
      if (!answer && !question) continue;
      interventions.push({
        at: String(entry.answered_at ?? entry.at ?? ""),
        channel: "waiting_answer",
        summary: "提问卡人工答复",
        detail: `问题：${question.slice(0, 400)}\n答复：${answer.slice(0, 800)}`,
      });
    }
  }

  const feedbacks = readJsonl<{ created_at?: string; at?: string; author?: string; body?: string; note?: string; kind?: string }>(
    join(issueRoot, "feedback", "index.jsonl"), 300,
  );
  for (const fb of feedbacks) {
    const text = String(fb.body ?? fb.note ?? "").trim();
    if (!text) continue;
    interventions.push({
      at: String(fb.created_at ?? fb.at ?? ""),
      channel: "mr_comment",
      summary: `MR 外部评论（${fb.kind ?? "comment"}）`,
      detail: text.slice(0, 1000),
    });
  }

  interventions.sort((a, b) => a.at.localeCompare(b.at));

  // 2. 知识检索事件摘要
  const knowledgeEvents = readJsonl<Record<string, unknown>>(join(issueRoot, "knowledge-events.jsonl"), 400);
  const knowledgeSummary = {
    total_events: knowledgeEvents.length,
    samples: knowledgeEvents.slice(0, 25).map(ev => ({
      at: ev.at, kind: ev.kind ?? ev.action, query: ev.query, hits: ev.hits ?? ev.count, path: ev.path,
    })),
    session_business_knowledge: state.business_knowledge
      ? {
          module_ids: [...new Set(state.business_knowledge.entries.map(e => e.module_id))],
          entry_count: state.business_knowledge.entries.length,
          entries: state.business_knowledge.entries.slice(0, 30).map(e => ({ title: e.title, form: e.form, path: e.relative_path })),
        }
      : null,
    skill_selection: state.skill_selection ?? null,
    historical_knowledge_index_saved: existsSync(join(archiveRoot, "business-knowledge-index.md")),
  };

  // 3. 当前模块现状对照（明确标明仅作现状对照）
  let currentModule: IssueCurrentModuleReference | null = null;
  if (state.module_id) {
    try {
      const mod = readBusinessModule(dataDir, state.module_id);
      const formalDocs = listGitKnowledgeDocumentManifest(dataDir)
        .filter(doc => doc.active && doc.module_ids.includes(mod.id) && !/(?:^|\/)AGENTS\.md$/i.test(doc.source?.path ?? ""));
      currentModule = {
        captured_at: new Date().toISOString(),
        note: "此为分析时刻该业务模块的当前正式知识与配置，仅用于对照现状（判断当时缺失项是否已补齐），不能冒充问题单处理当时的版本。",
        module_id: mod.id,
        module_name: mod.name,
        repositories: mod.repositories,
        formal_knowledge_docs: formalDocs.slice(0, 60).map(d => ({
          title: d.title, path: d.source?.path ?? d.title, when_to_use: d.when_to_use, repositories: d.repositories,
        })),
        published_assets: mod.assets.filter(a => a.status === "published").slice(0, 40).map(a => ({
          title: a.title, form: a.form, summary: a.summary, when_to_use: a.when_to_use,
        })),
      };
    } catch { /* 模块已归档或不存在 */ }
  }

  const codeAvailable = Boolean(
    (frozenIndex?.repos.length && !state.repo_reclaimed_at)
    || (frozenIndex && frozenIndex.repos.some(r => existsSync(join(archiveRoot, cacheFilename(r.name, "diff", undefined, "")))
      || r.commits.some(c => existsSync(join(archiveRoot, cacheFilename(r.name, "diff", c.sha, ""))))))
    || issueRepoWorkspaces(state, issueRoot).some(ws => existsSync(ws.dir)),
  );

  return {
    issue: {
      id: state.id,
      ticket: state.ticket,
      title: state.title,
      remark: state.remark?.slice(0, 2000),
      module_id: state.module_id,
      module: state.module,
      status: state.status,
      scenario: state.scenario,
      conclusion: state.conclusion,
      cancel_reason: state.cancel_reason,
      cancel_reason_label: state.cancel_reason ? CANCEL_REASON_LABELS[state.cancel_reason] : undefined,
      cancel_reason_text: state.cancel_reason_text,
      intervention_tier: state.intervention_tier,
      round: state.round,
      repo_urls: state.repo_urls ?? (state.repo_url ? [state.repo_url] : []),
      public_repos: state.public_repos?.map(r => r.url),
      reference_repos: state.reference_repos?.map(r => ({ name: r.name, url: r.url, description: r.description })),
      knowledge_repo: state.knowledge_repo ? { name: state.knowledge_repo.name, status: state.knowledge_repo.status } : undefined,
      created_at: state.created_at,
      concluded_at: classification.concluded_at,
      repo_reclaimed_at: state.repo_reclaimed_at ?? null,
    },
    classification: {
      scenario: classification.scenario,
      scenario_label: classification.scenario === "human_guided" ? "人介入指引完成" : "人直接放弃",
      reasons: classification.reasons,
      report_version_count: facts.report_version_count,
      verify_fail_count: facts.verify_fail_count,
      review_count: facts.review_count,
    },
    metrics_summary: metrics ? {
      end_to_end_ms: metrics.end_to_end_ms,
      stage_durations_ms: metrics.stage_durations_ms,
      pipeline_red_light_rounds: metrics.pipeline?.red_light_rounds,
      rollbacks: metrics.rollbacks,
      pushes_total: metrics.pushes?.total,
      platform_gates: metrics.answers?.platform_gates,
      agent_cards: metrics.answers?.agent_cards,
    } : null,
    analysis_report_versions: versions.map(v => ({
      index: v.index, name: v.name, modified_at: v.modified_at, bytes: v.bytes, latest: v.latest,
      snapshot_path: v.snapshot ? `reviews/${v.snapshot}` : "issue-analysis.md",
      review_ids: v.review_ids,
    })),
    human_interventions: interventions.slice(0, 80),
    transitions_tail: (state.transitions ?? []).slice(-60),
    code_origin_summary: codeOrigin ? {
      generated_at: codeOrigin.generated_at,
      by_repo: codeOrigin.by_repo.map(entry => "unavailable" in entry
        ? { repo: entry.repo, branch: entry.branch, unavailable: entry.unavailable }
        : {
            repo: entry.repo, name: repoNameOf(entry.repo), branch: entry.branch,
            lines: entry.lines, boundary: entry.boundary,
            commits: entry.commits.slice(0, 30).map(c => ({
              sha: c.sha, origin: c.origin, adds: c.adds, dels: c.dels, subject: c.subject,
              ...(c.overwritten ? { overwritten: true } : {}),
            })),
          }),
    } : null,
    knowledge_summary: knowledgeSummary,
    current_module_reference: currentModule,
    evidence_boundaries: {
      code_diff_available: codeAvailable,
      repo_reclaimed_at: state.repo_reclaimed_at ?? null,
      limitations: [
        ...(state.repo_reclaimed_at && !codeAvailable
          ? ["该历史单的代码目录在分析前已回收且未冻结差异，无法读取源码 diff，只能依据会话过程材料与 code-origin 提交清单分析。"]
          : []),
        ...(frozenIndex?.limitations ?? []),
        ...(interventions.length > 80 ? [`人工介入记录共 ${interventions.length} 条，案卷仅展示前 80 条，完整记录请从 issue/events.jsonl 与 issue/reviews.jsonl 续读。`] : []),
      ],
    },
  };
}
