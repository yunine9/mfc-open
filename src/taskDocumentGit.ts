import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { safeGitEnvironment } from "./safeGit.ts";

export interface DocumentVersion { path: string; oid: string; data: Buffer }

/** 工作台发布的文档在任务私有裸仓留版本。所有命令只访问宿主归档目录。 */
export class TaskDocumentGit {
  private repo: string;
  constructor(private archive: string) { this.repo = join(archive, "documents.git"); }

  private git(args: string[], input?: Buffer) {
    const result = spawnSync("git", args, { cwd: this.archive, env: safeGitEnvironment(),
      input, encoding: "utf8", timeout: 2500, maxBuffer: 1024 * 1024 });
    if (result.status !== 0) throw Error(result.error?.message || result.stderr.trim() || "读取任务文档版本失败");
    return result.stdout;
  }

  capture(files: DocumentVersion[], complete: boolean): string | undefined {
    if (!existsSync(join(this.repo, "HEAD"))) {
      if (!files.length) return;
      mkdirSync(this.archive, { recursive: true, mode: 0o700 });
      this.git(["init", "--quiet", "--bare", "--template=", "--object-format=sha1", "--initial-branch=documents", this.repo]);
    }
    const args = ["--git-dir", this.repo];
    const paths = new Set<string>();
    for (const file of files) {
      if (file.path.split("/").some(part => !part || part === "." || part === ".." || part.toLowerCase() === ".git")
          || file.path.includes("\0") || paths.has(file.path)) throw Error("任务文档路径无效或重复");
      paths.add(file.path);
    }
    const [parent, lastSubject] = this.git([...args, "for-each-ref", "--format=%(objectname)%00%(subject)", "refs/heads/documents"]).trimEnd().split("\0");
    const tree = new Map<string, string>();
    if (parent && !complete) {
      // 未读到的文档可能依然存在。沿用上次可读版本，仅替换这次确实读到的内容。
      const entries = this.git([...args, "ls-tree", "-r", "-z", parent]).split("\0").filter(Boolean);
      for (const entry of entries) {
        const tab = entry.indexOf("\t");
        tree.set(entry.slice(tab + 1), entry.slice(0, tab).split(" ")[2]);
      }
    }
    for (const f of files) tree.set(f.path, f.oid);
    const signature = createHash("sha256").update(JSON.stringify([...tree].sort())).digest("hex");
    const subject = "Task documents " + signature;
    if (parent && lastSubject === subject) return parent;

    // 通过同一个 Git 进程提交整个版本；正文按字节长度传输。
    const parts: Buffer[] = [];
    const line = (text: string) => parts.push(Buffer.from(text + "\n"));
    line("commit refs/heads/documents"); line("mark :1");
    line(`committer Mae-Flow <documents@localhost> ${Math.floor(Date.now() / 1000)} +0000`);
    line("data " + Buffer.byteLength(subject)); line(subject);
    if (parent) line("from " + parent);
    if (complete) line("deleteall");
    for (const { path, data } of files) {
      const quoted = path.replace(/[\x01-\x1f"\\\x7f]/g, c => "\\" + c.charCodeAt(0).toString(8).padStart(3, "0"));
      line(`M 100644 inline "${quoted}"`); line("data " + data.length);
      parts.push(data); line("");
    }
    line(""); line("get-mark :1"); line("done");
    return this.git([...args, "fast-import", "--quiet", "--done"], Buffer.concat(parts)).trim();
  }

  read(oid: string) {
    if (!/^[0-9a-f]{40}$/.test(oid)) return;
    try { return this.git(["--git-dir", this.repo, "cat-file", "blob", oid]); }
    catch { return undefined; }
  }
}
