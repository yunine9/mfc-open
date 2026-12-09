import type { IssueTokenUsage } from "../api";

type TokenRow = { id: string; token_usage?: IssueTokenUsage };
type TokenBucket = { sessions: number; input: number; output: number };

export function aggregateIssueTokenUsage(rows: readonly TokenRow[]) {
  const seen = new Set<string>();
  const bucket = (): TokenBucket => ({ sessions: 0, input: 0, output: 0 });
  const result = { sessions: 0, available: 0, pending: 0, unavailable: 0,
    actual: bucket(), estimated: bucket(), rough: bucket() };
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    result.sessions += 1;
    const usage = row.token_usage;
    if (usage?.actual || usage?.estimated) result.available += 1;
    else if (usage?.history_status !== "pending") result.unavailable += 1;
    if (!usage) continue;
    if (usage.history_status === "pending") result.pending += 1;
    if (usage.actual) {
      result.actual.sessions += 1;
      result.actual.input += usage.actual.input_tokens;
      result.actual.output += usage.actual.output_tokens;
    }
    if (usage.estimated) {
      const target = usage.estimated.comparable ? result.estimated : result.rough;
      target.sessions += 1;
      target.input += usage.estimated.input_tokens;
      target.output += usage.estimated.output_tokens;
    }
  }
  return result;
}

export type IssueTokenTotals = ReturnType<typeof aggregateIssueTokenUsage>;

export function groupIssueTokenUsage<T extends TokenRow>(rows: readonly T[], keyOf: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return new Map([...groups].map(([key, group]) => [key, aggregateIssueTokenUsage(group)]));
}
