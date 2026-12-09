import { completedInRange, validateCompletionRange, type CompletionRange } from "./completionRange.ts";
import { listPlGroups, type ConfigurationPerson } from "./teamConfiguration.ts";
import { effectivePlGroups, type PlGroup } from "./teamConfigurationTypes.ts";
import type { DtsMemberSnapshot } from "./dtsStatisticsCollector.ts";
import type {
  DtsPlatformTicket, DtsStatisticsCounts, DtsStatisticsDetail, DtsStatisticsDetailPage,
  DtsStatisticsGroup, DtsStatisticsMeasure, DtsStatisticsMember, DtsStatisticsModule, DtsStatisticsTicket,
} from "./dtsStatisticsTypes.ts";

export class DtsStatisticsQueryError extends Error {}

export function dtsStatisticsAccounts(groups: PlGroup[]): string[] {
  return [...new Set(groups.flatMap(group => group.members))];
}

interface HandledTicket extends DtsStatisticsTicket {
  account: string;
}

interface TicketStatistics extends HandledTicket {
  platform?: DtsPlatformTicket;
}

interface StatisticsInput {
  dataDir: string;
  people: ConfigurationPerson[];
  readPlatform: (tickets: ReadonlySet<string>) => ReadonlyMap<string, DtsPlatformTicket>;
  snapshots?: Record<string, DtsMemberSnapshot>;
  groupId?: string;
  range: CompletionRange;
}

function measure(tickets: readonly TicketStatistics[]): DtsStatisticsMeasure {
  return {
    total: tickets.length,
    platform: tickets.filter(ticket => ticket.platform).length,
    solved: tickets.filter(ticket => ticket.platform?.outcome === "solved").length,
  };
}

export function dtsTicketsByHandler(snapshots?: Record<string, DtsMemberSnapshot>, range: CompletionRange = {}) {
  const tickets = new Map<string, HandledTicket>();
  const sources = Object.entries(snapshots ?? {}).sort(([, a], [, b]) => (a.collected_at ?? "").localeCompare(b.collected_at ?? ""));
  for (const [account, snapshot] of sources) for (const ticket of snapshot.tickets ?? []) {
    if (completedInRange(ticket.created_at, range)) tickets.set(ticketKey(ticket.ticket), { ...ticket, account });
  }
  return tickets;
}

function platformModuleKey(run?: DtsPlatformTicket): string | undefined {
  if (run?.module_id) return `id:${run.module_id}`;
  return run?.module ? `name:${run.module}` : undefined;
}

