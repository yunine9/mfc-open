import { createHash } from "node:crypto";
import type { BigIntStats } from "node:fs";

/** 比对同一份工作区文件的身份和修改记录，无需重读正文。 */
export function workspaceFileRevision(stat: BigIntStats): string {
  return createHash("sha256")
    .update(`${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`)
    .digest("hex").slice(0, 24);
}
