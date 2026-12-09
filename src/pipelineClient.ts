/**
 * 流水线的公共客户端(需求交付与问题流共用)。
 *
 * 与 mrClient.ts 同一纪律:两流程用同一格式调适配层(src/
 * platformAdapter.ts)的流水线端点——POST /pipeline/trigger(触发,
 * 假件必须显式触发,真件幂等无害)与 GET /pipeline/status(按 SHA
 * 查运行记录)。这里只做 HTTP 形状:个人身份走 percent 编码请求头
 * (令牌不进 URL——URL 会进日志),响应过 parsePipelineChecks 才算
 * 逐项质量事实,畸形输入整体按"没有证据"处理,不拿总体绿灯补猜。
 *
 * 需求交付也走本客户端，避免 Agent 收口后因无超时的请求一直显示
 * 运行中；HTTP 失败不能被当成一次有效触发写入交付事实。
 */

import {
  parsePipelineChecks,
  type PipelineCheck,
} from "./pipelineContract.ts";
import { auditPlatformCall, newRequestId } from "./issueFlow/audit.ts";

export interface PipelineCredential {
  username: string;
  password: string;
}

export interface PipelineCallBase {
  platformUrl: string;
  /** 目标仓地址;缺席时适配层按自身单仓配置处理。 */
  repo?: string;
  /** MR 内部 id(iid)。适配层的状态命令模板可能引用 {mr} 按单过滤:
   * 缺了它模板渲染失败(真实环境 502 实测)。知道就传,别让模板空转。 */
  mr?: string;
  credential?: PipelineCredential;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** 触发一次流水线(对指定提交跑编译/UT/代码检查)。 */
export interface TriggerPipelineCall extends PipelineCallBase {
  sha: string;
}

export interface PipelineRun {
  status: "success" | "failed" | "running";
  log?: string;
  checks?: PipelineCheck[];
  /** 适配层回传的 run 归属(过期结果防御的判断依据):sha=该 run 绑定的
   * 提交;is_valid=false=MR 头上挂的过期结果。缺席=旧适配层/旧配置,
   * 下游按无过期结果信息处理(行为与透传前一致)。 */
  sha?: string;
  is_valid?: boolean;
  /** 平台本次运行的编号；同一提交可以有多次运行。 */
  pipeline_id?: string;
}

export interface PipelineStatus extends Omit<PipelineRun, "status"> {
  status: PipelineRun["status"] | "not_found";
  /** 查询命中的 run 记录(按 SHA 精确匹配,同体里的原样形状)。 */
  runs: PipelineRun[];
  /** 当前适配层的触发端点只查询已有流水线。 */
  observe_only?: true;
}

const CONTRACT_STATUS = new Set(["success", "failed", "running"]);

/** 身份头(个人凭据 percent 编码,令牌不进请求体)——pipeline/创建 MR/
 * 检视讨论三类客户端共用的同一形状。 */
export function pipelineHeaders(
  credential: PipelineCredential | undefined,
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (credential) {
    headers["x-mfc-git-user"] = encodeURIComponent(credential.username);
    headers["x-mfc-git-token"] = encodeURIComponent(credential.password);
  }
  return headers;
}

async function pipelineFetch(
  url: string,
  init: { method: "GET" | "POST"; headers: Record<string, string>; body?: string },
  timeoutMs: number,
  what: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // 调用账(ADR-0053):宿主→适配层每次调用一行,成败都记——401 可按
  // 端点聚合,错误原文(stderr 摘要)上浮进账,不再考古 adapter.log。
  const requestId = newRequestId();
  const startedAt = Date.now();
  let failure: string | undefined;
  let status: number | undefined;
  try {
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const response = await fetch(url, { ...init, signal: requestSignal });
    status = response.status;
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      failure = `HTTP ${response.status}` + (text ? `: ${text.slice(0, 300)}` : "");
      throw new Error(`${what}失败${failure}`);
    }
    const body: unknown = await response.json().catch(() => {
      requestSignal.throwIfAborted();
      throw new Error(`${what}的响应不是有效 JSON`);
    });
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error(`${what}返回了无效的响应`);
    }
    return body as Record<string, unknown>;
  } catch (error) {
    failure ??= String(error instanceof Error ? error.message : error);
    throw error;
  } finally {
    let endpoint = "unknown";
    try {
      endpoint = new URL(url).pathname.replace(/^\//, "").replace(/\//g, "-");
    } catch { /* 非 URL(测试桩)按未知端点记 */ }
    auditPlatformCall({
      endpoint, request_id: requestId, startedAt,
      detail: { method: init.method },
      ...(status !== undefined ? { status } : {}),
      ...(failure ? { error: failure } : {}),
    });
    clearTimeout(timer);
  }
}

