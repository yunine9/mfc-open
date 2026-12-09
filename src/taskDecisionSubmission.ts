import type { WaitingRecord } from "./humanGate.ts";
import { REQUIREMENT_GRAPH_APPROVE, confirmsRequirementGraph } from "./requirementDecisionContract.ts";
import { TaskControlError, NotFoundError } from "./errors.ts";

export type DeliveryCompileAction = "rerun" | "skip";

/** 所有审批入口共用的决定契约。
 *
 * selected_options 只承载内核选项原文；free_responses 承载开放题答案或
 * 选择题的补充说明，永远不参与流程分支匹配。decision/answers/notes 仅
 * 保留给旧调用方兼容，进入 HumanGate 前仍会执行同样的菜单校验。 */
export interface DecisionSubmission {
  /** 页面看到的待办身份。只靠 state_version=1 无法区分两张先后生成的
   * 卡，也无法在任务概要已推进后识别同一次网络重试。 */
  waiting_id?: string;
  state_version: number;
  selected_options?: Record<string, string>;
  free_responses?: Record<string, string>;
  comment?: string;
  decision?: string;
  answers?: Record<string, string>;
  notes?: string;
  annotation_ids?: string[];
  repository_skill_catalog_token?: string;
  selected_repository_skill_ids?: string[];
  /** Chain 确认与逐仓委派同一次乐观锁提交，键是需求图 repository.id。 */
  repository_assignees?: Record<string, string>;
  /** Chain 拆单时逐仓固定的 AR/REQ 单号；默认值由页面带入父任务单号。 */
  repository_tickets?: Record<string, string>;
  /** 兼容旧客户端请求去重；不再按路径选择修改提交。 */
  delivery_paths?: string[];
  /** 兼容旧客户端请求去重；不再根据文件选择发起编译。 */
  delivery_compile_action?: DeliveryCompileAction;
  /** 操作人(HTTP 层从登录会话注入,自动交卷不填)。只入审计账,
   * 不参与请求指纹——同内容的网络重试无论谁发都幂等。 */
  actor?: string;
}

export function normalizeDecisionSubmission(
  waiting: WaitingRecord,
  input: DecisionSubmission,
): {
  decision: string;
  answers: Record<string, string>;
  notes?: string;
} {
  const questions = (((waiting.question as {
    questions?: unknown;
  } | undefined)?.questions) ?? []) as Array<{
    question?: unknown;
    options?: unknown;
  }>;
  const menu = questions.map((item) => ({
    question: String(item?.question ?? "").trim(),
    options: Array.isArray(item?.options)
      ? item.options.map(String).map((value) => value.trim()).filter(Boolean)
      : [],
  })).filter((item) => item.question);
  // 升级前已打开的卡仍可提交旧确认串；仅在卡片提供规范确认选项时兼容。
  const matchesOption = (options: string[], answer: string) => options.includes(answer)
    || (options.includes(REQUIREMENT_GRAPH_APPROVE) && confirmsRequirementGraph(answer));
  const usesStructuredContract = input.selected_options !== undefined
    || input.free_responses !== undefined
    || input.comment !== undefined;
  const answers: Record<string, string> = {};
  const notes = [input.comment, input.notes]
    .map((value) => String(value ?? "").trim()).filter(Boolean);

  if (usesStructuredContract) {
    const selected = input.selected_options ?? {};
    const free = input.free_responses ?? {};
    const known = new Set(menu.map((item) => item.question));
    for (const key of [...Object.keys(selected), ...Object.keys(free)]) {
      if (!known.has(key)) {
        throw new TaskControlError(`决定包含未知问题：${key}`);
      }
    }
    for (const item of menu) {
      const selectedOption = String(selected[item.question] ?? "").trim();
      const freeResponse = String(free[item.question] ?? "").trim();
      const optional = /可忽略|若上题|如无|可跳过|可不填/.test(item.question);
      if (item.options.length) {
        if (selectedOption) {
          if (!matchesOption(item.options, selectedOption)) {
            throw new TaskControlError(
              `“${item.question}”必须选择卡片中的结构化选项，不能把自由说明当作流程分支`,
            );
          }
          answers[item.question] = selectedOption;
        }
        if (freeResponse) {
          if (selectedOption) {
            notes.push(`问题“${item.question}”的补充说明：${freeResponse}`);
          } else {
            // 模型给出的选项可能不完备。强迫用户任选一个再补充会把
            // 错误分支写进内核收据；没有选项时，自由回复就是主答案。
            answers[item.question] = freeResponse;
          }
        }
        if (!selectedOption && !freeResponse && !optional) {
          throw new TaskControlError(
            `“${item.question}”尚未选择选项或填写自定义答复`);
        }
      } else {
        if (selectedOption) {
          throw new TaskControlError(`“${item.question}”是开放题，不接受结构化选项`);
        }
        if (freeResponse) answers[item.question] = freeResponse;
        if (!freeResponse && !optional) {
          throw new TaskControlError(`“${item.question}”尚未填写开放题答案`);
        }
      }
    }
  } else if (input.answers && Object.keys(input.answers).length) {
    Object.assign(answers, input.answers);
    for (const item of menu) {
      const value = String(answers[item.question] ?? "").trim();
      if (value && item.options.length && !matchesOption(item.options, value)) {
        throw new TaskControlError(
          `“${item.question}”必须选择卡片中的结构化选项；自由说明请使用 comment`,
        );
      }
    }
  }

  let decision = String(
    input.decision ?? Object.values(answers).join("\n"),
  ).trim();
  if (!usesStructuredContract && menu.length > 1) {
    for (const item of menu) {
      if (/可忽略|若上题|如无|可跳过|可不填/.test(item.question)) continue;
      if (!String(answers[item.question] ?? "").trim()) {
        throw new TaskControlError(`“${item.question}”尚未填写决定`);
      }
    }
  }
  if (!Object.keys(answers).length && decision && menu.length === 1
      && menu[0].options.length && !matchesOption(menu[0].options, decision)) {
    throw new TaskControlError(
      `“${menu[0].question}”必须选择卡片中的结构化选项；自由说明请使用 comment`,
    );
  }
  if (!decision && Object.keys(answers).length) {
    decision = Object.values(answers).join("\n").trim();
  }
  if (!decision) {
    throw new NotFoundError(
      "决定不能为空：选择题请提交 selected_options，开放题请提交 free_responses",
    );
  }
  return {
    decision,
    answers,
    notes: notes.length ? notes.join("\n\n") : undefined,
  };
}
