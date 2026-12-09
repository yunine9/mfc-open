import type { MrSamplingState } from "./finalMrSamples.ts";
import type { TaskSummary, TaskProgress, TaskStatus } from "./taskSummary.ts";
import type { TokenUsageState } from "./tokenUsage.ts";
import type { CloudSession } from "./sessionDriver.ts";
import type { HumanGate, WaitingRecord } from "./humanGate.ts";
import type { NotifyRecord } from "./notifier.ts";
import type { TaskCommandContainer } from "./taskHostOptions.ts";
import type { DeliveryQueryRetry } from "./deliveryQueryRetry.ts";
import type { createMergeRequest } from "./mrClient.ts";
import type { PublicationScope } from "./taskPublicationScope.ts";
import type { TaskDeliverySummary } from "./taskDeliverySummary.ts";
import type { PendingOwnerMessage } from "./taskOwnerMessages.ts";
import type { QueuedInterventionItem } from "./unifiedIntervention.ts";

export interface TaskState extends MrSamplingState {
  summary: TaskSummary;
  /** 持久化在 task.json 的内部台账；不属于流程状态，也不更新推进时间。 */
  tokenUsage: TokenUsageState;
  driver?: CloudSession;
  humanGate: HumanGate;
  /** 任务代码工作区(host 模式=仓库克隆目录),交付模块读内核状态用。 */
  cwd?: string;
  /** 活的通知记录:后台退避重试会原地更新,查询时投影最新事实。 */
  notifyRecord?: NotifyRecord;
  /** TS 流程每阶段独立一轮 Turn：advance_stage 推进后挂起目标阶段，回合收口时自动开启下一轮。 */
  pendingStageTurn?: string;
  /** 保存在 task.json 的待发消息。会话接收后移除，重启仍可撤回未开始发送的消息。 */
  queuedInterventions?: QueuedInterventionItem[];
  /** 回合收口时检视意见还没处理完的催办账(内存态):同一批意见最多让原
   * 会话接着处理两次,催不动就按原路收口,由推送卡那道兜底再派一次。 */
  reviewProcessingNudge?: { key: string; count: number };
  /** 任务专属容器(隔离模式):随任务起,随收口停。人工等待期间保持
   * 原实例不动，保证 Agent 的 HOME、/tmp 与执行环境连续。 */
  container?: TaskCommandContainer;
  /** 回合结束后仍在交接的主会话会读取迟到的插话。 */
  settlingDriver?: CloudSession;
  /** 容器该挂哪个目录。需求理解单挂 repositories/,普通单挂仓根。 */
  containerWorkspace?: string;
  /** 防御性重建的防重入:一个回合里并发的多条 Bash 只开一个容器。 */
  containerReopen?: Promise<TaskCommandContainer>;
  mergeIdle?: { container: TaskCommandContainer; driver?: CloudSession; epoch: number; sha: string; since: number; reason?: string };
  mergeContainerStop?: Promise<string | undefined>;
  /** 合入监控环的防重入锁(内存态):一任务只挂一环。 */
  mergeWatchActive?: boolean;
  mergeGateRetry?: DeliveryQueryRetry;
  pipelineQueryRetry?: DeliveryQueryRetry;
  recoveryGateRetry?: DeliveryQueryRetry & { epoch: number };
  /** 当前 Agent 已收到的同次 MR 检查结果。 */
  gateNotice?: string;
  deliveryActive?: Promise<"review_reply_blocked" | undefined> | false;
  branchWriteActive?: Promise<unknown>;
  /** 交付检查和后台监听可能同时看到合入，只允许一次停止 writer / close。 */
  mergeSettlement?: Promise<void>;
  transportActive?: Promise<NonNullable<NonNullable<TaskSummary["delivery"]>["git_push"]>>;
  hostActionActive?: Promise<boolean>;
  /** 宿主操作期间暂停的原会话；不拥有工作区写权限，不持久化。 */
  retainedSession?: { driver: CloudSession; epoch: number; message?: string };
  mrCreateActive?: ReturnType<typeof createMergeRequest>;
  /** 人工关联最终 MR 时等已启动的内核初始化结束，再登记合入。 */
  kernelBootstrap?: Promise<string>;
  /** 旁路观察没有会话代次；正式验证可替换同一发布的旁路观察。 */
  pipelinePoll?: { scope: PublicationScope; epoch?: number };
  pipelineEvidenceWrite?: Promise<unknown>;
  pipelineArtifactRead?: { generation: string; epoch: number; files: Promise<string[]> };
  pipelineVerdictWork?: { key: string; done: Promise<void> };
  /** 只合并同一提交和会话的排队核销；新验证可替换旧定时器。 */
  evidenceRetryActive?: { scope: PublicationScope; sha: string; epoch: number; deadline?: string; stale: boolean; timer: ReturnType<typeof setTimeout> };
  /** 红灯报错采集与重试定时器只属于当前交付、会话和证据缺口。 */
  repairEvidenceRetryActive?: {
    delivery: TaskDeliverySummary;
    epoch: number;
    gap?: TaskDeliverySummary["evidence_gap"];
    deadline?: string;
    timer?: ReturnType<typeof setTimeout>;
  };
  deliveryRecoveryActive?: boolean;
  deliveryRecoveryDeadlineTimer?: ReturnType<typeof setTimeout>;
  /** 检视回复账本发送的单飞锁；恢复、交付与合入 watcher 共用。 */
  reviewOutboxFlush?: Promise<boolean>;
  /** 环境预热的防重入锁(内存态):一任务只跑一个预热专员。 */
  warmupActive?: boolean;
  /** 所有 push 入口共享同一个异步准备动作；避免恢复轮询与会话收口
   * 同时撞进来，为同一 HEAD 启两个编译 Agent。 */
  prepushActive?: Promise<boolean>;
  /** 启动恢复的防重锁。它覆盖 tryDeliver 进入 prepushActive 之前的异步
   * 对账窗口，避免两条恢复旁路同时看到“还没有在跑”而各起一轮。 */
  prepushRecoveryActive?: boolean;
  /** prepush 回合的宿主中断信号。Pi 的 abort 偶尔只回到 idle、没有让
   * 已返回给调用方的 turn Promise 收口；这条信号用于结束宿主等待，
   * 容器销毁仍是进程树终止的安全边界。 */
  prepushAbort?: AbortController;
  /** 已自动采集过诊断包的事故键(内存态)。同一事故只落一份,
   * 重复 persist 不刷屏;文件名里的 hash 负责跨重启去重。 */
  lastDiagnosticsKey?: string;
  /** 恢复标记:launch 走重建会话路径(不重克隆、内核 current 续跑)。 */
  resume?: boolean;
  /** 恢复期收到的人工决定:重建会话就绪后由 driver 补登记再续跑。 */
  pendingResume?: WaitingRecord;
  /** 已收下、尚未结束处理的责任人消息，随现有待送队列一起落盘。 */
  pendingOwnerMessages?: PendingOwnerMessage[];
  /** 已由内核接纳且严格写入 task.json 的用户介入 id；只供崩溃重放。 */
  appliedDeveloperInterventionId?: string;
  /** task.json 先隐藏、waiting.json 后作废的那一张旧卡。 */
  obsoleteDeveloperWaiting?: {
    waitingId: string;
    stateVersion: number;
  };
  /** 专项使命(修复环):下次会话的压轴指令,消费即清。
   * 要随 task.json 落盘——修复会话跑一半被重启,使命不能丢。 */
  mission?: string;
  /** 会话收口时的最后发言(内存态):修复会话不提交时它就是诊断,
   * halted 裁决把它带给人。不落盘——窗口极窄,时间线里也有原文。 */
  lastReply?: string;
  /** 避免列表轮询反复解析未变化的现场面板。 */
  progressPulse?: string;
  progressCache?: TaskProgress;
  /** 老任务旧词表脉冲只让内核重写一次;成不成都不再重试,避免每次
   * 轮询都拉一个内核子进程。 */
  pulseRefreshAttempted?: boolean;
  /** persist 用来识别真正的状态推进,避免普通元数据更新冒充进展。 */
  lastPersistedStatus?: TaskStatus;
  /** 每次取消/暂停/恢复都会换代。异步回调只允许修改启动时那一代，
   * 防止“取消后又被旧回调写成完成”。进程重启后旧 Promise 已不存在。 */
  controlEpoch: number;
  connectingDriverCancel?: () => void;
  inFlightHostToolOps?: Set<Promise<unknown>>;
  /** 用户主动召唤的旁路开发助手。它只在主任务 paused 时运行，不参与
   * 内核状态迁移；Promise 只代表当前一轮，ready 时会话和容器继续保留。 */
  assistantActive?: Promise<void>;
  assistantStartedAt?: number;
  /** 开发助手回合换代号。停止当前动作只终止旁路回合，不改主任务 epoch。 */
  assistantEpoch?: number;
  /** 暂停边界从 Pi 内存队列取回的主任务补充。恢复主会话前一直保留，
   * listInterrupts 也据此如实维持“待读取”。 */
  pendingMainSteers?: string[];
  /** 开发助手交还给重建主会话的一次性现场摘要。它不是内核证据；
   * 必须持久化，避免服务死在 resume→launch 之间把用户改动上下文丢掉。 */
  pendingAssistantHandoff?: string;
  /** 等人决定期间通过 @ 引用注入的知识正文(版本已在发送时固定)。
   * 随下一次决定的 notes 一并送达 Agent;必须持久化,否则重启会把
   * 人已经"说过"的引用悄悄吞掉。 */
  pendingDecisionKnowledge?: string[];
  /** 交付失败日志聚合:同一指纹只全文记一次,其后按计数聚合
   * (MFC-020:同文 MR-400 曾刷 86 条)。进程内即可,不持久化。 */
  deliveryFailureLog?: { fingerprint: string; count: number };
}

export interface PrePushBuildWaiter {
  task: TaskState;
  epoch: number;
  resolve: (release: (() => void) | undefined) => void;
}

export interface PipelineAttestation {
  verdict: string;
  sha?: string;
  reason?: string;
  checks?: Record<string, unknown>;
}

export interface UserInterventionReconciliation {
  id: string;
  changed: boolean;
  from: string;
  target: string;
}

export interface GitPushReceipt {
  sha: string;
  ref: string;
  remote: string;
  url?: string;
}
