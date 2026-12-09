import type { AssistantMessageEventStream, Model, Api, StreamOptions } from "@earendil-works/pi-ai";

export type ModelTimingLog = (sample: {
  at: string;
  request: number;
  session_id?: string;
  provider: string;
  model: string;
  phase: string;
  elapsed_ms: number;
} & Record<string, unknown>) => void;

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

function contentKind(event: unknown): "thinking" | "text" | "tool" | undefined {
  const frame = object(event);
  const delta = object(frame?.delta);
  if (delta?.type === "thinking_delta" && delta.thinking) return "thinking";
  if (delta?.type === "text_delta" && delta.text) return "text";
  if (delta?.type === "input_json_delta" || object(frame?.content_block)?.type === "tool_use") return "tool";
  const choice = Array.isArray(frame?.choices) ? object(frame.choices[0]) : undefined;
  const completion = object(choice?.delta);
  if (completion?.reasoning_content || completion?.reasoning) return "thinking";
  if (completion?.content) return "text";
  if (completion?.tool_calls || completion?.function_call) return "tool";
  if (frame?.type === "response.reasoning_summary_text.delta") return "thinking";
  if (frame?.type === "response.output_text.delta") return "text";
  if (frame?.type === "response.function_call_arguments.delta") return "tool";
}

/** Reads timings and counts only. The original fetch response and stream stay with Pi. */
export function observeModelRequest(
  request: number,
  model: Model<Api>,
  options: StreamOptions & { sessionId?: string },
  fetch: typeof globalThis.fetch,
  log: ModelTimingLog,
) {
  const started = performance.now();
  let attempts = 0;
  let frames = 0;
  let lastFrameMs = 0;
  let maxFrameGapMs = 0;
  let lastProgressMs = 0;
  let thinkingMode: string | undefined;
  const firstContent = new Set<string>();
  const contentFrames = { thinking: 0, text: 0, tool: 0 };
  const record = (phase: string, extra: Record<string, unknown> = {}) => {
    try {
      log({
        at: new Date().toISOString(), request, session_id: options.sessionId,
        provider: model.provider, model: model.id, phase,
        elapsed_ms: Math.round(performance.now() - started), ...extra,
      });
    } catch { /* A diagnostics sink must not disrupt the model request. */ }
  };
  record("stream_started");
  const observedOptions: StreamOptions = {
    ...options,
    onPayload: async (payload, selectedModel) => {
      const replacement = await options.onPayload?.(payload, selectedModel);
      const type = object(object(replacement === undefined ? payload : replacement)?.thinking)?.type;
      thinkingMode = type === "enabled" || type === "disabled" || type === "adaptive" ? type : undefined;
      return replacement;
    },
    fetch: async (input, init) => {
      const attempt = ++attempts;
      const sent = performance.now();
      record("http_started", {
        attempt, thinking_mode: thinkingMode, body_bytes: typeof init?.body === "string" ? Buffer.byteLength(init.body) : undefined,
      });
      try {
        const response = await fetch(input, init);
        record("http_headers", {
          attempt, status: response.status, wait_ms: Math.round(performance.now() - sent),
        });
        return response;
      } catch (error) {
        record("http_failed", {
          attempt, wait_ms: Math.round(performance.now() - sent),
          aborted: options.signal?.aborted || init?.signal?.aborted || false,
        });
        throw error;
      }
    },
    onProviderStreamEvent: (frame, selectedModel) => {
      const elapsed = Math.round(performance.now() - started);
      if (++frames === 1) record("first_stream_event");
      else maxFrameGapMs = Math.max(maxFrameGapMs, elapsed - lastFrameMs);
      lastFrameMs = elapsed;
      const kind = contentKind(frame);
      if (kind) {
        contentFrames[kind]++;
        if (!firstContent.has(kind)) {
          firstContent.add(kind);
          record("first_content", { kind });
        }
      }
      if (elapsed - lastProgressMs >= 30_000) {
        lastProgressMs = elapsed;
        record("stream_progress", { frames, ...contentFrames });
      }
      return options.onProviderStreamEvent?.(frame, selectedModel);
    },
  };
  return {
    options: observedOptions,
    follow(stream: AssistantMessageEventStream): void {
      void stream.result().then(message => {
        record("stream_finished", {
          attempts, frames, last_frame_ms: frames ? lastFrameMs : undefined, max_frame_gap_ms: maxFrameGapMs,
          ...contentFrames,
          stop_reason: message.stopReason, input_tokens: message.usage?.input,
          cache_read_tokens: message.usage?.cacheRead, output_tokens: message.usage?.output,
        });
      }, () => record("stream_failed", { attempts, frames }));
    },
    failed(): void { record("stream_failed", { attempts, frames }); },
  };
}
