import type { AuxiliaryRepository } from "./taskRepositories.ts";
import type { RequirementDependency, RequirementProjectionRepository, RequirementRepositoryAssessment } from "./requirementProjection.ts";
import type { TicketCorrection } from "./ticketCorrection.ts";
import type { DeliveryReportView } from "./deliverySummary.ts";
import type { DependencyAdjustment } from "./dependencyScheduling.ts";
import type { TaskDeliverySummary } from "./taskDeliverySummary.ts";
import type { ExecutionPlan } from "./executionPlan.ts";
import type { WorkflowExecutionProfileV2 } from "./workflowDefinition.ts";
import type { RequirementDocumentMeta } from "./requirementDocument.ts";
import type { NotifyRecord } from "./notifier.ts";
import type { WaitingRecord } from "./humanGate.ts";
import type { FeedbackRecord } from "./feedbackStore.ts";
import type { SelectedRepositorySkill } from "./repositorySkillRuntime.ts";
import type { SelectedBusinessModule } from "./businessModuleRuntime.ts";
import type { RepositoryProfile } from "./repositoryProfiles.ts";
import type { TaskKnowledgeUsage } from "./knowledgeTrace.ts";
import type { HostSkillShelfEntry } from "./hostSkillShelf.ts";
import type { TaskContinuation, TaskDeliveryHistory } from "./taskContinuation.ts";
import type { TaskTokenUsage } from "./tokenUsage.ts";
import type { TaskFocus } from "./taskFocus.ts";

export type TaskStatus =
  | "queued"
  | "running"
  | "pausing"
  | "paused"
  | "waiting_for_human"
  | "coordinating"   // 跨仓主任务已拆单，等待子任务完成或取消
  | "completed"
  | "verifying"      // MR 已建,权威流水线未过(主 spec §10:不能标完成)
  | "await_merge"    // 流水线通过,等待人工合入;系统不自动合并
  | "canceled"
  | "failed";

/** prepush 领域台账之外的进程活性投影。它只回答当前 serve 是否真的
 * 持有执行权，不写进 task.json，也不能被当作验证结论。 */
export type PrePushRuntimeState =
  | "running"
  | "recovering"
  | "interrupted"
  | "stopped"
  | "idle";

export interface TaskDeletionResult {
  id: string;
  deleted: true;
  local_task: boolean;
  projection_task: boolean;
  reviews_removed: number;
  notifications_removed: number;
}

export interface TaskProgress {
  /** 与内核现场看板同源的展示阶段；这里只镜像，不参与流程判定。 */
  phases: string[];
  current_index: number;
  current_phase: string;
  /** 内核步骤稳定 ID，仅供宿主读取 flow.json 契约；step 是给人看的标题，
   * 两者不可混用（标题可本地化，也可能随文案迭代变化）。 */
  step_id?: string;
  step?: string;
  revision?: number;
  /** build 内的非门禁观察事件；不改变阶段、不参与完成判定。 */
  milestone?: {
    task_id: string;
    title: string;
    event: "started" | "completed" | "blocked";
    reason?: string;
  };
}

/** 数据契约由 requirementProjection 定义；子任务实时状态由宿主补充。 */
export interface RequirementRepository extends RequirementProjectionRepository {
  /** 父任务读侧投影的子任务实时状态；不写回 Chain 产物。 */
  task_status?: TaskStatus;
  current_phase?: string;
}

/** 分析中的初始仓库节点只是候选占位。只有 projection_state=ready 才是
 * Agent 根据代码事实生成、可以拿来拆任务的模块依赖图。 */
