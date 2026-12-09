import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const checkout = resolve(import.meta.dirname, "../..");
const pythonPath = join(".local", "memsearch-venv", "bin", "python");
export const STUB = join(checkout, "tests", "fixtures", "memsearch-sidecar-stub.mjs");
export const REAL_SCRIPT = join(checkout, "harness", "memsearch-sidecar.py");

export function resolveMemsearchPython(root: string, configured?: string): string {
  if (configured) return configured;
  const local = join(root, pythonPath);
  if (existsSync(local)) return local;
  // Git 首先列出主工作区；关联工作树可以复用其中已安装的模型环境。
  const worktrees = spawnSync("git", ["-C", root, "worktree", "list", "--porcelain", "-z"], { encoding: "utf8" });
  const primary = worktrees.status === 0 && worktrees.stdout.split("\0", 1)[0];
  return primary && primary.startsWith("worktree ") ? join(primary.slice("worktree ".length), pythonPath) : local;
}

export const REAL_PYTHON = resolveMemsearchPython(checkout, process.env.MFC_MEMSEARCH_PYTHON);
