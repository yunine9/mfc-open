import { readNativeSessionState } from "./icodeMutationsAdapter.ts";
import type { QueuedInterventionItem } from "./unifiedIntervention.ts";

export interface ICodeInterventionAttempt {
  session_id: string;
  token: string;
  kind?: "prompt";
}

export const interventionWireText = (text: string, token: string) => `${text}\n\n（消息编号 ${token}）`;

export function interruptionReceipt(item: QueuedInterventionItem) {
  return { text: item.text, via: "interrupt", intervention_id: item.id, display: item.display,
    ...(item.references?.length ? { references: item.references } : {}) };
}

export function consumedICodeInterventions(items: readonly QueuedInterventionItem[], agentDir: string): QueuedInterventionItem[] {
  const perSession = new Map<string, { injected: Set<string>; prompts: string[] }>();
  return items.filter(item => {
    const attempt = item.icode_attempt;
    if (!attempt) return false;
    let consumed = perSession.get(attempt.session_id);
    if (!consumed) {
      const state = readNativeSessionState(attempt.session_id, agentDir);
      const messages: unknown[] = [
        ...(Array.isArray(state?.messages) ? state.messages : []),
        ...(Array.isArray(state?.compressed_msgs) ? state.compressed_msgs : []).flatMap(block =>
          Array.isArray(block?.messages) ? block.messages : []),
      ];
      consumed = { injected: new Set(), prompts: [] };
      for (const value of messages) {
        const message = value as { role?: string; additional_properties?: { _injected?: boolean };
          contents?: Array<{ type?: string; text?: string }> } | null;
        if (message?.role !== "user" || !Array.isArray(message.contents)) continue;
        const text = message.contents.filter(part => part?.type === "text").map(part => part.text ?? "").join("");
        if (message.additional_properties?._injected === true) consumed.injected.add(text);
        else consumed.prompts.push(text);
      }
      perSession.set(attempt.session_id, consumed);
    }
    const wire = interventionWireText(item.text, attempt.token);
    return attempt.kind === "prompt"
      ? consumed.prompts.some(prompt => `\n\n${prompt}\n\n`.includes(`\n\n${wire}\n\n`))
      : consumed.injected.has(wire);
  });
}
