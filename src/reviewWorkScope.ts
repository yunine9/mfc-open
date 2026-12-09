import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { kernelPhaseForStep } from "./kernelPhases.ts";

/** Where the task is working, used only for recording differences. */
export interface ReviewWorkScope {
  key: string;
  title: string;
  members?: string[];
  paths?: string[];
  goal?: string;
  firstRound?: number;
  temporary?: boolean;
  resume?: ReviewWorkScope;
}
export const requirementWork: ReviewWorkScope = { key: "main", title: "需求开发" };

interface KernelState {
  current?: string;
  step_heads?: Record<string, string>;
  external_repair_authorization?: { schema?: string; status?: string; failed_sha?: string };
  quality?: { external_verification?: { verdict?: string; sha?: string } };
  delivery_loop?: {
    active_batch_id?: string;
    batches?: { batch_id: string; status: string; items?: {source: string; source_id: string; source_revision?: number; file?: string}[] }[];
    controls?: { operation_id: string; feedback_id?: string }[];
  };
}
interface Milestone { task_id: string; task_title: string; step_head: string; step: string; event: string }
function readRecord<T>() {
  let signature = "", value: T | undefined;
  return (path: string) => {
    try {
      const stat = lstatSync(path);
      if (!stat.isFile() || stat.size > 16 * 1024 * 1024) return;
      const key = [path, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join("|");
      if (key !== signature) {
        value = JSON.parse(readFileSync(path, "utf8"));
        signature = key;
      }
      return value;
    } catch { return undefined; }
  };
}

export function kernelReviewWork(kernelRoot: string | undefined) {
  const stateFile = readRecord<KernelState>();
  const milestonesFile = readRecord<{events: Milestone[]}>();
  let activeWriter: string | undefined;
  let activePipeline: string | undefined;
  return (cwd?: string, startsRepair = false): ReviewWorkScope | undefined => {
    if (!cwd || !kernelRoot) return;
    const path = join(cwd, ".mae-flow.json");
    const state = stateFile(path);
    const step = state?.current;
    if (!state || !step) return;
    const loop = state.delivery_loop;
    const batch = loop?.batches?.find(row => row.batch_id === loop.active_batch_id);
    let goal: string | undefined;
    for (const control of loop?.controls ?? []) {
      if (!control.feedback_id) goal = control.operation_id;
    }
    // 内核在原步骤仍忙时也允许登记反馈。只有进入处理步骤或启动修复会话才接手。
    if (batch?.status !== "repairing" || activeWriter !== batch.batch_id) activeWriter = undefined;
    if (batch?.status === "repairing" && (step === "feedback_triage" || startsRepair)) activeWriter = batch.batch_id;
    if (batch && activeWriter === batch.batch_id) {
      const items = batch.items ?? [];
      const pipeline = items.some(item => ["pipeline", "build_fix"].includes(item.source));
      return {
        key: "feedback:" + batch.batch_id, goal,
        title: pipeline ? "流水线修复" : "反馈处理",
        members: items.filter(i => i.source === "workspace").map(i => JSON.stringify([i.source_id, i.source_revision ?? 0])),
        paths: items.flatMap(i => i.file ? [i.file] : []),
      };
    }
    // 早期交付任务在 external_verify 原步骤修复。工作区记录和宿主交接同时成立才切轮。
    const repair = state.external_repair_authorization;
    const verification = state.quality?.external_verification;
    if (step === "external_verify" && repair?.schema === "mae-flow-external-repair/1"
        && repair.status === "ready" && repair.failed_sha && verification?.verdict === "RED"
        && verification.sha === repair.failed_sha) {
      const key = "pipeline:" + repair.failed_sha;
      if (startsRepair || activePipeline === key) {
        activePipeline = key;
        return { key, goal, title: "流水线修复" };
      }
    }
    activePipeline = undefined;
    const phase = kernelPhaseForStep(kernelRoot, step) ?? step;
    const key = JSON.stringify([phase, goal]);
    if (step === "build") {
      const milestone = milestonesFile(path + ".build-milestones")?.events?.at(-1);
      if (milestone?.task_id && milestone.step === step && milestone.step_head === state.step_heads?.[step]) {
        return { key: key + ":" + milestone.task_id, goal, title: milestone.task_title };
      }
    }
    return { key, goal, title: phase };
  };
}
