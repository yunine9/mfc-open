export type IssueImprovementStatus = "queued" | "running" | "completed" | "failed";

export type IssueImprovementScenario = "human_guided" | "abandoned";

export interface IssueImprovementPolicy {
  enabled: boolean;
  backfill_days: number;
  updated_at?: string;
}

export interface IssueImprovementSummary {
  status: IssueImprovementStatus;
  available: boolean;
  finished_at?: string;
  code_reclaimed?: boolean;
  message?: string;
}

export interface IssueImprovementView extends IssueImprovementSummary {
  started_at: string;
  scenario: IssueImprovementScenario;
}

export interface IssueImprovementReport {
  state?: IssueImprovementView;
  markdown?: string;
}
