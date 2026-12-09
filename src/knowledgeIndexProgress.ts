import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { durableWriteFileSync } from "./durableWrite.ts";

export function knowledgeFileStamp(path: string): string | undefined {
  try {
    const file = statSync(path, { bigint: true });
    if (file.isFile()) return [file.dev, file.ino, file.size, file.mtimeNs, file.ctimeNs].join(":");
  } catch { /* A missing or unreadable file cannot be marked ready. */ }
}

type Entry = { stamp: string; key: string; sections: number };
type ProgressFile = { format: 1; store: string; sources: Array<[string, Entry]> };

export class KnowledgeIndexProgress {
  private readonly file: string;
  private store?: string;
  private entries = new Map<string, Entry>();
  private loading = true;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(dataDir: string, private readonly log?: (message: string) => void) {
    this.file = join(dataDir, "knowledge-index-progress.json");
  }

  useStore(store: string): void {
    if (this.store === store) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.store = store;
    this.entries.clear();
    if (!this.loading) return;
    try {
      const disk = JSON.parse(readFileSync(this.file, "utf8")) as ProgressFile;
      if (disk.format !== 1 || disk.store !== store || !Array.isArray(disk.sources)) return;
      for (const [path, row] of disk.sources) {
        if (typeof path !== "string" || !row || !/^\d+:\d+:\d+:-?\d+:-?\d+$/.test(row.stamp)
            || typeof row.key !== "string" || !row.key.startsWith(path + ":")
            || !/^[a-f0-9]{64}$/.test(row.key.slice(path.length + 1))
            || !Number.isSafeInteger(row.sections) || row.sections < 0) {
          throw new Error("知识索引进度格式无效");
        }
        this.entries.set(path, row);
      }
    } catch {
      this.entries.clear();
    } finally {
      this.loading = false;
    }
  }

  get(path: string): Entry | undefined {
    const entry = this.entries.get(path);
    return entry && knowledgeFileStamp(path) === entry.stamp ? entry : undefined;
  }

  remember(path: string, entry: Entry): void {
    this.entries.set(path, entry);
    this.scheduleSave();
  }

  forget(path: string): void {
    if (this.entries.delete(path)) this.scheduleSave();
  }

  retain(paths: Set<string>): void {
    for (const path of this.entries.keys()) {
      if (!paths.has(path)) this.forget(path);
    }
  }

  flush(): void {
    if (!this.timer || !this.store) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    try {
      const progress: ProgressFile = { format: 1, store: this.store, sources: [...this.entries] };
      durableWriteFileSync(this.file, JSON.stringify(progress), { mode: 0o600 });
    } catch (error) {
      this.log?.(`知识索引进度暂未保存：${String(error)}`);
    }
  }

  private scheduleSave(): void {
    this.timer ??= setTimeout(() => this.flush(), 2000);
    this.timer.unref?.();
  }
}
