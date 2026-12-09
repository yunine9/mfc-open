/** Reuse the artifact catalogue while accepting the short names used in chat. */
import { join } from "node:path";
import { listArtifactDocuments, readArtifact, type ArtifactSources } from "./artifacts.ts";
import { DELIVERY_DOCUMENTS } from "./deliveryUnitDocuments.ts";
import { OVERALL_STORY_ARTIFACT } from "./overallStoryStore.ts";
import { assertTaskReadRoot } from "./taskHostDiagnostics.ts";

/** 工具按带行号的正文分页。遇到超长行时下一页从同一行继续。 */
export function taskDocumentPage(body: string, startLine: number, startColumn: number) {
  const rows: string[] = [];
  let remaining = 20_000, line = 1, begin = 0;
  let next: { start_line: number; start_column?: number } | undefined;
  for (;;) {
    const newline = body.indexOf("\n", begin);
    const end = newline < 0 ? body.length : newline;
    if (line >= startLine && !next) {
      const prefix = `${line}: `;
      const capacity = remaining - prefix.length - (rows.length ? 1 : 0);
      if (rows.length === 160 || capacity < 1) {
        next = { start_line: line };
      } else {
        const from = Math.min(end, begin + (line === startLine ? startColumn - 1 : 0));
        const until = Math.min(end, from + capacity);
        rows.push(prefix + body.slice(from, until));
        remaining = capacity - (until - from);
        if (until < end) next = { start_line: line, start_column: until - begin + 1 };
      }
    }
    if (newline < 0) break;
    begin = newline + 1;
    line++;
  }
  return { total_lines: line, start_line: startLine, content: rows.join("\n"), ...(next ? { next } : {}) };
}

export async function readTaskHostDocument(input: {
  workspace: string; root?: string; name: string;
  sources: ArtifactSources;
  readVirtual?: () => Promise<string | undefined>;
}): Promise<string | undefined> {
  for (const root of [input.root, input.root && join(input.root, ".mae-flow-work"), join(input.workspace, "pipeline")]) {
    if (root) assertTaskReadRoot(input.workspace, root);
  }
  if (input.readVirtual) return input.readVirtual();
  const requested = input.name.trim().replace(/^\.\//, "");
  const local = requested.replace(/^\.mae-flow-work\//, "");
  // 指定了文件路径时阅读工作区的那份稿件；发布标识始终指向已发布的版本。
  const sources = local !== requested || local === input.sources.analysisStory
    ? { ...input.sources, analysisStory: undefined } : input.sources;
  const name = DELIVERY_DOCUMENTS.find(doc => doc.working === local)?.artifact ?? local;
  const read = (id: string) => {
    if (!id.toLowerCase().endsWith(".md")) return undefined;
    const doc = readArtifact(input.root, id, sources, "complete");
    if (doc?.truncated) throw new Error(`文档 ${id} 超过完整读取上限 64 MiB`);
    return doc?.content;
  };
  const direct = read(name);
  if (direct !== undefined) return direct;
  const names = listArtifactDocuments(input.root, sources).map(doc => doc.name);
  const candidates = name.includes("/") ? [] : names.filter(id => id.endsWith(`/${name}`));
  if (!candidates.length && name === "story.md" && names.includes(OVERALL_STORY_ARTIFACT)) {
    candidates.push(OVERALL_STORY_ARTIFACT);
  }
  if (candidates.length === 1) {
    const content = read(candidates[0]);
    if (content !== undefined) return content;
  }
  throw new Error(`${candidates.length > 1 ? "存在同名文档，请使用完整名称" : "文档尚不存在"}；可用文档：${names.slice(0, 30).join("、") || "尚未生成"}`);
}