export function createDtsStatistics(input: StatisticsInput) {
  try { validateCompletionRange(input.range); }
  catch (error) {
    throw new DtsStatisticsQueryError((error as Error).message.replace("完成日期", "创建日期"));
  }
  const groups = effectivePlGroups(listPlGroups(input.dataDir));
  const group = groups.find(item => item.id === input.groupId);
  if (input.groupId && !group) throw new DtsStatisticsQueryError("PL 组已不存在，请刷新后重新选择");
  const allAccounts = dtsStatisticsAccounts(groups);
  const scopedAccounts = group?.members ?? allAccounts;
  const allowedAccounts = new Set(scopedAccounts);
  const readSnapshot = (account: string) => input.snapshots && Object.hasOwn(input.snapshots, account) ? input.snapshots[account] : undefined;
  const inventory = [...dtsTicketsByHandler(input.snapshots, input.range)].filter(([, ticket]) => allowedAccounts.has(ticket.account));
  const platform = input.readPlatform(new Set(inventory.map(([key]) => key)));
  const ticketsByAccount = new Map(scopedAccounts.map(account => [account, [] as TicketStatistics[]]));
  const scoped: TicketStatistics[] = inventory.map(([key, ticket]) => {
    const run = platform.get(key);
    const row = { ...ticket, platform: run?.excluded ? undefined : run };
    ticketsByAccount.get(row.account)?.push(row);
    return row;
  });
  const ticketsForAccount = (account: string) => ticketsByAccount.get(account) ?? [];
  const names = new Map(input.people.map(person => [person.username, person.display_name]));
  function counts(accounts: string[], tickets: TicketStatistics[]): DtsStatisticsCounts {
    const collected = accounts.filter(account => readSnapshot(account)?.tickets !== undefined);
    return { member_count: accounts.length, collected_members: collected.length,
      stale_members: collected.filter(account => readSnapshot(account)?.warning).length,
      ...(!accounts.length || collected.length ? measure(tickets) : {}) };
  }

  return {
    report() {
      const members: DtsStatisticsMember[] = group ? group.members.map(account => {
        const snapshot = readSnapshot(account);
        return {
          account, name: names.get(account) || account,
          group_names: [group.name],
          collected_at: snapshot?.collected_at, warning: snapshot?.warning,
          ...counts([account], ticketsForAccount(account)),
        };
      }).sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || a.account.localeCompare(b.account)) : [];
      const by_group: DtsStatisticsGroup[] = (group ? [group] : groups).map(({ id, name, members }) =>
        ({ id, name, ...counts(members, members.flatMap(ticketsForAccount)) }));
      const modules = new Map<string, DtsStatisticsModule & { platform: number; solved: number }>();
      if (group) for (const { platform } of scoped) {
        const key = platformModuleKey(platform);
        if (!key || !platform?.module) continue;
        const metric = modules.get(key) ?? { key, name: platform.module, platform: 0, solved: 0 };
        metric.platform++;
        if (platform.outcome === "solved") metric.solved++;
        modules.set(key, metric);
      }
      return { groups: groups.map(({ id, name }) => ({ id, name })), members, by_group,
        modules: [...modules.values()], summary: counts(scopedAccounts, scoped) };
    },

    detail(account?: string, module?: string): DtsStatisticsDetail[] {
      if (!group) throw new DtsStatisticsQueryError("请选择 PL 组");
      return scoped.filter(ticket => (!account || ticket.account === account) && (!module || ticket.platform?.module === module))
        .map(({ platform, account: _account, ...ticket }) =>
          ({ ...ticket, issue_id: platform?.id, outcome: platform?.outcome }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.ticket.localeCompare(b.ticket));
    },

    platformAssignments(): ReadonlyMap<string, { module_key?: string; implementation_account: string }> {
      return new Map(scoped.flatMap(ticket => ticket.platform ? [[ticket.platform.id, {
        module_key: platformModuleKey(ticket.platform), implementation_account: ticket.account,
      }] as const] : []));
    },
  };
}

export function ticketKey(ticket: string): string {
  return ticket.trim().toUpperCase();
}

export function pageDtsStatisticsDetails(tickets: DtsStatisticsDetail[], params: URLSearchParams, snapshotAt?: string): DtsStatisticsDetail[] | DtsStatisticsDetailPage {
  const category = params.get("category");
  if (category !== null && category !== "platform" && category !== "outside") {
    throw new DtsStatisticsQueryError("问题单类别无效");
  }
  const filtered = category === null ? tickets : tickets.filter(ticket => (ticket.issue_id !== undefined) === (category === "platform"));
  const limit = params.get("limit");
  const offset = params.get("offset");
  const snapshot = params.get("snapshot_at");
  if (limit === null && offset === null && snapshot === null) return filtered;
  const start = Number(offset ?? "0"), size = Number(limit ?? "15");
  if (!/^\d+$/.test(offset ?? "0") || !/^\d+$/.test(limit ?? "15") || !Number.isSafeInteger(start) || size < 1 || size > 100) {
    throw new DtsStatisticsQueryError("明细分页参数无效");
  }
  if (snapshot !== null && snapshot !== (snapshotAt ?? "")) {
    throw new DtsStatisticsQueryError("DTS 快照已更新，请重新加载明细");
  }
  return { tickets: filtered.slice(start, start + size), total: filtered.length, snapshot_at: snapshotAt };
}
