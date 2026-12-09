import { queuedDecisionAnnotation } from "../../src/annotationPending";
import { TASK_REQUIREMENT_ARTIFACT, type Annotation, type AnnotationClosure, type AnnotationSubmissionView } from "./api";
import { OVERALL_STORY_ARTIFACT } from "./OverallStoryTools";

export function reviewSubmissionOptions({ items, closures, submission, overallStoryPublished, viewerUsername, canOperate }: {
  items: readonly Annotation[];
  closures: readonly AnnotationClosure[];
  submission?: AnnotationSubmissionView;
  overallStoryPublished: boolean;
  viewerUsername: string;
  canOperate: boolean;
}) {
  const ownerControlled = closures.some(entry => entry.owner_controlled);
  const routable = new Set(closures.filter(entry => entry.can_route).map(entry => entry.id));
  const drafts = items.filter(item => ownerControlled
    ? (routable.has(item.id) && (item.status === "draft" || item.sent_via === "owner_pending"))
      || (canOperate && submission?.ordinary.resumeQueued && queuedDecisionAnnotation(item))
    : item.status === "draft" && item.author === viewerUsername);
  const isPublishedStory = (item: Annotation) => overallStoryPublished && item.artifact === OVERALL_STORY_ARTIFACT;
  const actionFor = (item: Annotation) => {
    const action = submission?.[isPublishedStory(item) ? "story" : "ordinary"];
    return action?.requirementOnly && item.artifact !== TASK_REQUIREMENT_ARTIFACT
      ? { enabled: false, hint: "当前只可交办需求原文上的意见，其他意见已保留。" } : action;
  };
  const canSendItem = (item: Annotation) => !!actionFor(item)?.enabled;
  return { drafts, isPublishedStory, actionFor, canSendItem };
}
