import { homedir } from "node:os";
import { join } from "node:path";
import { listHostSkillShelf } from "./hostSkillShelf.ts";
import { ICodeCloudSession, scanICodeSkillDir } from "./icodeSessionDriver.ts";
import type { TaskState } from "./taskRuntimeState.ts";

export interface TaskSkillsResult {
  skills: Array<{
    name: string;
    description: string;
    source: "session" | "workspace" | "team" | "user";
  }>;
}

/**
 * 返回当前任务会话里可供输入框 `/` 斜杠命令调用的 iCode Skill 列表：
 * 1) 若 iCode ACP 会话在线，优先读取原生 `skills/list`；
 * 2) 同时汇总工作区 `.agents/skills` / `skills`、平台团队 Skill 货架与用户 `~/.chrys/skills`。
 */
export async function listTaskSkills(
  task: Pick<TaskState, "cwd" | "driver" | "summary">,
  dataDir: string,
): Promise<TaskSkillsResult> {
  const byName = new Map<string, TaskSkillsResult["skills"][number]>();
  const add = (
    name: string,
    description: string,
    source: TaskSkillsResult["skills"][number]["source"],
  ) => {
    const cleanName = name.trim();
    if (!cleanName || byName.has(cleanName)) return;
    byName.set(cleanName, { name: cleanName, description: description.trim(), source });
  };

  // 1. 实时 iCode ACP 会话里的 Skill（最权威）
  if (task.driver instanceof ICodeCloudSession) {
    const runtimeSkills = await (task.driver as unknown as ICodeCloudSession).listSkills();
    for (const item of runtimeSkills) {
      add(item.name, item.description, "session");
    }
  }

  // 2. 任务仓库/工作区自带 Skill
  const repoRoot = task.cwd ?? task.summary.workspace;
  for (const dir of [
    join(repoRoot, ".agents", "skills"),
    join(repoRoot, "skills"),
    join(task.summary.workspace, ".agents", "skills"),
  ]) {
    for (const item of scanICodeSkillDir(dir, "workspace")) {
      add(item.name, item.description, "workspace");
    }
  }

  // 3. 平台团队 Skill 货架
  try {
    const shelf = listHostSkillShelf(dataDir);
    for (const skill of shelf.skills) {
      if (!skill.loadable) continue;
      add(skill.name, skill.description || skill.name, "team");
    }
  } catch {
    // fail-open
  }

  // 4. 用户级 iCode / Agent Skill 目录
  for (const dir of [
    join(homedir(), ".chrys", "skills"),
    join(homedir(), ".agents", "skills"),
  ]) {
    for (const item of scanICodeSkillDir(dir, "user")) {
      add(item.name, item.description, "user");
    }
  }

  return {
    skills: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
