import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Annotation } from "./annotations.ts";
import { parseWorkspaceReviewReceipts } from "./feedbackPolicy.ts";
import { TaskControlError } from "./errors.ts";
import type { CloudSession, Outcome } from "./sessionDriver.ts";
import { DiagramRenderingUnavailableError, verifyDiagramReceipts } from "./taskDiagramCheck.ts";

class DocumentReviewOutputError extends TaskControlError {}

/** 文档会话共用逐条回执校验；只核对身份和格式，改动范围交给人检视。 */
export function parseDocumentReviewReceipts(raw: string, annotations: Annotation[]) {
  let rows: unknown;
  try { rows = JSON.parse(raw.trim()); }
  catch { throw new DocumentReviewOutputError("receipts.json 不是合法 JSON，请使用只包含本批回执的 JSON 数组"); }
  const byId = new Map(annotations.map((item) => [item.id, item]));
  const entries = Array.isArray(rows) ? rows : (rows as { receipts?: unknown } | null)?.receipts;
  if (!Array.isArray(entries)) throw new DocumentReviewOutputError("receipts.json 缺少逐条结果数组");
  const withRevision = entries.map((row) => {
    if (!row || typeof row !== "object") return row;
    const item = row as Record<string, unknown>;
    const target = byId.get(String(item.annotation_id ?? ""));
    return item.revision === undefined && target
      ? { ...item, revision: target.rework ?? 0 } : item;
  });
  const parsed = parseWorkspaceReviewReceipts(withRevision, annotations);
  const facts = [
    parsed.missing_ids.length ? `缺少 ${parsed.missing_ids.join("、")}` : "",
    parsed.unexpected_ids.length ? `多出 ${parsed.unexpected_ids.join("、")}` : "",
    ...parsed.errors,
  ].filter(Boolean);
  if (facts.length) throw new DocumentReviewOutputError(`逐条回执不完整：${facts.join("；")}`);
  return parsed.receipts;
}

function readReviewFile(directory: string, file: string, maxBytes?: number): string {
  const path = join(directory, file);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) throw new DocumentReviewOutputError(`缺少 ${file}，请在当前工作目录补齐`);
  if (!stat.isFile()) throw new DocumentReviewOutputError(`${file} 必须是普通文件`);
  if (maxBytes !== undefined && stat.size > maxBytes) {
    throw new DocumentReviewOutputError(`${file} 超过 ${maxBytes / 1024} KiB，请缩短后重新保存`);
  }
  const bytes = readFileSync(path);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new DocumentReviewOutputError(`${file} 不是有效 UTF-8，请按 UTF-8 重新保存`); }
}

export async function readDocumentReviewDraft(input: {
  directory: string;
  document: string;
  annotations: Annotation[];
  receiptLimit: number;
  documentLimit?: number;
  original?: string;
  signal?: AbortSignal;
}) {
  const { directory, document, annotations, receiptLimit, documentLimit, original, signal } = input;
  const after = readReviewFile(directory, document, documentLimit);
  if (original === undefined && !after.trim()) throw new DocumentReviewOutputError(`${document} 没有正文，请补齐正文`);
  const receipts = annotations.length
    ? parseDocumentReviewReceipts(readReviewFile(directory, "receipts.json", receiptLimit), annotations)
    : [];
  if (original !== undefined) {
    const fixed = receipts.some(receipt => receipt.outcome === "fixed");
    if (fixed && after === original) {
      throw new DocumentReviewOutputError(`${document} 与原文相同，但回执标记为 fixed。请落实对应修改，或按实际情况改为未落实或需澄清`);
    }
    if (!fixed && after !== original) {
      throw new DocumentReviewOutputError(`${document} 已有修改，但回执未指出哪条意见已落实。请补充相应结果；如果修改并非本轮意见要求，请撤掉这部分修改`);
    }
  }
  try { await verifyDiagramReceipts(annotations, receipts, () => after, signal); }
  catch (error) {
    signal?.throwIfAborted();
    if (error instanceof DiagramRenderingUnavailableError) throw error;
    throw new DocumentReviewOutputError(error instanceof Error ? error.message : String(error));
  }
  return { after, receipts };
}

export async function finishDocumentReview<T>(
  driver: Pick<CloudSession, "continueWith">, outcome: Outcome, assertCurrent: () => void,
  readDraft: () => Promise<T>, document: string,
): Promise<T> {
  let previousError: string | undefined;
  for (let corrections = 0; ; corrections++) {
    assertCurrent();
    if (outcome.status !== "turn_finished") {
      throw new TaskControlError(`文档修改会话未完成：${outcome.detail ?? outcome.reason ?? outcome.status}`);
    }
    try {
      const draft = await readDraft();
      assertCurrent();
      return draft;
    } catch (error) {
      if (!(error instanceof DocumentReviewOutputError) || corrections >= 2 || error.message === previousError) throw error;
      assertCurrent();
      previousError = error.message;
      outcome = await driver.continueWith([
        `文档暂未发布。请检查当前草稿并按以下原因补正：${error.message}`,
        `保留 ${document} 中已完成的修改和有效回执。只补缺项；需要修正文或图时，仅修改报错对应的内容。完成后结束本轮。`,
      ].join("\n\n"));
    }
  }
}
