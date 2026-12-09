import { statSync } from "node:fs";

function signature(file: string) {
  const stat = statSync(file, { bigint: true });
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
}

/** 只缓存列表所需字段；文件改写、替换或删除后重新读取，坏件修复后也重新校验。 */
export class FileProjectionCache<T> {
  private entries = new Map<string, { signature: string; result: { value: T } | { error: unknown } }>();

  constructor(private readonly limit = 512) {}

  clear(): void {
    this.entries.clear();
  }

  read(file: string, load: () => T): T {
    let current: string;
    try { current = signature(file); }
    catch (error) { this.entries.delete(file); throw error; }
    const cached = this.entries.get(file);
    this.entries.delete(file);
    if (cached?.signature === current) {
      this.entries.set(file, cached);
      if ("error" in cached.result) throw cached.result.error;
      return cached.result.value;
    }
    const remember = (result: { value: T } | { error: unknown }) => {
      try {
        if (this.limit <= 0 || signature(file) !== current) return;
        this.entries.set(file, { signature: current, result });
        if (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value!);
      }
      catch { /* 读取期间文件被移除，下次按文件的实际状态处理。 */ }
    };
    try { const value = load(); remember({ value }); return value; }
    catch (error) { remember({ error }); throw error; }
  }
}
