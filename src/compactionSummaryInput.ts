import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { ImageContent, TextContent, ThinkingContent, ToolCall } from "@earendil-works/pi-ai";

type SummaryInput = AgentSession["agent"]["state"]["messages"][number]
  | { role: "user"; content: string };

function historicalContent(content: string | readonly (TextContent | ImageContent | ThinkingContent | ToolCall)[]) {
  if (typeof content === "string") return content;
  return content.flatMap((block): Array<TextContent | ToolCall> => {
    switch (block.type) {
      case "text": return [{ type: "text", text: block.text }];
      case "image": return [{ type: "text", text: "[图片内容见原会话]" }];
      case "toolCall": return [{ type: "toolCall", id: block.id, name: block.name,
        arguments: block.arguments, ...(block.namespace ? { namespace: block.namespace } : {}) }];
      default: return [];
    }
  });
}

/** 摘要只接收历史对话与工具事实，原生会话仍保留完整记录。 */
export function renderCompactionSummaryInput(message: SummaryInput): string | undefined {
  const { role } = message;
  switch (role) {
    case "user":
      return JSON.stringify({ role, content: historicalContent(message.content) });
    case "assistant": {
      if (message.stopReason === "error" || message.stopReason === "aborted") return;
      const content = historicalContent(message.content);
      if (!content.length) return;
      return JSON.stringify({ role, content, stopReason: message.stopReason });
    }
    case "toolResult":
      return JSON.stringify({ role, toolCallId: message.toolCallId, toolName: message.toolName,
        isError: message.isError, content: historicalContent(message.content) });
    case "system":
      return JSON.stringify({ role, content: historicalContent(message.content), sections: message.sections,
        toolsAdded: message.toolsAdded?.map(tool => tool.name), toolsRemoved: message.toolsRemoved?.map(tool => tool.name) });
    case "custom":
      return JSON.stringify({ role, customType: message.customType, content: historicalContent(message.content) });
    case "branchSummary":
    case "compactionSummary":
      return JSON.stringify({ role, summary: message.summary });
    case "bashExecution":
      if (message.excludeFromContext) return;
      return JSON.stringify({ role, command: message.command, output: message.output, exitCode: message.exitCode,
        cancelled: message.cancelled, truncated: message.truncated,
        fullOutputPath: message.truncated ? message.fullOutputPath : undefined });
  }
}
