import { defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { STAGE_REVIEW_PREFIX } from "./reviewDecisionContract.ts";
import type { Annotation } from "./annotations.ts";
import type { WorkspaceReviewReceipt } from "./feedbackPolicy.ts";
import { createKnowledgeDiagramChecker, knowledgeDiagramBlocks } from "./domainKnowledgeDiagrams.ts";

type ReadDocument = (artifact: string) => string | undefined | Promise<string | undefined>;
type Receipt = Pick<WorkspaceReviewReceipt, "annotation_id" | "outcome" | "summary" | "evidence">;

export const TASK_DIAGRAM_GUIDANCE = "处理 PlantUML 出图问题时，用 task_diagram_check 读取正在修改的文档，按返回的行号和错误修改，再检查同一份文档。实际出图后才回复已修复。";

export class DiagramRenderingUnavailableError extends Error {}

async function checkDocument(artifact: string, text: string | undefined, signal?: AbortSignal, cacheDir?: string, diagramIndex?: number) {
  if (text === undefined) throw new Error(`未找到待验证文档：${artifact}`);
  const report = await createKnowledgeDiagramChecker({ signal: signal ?? new AbortController().signal, cacheDir, workbench: true })(text, diagramIndex);
  if (!report.total) throw new Error(`${artifact} 未找到可渲染的 PlantUML 图`);
  const failure = report.diagrams.find(diagram => diagram.status !== "valid");
  if (failure) {
    const line = failure.error_line ?? failure.line;
    const detail = `${artifact}:${line} 第 ${failure.index} 张图${failure.error_line ? "" : "（图块起始位置）"}：${failure.error}`;
    if (failure.status === "unavailable") throw new DiagramRenderingUnavailableError(detail);
    throw new Error(detail);
  }
  return `${artifact}：${report.total} 张 PlantUML 图渲染通过。`;
}

export function taskDiagramTool(read: ReadDocument, cacheDir?: string) {
  return defineTool({
    name: "task_diagram_check", label: "验证文档中的 PlantUML 图",
    description: "用工作台的渲染器检查当前任务文档。可填工作台材料名、批注给出的工作文件名或 .mae-flow-work 下的文档路径，返回文档行号及渲染结果。",
    parameters: Type.Object({ artifact: Type.String() }),
    execute: async (_id: string, input: { artifact: string }, signal?: AbortSignal) => {
      try {
        const text = /\.json$/i.test(input.artifact.trim())
          ? "task_diagram_check 仅用于检查 Markdown 文档中的 PlantUML 图；JSON 架构语义文件落盘后由宿主自动编译校验。"
          : await checkDocument(input.artifact, await read(input.artifact), signal, cacheDir);
        return { content: [{ type: "text" as const, text }], details: {} };
      } catch (error) {
        return { content: [{ type: "text" as const, text: String(error) }], details: {}, isError: true };
      }
    },
  });
}

export function fixedDocumentReceipt(item: Annotation, receipt: Receipt): boolean {
  return receipt.outcome === "fixed" && item.kind === "doc";
}

/** 图上只写“这里不对”时，用圈选位置识别；文档其他段落的普通意见不要求出图。 */
async function verifyReviewDocument(artifact: string, item: Annotation, receipt: Receipt, read: ReadDocument, signal?: AbortSignal, cacheDir?: string) {
  const text = [item.note, item.owner_reply?.text, item.quote, item.anchor, receipt.summary].join("\n");
  const context = [item.context_before, item.context_after].join("\n");
  const explicit = /plant\s*uml|@startuml/i.test(text) || /PlantUML 判定这段源码有语法错误/i.test(context);
  const mentionsDiagram = /图.{0,12}(?:渲染|语法|报错|不对|不出|打不开|不显示)|(?:无法|不能|错误).{0,6}(?:出图|渲染)|diagram.{0,15}(?:error|render)/i.test(text);
  let before: string | undefined;
  try { before = await read(artifact); }
  catch (error) {
    if (explicit || mentionsDiagram) throw error;
    return;
  }
  const blocks = knowledgeDiagramBlocks(before ?? "");
  const touched = blocks.filter(block => item.line <= block.line + block.source.split("\n").length
    && (item.line_end ?? item.line) >= block.line - 1);
  if (!explicit && !touched.length && !(mentionsDiagram && (blocks.length || /@startuml/i.test(context)))) return;
  // 图标题来自圈选时保存的上下文。行号可能随编辑漂移，优先按原图标题定位。
  const titles: string[] = [context, item.quote, item.anchor].join("\n").match(/@startuml[^\S\n]+[^\r\n]+/gi) ?? [];
  const named = blocks.filter(block => titles.some(title => block.source.split("\n").some(line => line.trim() === title.trim())));
  let target = named.length === 1 ? named[0] : undefined;
  if (titles.length && !named.length && blocks.length) {
    const headings = (before ?? "").split(/\r?\n/).flatMap((line, index) => {
      const heading = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
      return heading ? [{ line: index + 1, depth: heading[1]!.length, title: heading[2]! }] : [];
    });
    const heading = headings.find(h => h.title === item.anchor || h.title === item.quote);
    const end = heading && headings.find(h => h.line > heading.line && h.depth <= heading.depth);
    const candidates = heading ? blocks.filter(b => b.line > heading.line && b.line < (end?.line ?? Infinity)) : [];
    if (candidates.length !== 1) throw new Error(`${artifact} 找不到批注对应的图，请保留原图标题以便核对。`);
    target = candidates[0];
  }
  await checkDocument(artifact, before, signal, cacheDir, target ? blocks.indexOf(target) + 1 : undefined);
  if (await read(artifact) !== before) throw new Error(`${artifact} 在渲染期间已修改，请重新验证。`);
}

/** 用批注绑定的文档重新验证，不接受模型提供的示例源码或上一次检查结果。 */
export async function verifyDiagramReceipts(items: Annotation[], receipts: Receipt[], read: ReadDocument, signal?: AbortSignal, cacheDir?: string) {
  for (const receipt of receipts) {
    const item = items.find(candidate => candidate.id === receipt.annotation_id);
    if (!item || !fixedDocumentReceipt(item, receipt)) continue;
    if (item.artifact.startsWith(STAGE_REVIEW_PREFIX)) {
      // 阶段整体意见没有绑定文件，用这条回复列出的实际修改文档定位。
      const files = (receipt.evidence ?? []).flatMap(ref => {
        const match = /^(.+?\.md)(?::\d+(?:[-:]\d+)?)?$/i.exec(ref.trim());
        return match ? [match[1]!] : [];
      });
      if (!files.length && /plant\s*uml/i.test(item.note + receipt.summary)) {
        throw new Error("请在这条整体意见的修改依据中填写 PlantUML 所在文档及行号");
      }
      for (const file of new Set(files)) await verifyReviewDocument(file, item, receipt, read, signal, cacheDir);
    } else await verifyReviewDocument(item.artifact, item, receipt, read, signal, cacheDir);
  }
}
