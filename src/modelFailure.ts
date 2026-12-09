/** 网关错误只保留诊断字段，不把响应头、密钥或请求标识带到任务卡。 */
export interface ModelFailure {
  type?: string;
  code?: string | number;
  message: string;
  http_status?: number;
}

export function modelFailureFromBody(value: unknown, status?: number): ModelFailure | undefined {
  if (!value || typeof value !== "object") return undefined;
  const body = value as Record<string, any>;
  const error = body.error ?? body;
  if (!error || typeof error !== "object" || typeof error.message !== "string") return undefined;
  const httpStatus = status ?? body.http_status;
  return {
    ...(typeof error.type === "string" ? { type: error.type } : {}),
    ...(["string", "number"].includes(typeof error.code) ? { code: error.code } : {}),
    message: error.message,
    ...(Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599
      ? { http_status: httpStatus } : {}),
  };
}

export function parseModelFailure(detail: string): ModelFailure | undefined {
  const start = detail.indexOf("{");
  const end = detail.lastIndexOf("}");
  if (start < 0 || end < start) return undefined;
  try {
    const status = detail.slice(0, start).match(/^\s*(?:HTTP\s+)?([1-5]\d{2})\b/i)?.[1];
    return modelFailureFromBody(JSON.parse(detail.slice(start, end + 1)), status ? Number(status) : undefined);
  } catch {
    return undefined;
  }
}

export function formatModelFailure(failure: ModelFailure): string {
  const { http_status, ...error } = failure;
  return JSON.stringify({ error, ...(http_status === undefined ? {} : { http_status }) });
}

/** 结构化类型/代码优先；仅缺少分类字段时才猜测旧网关的文本。 */
export function looksLikeRateLimited(detail: string): boolean {
  const failure = parseModelFailure(detail);
  if (failure?.type || failure?.code !== undefined) {
    return [failure.type, String(failure.code ?? "")].some(value =>
      /^(?:rate_limit_error|rate_limit_exceeded|all_accounts_rate_limited|insufficient_quota|quota_exceeded)$/.test(value ?? ""));
  }
  if (failure?.http_status === 429) return true;
  return /(?:\b429\b|rate[_ ]limit|使用上限|额度已用完|限额.*重置|quota exhausted)/i.test(failure?.message ?? detail);
}

export function userFacingModelFailure(detail: string): string {
  const failure = parseModelFailure(detail);
  const raw = failure ? formatModelFailure(failure) : detail.trim();
  if (!looksLikeRateLimited(raw)) return raw;
  const reset = raw.match(/限额将在\s*([0-9]{4}-[0-9]{2}-[0-9]{2}\s+[0-9]{2}:[0-9]{2}:[0-9]{2})\s*重置/)?.[1];
  const hint = reset
    ? `网关报告额度已用完，将于 ${reset} 恢复。额度恢复后点“重跑续推”，已有数据不会丢失。`
    : "网关报告限流或额度不足，请按返回原文核对网关状态；恢复后点“重跑续推”，已有数据不会丢失。";
  return `${raw}\n${hint}`;
}
