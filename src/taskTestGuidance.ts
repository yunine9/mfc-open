import { existsSync } from "node:fs";
import { join } from "node:path";
import { WARMUP_NOTES_PATH } from "./warmupAgent.ts";

export const TASK_LOCAL_TEST_GUIDANCE =
  "自检时复用仍有效的验证结果。补测时按仓库入口只跑受影响的模块或用例。"
  + "找不到定向入口就说明验证缺口，全量回归交给远端流水线。";

export function taskTestHandoff(workspace: string | undefined): string {
  const entry = workspace && existsSync(join(workspace, WARMUP_NOTES_PATH))
    ? `可查 ${WARMUP_NOTES_PATH} 中的构建入口。` : "";
  return `本地验证：${TASK_LOCAL_TEST_GUIDANCE}${entry}`
    + "委派验证时带上改动范围、已知失败和仍有效的结果。";
}
