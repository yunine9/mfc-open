import type { Annotation } from "./annotations.ts";
import { countLineDiff, listICodeReviewPeriods, readICodeReviewRound, readICodeAgentRound, readICodeChangePeriods, readICodeRoundTitle, type ICodeMutationsInput } from "./icodeMutationsAdapter.ts";
import type { ReviewChangeFile, ReviewChangesResult } from "./reviewRoundChangeTypes.ts";
import type { ReviewRoundChanges } from "./reviewRoundChanges.ts";

export const nativeRoundId = (id: string) => `r-icode-${id}`;

export class TaskChangeHistory {
  constructor(private native: ICodeMutationsInput, private archive: ReviewRoundChanges) {}

  async periods(annotations: readonly Annotation[]) {
    const archived = await this.archive.periods([...annotations]);
    const native = readICodeChangePeriods(this.native);
    if (!native) return archived;
    const reviews = listICodeReviewPeriods(this.native, annotations);
    const nativeReviews = new Set(reviews.map(period => `${period.id}\0${period.at}`));
    return [
      ...archived.filter(period => period.kind === "agent" || !nativeReviews.has(`${period.id}\0${period.at}`)),
      ...native.map(period => ({ ...period, id: nativeRoundId(period.id) })),
      ...reviews.map(period => period.responseTurn ? { ...period, responseTurn: nativeRoundId(period.responseTurn) } : period),
    ].sort((a, b) => a.at.localeCompare(b.at));
  }

  private nativeId(id: string): string | undefined {
    if (id.startsWith("r-icode-")) return id.slice("r-icode-".length);
    if (id.startsWith("icode-")) return id.slice("icode-".length);
    // 旧链接使用 rN。已有 Pi 轮次持有这个编号时，按保存该轮的来源读取。
    return this.archive.hasAgentRound(id) ? undefined : id;
  }

  async title(id: string) {
    const native = this.nativeId(id);
    return { title: native ? readICodeRoundTitle(this.native, native) : await this.archive.roundTitle(id) };
  }

  read(id: string, selection?: { path: string; kind: string }) {
    const native = this.nativeId(id);
    return native ? readICodeAgentRound(this.native, native, selection) : this.archive.readAgent(id, selection);
  }

  async review(annotations: Annotation[], id: string, at: string, selection?: { path: string; kind: string }): Promise<ReviewChangesResult> {
    const note = annotations.find(item => item.id === id);
    const nativeRounds = note ? listICodeReviewPeriods(this.native, [note]) : [];
    if (!nativeRounds.length) return this.archive.read(id, at, selection);
    const nativeRead = (timestamp: string, file?: { path: string; kind: string }) =>
      readICodeReviewRound(this.native, annotations, id, timestamp, file) ?? { available: false };
    const nativeTimes = new Set(nativeRounds.map(round => round.at));
    if (at !== "all") return nativeTimes.has(at) ? nativeRead(at, selection) : this.archive.read(id, at, selection);
    const archived = (await this.archive.periods([note!])).filter(round =>
      round.kind === "review" && round.id === id && !nativeTimes.has(round.at));
    if (!archived.length) return nativeRead(at, selection);
    const times = [...nativeRounds, ...archived].map(round => round.at).sort();
    const source = (timestamp: string, file?: { path: string; kind: string }) =>
      nativeTimes.has(timestamp) ? nativeRead(timestamp, file) : this.archive.read(id, timestamp, file);
    const rounds = await Promise.all(times.map(timestamp =>
      nativeTimes.has(timestamp)
        ? readICodeReviewRound(this.native, annotations, id, timestamp)
        : this.archive.read(id, timestamp)));
    type End = { file: ReviewChangeFile; at: string };
    const touched = new Map<string, { first: End; last: End }>();
    rounds.forEach((round, index) => {
      for (const file of round?.files ?? []) {
        if (selection && (selection.path !== file.path || selection.kind !== file.kind)) continue;
        const key = JSON.stringify([file.kind, file.path]);
        const end = { file, at: times[index] };
        touched.set(key, { first: touched.get(key)?.first ?? end, last: end });
      }
    });
    const files: ReviewChangeFile[] = [];
    let partial = rounds.some(round => !round?.available || round.partial);
    for (const { first, last } of touched.values()) {
      const [a, b] = await Promise.all([source(first.at, first.file), source(last.at, last.file)]);
      const absentBefore = first.file.status === "added", absentAfter = last.file.status === "deleted";
      if (absentBefore && absentAfter) continue;
      const previous = absentBefore ? "" : a.previous;
      const current = absentAfter ? "" : b.current;
      if (previous !== undefined && current !== undefined && previous === current && !absentBefore && !absentAfter) continue;
      if (selection) return previous === undefined || current === undefined
        ? { available: false } : { available: true, previous, current };
      const status = previous === undefined || current === undefined ? "unavailable"
        : absentBefore ? "added" : absentAfter ? "deleted" : "modified";
      partial ||= status === "unavailable";
      files.push({ ...last.file, related: first.file.related || last.file.related, status,
        ...countLineDiff(previous, current) });
    }
    if (selection) return { available: false };
    return { available: true, partial, files, recorded: times.length };
  }

}
