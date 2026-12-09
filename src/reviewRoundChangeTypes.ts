export interface ReviewChangeFile {
  path: string; label?: string; kind: "code" | "doc"; related: boolean;
  tool?: { eventId: number; session: string; name: string };
  status: "added" | "deleted" | "modified" | "unavailable";
  additions?: number;
  deletions?: number;
}
export interface ReviewChangesResult {
  available: boolean; missingEnd?: boolean; partial?: boolean; recorded?: number; files?: ReviewChangeFile[]; previous?: string; current?: string;
}

export interface PeriodFileStat {
  path: string;
  kind: "code" | "doc";
  label?: string;
  status: ReviewChangeFile["status"];
  additions: number;
  deletions: number;
}

export interface ChangePeriod {
  kind: "agent" | "review";
  id: string;
  at: string;
  label: string;
  title?: string;
  files?: string[];
  startedAt?: string;
  responseTurn?: string;
  earlierTurns?: string[];
  /** 1-based turn index (`1` -> `T1`, `2` -> `T2`, ...). */
  turnNumber?: number;
  native_session_id?: string;
  native_turn_id?: number;
  stage?: string;
  additions?: number;
  deletions?: number;
  fileStats?: PeriodFileStat[];
}
