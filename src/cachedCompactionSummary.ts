import type { AgentSession, ModelRuntime } from "@earendil-works/pi-coding-agent";

type Message = AgentSession["agent"]["state"]["messages"][number];
type SummaryRequest = {
  session: AgentSession;
  messages: Message[];
  instructions: string;
  maxTokens: number;
  available: number;
  estimate: (value: Message) => number;
  signal: AbortSignal;
  complete: (context: Parameters<ModelRuntime["completeSimple"]>[1], options: NonNullable<Parameters<ModelRuntime["completeSimple"]>[2]>) => ReturnType<ModelRuntime["completeSimple"]>;
  log: (message: string) => void;
};

function onlyLocalTools(payload: unknown, api: string, active: Set<string>): boolean {
  const tools = (payload as { tools?: { type?: string; name?: string; function?: { name?: string } }[] })?.tools;
  return tools === undefined || Array.isArray(tools) && tools.every(tool => {
    if (!tool) return false;
    if (api === "openai-completions") return tool.type === "function" && active.has(tool.function?.name ?? "");
    return (!tool.type || tool.type === "custom") && active.has(tool.name ?? "");
  });
}

/** 主请求的前缀保持原样，最后追加一次交接要求。只有合法的纯文本回复才作为摘要。 */
export async function cachedCompactionSummary({ session, messages, instructions, maxTokens, available,
  estimate, signal, complete, log }: SummaryRequest): Promise<string | undefined> {
  const model = session.model!;
  const last = messages.findLastIndex(message => message.role === "assistant");
  const previous = messages[last];
  if (!["anthropic-messages", "openai-completions"].includes(model.api) || previous?.role !== "assistant"
      || previous.stopReason !== "toolUse" || previous.api !== model.api || previous.provider !== model.provider || previous.model !== model.id
      || !previous.usage || previous.usage.input + previous.usage.cacheRead + previous.usage.cacheWrite < 1024) return;
  const instruction: Message = { role: "user", timestamp: Date.now(), content: instructions
    + "\n这是平台仅针对这一次回复的整理要求。后续 Agent 可继续使用工具。不要把本条规则记作任务约束。"
    + `只输出 <handoff>交接正文</handoff>，控制在约 ${Math.floor(maxTokens * 0.4)} tokens。` };
  if (estimate(instruction) + maxTokens > available) return;

  // 上次请求之后刚产生的无签名思考可以略去。更早的思考或签名需要改写前缀，沿用原摘要路径。
  const tailThoughts = previous.content.filter(block => block.type === "thinking");
  if (tailThoughts.some(block => block.thinkingSignature || block.redacted)
      || messages.slice(0, last).some(message => message.role === "assistant" && message.content.some(block => block.type === "thinking"))) return;
  const live = messages.slice();
  if (tailThoughts.length) live[last] = { ...previous, content: previous.content.filter(block => block.type !== "thinking") };
  try {
    // Pi 在 system 消息中声明工具。使用主请求的转换、会话 ID 和工具选择，让网关复用已有缓存。
    const wire = await session.agent.convertToLlm([...live, instruction]);
    const level = session.thinkingLevel;
    const active = new Set(session.getActiveToolNames());
    const result = await complete({ messages: wire }, {
      sessionId: session.agent.sessionId, reasoning: level === "off" ? undefined : level,
      thinkingBudgets: session.agent.thinkingBudgets, transport: session.agent.transport,
      onPayload: async (payload, selected) => {
        const body = await session.agent.onPayload?.(payload, selected) ?? payload;
        if (!onlyLocalTools(body, model.api, active)) throw new Error("摘要请求包含服务端工具");
        return body;
      }, maxTokens, signal, maxRetries: 0,
    });
    const text = result.content.flatMap(block => block.type === "text" ? [block.text] : []).join("\n").trim();
    const note = /^<handoff>([\s\S]+)<\/handoff>$/.exec(text)?.[1].trim();
    if (result.stopReason === "stop" && !result.content.some(block => block.type === "toolCall")
        && note && note.length >= 32 && !/<\/?handoff>/.test(note)) {
      log(`沿主请求生成交接摘要，网关报告读取缓存 ${result.usage.cacheRead} tokens`);
      return note;
    }
  } catch {
    signal.throwIfAborted();
  }
  log("沿主请求生成摘要未取得完整交接，继续按分段方式整理。");
}