export interface RequirementGraph {
  stage: "analysis" | "confirmed";
  projection_state?: "pending" | "ready" | "invalid";
  projection_error?: string;
  /** Story（旧版 CHAIN）与机读图共同携带的修订号；二者不一致时禁止拆单。 */
  plan_revision?: string;
  /** 新建分析任务必须使用强同步契约；存量任务缺席时先兼容展示，
   * 一旦产物发生返工就要求升级。 */
  sync_required?: boolean;
  /** Agent 在图文件里声明的设计文档原文摘要，由宿主按真实字节复核。 */
  chain_sha256?: string;
  /** 新分析用 Story；缺席为历史 CHAIN。摘要沿用旧字段以兼容已保存快照。 */
  source_document?: "story.md" | "chain";
  /** 宿主对 requirement-graph.json 原文计算的摘要，用来阻止同 revision
   * 偷换任一份产物；这是当前草稿的投影账，不要求 Agent 写入图文件。
   * 是否已经送审不能由这个字段判断：页面轮询也会刷新草稿投影。 */
  projection_sha256?: string;
  /** 真正展示给人检视时封存的版本。Agent 运行中可以在同一 revision
   * 内反复完善草稿；一旦举出最终方案确认卡，这份快照就不可改写。 */
  review_snapshot?: {
    waiting_id: string;
    plan_revision: string;
    chain_sha256: string;
    projection_sha256: string;
    sealed_at: string;
  };
  /** 已经送审过的修订号。打回后必须使用新号，不能回收旧号冒充新稿。 */
  reviewed_plan_revisions?: string[];
  repository_assessments?: RequirementRepositoryAssessment[];
  repositories: RequirementRepository[];
  dependencies: RequirementDependency[];
}

export interface CrossRepositoryUpdate {
  id: string;
  parent_task_id: string;
  source_task_id: string;
  source_repository?: string;
  author: string;
  text: string;
  target_task_ids: string[];
  created_at: string;
}

/** push 前检视的阅读导航。展示本次实际改动，不把历史文件选择变成后续修复边界。 */
export interface PushReviewPresentation {
  kind: "delivery" | "feedback" | "pipeline" | "conflict" | "rework";
  title: string;
  description: string;
  base_sha: string;
  baseline_sha: string;
  head_sha: string;
  has_focused_changes: boolean;
  file_count: number;
  additions: number;
  deletions: number;
  /** 逐行统计不可得的原因(如提交历史与对比基点不连续)。设置时
   * additions/deletions 是占位 0,界面必须显示这句话而不是 +0/−0
   * ——文件数有值、行数假零的混合结果比没有更误导(MFC-040)。 */
  stats_unavailable_reason?: string;
  commits: Array<{ sha: string; subject: string }>;
  /** 完整工作区变化供阅读；committed_paths 是当前已提交的 MR 文件变化。 */
  all_paths: string[];
  committed_paths: string[];
  agent_note?: string;
  verification?: string;
}

/** Agent 在开发中提议拆分(propose_split)留下的事实:为什么、建议怎么切、
 * 在哪个阶段。有它就说明这单是从直接开发转成分析拆分的。 */
export interface SplitEscalation {
  at: string;
  reason: string;
  suggested_units?: string[];
  /** 提议时所处阶段(来自进度镜像,可能没有)。 */
  phase?: string;
  /** pending=卡上等人;split=人选了拆,已转身;declined=人否决,按一个任务干完。 */
  decision: "pending" | "split" | "declined";
  decided_by?: string;
  decided_at?: string;
}

