import type { Annotation, AnnotationClosure, FeedbackRecord, TaskStatus } from "./api";
import { feedbackEnded, feedbackStatusLabel } from "./feedbackPresentation";
import { OVERALL_STORY_ARTIFACT } from "./OverallStoryTools";

interface ReviewProgress {
  tone: "dispatch" | "queued" | "agent" | "clarify" | "verify" | "closed" | "interrupted";
  status: string;
}

/** 只用于展示。筛选、交办和闭环仍使用服务端给出的权限与状态。 */
export function annotationReviewProgress(item: Annotation, closure: AnnotationClosure, taskStatus?: TaskStatus): ReviewProgress {
  const response = item.response?.revision === (item.rework ?? 0) ? item.response : undefined;
  const answered = Boolean((item.sent_via === "owner_pending" && item.owner_reply)
    || (response && response.outcome !== "needs_clarification"));
  if (closure.bucket === "closed" || item.status === "verified" || item.status === "dropped") {
    return { tone: "closed", status: closure.text };
  }
  if (closure.needs_clarification) return { tone: "clarify", status: closure.text };
  if (answered || closure.verdict_ready) return { tone: "verify", status: closure.text };
  if ((item.status === "sent" && item.sent_via !== "owner_pending") || item.agent_assigned) {
    const interrupted = closure.owner_controlled && taskStatus === "failed" && item.artifact !== OVERALL_STORY_ARTIFACT;
    const queued = item.sent_via === "queued_decision" || item.sent_via === "requirement_queue" || item.sent_via === "overall_story_queue";
    return { tone: interrupted ? "interrupted" : queued ? "queued" : "agent", status: closure.text };
  }
  return { tone: "dispatch", status: closure.text };
}

export function feedbackReviewProgress(item: FeedbackRecord): ReviewProgress {
  const status = feedbackStatusLabel(item);
  if (feedbackEnded(item)) return { tone: "closed", status };
  if (item.status === "awaiting_verification" || item.status === "addressed") return { tone: "verify", status };
  if (item.status === "repairing") return { tone: "agent", status };
  if (item.status === "needs_human" || item.status === "deferred") return { tone: "clarify", status };
  return { tone: "dispatch", status };
}

export function ReviewStatus({ progress, source }: { progress: ReviewProgress; source: string }) {
  return <span className="review-status" data-review-tone={progress.tone}>
    <b>{source}</b><span className="review-lifecycle-status">{progress.status}</span>
  </span>;
}
