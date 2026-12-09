import { formatModelFailure, modelFailureFromBody } from "./modelFailure.ts";

const EVENT_BOUNDARY = /\r?\n\r?\n|\r\r/;
const MAX_BUFFERED_EVENT = 1024 * 1024;

export function sseEventData(frame: string): unknown {
  const data = frame.split(/\r\n|\r|\n/).filter(line => line.startsWith("data:"))
    .map(line => line.slice(5).replace(/^ /, "")).join("\n");
  try { return JSON.parse(data); } catch { return undefined; }
}

/** SDK 在 HTTP 200 SSE 错误上只留下 message。把原始诊断字段放进 message，
 * 使任务事件仍能保留它们；正常文本、工具调用和 usage 帧原样通过。 */
export function preserveOpenAIStreamErrors(response: Response): Response {
  if (!response.ok || !response.body
    || !response.headers.get("content-type")?.includes("text/event-stream")) return response;
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let pending = "";
  let oversized = false;
  function rewrite(frame: string): string {
    const data = sseEventData(frame) as { error?: Record<string, unknown> } | undefined;
    if (!data?.error) return frame;
    const failure = modelFailureFromBody(data, response.status);
    if (!failure) return frame;
    const otherLines = frame.split(/\r\n|\r|\n/).filter(line => !line.startsWith("data:"));
    return [...otherLines, `data: ${JSON.stringify({ ...data,
      error: { ...data.error, message: formatModelFailure(failure) } })}`].join("\n");
  }
  const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      pending += decoder.decode(chunk, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = EVENT_BOUNDARY.exec(pending))) {
        const frame = pending.slice(0, boundary.index);
        controller.enqueue(encoder.encode((oversized ? frame : rewrite(frame)) + boundary[0]));
        pending = pending.slice(boundary.index + boundary[0].length);
        oversized = false;
      }
      // 超大帧直接通过；保留末尾字符以识别跨网络分块的事件分隔符。
      if (pending.length > MAX_BUFFERED_EVENT) {
        let cut = pending.length - 3;
        if (/[\uD800-\uDBFF]/.test(pending[cut - 1])) cut--;
        controller.enqueue(encoder.encode(pending.slice(0, cut)));
        pending = pending.slice(cut);
        oversized = true;
      }
    },
    flush(controller) {
      pending += decoder.decode();
      if (pending) controller.enqueue(encoder.encode(oversized ? pending : rewrite(pending)));
    },
  }));
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(stream, { status: response.status, statusText: response.statusText, headers });
}