export interface TaskSummary {
  flow_engine?: "ts" | "python";
  agent_engine?: "pi" | "icode";
  main_agent_engine?: "pi" | "icode";
  id: string;
  delivery_report?: DeliveryReportView;
  continuation?: TaskContinuation;
  delivery_history?: TaskDeliveryHistory[];
  delivery_generation?: string;
  delivery_started_at?: string;
  /** 仅供本地 UI 场景库冻结状态；必须同时显式开启
   * MAE_FLOW_UI_FIXTURE_MODE，正式任务永远不会写入。 */
  ui_fixture?: true;
  /** 扫读标题:需求原文仍完整保留在 requirement。旧任务缺席时由读侧
   * 从需求首行生成,不要求迁移现场文件。 */
  title?: string;
  requirement: string;
  /** 新下单是否必须经人工确认才进入需求分析。旧任务缺席时不补卡，
   * 避免升级后把已在途任务突然挂起。 */
  requirement_analysis_confirmation_required?: boolean;
  /** 人工明确点击“进入需求分析”的时刻；从这一刻起需求正本锁定。 */
  requirement_analysis_confirmed_at?: string;
  /** 本单落下的记忆条数(含已撤回)。只是个数,让人一眼看到"这单记了
   * 东西";明细走 /tasks/:id/memories。 */
  memories_recorded?: number;
  /** 需求确认阶段由 Agent 串行落实检视意见。人始终只读文档，因此
   * 不需要编辑锁/版本合并；running 时整体确认按钮必须禁用。 */
  requirement_revision?: {
    id: string;
    state: "running" | "failed";
    annotation_ids: string[];
    started_at: string;
    finished_at?: string;
    error?: string;
  };
  /** 已完成的每一轮需求修改:改前全文和 diff 落在工作区
   * requirement-history/,这里只放账目,页面按 id 取对比。 */
  requirement_revisions?: Array<{
    id: string;
    at: string;
    annotation_ids: string[];
    additions: number;
    deletions: number;
  }>;
  /** 用户上传或因过长而转为按段读取的 Markdown 原文。requirement 仍
   * 完整保留用于界面查看；这个字段决定 Agent 是否直接内联全文。 */
  requirement_document?: RequirementDocumentMeta;
  status: TaskStatus;
  /** 执行队列位次(1 起,读侧投影,不落盘):排队的单必须能回答
   * "排到哪了",否则陈旧 detail 会让它看起来像在推进。 */
  queue_position?: number;
  /** 读侧统一投影：只解释当前事实，不参与流程迁移或门禁。 */
  focus?: TaskFocus;
  /** 状态短文案(taskFocus.projectStatusLabel);前端不再按 loop/prepush 自己拼。 */
  status_label?: string;
  /** 机器停了该人上(taskFocus.projectRepairStopped);与 retry 准入同源。 */
  repair_stopped?: boolean;
  waiting?: WaitingRecord & {
    /** 推荐先看的证据面，由内核 approval_subject 或 Cloud 原生分析类型投影。 */
    recommended_view?: "source" | "doc" | "chain" | "diff";
    /** 只读投影：选项会关闭检视，还是进入/留在意见处理步骤。前端据此
     * 提示未闭环意见，不能在 TS 里手写内核步骤分支表。 */
    choice_effects?: Array<{
      key: string;
      answers: string[];
      allows_source_edit: boolean;
      handles_feedback: boolean;
      closes_feedback: boolean;
    }>;
  };
  detail?: string;
  created_at: string;
  /** 任务运营时间:updated_at 是任意任务事实最近变更,last_progress_at
   * 只在状态/阶段推进时变化,领导据此识别“长时间没有有效进展”。 */
  updated_at?: string;
  last_progress_at?: string;
  completed_at?: string;
  /** 模型提供方真实上报的任务级累计与最近一分钟吞吐。主/子/prepush
   * Agent 统一计入；缺席表示网关没有可靠 usage，绝不按字符数估算。 */
  token_usage?: TaskTokenUsage;
  /** 环境预热编译(观测旁路,fail-open):现场就绪后专职会话在编码
   * 容器里编译基线——验环境+焐缓存+沉淀构建入口。收据绑起跑 SHA,
   * 基线红=环境/上游的锅;结果绝不构成交付证据(核销在 prepush+
   * 流水线)。 */
  baseline_build?: {
    status: "running" | "passed" | "failed" | "infrastructure_failure";
    sha: string;
    detail?: string;
    build_command?: string;
    started_at: string;
    finished_at?: string;
  };
  /** 下单事实里的「UT生成方式」镜像。实锤(2026-08-27 私有网络):这个值
   * 原来只活在工作区 .mae-flow.json,私有网络按 task.json 排查 UT skill
   * 为什么没被消费,四个人对着空气找。等于"仓内既有写法"= 没指向
   * 任何团队 Skill(货架为空或命名没命中 UT 模式),skill 不被读是
   * 正确行为不是 bug——这句话必须能在界面上看到。 */
  ut_generation_method?: string;
  workspace: string;
  /** 现场被回收的时刻(ISO)。有值 = 克隆等重货已删,台账还在。
   * 它还是一道闸:恢复时**不许再拿内核状态重新裁决这单**——原件已经
   * 不在了,再量一遍只会把收好口的老单翻成"验证中"甚至重新推分支
   * (同一个坑 settledBeforeContract 已经踩过一次)。 */
  workspace_reclaimed_at?: string;
  /** 小协作平台通知账号(任务创建时填写,主 spec §5.1)。 */
  luban_account?: string;
  /** 待办来源域(小协作平台手机审批展示用):需求任务缺省 requirement;
   * 问题会话等待卡的投影标 issue(卡面称呼「问题 单号 · 会话」)。 */
  origin?: "requirement" | "issue";
  /** 跨仓主任务的共同开发者。主责任人仍由 luban_account 唯一确定；
   * 协作者可参与分析讨论与送出批注，但不能提交最终决定或控制任务。 */
  collaborators?: string[];
  /** 单任务审批方式。缺席=继承个人设置；manual 可压过全局月光模式，
   * moonlight 仅放行本任务。 */
  approval_mode?: "inherit" | "manual" | "moonlight";
  /** 下单时填的交付代码仓;缺席=部署仓(--repo)。记在任务上:
   * 重启续跑同仓不漂移,MR/流水线请求也带它给平台适配层。 */
  repo_url?: string;
  /** 需求影响的全部仓库。repo_url 保留为单仓交付兼容字段。 */
  repositories?: string[];
  /** 需求开发期间由责任人确认加入的独立交付仓。 */
  auxiliary_repositories?: AuxiliaryRepository[];
  /** 首次人工确认的仓库技术画像在下单时固定，后续修改只影响新任务。 */
  repository_profiles?: RepositoryProfile[];
  /** Git 仓库原生 Skill 的固定快照。字段缺席表示尚未进入代码现场；
   * 首次 clone 后只发现 Git 已跟踪内容并立即固化，平台不提供发布、
   * 编辑或知识入库。空数组表示该 commit 没有可用仓内 Skill。 */
  repository_skills?: SelectedRepositorySkill[];
  /** 本任务从团队知识货架固定的 Skill 形态资产；正文位于任务快照，
   * 页面只展示元数据，Agent 仍通过 Skill 索引按需读取。 */
  team_skills?: HostSkillShelfEntry[];
  /** 用户下单时明确选择的业务模块及不可变知识快照。只把标题、摘要、
   * 适用场景和任务内路径目录交给 Agent，正文必须按需读取；模块后来
   * 更新不会改写运行中或历史任务。 */
  business_modules?: SelectedBusinessModule[];
  /** Single requirement ownership for reporting; children read their root parent. */
  business_module?: { id: string; name: string };
  business_module_history?: Array<{ at: string; by: string; from?: { id: string; name: string }; to?: { id: string; name: string } }>;
  /** 任务详情读侧投影：提供/加载/阅读的宿主事实，不参与任务落盘。 */
  knowledge_usage?: TaskKnowledgeUsage;
  /** 持续检视轻量索引；原始事实仍由各来源账本负责。 */
  feedback?: FeedbackRecord[];
  /** 单任务反馈索引不可读时的显式诊断；不得拖垮整个任务列表。 */
  feedback_error?: string;
  /** 多仓时由 Chain 产物投影；单仓时是一个节点的退化图。 */
  requirement_graph?: RequirementGraph;
  /** 单仓先分析拆分。2026-09-03 起下单不再有开关(仓数与勾选都不该决定
   * 拆不拆):它只由 Agent 在开发中 propose_split 置上,或原位重跑沿用。
   * 落盘,重启后 isRequirementAnalysis 判定不变。 */
  requirement_analysis_requested?: boolean;
  split_escalation?: SplitEscalation;
  /** 本任务作为交付单元的负责文件面(仓内相对路径前缀)。交付门禁
   * 据此校验越界;缺席 = 整仓无边界(普通任务/旧现场)。 */
  delivery_scope?: { name: string; paths: string[] };
  /** 主责任人放行过的越界文件(逐文件豁免,落盘)。 */
  delivery_scope_exemptions?: string[];
  /** 确认 Chain 方案后生成的普通仓库交付任务关系。 */
  parent_task_id?: string;
  /** 子任务头部使用的父任务摘要；读侧投影，不复制父任务整份数据。 */
  parent_task?: {
    id: string;
    title?: string;
    ticket?: string;
    status: TaskStatus;
  };
  blocked_by?: string[];
  dependency_adjustments?: DependencyAdjustment[];
  /** 分工后的接口/契约变化回流主任务，并复制给直接相关上下游子任务。 */
  cross_repository_updates?: CrossRepositoryUpdate[];
  /** 交付方式(用户拍板:下单就选好,不让 agent 来问)。取值是**内核
   * flow.json 里 workflow_select 的选项原文**(完整开发/已定位问题修复/
   * 局部修改/处理评审意见),不是宿主自造的词——自造过一次,结果是
   * 卡来了永远对不上、用户在流程里被重复问一遍(2026-08-18 私有网络实测)。
   * 内核仍会举卡(流程规则是内核的,宿主不删它的问题),对得上就自动
   * 交卷(预答,不是代判)。 */
  lane?: string;
  /** 需求/问题单号(REQ/DTS)。下单就给(用户 2026-08-19 拍板),
   * 开场当事实喂给模型——配置确认不再为它开口问。 */
  ticket?: string;
  ticket_correction?: TicketCorrection;
  /** 基线分支,默认 master(同一次拍板)。 */
  baseline?: string;
  product_version?: string;
  /** 下单时选的模型;缺席=跟随服务当前默认(设置层/部署层)。
   * 记在任务上是为了两件事:重启续跑不漂移、页面能说清"谁跑的"。 */
  model_choice?: { provider: string; model: string };
  /** 最近一次主会话启动解析到的网关通道(ADR-0039/0068):platform=
   *  平台网关,personal=归属人的个人网关;beta 是 Beta 网关时期的
   *  历史事实(ADR-0068 退役),读取侧照常兼容。fail-open 回落不回改
   *  本标记;精确消耗看 token_usage 与网关侧账。 */
  model_lane?: "platform" | "personal" | "beta";
  /** 下单时的修复轮预算;缺席=跟随服务当前默认。0=本单关掉修复环。 */
  repair_rounds?: number;
  /** 代码仓执行约定已完成首次解析并固定进 workflow_profile.supplements;
   * 即使仓内没有配置或配置损坏,也要固定这次结果——恢复/重跑不能从
   * 后来变化的仓库文件偷偷换方案。(v1 execution_profile 三字段已随
   * v1 退役删除,2026-08-29 无存量窗口统一。) */
  repository_supplement_resolved?: boolean;
  /** 专业用户选定/定制的结构化工作流。base 与 final 都在下单时固定，
   * 任务只执行 final_snapshot；恢复、修复和历史查看不追随目录升级。 */
  workflow_profile?: WorkflowExecutionProfileV2;
  /** 标准目录暂不可读等非阻断降级；不能静默假装定制已生效。 */
  workflow_profile_warning?: string;
  /** 活方案对拍告警(详情投影时算):内核 stderr 的 ⚠、执行方案里的
   * profile_invalid 诊断、以及"任务定了格但活方案没吃到定格"的失配。
   * 曾经整条链路静默——界面展示创建时定格副本,Agent 实际跑平台默认,
   * 无人被通知(2026-08-30 审计 P0-1)。有值必须标红呈现。 */
  execution_plan_alerts?: string[];
  /** 新任务在创建时固定团队 Skill；旧任务缺席时才兼容读取实时货架。 */
  host_skills_pinned?: boolean;
  host_skill_snapshot_warnings?: string[];
  /** 最近一张待办的通知发送事实(失败标红的依据,不影响流程)。 */
  notify?: Pick<
    NotifyRecord,
    "delivered" | "settled" | "attempts" | "last_error"
  >;
  /** Git 交付事实(§10):MR 链接/状态、流水线结果、或没交付的原因。
   * sha = 流水线绑定的代码版本,也是重启后续轮的锚。 */
  delivery?: TaskDeliverySummary;
  /** 旧版文件选择记录，仅供历史兼容和清理旧 ignore，不再新增或控制提交。 */
  delivery_selection?: {
    paths: string[];
    observed_paths: string[];
    excluded_paths: string[];
    status: "requested" | "confirmed";
    waiting_id: string;
    head: string;
    baseline?: string;
    confirmation_mode?: "human" | "policy";
    confirmation_reason?: string;
    updated_at: string;
  };
  /** 从现场看板的 panel-pulse.js/panel.html 读取的进度摘要。 */
  progress?: TaskProgress;
  /** 内核对当前阶段默认做法的只读解释；不参与状态迁移或完成裁决。 */
  execution_plan?: ExecutionPlan;
  /** 人工控制台账。paused_from 是恢复时的扳道锚点：等待决定、流水线
   * 验证和普通执行的恢复方式不同，不能靠前端猜。 */
  control?: {
    last_action: "pause" | "resume" | "cancel";
    actor: string;
    at: string;
    paused_from?: TaskStatus;
  };
}
