/** MR 版本属于 CodeHub，本地返工次数只标识工作台的处理轮次。 */
interface ReviewNote {
  anchor: string;
  note: string;
  external_review?: { discussion_id: string; scope: string; mr_url?: string; source_revision?: number };
}

export function permitsOwnerReviewClosure(note: Pick<ReviewNote, "anchor" | "external_review"> & { sent_via?: string; route?: string }): boolean {
  return note.route !== "memory" && (!!note.external_review || note.anchor.startsWith("MR 讨论 #") || note.sent_via === "pipeline_evidence");
}

export function mrReviewMatches(record: { source_id: string; source_revision: number; summary: string }, note: ReviewNote, mrUrl?: string): boolean {
  const source = note.external_review;
  if (source) {
    if (source.discussion_id !== record.source_id || (mrUrl && mrUrl !== source.scope && mrUrl !== source.mr_url)) return false;
    if (source.source_revision === record.source_revision) return true;
  } else if (note.anchor !== `MR 讨论 #${record.source_id}`) return false;
  return note.note.trim() === record.summary.trim();
}
