export type ThinkingLevel = "low" | "medium" | "high";

export const DEFAULT_THINKING_LEVEL: ThinkingLevel = "medium";

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
  return value === "low" || value === "medium" || value === "high";
}

export function resolveThinkingLevel(explicit: unknown, fallback?: unknown): ThinkingLevel {
  if (isThinkingLevel(explicit)) return explicit;
  return isThinkingLevel(fallback) ? fallback : DEFAULT_THINKING_LEVEL;
}
