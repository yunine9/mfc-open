import { Worker } from "node:worker_threads";
import { rootContainerOwner, type prepareContainerHostPaths, type PreparedOwnership } from "./containerOwnership.ts";

let pending: Promise<unknown> = Promise.resolve();

export async function prepareContainerHostPathsAsync({ log, ...input }: Parameters<typeof prepareContainerHostPaths>[0]):
  Promise<PreparedOwnership> {
  if (!rootContainerOwner(input.user, input.runtime)) return { active: false, workspaceEntries: 0, cacheTrees: 0 };
  const work = pending.then(() => new Promise<PreparedOwnership>((resolve, reject) => {
    const worker = new Worker(new URL("./containerOwnershipWorker.mjs", import.meta.url), {
      execArgv: [], workerData: input,
    });
    let result: PreparedOwnership | undefined;
    worker.once("message", value => { result = value; });
    worker.once("error", reject);
    worker.once("exit", code => {
      if (code === 0 && result) resolve(result);
      else reject(new Error(`容器属主检查工作线程提前退出（${code}）`));
    });
  }));
  // Cache ownership markers and shared mounts are updated by one worker at a time.
  pending = work.catch(() => undefined);
  const started = performance.now();
  log?.('[container-prepare] {"event":"start"}');
  try { return await work; }
  finally {
    log?.(`[container-prepare] ${JSON.stringify({ event: "finish", elapsed_ms: Math.round(performance.now() - started) })}`);
  }
}
