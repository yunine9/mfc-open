export interface IssueListCounts {
  team_waiting: number;
  my_active: number;
}

export const isIssueActive = (status: string): boolean =>
  status !== "archived" && status !== "canceled";

export const isIssueWaiting = (status: string): boolean =>
  status === "waiting_user" || status === "idle";
