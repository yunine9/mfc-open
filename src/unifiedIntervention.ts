import { TASK_REQUIREMENT_ARTIFACT, REQUIREMENT_GRAPH_ARTIFACT, type Annotation } from "./annotations.ts";

import type { ICodeInterventionAttempt } from "./icodeInterventionDelivery.ts";

export type InterventionMode = "queue" | "immediate";

export interface QueuedInterventionItem {
  id: string;
  text: string;
  display: string;
  annotation_ids: string[];
  icode_attempt?: ICodeInterventionAttempt;
  annotation_versions: Array<{ id: string; revision: number; note: string }>;
  references?: string[];
  owner_text?: string;
  created_at: string;
  actor: string;
}

/** 插话里的 @ 知识引用(前端只传结构化标识,内容由服务端解析注入)。 */
export interface SteerKnowledgeReference {
  kind: "skill" | "business";
  /** kind=skill:团队 Skill 目录名。 */
  directory?: string;
  /** kind=business:业务模块与资产标识。 */
  module_id?: string;
  asset_id?: string;
}

export interface UnifiedInterventionRequest {
  text?: string;
  annotation_ids?: string[];
  mode?: InterventionMode;
  references?: SteerKnowledgeReference[];
}

export interface UnifiedInterventionResult {
  delivered: "immediate" | "queued" | "decision_reply" | "woke_session";
  sent_annotation_ids: string[];
  queued_count: number;
  message: string;
}

const STAGE_LABELS: Record<string, string> = {
  analysis: "需求分析",
  grill: "澄清需求",
  open: "定规格",
  story: "写设计",
  build: "写代码",
  publish: "发布与验证",
  review: "检视与验证",
  ci_repair: "流水线修复",
  feedback_triage: "检视意见处理",
  close: "交付收尾",
};

function locationTag(item: Annotation): string {
  if (item.artifact === TASK_REQUIREMENT_ARTIFACT || item.file === TASK_REQUIREMENT_ARTIFACT) {
    return item.line > 0 ? `需求原文:${item.line}` : "需求原文";
  }
  if (item.artifact === REQUIREMENT_GRAPH_ARTIFACT || item.file === REQUIREMENT_GRAPH_ARTIFACT) {
    return "需求架构图";
  }
  if (item.line === 0 && item.artifact.startsWith("__stage_review__:")) {
    return "整体意见";
  }
  const file = item.file || item.artifact;
  if (item.line > 0) {
    return item.line_end && item.line_end > item.line
      ? `${file}:${item.line}-${item.line_end}`
      : `${file}:${item.line}`;
  }
  return file;
}

function inlineText(raw: string): string {
  return raw.trim().replace(/\r\n|[\r\n\u2028\u2029]/g, " ");
}

/**
 * 极简 1 行批注格式：只给 ID、精准文件位置与用户要求，绝不灌大段代码/文档上下文。
 * iCode 自身具备 read_file，按需精准读取对应行即可。
 */
export function formatCompactAnnotationLine(item: Annotation): string {
  const loc = locationTag(item);
  const note = item.note.replace(/\s+/g, " ").trim() || "(未填写具体说明)";
  const revision = item.rework ?? 0;
  const id = revision > 0 ? `${item.id}@r${revision}` : item.id;
  const context = (item.agent_context?.revision ?? 0) === revision
    ? inlineText(item.agent_context?.text ?? "") : undefined;
  const answers = (item.clarifications ?? []).filter(entry => entry.answer?.trim()).map(entry =>
    `（追问记录：Agent 问「${inlineText(entry.question)}」→ 用户答复「${inlineText(entry.answer!)}」[r${entry.revision ?? 0}]）`).join("");
  const imgHint = item.images?.length
    ? ` (附图: ${item.images.map((img) => img.path).join(", ")})`
    : "";
  const mrHint = item.external_review ? ` [MR #${item.external_review.discussion_id}]` : "";
  return `- [${id}] ${loc}${mrHint} → ${note}${context ? `（责任人补充：${context}）` : ""}${answers}${imgHint}`;
}

/**
 * 生成供前端输入框预填充/预览的可编辑草稿正文（人可自由增删改后再发）。
 */
export function draftTextFromAnnotations(annotations: readonly Annotation[]): string {
  return annotations.map(formatCompactAnnotationLine).join("\n");
}

/**
 * 拼装最终送入主 iCode 会话的消息正文：
 * - 纯插话（无批注）：原封不动透传用户文字，不包多余外壳。
 * - 带批注：保留用户自由编辑的正文；若有未写进正文的已勾选批注则以 1 行/条补全，
 *   并在末尾附一句极简主线回归提示，让 Agent 逐条调用 task_feedback_reply 后自然回到当前阶段。
 */
export function buildInterventionPrompt(input: {
  text: string;
  annotations: readonly Annotation[];
  formattedAnnotations?: string;
  stage?: string;
  explicitReject?: boolean;
}): string {
  const userText = input.text.trim();
  const inline = userText.split("\n");
  const missingAnnotations = (input.formattedAnnotations ?? draftTextFromAnnotations(input.annotations))
    .split("\n").filter(line => line && !inline.some(text => text.includes(line)));

  const parts: string[] = [];
  if (input.explicitReject) {
    parts.push("暂不通过当前确认，请先按以下意见调整：");
  }
  if (userText) {
    parts.push(userText);
  }
  if (missingAnnotations.length) {
    parts.push(missingAnnotations.join("\n"));
  }

  if (input.annotations.length > 0) {
    const stageName = input.stage ? STAGE_LABELS[input.stage] ?? input.stage : "";
    const returnHint = input.explicitReject
      ? "全部处理完后重新发起本阶段确认"
      : stageName
        ? `全部处理完后继续当前阶段（${stageName}）的工作`
        : "全部处理完后回到当前主线继续推进";
    parts.push(
      `以上 ${input.annotations.length} 条检视意见请逐条处理，每条完成后调用 \`task_feedback_reply\`（填 annotation_id、outcome 和 summary）登记；${returnHint}。`,
    );
    if (input.annotations.some(item => (item.rework ?? 0) > 0)) {
      parts.push("回复返工意见时，请保留 annotation_id 中的 @rN，或在 revision 参数填写实际处理的版本号。");
    }
  }

  return parts.join("\n\n");
}