/** 契约状态校验:适配层对不认识的状态约定 502 拒猜,这里同样不猜。 */
function contractStatus(raw: unknown, what: string): PipelineRun["status"] {
  const status = String(raw ?? "");
  if (!CONTRACT_STATUS.has(status)) {
    throw new Error(`${what}返回未知状态: ${status || "(empty)"}`);
  }
  return status as PipelineRun["status"];
}

/** 触发流水线。返回可能是终态(假件当场出结果)也可能 running。 */
export async function triggerPipeline(
  call: TriggerPipelineCall,
): Promise<PipelineStatus> {
  const base = call.platformUrl.replace(/\/+$/, "");
  const headers = {
    "content-type": "application/json",
    ...pipelineHeaders(call.credential),
  };
  const body = await pipelineFetch(
    `${base}/pipeline/trigger`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        sha: call.sha,
        ...(call.repo ? { repo: call.repo } : {}),
        ...(call.mr ? { mr: call.mr } : {}),
      }),
    },
    call.timeoutMs ?? 30_000,
    "流水线触发", call.signal,
  );
  return parsePipelineStatus(body);
}

/** 按 SHA 查流水线状态。SHA 精确匹配——旧绿灯不背书新提交。 */
export async function getPipelineStatus(
  call: PipelineCallBase & { sha: string },
): Promise<PipelineStatus> {
  const base = call.platformUrl.replace(/\/+$/, "");
  const query = new URLSearchParams({ sha: call.sha });
  if (call.repo) query.set("repo", call.repo);
  if (call.mr) query.set("mr", call.mr);
  const body = await pipelineFetch(
    `${base}/pipeline/status?${query.toString()}`,
    { method: "GET", headers: pipelineHeaders(call.credential) },
    call.timeoutMs ?? 30_000,
    "流水线状态查询", call.signal,
  );
  return parsePipelineStatus(body);
}

/** 显式空 runs 是没有运行记录；不能用顶层 running 覆盖它。 */
export function parsePipelineStatus(body: Record<string, unknown>): PipelineStatus {
  if (body.runs !== undefined && !Array.isArray(body.runs)) throw new Error("流水线 runs 必须是数组");
  const rawRuns = Array.isArray(body.runs) ? body.runs : [body];
  const runs: PipelineRun[] = rawRuns.map((raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("流水线运行记录格式无效");
    const run = raw as Record<string, unknown>;
    const status = contractStatus(run.status, "流水线状态");
    if (run.sha !== undefined && (typeof run.sha !== "string" || !run.sha.trim())) {
      throw new Error("流水线记录的 SHA 无效");
    }
    if (run.is_valid !== undefined && typeof run.is_valid !== "boolean") {
      throw new Error("流水线记录的 is_valid 必须是布尔值");
    }
    const pipelineId = typeof run.pipeline_id === "string" ? run.pipeline_id.trim()
      : Number.isSafeInteger(run.pipeline_id) ? String(run.pipeline_id) : undefined;
    if (run.pipeline_id !== undefined && !pipelineId) throw new Error("流水线运行编号无效");
    const checks = parsePipelineChecks(run.checks);
    return {
      status,
      ...(typeof run.log === "string" && run.log ? { log: run.log } : {}),
      ...(checks !== undefined ? { checks } : {}),
      ...(typeof run.sha === "string" && run.sha ? { sha: run.sha } : {}),
      ...(typeof run.is_valid === "boolean" ? { is_valid: run.is_valid } : {}),
      ...(pipelineId ? { pipeline_id: pipelineId } : {}),
    };
  });
  const last = runs.at(-1);
  return {
    status: last?.status ?? "not_found",
    runs,
    ...(body.observe_only === true ? { observe_only: true } : {}),
    ...(last?.checks !== undefined ? { checks: last.checks } : {}),
  };
}

/** 给"喂给 AI 的失败摘要"用的格式化:红项逐条列出,绿项一句带过。 */
export function describePipelineRun(run: PipelineRun | PipelineStatus | { status: "not_found" },
  options: { fullSummary?: boolean } = {}): string {
  const lines = [`流水线状态: ${run.status}`];
  if ("log" in run && run.log) {
    lines.push(options.fullSummary ? `日志摘要: ${run.log}` : `日志(截断): ${run.log.slice(0, 1_500)}`);
  }
  if ("checks" in run && run.checks?.length) {
    for (const check of run.checks) {
      lines.push(`- ${check.dimension} ${check.status}`
        + (check.url ? ` (${check.url})` : ""));
    }
  }
  return lines.join("\n");
}
