import { statSync } from "node:fs";
import type { HostHooks } from "./sessionDriver.ts";
import type { Annotation } from "./annotations.ts";
import { agentReviewAnnotations } from "./feedbackPolicy.ts";

function reviewFileVersion(path: string): string | undefined {
  try {
    const stat = statSync(path, { bigint: true });
    if (stat.isFile()) return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
  }
  return undefined;
}

/** 文件回执的实时投影，不登记人工验收，也不提前结束内核反馈批次。 */
export function withLiveReviewReceipts(base: HostHooks | undefined, options: {
  current(): boolean;
  list(): Annotation[];
  files: readonly [annotations: string, receipts: string];
  batch?(): readonly string[] | undefined;
  consume(): Promise<string | undefined>;
  log(message: string): void;
}): HostHooks {
  let chain: Promise<unknown> = Promise.resolve();
  let observed = "";
  let refreshedVersion: string | undefined;
  let refreshedBatch: readonly string[] | undefined;
  let notice: string | undefined;
  let currentNote: string | undefined;
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work);
    chain = next.catch(() => undefined);
    return next;
  };
  async function refresh() {
    if (!options.current()) { notice = undefined; currentNote = undefined; return; }
    const annotations = reviewFileVersion(options.files[0]);
    const receipts = annotations === "missing" ? "missing" : reviewFileVersion(options.files[1]);
    const version = annotations && receipts ? `${annotations}/${receipts}` : undefined;
    const batch = options.batch?.();
    if (version !== undefined && version === refreshedVersion && batch === refreshedBatch) return;
    const error = await options.consume();
    if (!options.current()) { notice = undefined; currentNote = undefined; return; }
    const items = agentReviewAnnotations(options.list());
    // 记录读取前版本。如果读取时作者又改了意见或本次新登记了回执，
    // 下次会重新核对。举卡、收口和推送仍直接读原件。
    refreshedVersion = version;
    refreshedBatch = batch;
    const answered = items.filter((a) => a.response?.revision === (a.rework ?? 0));
    const fixed = answered.filter((a) => a.response?.outcome === "fixed");
    const signature = JSON.stringify([error, items.map((a) => [a.id, a.rework, a.response])]);
    currentNote = answered.length ? `宿主已登记 ${answered.length} 条本轮回应，其中 ${fixed.length} 条有修改，尚有 ${items.length - answered.length} 条待答复。`
      + "current 中的反馈清单保留原始意见和来源 SHA。按责任人的当前目标继续，意见由责任人验收。"
      + "需要提前发布已提交的改动时可用 task_control push。凭据和传输由宿主管理，已推送的同一提交无需再推。" : undefined;
    if (error) currentNote = [currentNote, `部分回执未登记：${error}；已登记的有效回应保留，请只补正有问题的回执。`].filter(Boolean).join("\n");
    if (signature !== observed) {
      observed = signature;
      notice = currentNote;
      if (notice) options.log(notice);
    }
  }
  return {
    preTool: (event) => serial(async () => {
      await refresh();
      return base?.preTool?.(event);
    }),
    postTool: (event) => serial(async () => {
      const result = await base?.postTool?.(event);
      await refresh();
      return result;
    }),
    toolResultNote: (tool) => serial(async () => {
      await refresh();
      const baseNote = await base?.toolResultNote?.(tool);
      const readsCurrent = tool.name === "Bash"
        && /\bcurrent\b/.test(String(tool.input.command ?? ""));
      const message = notice ?? (readsCurrent ? currentNote : undefined);
      notice = undefined;
      return [baseNote, message].filter(Boolean).join("\n\n") || undefined;
    }),
    flush: async () => { await chain; await base?.flush?.(); },
  };
}
