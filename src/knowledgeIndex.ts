export interface MemorySearchHit {
  id: string;
  score: number;
  semantic_score?: number;
  heading?: string;
  start_line?: number;
  end_line?: number;
  snippet?: string;
  file?: string;
  repo?: string;
  judged_by?: "human" | "pipeline" | "agent";
  source?: string;
  scope?: string;
  at?: string;
  task?: string;
  paths?: string[];
  line?: number;
  phase?: string;
}

export type MemorySearchResults = MemorySearchHit[] & { pendingSources?: number };

/** 本地知识文档代码使用的索引接口。公开交付服务不装配索引。 */
export interface KnowledgeIndex {
  readonly available: boolean;
  readonly searching: boolean;
  readonly searchBudgetMs: number;
  indexedKey(path: string): string | undefined;
  indexedSections(path: string): number | undefined;
  retainIndexedSources(paths: Set<string>): void;
  flushIndexProgress(): void;
  health(): Promise<boolean>;
  start(): Promise<boolean>;
  stop(): void;
  ingest(path: string, budgetMs?: number): Promise<boolean>;
  remove(path: string): Promise<boolean>;
  search(input: { query: string; repo: string; pathPrefix?: string; limit?: number; sources?: { id: string; path: string }[] }): Promise<MemorySearchResults | undefined>;
  recoveryStatus(): { available: boolean; stopped: boolean; restart_failures: number; degraded: boolean; next_recovery_at?: string };
  ingestStatus(): { ingest_successes: number; ingest_failures: number; last_ingest_success_at?: string; last_ingest_failure_at?: string };
}
