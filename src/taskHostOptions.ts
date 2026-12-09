import type { DeploymentRuntimeCheck } from "./deploymentPreflight.ts";
import type { VisionModelChoice } from "./visionCapability.ts";
import type { GateContract } from "./gateService.ts";
import type { Notifier } from "./notifier.ts";
import type { WarmupRunner } from "./warmupAgent.ts";
import type { CodecheckRunner } from "./codecheckPrepush.ts";
import type { PrePushRunner } from "./prepushAgent.ts";
import type { PgProjection } from "./projection.ts";
import type { DockerRunner, TaskContainerMetadata, TaskContainer, TaskContainerLimits, TaskContainerOptions } from "./containerRuntime.ts";
import type { RuntimeSettings, ModelsSettings } from "./settings.ts";
import type { ThinkingLevel } from "./agentThinking.ts";
import type { KnowledgeIndexHealth } from "./knowledgeIndexHealth.ts";

export interface TaskServiceOptions {
  /** 测试和固定剧本可关闭分析发布后的自动补图，生产默认开启。 */
  autoArchitecture?: boolean;
  dataDir: string;
  provider: string;
  model: string;
  /** 每个任务 agent 目录的 models.json 内容(生产=GLM 网关,演练=剧本假模型)。 */
  modelsJson: Record<string, unknown>;
  /** serve 启动时采集的 Linux/容器信号事实；直接构造的测试形态可缺席。 */
  deploymentRuntime?: DeploymentRuntimeCheck;
  /** 问题流专用部署(--issue-only):需求流程整体停用——内核/交付
   * 平台/prepush 不加载,create() 直接拒绝,launchOptions 摆出明面
   * 的 blocker。历史任务台账仍可读(管理/兜底不受影响)。 */
  requirementDisabled?: boolean;
  /** 可选语义索引；未配置时记忆仍能写入、展开和按索引推送。 */
  memory?: {
    python: string;
    script: string;
    milvusPath: string;
    provider?: string;
    model?: string;
    env?: NodeJS.ProcessEnv;
  };
  /** @deprecated 兼容旧调用方；经验整理始终使用任务主模型，此配置不再生效。 */
  memoryDraftModel?: { provider: string; model: string };
  /** @deprecated 兼容旧调用方；过程中不再进行单条模型提炼。 */
  memoryDrafter?: (prompt: { system: string; user: string }) => Promise<string>;
  /** 可选的专用视觉模型角色。模型定义位于同一份 models.json，主 Agent
   * 仅通过 InspectImage Tool 调用它，不切换主会话模型。 */
  vision?: VisionModelChoice;
  maxConcurrent?: number;
  /** 现场保留期(天)。终态任务过期后回收克隆等重货,台账原样留下;
   * 0 = 永不回收。部署值,可被管理页运行时设置压过。默认见 serve.ts。 */
  workspaceRetentionDays?: number;
  /** 仓库级构建缓存连续未使用多少天后回收；0 = 不按时间回收。 */
  buildCacheRetentionDays?: number;
  /** 构建缓存总容量上限(GB)，超出后按最久未用优先回收；0 = 不限。 */
  buildCacheMaxGb?: number;
  /** 其他会话服务的容器正在使用的缓存，与本服务的容器一同保护。 */
  externalBuildCacheKeys?: () => Iterable<string>;
  contract?: GateContract;
  /** 内核模式(阶段 1 纵向闭环):任务=克隆 repoPath → 内核 bootstrap
   * (sessionstart+userprompt 捕获需求、铺转发壳)→ 深层门禁与证据
   * 全部经 kernelHost 走内核 dispatch。不配则为纯会话模式(演练)。 */
  /** repoPath 仅用于 --repo 钉死单仓的演示/测试形态；正式下单逐单填仓。 */
  host?: {
    kernelRoot: string;
    repoPath?: string;
    python?: string;
    /** 仅 serve 启动握手确认能力后置真。缺席保持旧契约，绝不假装
     * 新内核可用；这也是测试桩与历史直接构造调用的显式分流。 */
    continuousReview?: boolean;
    /** serve 部署以 --repo 钉死单仓时置真:逐单 repo 被拒、表单不再
     * 收仓库地址(MFC-024)。直接构造 TaskService 的测试/试跑 harness
     * 不置,repoPath 仍只是缺省克隆源。 */
    repoPinned?: boolean;
  };
  /** Cloud 工作流资产使用的只读目录根；不会开启代码仓、内核执行或交付。
   * 演示形态也可据此创建、发布并真实编译工作流方案。 */
  workflowCatalogRoot?: string;
  /** 小协作平台通知(私有网络能力,外部用 FakeLubanServer 模拟)。 */
  notifier?: Notifier;
  /** Git 交付(§10):平台 API 地址(外部=FakeGitPlatform)。
   * 配了它,任务收轮后由服务账号建 MR + 触发权威流水线。
   * 真实流水线是异步的:触发后 running,由带预算的轮询收敛
   * (poll* 两个旋钮给测试和私有网络调参;预算耗尽留痕请人工,不卡死)。 */
  delivery?: {
    platformUrl: string;
    pollIntervalMs?: number;
    pollTimeoutMs?: number;
    /** 红灯详细证据暂不可得时的跨请求重试间隔。不与状态轮询
     * 共用：采集 artifacts 较重，默认每 3 分钟重试一次。 */
    evidenceRetryMs?: number;
    /** 流水线红灯的修复轮预算(默认 20;0 = 关掉修复环,红灯即留痕请人工)。
     * 每轮 = 一次专职修复会话 + 一次新流水线;耗尽如实停在 verifying。 */
    repairRounds?: number;
    /** 发布检视回复时顺手标"已解决"。默认关——私有网络既有框架的实证
     * (报告 D3):平台文化是"回复归作者,resolve 归检视人",代点
     * 是越权。平台/团队明确允许代点的部署再打开。 */
    resolveDiscussions?: boolean;
    /** 不可自动修复的质量工具名单(toolkit 的 UNFIXABLE_TOOLS 对齐,
     * 如 ["SuperChecker"]):CODECHECK 红灯全部来自这些工具时不派发修复
     * 会话,直接如实等人——派了也是白烧一轮(2026-08-28 对比报告)。
     * 判定要有 tool 证据且全体命中才生效,拿不准照常派发修复。 */
    unfixableTools?: string[];
  };
  /** 环境预热编译专员(观测旁路)。**缺席即不启用**——serve/pilot 在
   * 隔离模式下显式开启;隐式默认开曾把 prepushIntegration 的 linear
   * 剧本搅乱(预热会话偷吃场景),测试形态必须零意外会话。runner 是
   * 测试注入口,生产走编码容器里的独立 Pi 会话。 */
  warmup?: {
    enabled?: boolean;
    runner?: WarmupRunner;
    /** 专员会话墙钟预算,超时如实记 infrastructure_failure(默认 25 分钟)。 */
    attemptTimeoutMs?: number;
  };
  /** 上传 Skill 的固定调用；runner 仅用于执行器替换和定向测试。 */
  codecheck?: { runner?: CodecheckRunner };
  /** 按需调用的 Cloud-native 编译/UT Agent；enabled 仅表示能力可用，
   * 不在交付前自动执行。Agent/责任人主动请求时使用独立 Pi 会话；
   * 基线预热由 warmup 独立启用，二者结果不互相替代。 */
  prepush?: {
    enabled?: boolean;
    runner?: PrePushRunner;
    /** 编译属于重资源动作，和普通 Agent 并发分开计数。默认只放行一单，
     * 避免同一台私有网络宿主被多个 Maven/C++ 进程瞬间打满。 */
    buildSlots?: number;
    /** 单次 prepush Agent 的墙钟预算。命令各自有 timeout 仍不够：模型可
     * 在多个失败命令之间无限换策略。普通仓默认 30 分钟，含 C++ 的仓库
     * 默认 60 分钟；超时明确收口并销毁 attempt 容器。 */
    attemptTimeoutMs?: number;
    /** Maven/CMake/Make 等重型构建的单命令预算。模型给出的更短 timeout
     * 会被提升到这里，避免已知慢仓被随手填的 600 秒截断。普通仓默认
     * 20 分钟，含 C++ 的仓库默认 45 分钟。 */
    buildCommandTimeoutMs?: number;
  };
  /** DTS 日志/换库/回滚的部署适配器。缺席时问题单仍可按手填材料完成
   * 诊断和代码交付，绝不能因为尚未接内部环境系统而卡死。 */
  /** 审批链接的前缀(通知里带的 URL),如 http://host:port。 */
  linkBase?: string;
  /** PostgreSQL 投影(主 spec §11):看板/审计/恢复引导的读侧。
   * 纯旁路——写失败不改流程,不配则一切照旧(文件即真相)。 */
  projection?: PgProjection;
  /** @deprecated 上下文由 CloudSession 按容量主动管理；保留旧调用参数兼容。 */
  compactEveryEvents?: number;
  /** 容器隔离(设计文档):bash 命令进任务专属容器执行,镜像按
   * 试点仓选。容器起不来任务如实 failed,不静默降级回宿主。
   * volumes = 额外挂载,"宿主:容器" 形状;
   * memory/cpus/user = 资源限额与身份映射,不配即不限。 */
  isolation?: {
    image: string;
    volumes?: string[];
    /** 构建缓存宿主根目录。平台按仓库 URL 的哈希自动分区，绝不让
     * Maven/npm/ccache 在无关业务仓之间共享同一份可写缓存。 */
    cacheRoot?: string;
    memory?: string;
    cpus?: string;
    user?: string;
    pidsLimit?: number;
    labels?: Record<string, string>;
    readOnlyRoot?: boolean;
    tmpfsHome?: string | false;
    tmpfsTmp?: string | false;
    network?: string;
    environment?: NodeJS.ProcessEnv;
    forwardEnvironment?: readonly string[];
    stopGraceSeconds?: number;
    managementTimeoutMs?: number;
    /** Docker CLI 注入口，仅供无 daemon 单测和受控运行时适配。 */
    runner?: DockerRunner;
    /** 窄测试/运行时适配注入口。生产不配置时始终使用 TaskContainer；
     * 结构化接口让测试能证明普通会话与 prepush 都没有宿主 Bash 回退。 */
    containerFactory?: TaskContainerFactory;
  };
  /** 提交信息规范(部署级一句话,进每个会话的开场)。
   *
   * **业务提交的格式权威在内核**(`[<单号>][feat|fix]描述`,内核门禁
   * 直接 block),平台 pre-receive 钩子的正则是它的超集,天然兼容
   * ——这个旗子不是用来改写内核规则的,配成别的格式只会让 agent 写出
   * 内核当场拒收的信息(反例见部署手册)。
   *
   * 它存在是为了内核管不到的那部分:合并提交(冲突修复产生、由宿主
   * 直接推送)、revert、或某些仓额外要求的前缀——平台钩子照样会按
   * 正则拒收 push,而那时代码早写完了,重来一遍纯浪费。 */
  commitConvention?: string;
  /** 运行时设置覆盖(管理页):并发/修复轮/轮询/通知/模型网关。
   * 部署配置是底,这层是热改;各消费点即时读,生效边界见 settings.ts。 */
  settings?: RuntimeSettings;
  /** System credential fallback for read-only component source fetches only. */
  platformGitCredential?: () => { username: string; password: string } | undefined;
  /** 按任务归属人取个人 Git 凭据(serve 接 LocalAuth.gitCredential)。
   * 有凭据→只在宿主 clone/push 的短生命周期 helper 中使用；Agent
   * 目录与仓库配置永远不落 token/helper。没有→维持部署级访问方式
   * (服务账号/开放私有网络)。 */
  gitCredential?: (
    account?: string,
  ) => { username: string; password: string; email?: string } | undefined;
  /** 个人模型网关查询口(ADR-0068,serve 接 LocalAuth.personalModels):
   *  按任务归属人现取其自配的模型接入,配齐则名下任务的主模型调用
   *  整体走它;缺席/未配=undefined,走平台网关。 */
  personalModels?: (account?: string) => ModelsSettings | undefined;
  personalThinkingLevel?: (account?: string) => ThinkingLevel;
  /** 月光模式(免审批)查询口:按任务归属人现读现判(serve 接
   * LocalAuth.moonlightEnabled)。开着时该用户任务的人工节点由
   * 系统代答放行,答复里写明预授权与复盘要求;随时可开可关。 */
  moonlight?: (account?: string) => boolean;
  /** 跨仓委派的服务端就绪校验。生产接 LocalAuth 的窄视图；测试/纯
   * 会话形态可缺席，保持既有 TaskService 单元测试不依赖账号库。 */
  collaborationAssigneeReadiness?: (
    account: string,
  ) => { ready: boolean; missing: string[] };
  log?: (message: string) => void;
  /** 服务日志环形缓冲的读口(serve 注入)。诊断包用它切最近日志;
   * 缺席时诊断包只是少一节,采集本身照常。 */
  recentLog?: () => string[];
}

