import { isAbsolute, relative, resolve } from "node:path";
import { recordReadReason } from "./knowledgeRecordValidation.ts";

export const DATA_INTEGRITY_NOTICE = "部分数据暂时无法读取";
const MAX_DIAGNOSTICS = 200;

interface IntegrityContext { area: string; operation?: string; task_id?: string; module_id?: string }
interface IntegrityDiagnostic extends IntegrityContext {
  path: string;
  reason: string;
  at: string;
}

const recent = new Map<string, Map<string, IntegrityDiagnostic>>();

function integrityKey(path: string, context: IntegrityContext): string {
  return JSON.stringify([context.area, context.operation, path, context.task_id, context.module_id]);
}

export function reportDataIntegrity(dataDir: string, path: string, error: unknown, context: IntegrityContext): void {
  const root = resolve(dataDir);
  const records = recent.get(root) ?? new Map<string, IntegrityDiagnostic>();
  recent.set(root, records);
  const location = isAbsolute(path) ? relative(root, path) : path;
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const code = (cause as NodeJS.ErrnoException | undefined)?.code;
  const message = String(cause instanceof SyntaxError ? recordReadReason(cause)
    : cause instanceof Error ? cause.message : cause).slice(0, 2000);
  const reason = code && !message.includes(code) ? `${code}：${message}` : message;
  const key = integrityKey(location, context);
  if (records.get(key)?.reason === reason) return;
  const record = { ...context, path: location, reason, at: new Date().toISOString() };
  records.delete(key);
  records.set(key, record);
  if (records.size > MAX_DIAGNOSTICS) records.delete(records.keys().next().value!);
  console.warn(`[data-integrity] ${JSON.stringify(record)}`);
}

export function clearDataIntegrity(dataDir: string, path: string, context: IntegrityContext): void {
  const root = resolve(dataDir);
  recent.get(root)?.delete(integrityKey(isAbsolute(path) ? relative(root, path) : path, context));
}

export function dataIntegrityDiagnostics(dataDir: string): IntegrityDiagnostic[] {
  return [...(recent.get(resolve(dataDir))?.values() ?? [])].reverse();
}

export function dataIntegrityNotices(dataDir: string, ...areas: string[]): string[] {
  return [...(recent.get(resolve(dataDir))?.values() ?? [])].some(record => areas.includes(record.area))
    ? [DATA_INTEGRITY_NOTICE] : [];
}

export function addDataIntegrityNotice(warnings?: string[]): void {
  if (warnings && !warnings.includes(DATA_INTEGRITY_NOTICE)) warnings.push(DATA_INTEGRITY_NOTICE);
}

// 旧任务可能已将内部错误写入记录。仅保护 API 的错误与告警字段，保留用户文稿和仓库路径。
const internalDiagnostics = [
  /请检查(?:损坏的(?:组件)?知识|知识记录)/,
  /domain-extraction[\\/]dkx-[\w-]+[\\/](?:job\.json|archive-progress\.json|skill-runs[\\/])/,
  /(?:component-research[\\/]cr-[\w-]+[\\/]record|knowledge-extract[\\/]ke-[\w-]+[\\/]job)\.json/,
  /(?:knowledge-documents[\\/]kd-[\w-]+|knowledge-document-versions[\\/]kd-[\w-]+[\\/][a-f\d]+)\.json/,
  /(?:skill-submissions[\\/][^\n]+[\\/]submission|business-modules[\\/][\w-]+[\\/]module|workflow-assets[\\/][\w-]+[\\/](?:asset|draft))\.json/,
  /(?:ENOENT|EACCES|EPERM|EIO|EISDIR|ENOTDIR|ENOSPC):[^\n]*['"](?:\/|[A-Za-z]:[\\/])/,
];
function isInternalDiagnostic(value: unknown): boolean {
  return typeof value === "string" && internalDiagnostics.some(pattern => pattern.test(value));
}

export function publicIntegrityFields(key: string, value: unknown): unknown {
  if (key === "warnings" && Array.isArray(value) && value.some(isInternalDiagnostic)) {
    return [...new Set(value.map(warning => isInternalDiagnostic(warning) ? DATA_INTEGRITY_NOTICE : warning))];
  }
  if ((key === "warning" || key === "error" || key.endsWith("_error")) && isInternalDiagnostic(value)) {
    return DATA_INTEGRITY_NOTICE;
  }
  return value;
}
