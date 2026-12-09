import { chmodSync, existsSync, lstatSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { commitHookRejection, rejectedCommitSha } from "./commitPolicy.ts";
import type { WaitingRecord } from "./humanGate.ts";
import { MR_DESCRIPTION_STEP } from "./mrDescription.ts";
import { EventLog } from "./semanticEvents.ts";
import type { TaskProgress, TaskSummary } from "./taskSummary.ts";

/**
 * 任务快照会把知识与 Skill 包设成只读；直接 rm -r 时，macOS 会因为
 * 只读子目录无法摘除目录项而报 ENOTEMPTY。清理前只在已校验的任务树
 * 内恢复目录权限，遇到软链接只删除链接本身，绝不跟随到任务外。
 */
export function removeTaskTree(path: string): void {
  const makeRemovable = (current: string): void => {
    if (!existsSync(current)) return;
    const stat = lstatSync(current);
    if (stat.isSymbolicLink()) return;
    if (!stat.isDirectory()) {
      chmodSync(current, 0o600);
      return;
    }
    chmodSync(current, 0o700);
    for (const entry of readdirSync(current)) {
      makeRemovable(join(current, entry));
    }
  };
  makeRemovable(path);
  rmSync(path, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 50,
  });
}

/** 现场保留期默认两周(用户 2026-08-22 拍板)。 */
export const DEFAULT_WORKSPACE_RETENTION_DAYS = 14;
/** 构建缓存比任务现场更值得复用，但也必须有自动止涨边界。 */
export const DEFAULT_BUILD_CACHE_RETENTION_DAYS = 30;
export const DEFAULT_BUILD_CACHE_MAX_GB = 100;

/** 交付失败在页面上的人话。原始异常仍进服务日志/诊断包；任务摘要只
 * 保留用户能据此行动的结论，避免 TypeError 和宿主绝对路径外泄。 */
