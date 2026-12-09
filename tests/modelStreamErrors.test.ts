import assert from "node:assert/strict";
import { test } from "node:test";
import { preserveOpenAIStreamErrors, sseEventData } from "../src/modelStreamErrors.ts";
import { parseModelFailure } from "../src/modelFailure.ts";

function response(chunks: Uint8Array[], onCancel?: () => void): Response {
  return new Response(new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk) controller.enqueue(chunk);
      else if (!onCancel) controller.close();
    },
    cancel() { onCancel?.(); },
  }), { headers: { "content-type": "text/event-stream" } });
}

test("UTF-8、CRLF、多行 SSE 数据跨任意网络分块时仍保留错误字段", async () => {
  const body = 'event: error\r\ndata: {"error":\r\ndata: {"type":"invalid_request_error", "code":"unsupported_role", "message":"不支持 developer"}}\r\n\r\n';
  const chunks = [...new TextEncoder().encode(body)].map(byte => new Uint8Array([byte]));
  const result = await preserveOpenAIStreamErrors(response(chunks)).text();
  const parsed = sseEventData(result) as any;
  assert.deepEqual(parseModelFailure(parsed.error.message), {
    type: "invalid_request_error", code: "unsupported_role", message: "不支持 developer", http_status: 200,
  });
});

test("正常文本、工具参数、usage 与非 JSON 帧保持原样", async () => {
  const body = ': ping\n\ndata: {"choices":[{"delta":{"content":"正常"}}]}\n\n'
    + 'data: {"choices":[{"delta":{"tool_calls":[{"function":{"arguments":"{}"}}]}}]}\n\n'
    + 'data: {"usage":{"completion_tokens":3}}\n\ndata: [DONE]\n\n';
  const bytes = new TextEncoder().encode(body);
  const result = await preserveOpenAIStreamErrors(response([bytes.slice(0, 53), bytes.slice(53)])).text();
  assert.equal(result, body);
});

test("取消消费时也取消底层 SSE 请求", { timeout: 1000 }, async () => {
  let onCancelled!: () => void;
  const cancelled = new Promise<void>(resolve => { onCancelled = resolve; });
  const result = preserveOpenAIStreamErrors(response([new TextEncoder().encode(': ping\n\n')], () => onCancelled()));
  const reader = result.body!.getReader();
  await reader.read();
  await reader.cancel();
  await cancelled;
});

test("超大正常帧原样通过，后续错误帧仍可识别", async () => {
  const first = 'data: {"text":"' + "a".repeat(1024 * 1024) + "🧪xy";
  const ending = '"}\r\n\r\n';
  const error = 'data: {"error":{"type":"server_error","message":"failed"}}\n\n';
  const encode = (s: string) => new TextEncoder().encode(s);
  const result = await preserveOpenAIStreamErrors(response([encode(first), encode(ending + error)])).text();
  assert.ok(result.startsWith(first + ending));
  const parsed = sseEventData(result.slice((first + ending).length)) as any;
  assert.equal(parseModelFailure(parsed.error.message)?.type, "server_error");
});

test("HTTP 非成功响应留给 SDK 保留状态与错误正文", async () => {
  const original = new Response('{"error":{"type":"server_error","message":"failed"}}', { status: 500 });
  assert.equal(preserveOpenAIStreamErrors(original), original);
});
