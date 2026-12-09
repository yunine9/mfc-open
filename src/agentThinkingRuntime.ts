import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { Model } from "@earendil-works/pi-ai";
import { DEFAULT_THINKING_LEVEL, isThinkingLevel, resolveThinkingLevel, type ThinkingLevel } from "./agentThinking.ts";

type RuntimeModel = Parameters<ModelRuntime["streamSimple"]>[0];
export type TaskAgentThinkingLevel = ThinkingLevel | (() => ThinkingLevel);

export function resolveTaskAgentThinkingLevel(level: TaskAgentThinkingLevel | undefined,
  warn: (message: string) => void): ThinkingLevel {
  let selected: unknown;
  try { selected = typeof level === "function" ? level() : level; }
  catch {
    warn("读取个人思考档位失败，已使用中等档");
    return DEFAULT_THINKING_LEVEL;
  }
  if (isThinkingLevel(selected)) return selected;
  warn("缺少有效的思考档位，已使用中等档");
  return DEFAULT_THINKING_LEVEL;
}

export function supportsTaskAgentThinking(model: RuntimeModel): boolean {
  return model.api === "openai-completions" && /^GLM-5\.3-NN$/i.test(model.id);
}

/** 旧配置只写了模型 ID。用同一份模型能力装配主会话、子会话和压缩请求。 */
export function taskAgentThinkingModel(model: RuntimeModel): RuntimeModel {
  if (!supportsTaskAgentThinking(model)) return model;
  const compat = (model as Model<"openai-completions">).compat;
  const mapping = model.thinkingLevelMap;
  if (model.reasoning && compat?.thinkingFormat === "zai" && compat.supportsReasoningEffort
      && mapping?.low === "low" && mapping.medium === "medium" && mapping.high === "high") return model;
  return { ...model, reasoning: true,
    compat: { ...compat, thinkingFormat: "zai", supportsReasoningEffort: true },
    thinkingLevelMap: { ...mapping, low: "low", medium: "medium", high: "high" },
  };
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function reasoningCount(details: unknown): number | undefined {
  const count = record(details)?.reasoning_tokens;
  if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0) return count;
}

function reasoningFromUsage(value: unknown): number | undefined {
  const usage = record(value);
  return reasoningCount(usage?.output_tokens_details) ?? reasoningCount(usage?.completion_tokens_details);
}

function reasoningTokensIn(chunk: unknown): number | undefined {
  const event = record(chunk);
  if (!event) return undefined;
  const choice = Array.isArray(event.choices) ? record(event.choices[0]) : undefined;
  return reasoningFromUsage(event.usage) ?? reasoningFromUsage(choice?.usage) ?? reasoningFromUsage(event);
}

interface ReasoningUsage {
  thinking_level: ThinkingLevel;
  reasoning_tokens: number | null;
  duration_ms: number;
}

const observedUsage = new WeakMap<object, ReasoningUsage>();

export function taskAgentReasoningUsage(message: unknown): ReasoningUsage | undefined {
  return message && typeof message === "object" ? observedUsage.get(message) : undefined;
}

/** 只包装任务驱动持有的 runtime，知识问答和其他模型沿用原请求。 */
export function installTaskAgentThinking(runtime: ModelRuntime, level: TaskAgentThinkingLevel | undefined,
  warn: (message: string) => void): void {
  const streamSimple = runtime.streamSimple.bind(runtime);
  runtime.streamSimple = (model, context, options) => {
    if (model.api === "anthropic-messages" && model.id.toLowerCase() === "glm-5.3-flash" && !model.reasoning) {
      // Pi 已按关闭档调用，但对 reasoning=false 的模型会省略 thinking。
      // 这个网关在字段缺省时开启思考，需发送实际的关闭值。
      return streamSimple(model, context, {
        ...options,
        onPayload: async (payload, selectedModel) => {
          const replacement = await options?.onPayload?.(payload, selectedModel);
          const body = record(replacement === undefined ? payload : replacement);
          return body && body.thinking === undefined
            ? { ...body, thinking: { type: "disabled" } } : replacement;
        },
      });
    }
    if (!supportsTaskAgentThinking(model)) return streamSimple(model, context, options);
    // Pi 的回合配置可能仍持有启动时的档位。个人设置以每次发请求时的值为准。
    const requested = typeof level === "function" ? resolveTaskAgentThinkingLevel(level, warn)
      : resolveThinkingLevel(options?.reasoning, level);
    const started = performance.now();
    let effort: ThinkingLevel | undefined;
    let reasoningTokens: number | undefined;
    const stream = streamSimple(taskAgentThinkingModel(model), context, {
      ...options,
      reasoning: requested,
      onPayload: async (payload, selectedModel) => {
        const transformed = (await options?.onPayload?.(payload, selectedModel)) ?? payload;
        const body = record(transformed);
        if (!body) throw new Error("GLM-5.3-NN 请求格式异常，无法核对思考档位");
        const thinking = record(body.thinking);
        if (thinking?.type !== "enabled" || !isThinkingLevel(body.reasoning_effort)) {
          warn("GLM-5.3-NN 请求缺少有效的思考档位，已使用中等档");
          effort = DEFAULT_THINKING_LEVEL;
        } else effort = requested;
        if (thinking?.type === "enabled" && body.reasoning_effort === effort) return transformed;
        return { ...body, thinking: { ...thinking, type: "enabled" }, reasoning_effort: effort };
      },
      onProviderStreamEvent: (chunk, selectedModel) => {
        // 网关可能在无 choices 的最后一个 SSE 帧才给累计用量。只取最后一次有效值。
        reasoningTokens = reasoningTokensIn(chunk) ?? reasoningTokens;
        return options?.onProviderStreamEvent?.(chunk, selectedModel);
      },
    });
    const result = stream.result.bind(stream);
    stream.result = async () => {
      const message = await result();
      if (effort && !observedUsage.has(message)) {
        // SDK 把部分网关省略的推理用量写成 0，这里区分未知与实报 0。
        observedUsage.set(message, { thinking_level: effort,
          reasoning_tokens: reasoningTokens ?? null, duration_ms: Math.round(performance.now() - started) });
        if (reasoningTokens === undefined) delete message.usage.reasoning;
        else message.usage.reasoning = reasoningTokens;
      }
      return message;
    };
    return stream;
  };
}