export interface TaskCommandContainer {
  readonly name?: string;
  readonly isAlive?: boolean;
  readonly hasActiveProcesses?: boolean;
  readonly lastCommandAt?: number;
  /** 真 Docker 后端在 start 后提供；测试/私有执行器可不实现。 */
  readonly metadata?: TaskContainerMetadata;
  readonly diagnostics?: TaskContainer["diagnostics"];
  start(): Promise<void>;
  exec(
    command: string,
    cwd: string,
    options: {
      onData: (data: Buffer) => void;
      signal?: AbortSignal;
      timeout?: number;
      env?: NodeJS.ProcessEnv;
    },
  ): Promise<{ exitCode: number | null }>;
  stop(): Promise<void>;
}

export interface TaskContainerFactoryInput {
  image: string;
  workspace: string;
  name: string;
  log?: (message: string) => void;
  volumes: string[];
  limits: TaskContainerLimits;
  options: TaskContainerOptions;
}

export type TaskContainerFactory = (
  input: TaskContainerFactoryInput,
) => TaskCommandContainer;

export type SystemCheckStatus = "ok" | "warning" | "error";

export interface SystemCheckItem {
  key: string;
  label: string;
  status: SystemCheckStatus;
  detail: string;
  suggestion?: string;
}

export interface SystemCheckResult {
  checked_at: string;
  overall: SystemCheckStatus;
  items: SystemCheckItem[];
  knowledge_index?: KnowledgeIndexHealth;
}
