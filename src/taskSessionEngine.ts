import { join } from "node:path";
import { readICodeSessionIds } from "./icodeMutationsAdapter.ts";
import { isICodeEngineEnabled } from "./icodeSessionDriver.ts";
import { hasPiSessionIndex } from "./sessionCheckpoint.ts";
import type { TaskSummary } from "./taskSummary.ts";

export type TaskAgentEngine = "pi" | "icode";

export function defaultTaskAgentEngine(flow: TaskSummary["flow_engine"]): TaskAgentEngine {
  return flow === "ts" && isICodeEngineEnabled() ? "icode" : "pi";
}

export function savedTaskAgentEngine(task: TaskSummary, cwd?: string): TaskAgentEngine | undefined {
  if (task.flow_engine !== "ts" || task.origin === "issue") return undefined;
  if (task.main_agent_engine === "pi" || task.main_agent_engine === "icode") return task.main_agent_engine;
  const pi = Boolean(cwd && hasPiSessionIndex({ taskId: task.id, sessionId: "main", cwd,
    agentDir: join(task.workspace, "pi-agent"), transcriptPath: join(task.workspace, "transcript.jsonl") }));
  const native = ["agent", "pi-agent"].some(dir => readICodeSessionIds(join(task.workspace, dir)).length);
  if (pi && native) return task.agent_engine ?? "pi";
  if (pi) return "pi";
  if (native) return "icode";
}

export function restoreTaskAgentEngine(task: TaskSummary, cwd?: string): TaskAgentEngine {
  if (task.origin === "issue" || task.flow_engine === "python") return "pi";
  return savedTaskAgentEngine(task, cwd) ?? task.agent_engine ?? defaultTaskAgentEngine(task.flow_engine);
}
