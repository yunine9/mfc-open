import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { formatSize, truncateHead } from "@earendil-works/pi-coding-agent";
import { PENDING_DECISIONS_FILE } from "./pendingDecisionsPrompt.ts";
import { workspaceFileRevision } from "./workspaceFileRevision.ts";

const READ_REFERENCE = "[较早的 Read 结果已折叠] ";
const MAX_FILE_BYTES = 256 * 1024;

function localReadPath(workspace: string, requested: string): { file: string; path: string } | undefined {
  // Pi 还接受 @、~、file URL、特殊空格和 macOS 路径变体。这里仅验证能用
  // 普通相对路径按原方式重读的文件，避免与原 Read 解析成不同路径。
  if (/^(?:@|~|file:)|[\\\u0000-\u001f\u00a0\u2000-\u200a\u202f\u205f\u3000]/.test(requested)) return;
  const path = relative(workspace, resolve(workspace, requested)).split(sep).join("/");
  if (!path || isAbsolute(path) || path === ".." || path.startsWith("../")
      || /^(?:@|~|file:)/.test(path) || path.split("/").some(part => [".git", "pi-agent", ".mae-flow.json"].includes(part))
      || `/${path}`.endsWith(`/${PENDING_DECISIONS_FILE}`)) return;
  const file = join(realpathSync(workspace), path);
  if (realpathSync(file) !== file) return;
  return { file, path };
}

function readFileVersion(file: string): { text: string; version: string } | undefined {
  const expected = lstatSync(file, { bigint: true });
  if (!expected.isFile() || expected.size > MAX_FILE_BYTES) return;
  const version = workspaceFileRevision(expected);
  const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(fd, { bigint: true });
    if (!opened.isFile() || workspaceFileRevision(opened) !== version || realpathSync(file) !== file) return;
    const bytes = Buffer.alloc(Number(expected.size) + 1);
    let size = 0;
    while (size < bytes.length) {
      const count = readSync(fd, bytes, size, bytes.length - size, size);
      if (!count) break;
      size += count;
    }
    if (size !== Number(expected.size) || workspaceFileRevision(fstatSync(fd, { bigint: true })) !== version
        || workspaceFileRevision(lstatSync(file, { bigint: true })) !== version || realpathSync(file) !== file) return;
    const text = bytes.subarray(0, size).toString("utf8");
    if (text.includes("\0") || text.includes("\uFFFD")) return;
    return { text, version };
  } finally {
    closeSync(fd);
  }
}

/** 只有当前版本能逐字重现 Pi 原生 Read 的可见文本，才替换旧正文。 */
export function shortenWorkspaceReadOutput(workspace: string, input: Record<string, unknown>, output: string): string | undefined {
  const { path: requested, offset = 1, limit } = input;
  if (typeof requested !== "string" || !requested || typeof offset !== "number"
      || !Number.isSafeInteger(offset) || offset < 1 || (limit !== undefined
        && (typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 1))) return;
  try {
    const target = localReadPath(workspace, requested);
    if (!target) return;
    const current = readFileVersion(target.file);
    if (!current) return;
    const lines = current.text.split("\n");
    const start = offset - 1;
    const end = Math.min(lines.length, start + (limit ?? lines.length));
    if (start >= end) return;
    const truncated = truncateHead(lines.slice(start, end).join("\n"));
    if (truncated.firstLineExceedsLimit) return;
    const count = truncated.truncated ? truncated.outputLines : end - start;
    const next = offset + count;
    let expected = truncated.content;
    if (truncated.truncated) {
      const size = truncated.truncatedBy === "bytes" ? ` (${formatSize(truncated.maxBytes)} limit)` : "";
      expected += `\n\n[Showing lines ${offset}-${next - 1} of ${lines.length}${size}. Use offset=${next} to continue.]`;
    } else if (end < lines.length) {
      expected += `\n\n[${lines.length - end} more lines in file. Use offset=${next} to continue.]`;
    }
    if (expected !== output) return;
    const reference = JSON.stringify({ path: target.path, offset, limit: count, version: current.version });
    const body = truncated.content.trimEnd();
    return `${READ_REFERENCE}${reference}\n已核对所列工作区版本可原样重读这些行。需要核对时用 Read 按 path、offset、limit 读取。`
      + (next <= lines.length ? `继续读取后续内容时从第 ${next} 行开始。` : "")
      + `\n${body.slice(0, 160)}\n…\n${body.slice(-160)}`;
  } catch {
    return;
  }
}

export function isWorkspaceReadReference(text: string): boolean {
  return text.startsWith(READ_REFERENCE);
}

/** 已折叠的引用仅检查版本，无需再读文件正文。undefined 表示这不是折叠引用。 */
export function workspaceReadReferenceCurrent(workspace: string, text: string, cache: Map<string, string | undefined>): boolean | undefined {
  if (!isWorkspaceReadReference(text)) return;
  try {
    const { path, version } = JSON.parse(text.slice(READ_REFERENCE.length).split("\n", 1)[0]);
    if (typeof path !== "string" || typeof version !== "string") return false;
    if (!cache.has(path)) {
      cache.set(path, undefined);
      const target = localReadPath(workspace, path);
      const stat = target && lstatSync(target.file, { bigint: true });
      cache.set(path, stat?.isFile() ? workspaceFileRevision(stat) : undefined);
    }
    return cache.get(path) === version;
  } catch {
    return false;
  }
}