export function userFacingDeliveryFailure(error: unknown): string {
  const raw = String(error).replace(/^(Error:\s*)+/, "").trim();
  if (commitHookRejection(raw)) {
    const sha = rejectedCommitSha(raw);
    return `推送被仓库拒绝：提交${sha ? ` ${sha.slice(0, 12)}` : ""}`
      + "的说明不符合仓库规范。远端没有接收这次更新，请修正提交说明后重新尝试交付";
  }
  if (/\bfetch failed\b/i.test(raw)) {
    return "交付平台暂时连接不上，请检查平台地址或网络";
  }
  if (/平台返回里没有 MR 链接/i.test(raw)) {
    return "交付平台响应不完整，未返回 MR 链接";
  }
  if (/remote unpack failed:\s*unable to create temporary object directory/i
    .test(raw)) {
    return "宿主推送失败：远端代码仓暂时无法写入，请检查仓库服务或存储权限";
  }
  // 非快进拒收 = 探测与推送之间有人往分支上推了东西。它不是坏契约,
  // 重试有意义:下一轮 tryDeliver 开头会把外来提交接上再推。这句话
  // 因此必须留在自愈通道里,别落进 deterministicDeliveryFailure。
  if (/non-fast-forward|fetch first|\[rejected\]/i.test(raw)) {
    return "远端分支已被他人更新，系统会把新提交接上后重试推送";
  }
  return raw.replace(
    /failed to push some refs to\s+(['"])[^'"]+\1/gi,
    "未能更新远端分支",
  );
}

export function taskHostSkillsDir(dataDir: string, summary: TaskSummary): string {
  return summary.host_skills_pinned
    ? join(summary.workspace, "host-skill-snapshot")
    : join(dataDir, "skills");
}

export function availableUtGenerationMethod(
  loadedSkillNames: string[] = [],
): string {
  const unique = [...new Set(loadedSkillNames.filter((name) =>
    /(?:^|[-_])(?:java[-_])?(?:auto)?ut(?:$|[-_])/i.test(name)
      || /ut[-_]generator/i.test(name)))];
  const rank = (name: string): number => {
    const normalized = name.toLowerCase();
    if (normalized === "java-autout") return 0;
    if (normalized === "autout") return 1;
    return 2;
  };
  unique.sort((left, right) => rank(left) - rank(right)
    || left.localeCompare(right));
  return unique[0] ?? "仓内既有写法";
}

/** 最后兜底预算；同 SHA/同反馈版本无进展仍会更早停下。 */
export const DEFAULT_REPAIR_ROUNDS = 20;
export function discussionKeyFromParts(id: string, revision?: number): string {
  return `${id}:r${revision ?? 0}`;
}

export function discussionIdFromKey(key: string): string {
  return key.replace(/:r\d+$/, "");
}

export function discussionRevisionFromKey(key: string): number {
  const matched = key.match(/:r(\d+)$/);
  return matched ? Number(matched[1]) : 0;
}

/** 小协作平台链接必须落到前端任务工作台，而不是 /tasks/:id 的 JSON API。
 * 身份只认登录会话，URL 只承载任务定位；每个任务因此也有可复制、
 * 可刷新、可从通知直接进入的稳定页面地址。 */
export function personalTaskLink(
  linkBase: string | undefined,
  _account: string,
  taskId: string,
): string {
  const root = (linkBase ?? "").replace(/\/+$/, "");
  return `${root}/work/${encodeURIComponent(taskId)}`;
}

export function reviewTaskLink(
  linkBase: string | undefined,
  taskId: string,
  reviewId: string,
): string {
  const root = (linkBase ?? "").replace(/\/+$/, "");
  return `${root}/work/${encodeURIComponent(taskId)}`
    + `/review/${encodeURIComponent(reviewId)}`;
}

/** 自由需求原文 → 可扫读标题。它只是展示摘要,不改需求输入；按首个非空
 * 行截断,避免把一整段需求塞进团队列表。 */
export function taskTitle(requirement: string): string {
  const first = requirement.split(/\r?\n/)
    .map((line) => line.trim()).find(Boolean) ?? "未命名任务";
  return first.length > 80 ? `${first.slice(0, 79)}…` : first;
}

/** task.status 与 detail 必须描述同一个当下。AskUserQuestion 的完整结构
 * 已经在 waiting 中，这里只提取一行可扫读摘要；不能继续沿用启动、恢复
 * 或上一张卡的旧文案，否则页面会把活任务显示成仍在等待续跑。 */
export function waitingTaskDetail(waiting: WaitingRecord | undefined): string {
  if (waiting?.step === MR_DESCRIPTION_STEP) return "待填写 MR 标题";
  const raw = waiting?.question?.questions;
  const questions = Array.isArray(raw) ? raw : [];
  // 澄清卡是 Agent 处理检视意见时缺信息在问人,与"要不要通过"的确认卡
  // 是两回事,一行摘要就得分开说。
  const clarifying = waiting?.question?.purpose === "clarification";
  const first = questions.length && questions[0]
    && typeof questions[0] === "object"
    ? String((questions[0] as Record<string, unknown>).question ?? "")
      .replace(/\s+/g, " ").trim()
    : "";
  if (!first) {
    return clarifying ? "Agent 处理检视意见时缺少信息,等待你补充" : "Agent 正在等待你的决定";
  }
  const clipped = first.length > 120 ? `${first.slice(0, 119)}…` : first;
  return `${clarifying ? "Agent 需要补充信息" : "等待你回答"}：${clipped}`
    + (questions.length > 1 ? `（共 ${questions.length} 个问题）` : "");
}

/** 重启前发出、但很可能没送到模型的插话。
 *
 * 插话走 pi 的 steer,消息压在**进程内存**队列里,进程一死就没了;事件
 * 日志是唯一跨进程活下来的账。判据很朴素:最后一次 turn_finished 之后
 * 出现的插话,还没有任何一个回合消化过它。
 *
 * 取舍写在明处:回合跑到一半被杀时,已经送进上下文的那条也会被算成
 * "没送到",于是重建会话里出现两遍。**宁可重复也不能吞掉**——重复顶多
 * 让模型多确认一句,吞掉则是人说过的话凭空消失。
 *
 * 读不动就当没有(旁路一律 fail-open,绝不能挡住任务重建)。
 */
export function undeliveredInterrupts(workspace: string, pending: readonly string[] = []): string[] {
  try {
    const events = new EventLog(join(workspace, "events.jsonl")).replay();
    let since = -1;
    events.forEach((event, at) => {
      if (event.kind === "turn_finished" || event.payload?.via === "continue_delivery") since = at;
    });
    return events.slice(since + 1)
      .filter((event) => event.kind === "user_message"
        && event.payload?.via === "interrupt" && !event.payload.intervention_id)
      .map((event) => String(event.payload?.text ?? ""))
      .filter(text => text && !pending.includes(text));
  } catch {
    return [];
  }
}

/** 读取内核定义的 append-only build 观察事件。坏文件只影响这一行进度，
 * 不能拖住任务列表，更不能被 Cloud 当成第二套流程状态。 */
export function latestBuildMilestone(text: string): TaskProgress["milestone"] {
  if (!text) return undefined;
  try {
    const rows = JSON.parse(text)?.events;
    if (!Array.isArray(rows)) return undefined;
    const row = [...rows].reverse().find((item) => item
      && typeof item === "object"
      && ["started", "completed", "blocked"].includes(String(item.event))
      && String(item.task_id ?? "").trim()
      && String(item.task_title ?? "").trim());
    if (!row) return undefined;
    return {
      task_id: String(row.task_id),
      title: String(row.task_title),
      event: String(row.event) as "started" | "completed" | "blocked",
      ...(String(row.reason ?? "").trim()
        ? { reason: String(row.reason).trim() } : {}),
    };
  } catch {
    return undefined;
  }
}

export function trackTaskHostToolWrite<T>(task: { inFlightHostToolOps?: Set<Promise<unknown>> }, run: () => Promise<T>): Promise<T> {
  const pending = task.inFlightHostToolOps ??= new Set();
  const work = Promise.resolve().then(run).finally(() => pending.delete(work));
  pending.add(work);
  return work;
}
