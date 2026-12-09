import type { CompletionRange } from "./completionRange";

export interface PlResultLink { id: string; title: string; href: string; at?: string }
export interface PlKnowledgePublication extends PlResultLink { account: string; module_id?: string }
export interface PlRequirementResult {
  completed: number; measured: number; first_percent: number | null; records: PlResultLink[];
}
export interface PlIssueResult {
  available: boolean; completed: number; solved: number; total: number; rate: number | null;
  records: Array<PlResultLink & { terminated?: boolean }>;
}
export interface PlModuleResult {
  id: string; name: string; owner: string; owner_name: string; archived: boolean;
  knowledge: { formal: boolean; href: string; tasks: Array<PlResultLink & { status: string; attention: boolean }> };
  requirements: PlRequirementResult; issues: PlIssueResult;
}
export interface PlMemberResult {
  account: string; name: string; requirements: PlRequirementResult; issues: PlIssueResult;
  publications: PlKnowledgePublication[];
}
export interface PlGroupAnalyticsReport {
  generated_at: string; range: CompletionRange;
  groups: Array<{ id: string; name: string; module_count: number; member_count: number }>;
  group_id?: string; group_name?: string;
  modules: PlModuleResult[]; members: PlMemberResult[];
  summary: { formal_modules: number; requirements: PlRequirementResult; issues: PlIssueResult };
  warnings: string[];
}
