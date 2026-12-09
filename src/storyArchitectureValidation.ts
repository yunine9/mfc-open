import { renderArchify } from "./archifyRender.ts";
import { storyArchitecture } from "./storyArchitecture.ts";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";

export type ArchitectureInput = { legacy?: string; semantic?: string };

export function readAnalysisArchitectureInput(cwd: string | undefined, ticket: string): ArchitectureInput {
  return cwd ? readArchitectureInput(join(cwd, ".mae-flow-work", ticket), cwd) : {};
}

export function readArchitectureFile(path: string, workspace: string, limit = 2 * 1024 * 1024): string | undefined {
  try {
    const stat = lstatSync(path);
    if (stat.isFile() && stat.size <= limit && realpathSync(path).startsWith(realpathSync(workspace) + sep)) {
      return readFileSync(path, "utf8");
    }
  } catch { /* 文件缺失时可以自动补图。 */ }
  return undefined;
}

export function readArchitectureInput(directory: string, workspace = directory): ArchitectureInput {
  const semantic = readArchitectureFile(join(directory, "architecture.semantic.json"), workspace, 512 * 1024);
  return { semantic, legacy: semantic?.trim() ? undefined : readArchitectureFile(join(directory, "architecture.json"), workspace) };
}

export async function validateStoryArchitecture(story: string, artifact: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const projection = storyArchitecture(story, artifact);
  const errors = projection.warnings.filter(message => message.startsWith("平台架构产物"));
  if (errors.length || !projection.diagrams.length) throw new Error(errors.join("；") || "未生成可展示的架构图");
  for (const diagram of projection.diagrams) {
    const result = await renderArchify(diagram.source, signal);
    signal.throwIfAborted();
    if (!result.html || result.error) throw new Error(`「${diagram.title}」渲染失败：${result.error || "未生成页面"}`);
  }
}
