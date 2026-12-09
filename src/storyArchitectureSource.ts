import { readArtifact } from "./artifacts.ts";
import { currentStoryFile, OVERALL_STORY_ARTIFACT } from "./overallStoryStore.ts";
import type { TaskSummary } from "./taskService.ts";

/** 展示与更新共用文档白名单，包括尚未发布的分析 Story 和历史任务材料。 */
export function readArchitectureStory(task: TaskSummary, root: string | undefined) {
  const moduleStory = `${task.ticket ?? task.id}/story.md`;
  // 已发布的全局修订也是自动绘图的输入。开发 Story 可单独修改和批注。
  if (!task.parent_task_id && currentStoryFile(task.workspace)) {
    return readArtifact(undefined, OVERALL_STORY_ARTIFACT, { taskMaterialRoot: task.workspace });
  }
  return readArtifact(root, moduleStory);
}
