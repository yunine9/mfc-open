import { nextDeliveryQueryRetry, type DeliveryQueryRetry } from "./deliveryQueryRetry.ts";
import { readTaskPipelineRun, unchangedPipelineFacts } from "./pipelineHandoff.ts";
import type { PipelineCallBase } from "./pipelineClient.ts";
import type { TaskSummary } from "./taskSummary.ts";

/** 只观察指定提交。编码会话换代不撤销旁路监听；停止条件由宿主掌握。
 * 空查询、查询失败和真实 running 分开，不重复触发、不使用旧 SHA 结果。
 * 终态如何处理由宿主决定：提前验证只更新事实，正式交付才派发修复/核销。 */
export async function watchTaskPipeline(options: {
  call(): PipelineCallBase & { sha: string };
  interval: number;
  immediately?: boolean;
  current(): boolean;
  summary: TaskSummary;
  observed(observation: Awaited<ReturnType<typeof readTaskPipelineRun>>): Promise<boolean>;
  unavailable(error: unknown, retry: DeliveryQueryRetry): boolean | void;
  deadline?: number;
}): Promise<void> {
  let delay = options.immediately ? 0 : options.interval;
  let retry: DeliveryQueryRetry | undefined;
  let lastError: unknown;
  let unchanged = () => true;
  const deadline = options.deadline;
  while (options.current()) {
    const remaining = (deadline ?? Infinity) - Date.now();
    const wait = Math.min(delay, remaining);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait).unref());
    delay = options.interval;
    if (!options.current()) return;
    if (!unchanged()) retry = undefined;
    if (retry && deadline !== undefined && Date.now() >= deadline) {
      options.unavailable(lastError, retry);
      return;
    }
    let observation: Awaited<ReturnType<typeof readTaskPipelineRun>>;
    unchanged = unchangedPipelineFacts(options.summary);
    try {
      const call = options.call();
      // 恢复时即使期限已过也查一次终态，给这最后一次查询最多一秒。
      const budget = deadline === undefined ? Infinity : Math.max(1_000, deadline - Date.now());
      observation = await readTaskPipelineRun({ ...call, timeoutMs: Math.min(call.timeoutMs ?? 30_000, budget) });
    } catch (error) {
      if (!options.current()) return;
      if (!unchanged()) {
        retry = undefined;
        continue;
      }
      lastError = error;
      retry = nextDeliveryQueryRetry(retry, options.interval);
      if (options.unavailable(error, retry)) return;
      unchanged = unchangedPipelineFacts(options.summary); // 第一次失败可能刚显示了“正在重试”。
      delay = Math.max(0, Math.min(retry.nextAt, deadline ?? Infinity) - Date.now());
      continue;
    }
    retry = undefined;
    if (!options.current()) return; // 请求期间发生换提交/暂停/取消，迟到结果不接管新现场。
    if (!unchanged()) continue;
    if (await options.observed(observation)) return;
  }
}
