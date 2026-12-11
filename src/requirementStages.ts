export type TsRequirementStep =
  | "grill"
  | "open"
  | "story"
  | "build"
  | "external_verify"
  | "delivery_watch"
  | "feedback_triage"
  | "end";

export interface TsStepSpec {
  readonly id: TsRequirementStep;
  readonly title: string;
  readonly phase: string;
  readonly terminal?: boolean;
  readonly humanDecision?: boolean;
  readonly allowedNext: readonly TsRequirementStep[];
}

/** 宿主与工作台共用的需求阶段。 */
export const TS_REQUIREMENT_STAGES: Record<TsRequirementStep, TsStepSpec> = {
  grill: {
    id: "grill",
    title: "代码勘察与需求澄清",
    phase: "澄清需求",
    allowedNext: ["open"],
  },
  open: {
    id: "open",
    title: "Spec定义与业务确认",
    phase: "定规格",
    humanDecision: true,
    allowedNext: ["story"],
  },
  story: {
    id: "story",
    title: "Story架构与实施设计确认",
    phase: "写设计",
    humanDecision: true,
    allowedNext: ["build", "open"],
  },
  build: {
    id: "build",
    title: "编码、单测与设计一致性检视",
    phase: "写代码",
    allowedNext: ["external_verify", "story", "open"],
  },
  external_verify: {
    id: "external_verify",
    title: "确认并推送工作分支",
    phase: "检视与验证",
    allowedNext: ["delivery_watch", "feedback_triage", "story", "open", "end"],
  },
  delivery_watch: {
    id: "delivery_watch",
    title: "持续检视与等待合入",
    phase: "检视与验证",
    allowedNext: ["external_verify", "feedback_triage", "story", "open", "end"],
  },
  feedback_triage: {
    id: "feedback_triage",
    title: "反馈修复与回执闭环",
    phase: "检视与验证",
    allowedNext: ["external_verify", "delivery_watch", "story", "open"],
  },
  end: {
    id: "end",
    title: "交付完成",
    phase: "已推送",
    terminal: true,
    allowedNext: [],
  },
};

export const TS_REQUIREMENT_PHASE_NAMES = ["启动", "澄清需求", "定规格", "写设计", "写代码", "检视与验证", "已推送"] as const;

export const requirementPhaseCatalog = {
  phases: TS_REQUIREMENT_PHASE_NAMES.map(name => ({
    name,
    steps: name === "启动" ? ["branch_create"] : Object.values(TS_REQUIREMENT_STAGES)
      .filter(stage => stage.phase === name).map<string>(stage => stage.id),
  })),
  placeholders: {
    queued: TS_REQUIREMENT_PHASE_NAMES[0],
    analysis: TS_REQUIREMENT_STAGES.grill.phase,
    delivering: TS_REQUIREMENT_STAGES.build.phase,
    terminal: TS_REQUIREMENT_STAGES.end.phase,
  },
};
