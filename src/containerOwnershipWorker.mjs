import { parentPort, workerData } from "node:worker_threads";
import { tsImport } from "tsx/esm/api";

const { prepareContainerHostPaths } = await tsImport("./containerOwnership.ts", import.meta.url);
parentPort.postMessage(prepareContainerHostPaths(workerData));
