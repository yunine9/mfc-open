import { deliveryMrIid } from "./mrImportTypes.ts";
import { withRemoteReadTimeout } from "./remoteReadTimeout.ts";
import { readJson } from "./jsonBody.ts";
import type { GateItem, GateView } from "./mergeWatch.ts";

/** 错误只读取前 300 字符，响应未结束也有独立的 10 秒预算。 */
export async function readMrFailureBody(response: Response, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  const reader = response.body?.getReader();
  if (!reader) return "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  const reading = (async () => {
    const decoder = new TextDecoder(); let text = "";
    while (text.length < 300) {
      const part = await reader.read();
      signal?.throwIfAborted();
      if (part.done) return (text + decoder.decode()).slice(0, 300);
      text += decoder.decode(part.value, { stream: true });
    }
    return text.slice(0, 300);
  })();
  try {
    const waits: Promise<string>[] = [reading, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("MR 平台错误正文读取超时（10 秒）")), 10_000);
      timer.unref?.();
    })];
    if (signal) waits.push(new Promise<never>((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
    }));
    return await Promise.race(waits);
  } finally {
    clearTimeout(timer); if (abort) signal!.removeEventListener("abort", abort);
    void reader.cancel().catch(() => undefined);
  }
}

/** 查询指定 MR 的平台事实。监控允许缺失生命周期字段；再次交付必须
 * 严格核对。不可得仍返回 undefined，但失败原因必须交给调用方分类，
 * 不能让一次网络抖动和确定性鉴权错误都变成直接停摆。 */
export async function fetchMrGates(options: {
  platformUrl?: string;
  repo: string;
  headers: Record<string, string>;
  delivery?: { source_branch?: string; target_branch?: string;
    mr_id?: string | number; mr_url?: string };
  requireExisting?: boolean;
  signal?: AbortSignal;
  log?: (error: string) => void;
  onFailure?: (reason: string) => void;
}): Promise<GateView | undefined> {
  const { platformUrl, delivery, requireExisting } = options;
  const failed = (reason: string): undefined => {
    options.log?.(reason);
    options.onFailure?.(reason);
    return undefined;
  };
  if (!platformUrl || !delivery) {
    return failed("交付平台响应不完整：MR 查询缺少平台地址或交付信息");
  }
  if (!requireExisting && (!delivery.source_branch || !delivery.target_branch)) return undefined;
  try {
    const params = new URLSearchParams({ repo: options.repo,
      source_branch: delivery.source_branch ?? "",
      target_branch: delivery.target_branch ?? "" });
    const mr = deliveryMrIid(delivery) ?? delivery.mr_url;
    if (mr) params.set("mr", mr);
    let body;
    try {
      body = await withRemoteReadTimeout(async signal => {
        const response = await fetch(`${platformUrl}/mr/gates?${params}`, { headers: options.headers, signal });
        if (!response.ok) {
          // 502 正文里有适配层带回的 CLI stderr，丢掉只剩状态码无法归因。
          const text = (await readMrFailureBody(response, signal).catch(() => "")).trim();
          signal.throwIfAborted();
          const detail = /\bTimeoutExpired\b|MR 查询超时/.test(text) ? "适配器执行门禁查询超时" : text;
          throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
        }
        return await readJson(response);
      }, 40_000, options.signal);
    } catch (error) {
      if (error instanceof SyntaxError) {
        return failed("交付平台响应不完整：MR 状态响应不是合法 JSON");
      }
      throw error; // Response-body timeout/disconnect is still a transport failure.
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return failed("交付平台响应不完整：MR 状态响应不是对象");
    }
    if (requireExisting && !["opened", "merged", "closed"].includes(body.mr_state)) {
      return failed("交付平台响应不完整：已有 MR 的生命周期状态缺失或无效");
    }
    const gates: GateItem[] = (Array.isArray(body.gates) ? body.gates : [])
      .filter((gate: any) => typeof gate?.name === "string"
        && typeof gate?.passed === "boolean")
      .map((gate: any) => ({ name: gate.name, passed: gate.passed,
        ...(gate.detail ? { detail: String(gate.detail) } : {}) }));
    const mrState = body.mr_state === "merged" || body.mr_state === "closed"
      ? body.mr_state : "opened";
    const sourceSha = typeof body.sha === "string" && body.sha.trim()
      ? body.sha.trim() : undefined;
    return { mrState, gates, ...(sourceSha ? { sourceSha } : {}) };
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") return failed("宿主等待门禁响应超时（TimeoutError）");
    if (error instanceof TypeError && error.message === "fetch failed") return failed("宿主连接交付适配器失败（fetch failed）");
    return failed(error instanceof Error ? error.message : String(error));
  }
}
