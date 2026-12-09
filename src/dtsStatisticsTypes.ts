export interface DtsStatisticsTicket {
  ticket: string;
  title: string;
  status?: string;
  created_at: string;
  module?: string;
}

export type DtsPlatformOutcome = "solved" | "completed" | "terminated" | "ongoing" | "failed" | "archived";

export interface DtsPlatformTicket {
  id: string;
  module?: string;
  module_id?: string;
  excluded?: true;
  outcome: DtsPlatformOutcome;
}

export type DtsSessionProjection<T extends { state: string }> = Omit<T, "state" | "concluded_at"> & {
  state: T["state"] | "unsettled";
  concluded_at?: string;
  implementation_account?: string;
  module_key?: string;
};

export interface DtsStatisticsMeasure {
  total?: number;
  platform?: number;
  solved?: number;
}

export interface DtsStatisticsCounts extends DtsStatisticsMeasure {
  member_count: number;
  collected_members: number;
  stale_members: number;
}

export interface DtsStatisticsModule extends DtsStatisticsMeasure {
  key: string;
  name: string;
}

export interface DtsStatisticsMember extends DtsStatisticsCounts {
  account: string;
  name: string;
  group_names: string[];
  collected_at?: string;
  warning?: string;
}

export interface DtsStatisticsGroup extends DtsStatisticsCounts {
  id: string;
  name: string;
}

export interface DtsStatisticsStatus {
  available: boolean;
  collecting: boolean;
  collected_at?: string;
  warning?: string;
}

export interface DtsStatisticsReport<T extends { state: string } = { state: string }> extends DtsStatisticsStatus {
  can_refresh: boolean;
  groups: Array<{ id: string; name: string }>;
  by_group: DtsStatisticsGroup[];
  members: DtsStatisticsMember[];
  modules: DtsStatisticsModule[];
  summary: DtsStatisticsCounts;
  sessions?: { rows: DtsSessionProjection<T>[]; threshold_percent: number };
}

export interface DtsStatisticsDetail extends DtsStatisticsTicket {
  issue_id?: string;
  outcome?: DtsPlatformOutcome;
}

export type DtsStatisticsCategory = "platform" | "outside";

export interface DtsStatisticsDetailPage {
  tickets: DtsStatisticsDetail[];
  total: number;
  snapshot_at?: string;
}
