import type { KnowledgeSearch } from "./knowledgeSearch.ts";
import type { KnowledgeIndex } from "./knowledgeIndex.ts";
import type { SystemCheckResult } from "./taskService.ts";

export type KnowledgeIndexHealth = ReturnType<KnowledgeSearch["indexHealth"]> & {
  configured: boolean;
  available: boolean;
  oldest_failure_age_ms: number;
  sidecar?: ReturnType<KnowledgeIndex["ingestStatus"]>;
  recovery?: ReturnType<KnowledgeIndex["recoveryStatus"]>;
};

export function withKnowledgeIndexHealth(result: SystemCheckResult, index: ReturnType<KnowledgeSearch["indexHealth"]>,
  sidecar?: KnowledgeIndex): SystemCheckResult {
  const recovery = sidecar?.recoveryStatus?.();
  const knowledge_index: KnowledgeIndexHealth = { ...index, configured: !!sidecar,
    available: recovery?.available ?? sidecar?.available ?? false, sidecar: sidecar?.ingestStatus?.(), recovery,
    oldest_failure_age_ms: index.oldest_failure_at ? Math.max(0, Date.now() - Date.parse(index.oldest_failure_at)) : 0 };
  if (!recovery?.degraded) return { ...result, knowledge_index };
  return { ...result, knowledge_index, overall: result.overall === "ok" ? "warning" : result.overall,
    items: [...result.items, { key: "knowledge_index", label: "知识索引", status: "warning",
      detail: `知识检索服务连续 ${recovery.restart_failures} 次启动或运行失败，知识索引暂无法更新`,
      suggestion: "系统会自动尝试恢复。持续出现时请查看知识检索服务日志。" }] };
}
