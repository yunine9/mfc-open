import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, realpathSync, renameSync } from "node:fs";
import { rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { TaskControlError } from "./errors.ts";
import type { WaitingRecord } from "./humanGate.ts";
import { assertRepositoryCloneAddress } from "./repositoryAddress.ts";
import { repositoryIdentity } from "./knowledgeAssetModel.ts";
import { runSafeWorktreeGit } from "./safeGit.ts";
import { assertSafeTicketSegment, ensureTicketWorkDir } from "./taskWorkMaterials.ts";
import type { TaskState } from "./taskService.ts";

export const ANALYSIS_REPOSITORY_STEP = "cloud_analysis_repository";
export const ANALYSIS_REPOSITORY_CHOICES = ["补充这些代码仓", "暂不补充"] as const;
const TOOL = "request_analysis_repositories";

export const analysisRepositoryName = (url: string, index: number) =>
  `${index + 1}-${basename(url).replace(/\.git$/, "") || "repo"}`;

type Checkout = { url: string; name: string };
type Prepare = {
  root: string;
  agentDir: string;
  entries: Checkout[];
  active: () => boolean;
  clone: (staging: string, entry: Checkout) => Promise<unknown>;
  log?: (message: string) => void;
};

async function stage(options: Prepare, publish: (staging: string) => void): Promise<boolean> {
  const { agentDir, entries, active, clone, log } = options;
  if (!active()) return false;
  if (!lstatSync(agentDir).isDirectory()) throw new TaskControlError("任务运行目录不是普通目录，无法准备候选仓");
  const staging = join(agentDir, `.repositories-cloning-${randomUUID()}`);
  mkdirSync(staging);
  try {
    let next = 0;
    let failure: { cause: unknown } | undefined;
    const worker = async () => {
      try {
        while (!failure && active() && next < entries.length) await clone(staging, entries[next++]);
      } catch (cause) { failure ??= { cause }; }
    };
    await Promise.all(Array.from({ length: Math.min(2, entries.length) }, worker));
    if (failure) throw failure.cause;
    if (!active()) return false;
    publish(staging);
    return true;
  } finally {
    try { await rm(staging, { recursive: true, force: true }); }
    catch (error) { log?.(`候选仓临时目录清理失败：${String(error)}`); }
  }
}

export function prepareAnalysisRepositories(options: Prepare, ticket: string) {
  ticket = assertSafeTicketSegment(ticket);
  const incomplete = "候选仓未准备完整，已保留原目录，尚未启动分析";
  if (existsSync(options.root)) throw new TaskControlError(incomplete);
  return stage(options, staging => {
    ensureTicketWorkDir(staging, ticket);
    if (existsSync(options.root)) throw new TaskControlError(incomplete);
    renameSync(staging, options.root);
  });
}

function normalizedRepository(value: string): string {
  const url = value.trim();
  if (!/^https:\/\//i.test(url) || /[\s\\\u0000-\u001f\u007f]/.test(url)) {
    throw new TaskControlError("请提供有效的代码仓 HTTPS 克隆地址");
  }
  const parsed = new URL(url);
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname === "/") {
    throw new TaskControlError("请使用代码仓的 HTTPS 克隆地址，地址不能包含凭据或页面参数");
  }
  assertRepositoryCloneAddress(url);
  return url;
}

