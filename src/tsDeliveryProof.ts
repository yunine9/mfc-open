import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { randomUUID } from "node:crypto";

export type FlowEngine = "ts" | "python";
export type DeliveryMr = { url?: string; id?: string | number };
export type TsProofContext = { cwd: string; workspace: string; taskId: string };
export type TsAttestationTrust = Omit<TsProofContext, "cwd"> & {
  python?: string;
  flowEngine?: FlowEngine;
  expectedMr?: DeliveryMr;
};
type CloseProof = {
  sha: string; event_id: string; mr_url?: string; mr_id?: string | number;
};
type PipelineProof = { sha: string; verdict: string };
type ProofKind = "close" | "pipeline";
type ProofLocation = Omit<TsProofContext, "cwd"> & { cwd?: string };

export function tsHostProofDirectory(context: Pick<ProofLocation, "workspace" | "cwd">, create = false): string {
  const workspace = realpathSync(context.workspace);
  const root = join(workspace, "host-proofs");
  const local = context.cwd && relative(realpathSync(context.cwd), root);
  if (local !== undefined && (local === "" || (!isAbsolute(local) && local !== ".." && !local.startsWith(".." + sep)))) {
    throw new Error("平台核验记录必须保存在 Agent 工作目录之外");
  }
  if (create && !lstatSync(root, { throwIfNoEntry: false })) mkdirSync(root, { mode: 0o700 });
  const stat = lstatSync(root);
  if (!stat.isDirectory() || (stat.mode & 0o022) !== 0 || (process.getuid && stat.uid !== process.getuid())) throw new Error("平台核验记录目录权限异常");
  return root;
}

function proofPath(context: ProofLocation, kind: ProofKind, create = false): string {
  return join(tsHostProofDirectory(context, create), `ts-${kind}.json`);
}

export function writeTsProof(context: TsProofContext, kind: "close", proof: CloseProof): void;
export function writeTsProof(context: TsProofContext, kind: "pipeline", proof: PipelineProof): void;
export function writeTsProof(context: TsProofContext, kind: ProofKind, proof: CloseProof | PipelineProof): void {
  const path = proofPath(context, kind, true);
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify({ schema: `mae-flow-ts-${kind}-proof/1`,
      task_id: context.taskId, ...proof, recorded_at: new Date().toISOString() }),
    { flag: "wx", mode: 0o600, flush: true });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function readTsProof(context: ProofLocation, kind: "close"): CloseProof | undefined;
export function readTsProof(context: ProofLocation, kind: "pipeline"): PipelineProof | undefined;
export function readTsProof(context: ProofLocation, kind: ProofKind): CloseProof | PipelineProof | undefined {
  try {
    const path = proofPath(context, kind);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.nlink !== 1 || (stat.mode & 0o777) !== 0o600
        || (process.getuid && stat.uid !== process.getuid())) return undefined;
    const proof = JSON.parse(readFileSync(path, "utf8"));
    if (proof?.schema === `mae-flow-ts-${kind}-proof/1` && proof.task_id === context.taskId
        && typeof proof.sha === "string" && proof.sha.trim()) return proof;
  } catch { /* Missing or unreadable proof leaves verification pending. */ }
  return undefined;
}

export function clearTsProofs(context: TsProofContext): void {
  for (const kind of ["close", "pipeline"] as const) {
    try { rmSync(proofPath(context, kind), { force: true }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
}