export function pendingAnalysisRepositories(current: readonly string[], requested: readonly string[]): string[] {
  const seen = new Set(current.map(repositoryIdentity));
  return requested.map(normalizedRepository).filter(url => {
    const identity = repositoryIdentity(url);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

export async function appendAnalysisRepositories(options: Prepare, commit: () => void): Promise<void> {
  const { root, entries } = options;
  if (!lstatSync(root).isDirectory()) throw new TaskControlError("现有分析工作区不可用");
  const missing = entries.filter(({ name, url }) => {
    const target = join(root, name);
    if (!existsSync(target)) return true;
    // 克隆完成和记录提交之间可能重启。只复用地址一致的只读克隆。
    const config = join(realpathSync(target), ".git", "config");
    const read = (key: string) =>
      runSafeWorktreeGit(target, ["config", "--file", config, "--no-includes", "--get", key]).stdout?.trim() ?? "";
    if (!lstatSync(target).isDirectory()
        || !lstatSync(config).isFile() || realpathSync(config) !== config
        || repositoryIdentity(read("remote.origin.url")) !== repositoryIdentity(url)
        || read("remote.origin.pushurl") !== "/dev/null/mae-flow-readonly") {
      throw new TaskControlError(`补充代码仓的目录已被占用，请核对 ${name}`);
    }
    return false;
  });
  if (!await stage({ ...options, entries: missing }, staging => {
    for (const { name } of missing) {
      const target = join(root, name);
      if (existsSync(target)) throw new TaskControlError(`补充代码仓的目录已被占用，请核对 ${name}`);
      renameSync(join(staging, name), target);
    }
    commit();
  })) throw new TaskControlError("任务状态已变化，请刷新后重试");
}

export function analysisRepositoryDecision(waiting: WaitingRecord): string[] {
  if (![...Object.values(waiting.answers ?? {}), waiting.decision].includes(ANALYSIS_REPOSITORY_CHOICES[0])) return [];
  const repositories = waiting.question.repositories;
  if (!Array.isArray(repositories) || !repositories.length || repositories.some(url => typeof url !== "string")) {
    throw new TaskControlError("补充代码仓的确认记录不完整");
  }
  return repositories;
}

export function createAnalysisRepositoryTool(task: TaskState, active: () => boolean) {
  return defineTool({
    name: TOOL,
    label: "申请补充代码仓",
    description: "分析时发现清单外的必要代码仓，提供 HTTPS 克隆地址和代码依据，请主责任人确认。一次提交这批需要补充的仓，确认后沿用当前分析，核对新增范围及其影响。责任人拒绝后按现有范围继续。",
    parameters: Type.Object({
      repositories: Type.Array(Type.String({ minLength: 1, maxLength: 500 }), { minItems: 1, maxItems: 10 }),
      reason: Type.String({ minLength: 1, maxLength: 2000 }),
    }),
    execute: async (callId, { repositories, reason }) => {
      try {
        const driver = task.driver;
        if (!active() || !driver || task.summary.status !== "running") throw new TaskControlError("仅需求分析中的主任务可以申请补充代码仓");
        const additions = pendingAnalysisRepositories(task.summary.repositories ?? [], repositories);
        if (!additions.length) return { content: [{ type: "text", text: "这些仓已经在本任务的分析范围内。" }], details: {} };
        if (!reason.trim()) throw new TaskControlError("请说明补充仓库的依据");
        if (task.humanGate.pending().length) throw new TaskControlError("当前有待处理的决定，请先处理后再申请补充代码仓");
        const record = task.humanGate.createWaiting({
          taskId: task.summary.id, step: ANALYSIS_REPOSITORY_STEP, callId,
          questionInput: { repositories: additions, questions: [{
            question: "是否将这些代码仓加入本任务的分析范围？", options: [...ANALYSIS_REPOSITORY_CHOICES],
          }] },
          context: `${additions.map(url => `- ${url}`).join("\n")}\n\n${reason.trim()}`,
        });
        const decision = await driver.awaitHostDecision(record);
        const all = task.summary.repositories ?? [];
        const added = additions.filter(url => all.includes(url));
        const detail = added.map(url => `${url} · ${analysisRepositoryName(url, all.indexOf(url))}`).join("\n");
        return { content: [{ type: "text", text: [decision, detail && `已补充以下只读候选仓。沿用已有分析，核对新增仓与影响：\n${detail}`].filter(Boolean).join("\n\n") }], details: {} };
      } catch (error) {
        return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], details: {}, isError: true };
      }
    },
  });
}
