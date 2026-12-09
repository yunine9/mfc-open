import { isUtf8 } from "node:buffer";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import type { ChangePeriod, PeriodFileStat, ReviewChangeFile, ReviewChangesResult } from "./reviewRoundChangeTypes.ts";
import type { Annotation } from "./annotations.ts";
import { FileProjectionCache } from "./fileProjectionCache.ts";

const FILE_LIMIT = 512 * 1024;
const SHA256_RE = /^[0-9a-f]{64}$/;
const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

const IGNORED_WORK_DIRS = new Set([
  "business-modules",
  "plugin-resources",
  "repository-skills",
  "bin",
  "requirement-assets",
  "role-tasks",
  "spec",
]);

const STAGE_TITLES: Record<string, string> = {
  analysis: "需求分析",
  grill: "澄清需求",
  open: "定规格",
  story: "写设计",
  build: "写代码",
  publish: "检视与验证",
  review: "检视与验证",
  ci_repair: "流水线修复",
  feedback_triage: "检视意见处理",
  close: "交付收尾",
};

interface RawICodeMutation {
  path?: string;
  operation?: string;
  source?: string;
  tool_call_id?: string;
  timestamp?: number;
  before_hash?: string | null;
  after_hash?: string | null;
  settled?: boolean;
}

interface RawICodeTurn {
  turn_id?: number;
  mutations?: RawICodeMutation[];
}

interface RawICodeSession {
  state?: {
    chrys_mutations?: {
      turns?: RawICodeTurn[];
    };
  };
}

interface StageTransition {
  tsMs: number;
  stage: string;
}

interface ClassifiedFile {
  kind: "code" | "doc";
  path: string;
  label?: string;
}

interface CollapsedFile extends ClassifiedFile {
  beforeHash: string | null;
  afterHash: string | null;
  mutationsDir: string;
  afterMutationsDir?: string;
  status: ReviewChangeFile["status"];
  additions: number;
  deletions: number;
}

interface TimedMutation {
  classified: ClassifiedFile;
  beforeHash: string | null;
  afterHash: string | null;
  tsMs: number;
}

const periodMutations = new WeakMap<ChangePeriod, TimedMutation[]>();

interface BuiltPeriod {
  period: ChangePeriod & { turnNumber: number; files: string[]; fileStats: PeriodFileStat[] };
  files: CollapsedFile[];
  mutationsDir: string;
  mutations: TimedMutation[];
}

type FileStats = Pick<CollapsedFile, "status" | "additions" | "deletions">;
type ReadFileStats = (beforeHash: string | null, afterHash: string | null) => FileStats;

interface SessionSnapshot {
  turns: RawICodeTurn[];
  projection?: {
    workspace: string;
    repoRoot?: string;
    mutationsDir: string;
    blobVersion: string;
    transitions: StageTransition[];
    annotationStamps: number[];
    periods: BuiltPeriod[];
    stats: Map<string, FileStats>;
  };
}

const sessionSnapshots = new FileProjectionCache<SessionSnapshot>(64);
const sessionDirectories = new FileProjectionCache<Map<string, string | undefined>>(64);
const sessionHistory = new FileProjectionCache<string[]>();
const currentSessionIds = new FileProjectionCache<string>();
const stageEvents = new FileProjectionCache<StageTransition[]>();
const annotationEvents = new FileProjectionCache<number[]>();
const NO_TRANSITIONS: StageTransition[] = [];
const NO_ANNOTATION_STAMPS: number[] = [];

export function clearICodeMutationsCache(): void {
  for (const cache of [sessionSnapshots, sessionDirectories, sessionHistory, currentSessionIds, stageEvents, annotationEvents, historicalAnnotationResponses]) {
    cache.clear();
  }
}

export interface ICodeMutationsInput {
  workspace: string;
  agentDir: string;
  repoRoot?: string;
  /** Optional override for ~/.chrys/sessions (primarily for tests). */
  sessionsRoot?: string;
}

function canonicalPath(p: string): string {
  const abs = resolve(p);
  try {
    return realpathSync(abs);
  } catch {
    // Walk up until an existing ancestor is found so symlinks (e.g. /var -> /private/var)
    // are still resolved consistently for deleted files or non-existent subdirectories.
    const tail: string[] = [];
    let cur = abs;
    while (true) {
      const parent = dirname(cur);
      if (parent === cur) return abs;
      tail.unshift(basename(cur));
      cur = parent;
      try {
        return join(realpathSync(cur), ...tail);
      } catch {
        continue;
      }
    }
  }
}

function toPosix(rel: string): string {
  return sep === "/" ? rel : rel.split(sep).join("/");
}

function isWithin(parent: string, target: string): boolean {
  return target === parent || target.startsWith(parent + sep);
}

/**
 * Reads all iCode ACP session IDs recorded for a task in chronological order.
 * Supports both legacy single-file `icode-session-id.txt` and multi-session
 * `icode-session-history.jsonl`.
 */
export function readICodeSessionIds(agentDir: string): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  const push = (raw: unknown) => {
    const id = typeof raw === "string" ? raw.trim() : "";
    if (!id || !SESSION_ID_RE.test(id) || seen.has(id)) return;
    seen.add(id);
    ordered.push(id);
  };

  const historyPath = resolve(agentDir, "icode-session-history.jsonl");
  if (existsSync(historyPath)) {
    try {
      const ids = sessionHistory.read(historyPath, () => readFileSync(historyPath, "utf8").split("\n").flatMap(line => {
        const trimmed = line.trim();
        if (!trimmed) return [];
        try {
          const parsed = JSON.parse(trimmed) as { sessionId?: string };
          return typeof parsed?.sessionId === "string" ? [parsed.sessionId] : [];
        } catch {
          return [trimmed];
        }
      }));
      for (const id of ids) push(id);
    } catch { /* 会话文件可能正在替换。 */ }
  }
  const currentPath = resolve(agentDir, "icode-session-id.txt");
  if (existsSync(currentPath)) {
    try { push(currentSessionIds.read(currentPath, () => readFileSync(currentPath, "utf8"))); }
    catch { /* 会话文件可能正在替换。 */ }
  }

  return ordered;
}

function snapshotIn(sessionDir: string) {
  const finalFile = join(sessionDir, "session.json");
  const recoveryFile = join(sessionDir, "session.recovery.json");
  try {
    const final = statSync(finalFile, { throwIfNoEntry: false });
    const recovery = statSync(recoveryFile, { throwIfNoEntry: false });
    if (!final && !recovery) return undefined;
    const sessionFile = recovery && (!final || recovery.mtimeMs >= final.mtimeMs) ? recoveryFile : finalFile;
    return { sessionDir, sessionFile, mutationsDir: join(sessionDir, "mutations") };
  } catch {
    return undefined;
  }
}

function findSessionDirectory(root: string, id: string): string | undefined {
  if (!existsSync(root)) return undefined;
  try {
    const directories = sessionDirectories.read(root, () => {
      const byId = new Map<string, string | undefined>();
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !SESSION_ID_RE.test(entry.name)) continue;
        const normalized = entry.name.replace(/-/g, "");
        byId.set(normalized, byId.has(normalized) ? undefined : join(root, entry.name));
      }
      return byId;
    });
    return directories.get(id);
  } catch {
    return undefined;
  }
}

export function resolveICodeSessionDir(
  sessionId: string,
  agentDir: string,
  sessionsRoot?: string,
): { sessionDir: string; sessionFile: string; mutationsDir: string } | undefined {
  if (!SESSION_ID_RE.test(sessionId)) return undefined;
  const id = sessionId.replace(/-/g, "");
  const shortId = id.slice(0, 12);
  const isolated = join(agentDir, "icode-home", ".chrys", "sessions");
  const roots = sessionsRoot ? [sessionsRoot] : existsSync(isolated) ? [isolated]
    : [join(agentDir, ".chrys", "sessions"), join(homedir(), ".chrys", "sessions")];
  for (const root of roots) {
    const direct = snapshotIn(join(root, shortId))
      ?? (shortId !== sessionId ? snapshotIn(join(root, sessionId)) : undefined);
    if (direct) return direct;
    const dir = findSessionDirectory(resolve(root), id);
    const alternate = dir && snapshotIn(dir);
    if (alternate) return alternate;
  }
  return undefined;
}


export function readNativeSessionState(sessionId: string, agentDir: string): Record<string, any> | undefined {
  try {
    const session = resolveICodeSessionDir(sessionId, agentDir);
    if (!session) return;
    const snapshot = JSON.parse(readFileSync(session.sessionFile, "utf8"));
    if (snapshot.meta?.session_id === sessionId) return snapshot.state;
  } catch { /* 快照可能正在替换。 */ }
}

function classifyMutationPath(
  rawPath: string,
  repoRootCanonical?: string,
  workspaceCanonical?: string,
): ClassifiedFile | undefined {
  if (!rawPath || typeof rawPath !== "string") return undefined;
  const resolved = canonicalPath(rawPath);

  if (repoRootCanonical && isWithin(repoRootCanonical, resolved)) {
    const rel = toPosix(relative(repoRootCanonical, resolved));
    if (!rel || rel.startsWith("..")) return undefined;
    if (rel === ".git" || rel.startsWith(".git/")) return undefined;
    if (rel === ".mae-flow.json" || rel === ".mae-flow-dependencies.md") return undefined;
    if (rel === "node_modules" || rel.startsWith("node_modules/")) return undefined;

    if (rel.startsWith(".mae-flow-work/")) {
      const sub = rel.slice(".mae-flow-work/".length);
      if (!sub || sub === "panel-pulse.js") return undefined;
      const firstSeg = sub.split("/")[0] ?? "";
      if (IGNORED_WORK_DIRS.has(firstSeg)) return undefined;
      const fileName = basename(sub);
      if (fileName === ".ticket-id" || fileName === "review-evidence.jsonl") return undefined;
      if (!/\.(?:md|txt|json)$/i.test(fileName)) return undefined;
      return { kind: "doc", path: sub, label: fileName };
    }

    return { kind: "code", path: rel };
  }

  if (workspaceCanonical && isWithin(workspaceCanonical, resolved)) {
    const rel = toPosix(relative(workspaceCanonical, resolved));
    if (!rel || rel.startsWith("..")) return undefined;
    const firstSeg = rel.split("/")[0] ?? "";
    if (
      firstSeg === "pi-agent" ||
      firstSeg === "repositories" ||
      firstSeg === "delivery-summary" ||
      firstSeg === "delivery-experience" ||
      firstSeg === "delivery-improvements" ||
      rel === "events.jsonl" ||
      rel === "task.json" ||
      rel === "annotations.jsonl"
    ) {
      return undefined;
    }
    if (firstSeg === "requirement-analysis" || /\.(?:md|json)$/i.test(basename(rel))) {
      return { kind: "doc", path: rel, label: basename(rel) };
    }
  }

  return undefined;
}

function readStageTransitions(workspace: string): StageTransition[] {
  const eventsPath = resolve(workspace, "events.jsonl");
  if (!existsSync(eventsPath)) return NO_TRANSITIONS;
  try {
    return stageEvents.read(eventsPath, () => {
      const transitions: StageTransition[] = [];
      const content = readFileSync(eventsPath, "utf8");
      for (const line of content.split("\n")) {
        if (!line || !line.includes("advance_stage") && !line.includes("advance stage")) continue;
        let parsed: {
          kind?: string;
          ts?: string;
          payload?: { name?: string; input?: { target?: string; stage?: string }; is_error?: boolean };
        };
        try {
          parsed = JSON.parse(line);
        } catch {
          continue;
        }
        if (parsed.kind !== "tool_finished" || parsed.payload?.is_error) continue;
        const name = parsed.payload?.name;
        if (name !== "advance_stage" && name !== "advance stage") continue;
        const stage = parsed.payload?.input?.target ?? parsed.payload?.input?.stage;
        const tsMs = parsed.ts ? Date.parse(parsed.ts) : Number.NaN;
        if (!stage || !Number.isFinite(tsMs)) continue;
        // Avoid near-duplicate events emitted by both MCP tool and ACP tool_call_update.
        const prev = transitions.at(-1);
        if (prev && prev.stage === stage && Math.abs(tsMs - prev.tsMs) < 2000) continue;
        transitions.push({ tsMs, stage });
      }
      return transitions.sort((a, b) => a.tsMs - b.tsMs);
    });
  } catch {
    return NO_TRANSITIONS;
  }
}

function normalizeHash(hash: unknown): string | null {
  if (typeof hash !== "string") return null;
  const trimmed = hash.trim().toLowerCase();
  return SHA256_RE.test(trimmed) ? trimmed : null;
}

function readBlobText(mutationsDir: string, hash: string | null): string | undefined {
  if (hash === null) return "";
  if (!SHA256_RE.test(hash)) return undefined;
  const filePath = join(mutationsDir, hash);
  if (!existsSync(filePath)) return undefined;
  try {
    const buf = readFileSync(filePath);
    if (buf.length > FILE_LIMIT) return undefined;
    if (buf.includes(0) || !isUtf8(buf)) return undefined;
    return buf.toString("utf8");
  } catch {
    return undefined;
  }
}

function blobReadable(mutationsDir: string, hash: string | null): boolean {
  if (hash === null) return true;
  if (!SHA256_RE.test(hash)) return false;
  return existsSync(join(mutationsDir, hash));
}

function stageForTimestamp(tsMs: number, transitions: StageTransition[], defaultStage: string): string {
  let stage = defaultStage;
  for (const t of transitions) {
    if (t.tsMs <= tsMs) stage = t.stage;
    else break;
  }
  return stage;
}

export function countLineDiff(beforeText: string | undefined, afterText: string | undefined): { additions: number; deletions: number } {
  if (beforeText === undefined || afterText === undefined) return { additions: 0, deletions: 0 };
  if (beforeText === afterText) return { additions: 0, deletions: 0 };
  const split = (s: string) => (s ? s.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n") : []);
  const a = split(beforeText);
  const b = split(afterText);
  if (a.length === 0) return { additions: b.length, deletions: 0 };
  if (b.length === 0) return { additions: 0, deletions: a.length };

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }
  const remA = endA - start + 1;
  const remB = endB - start + 1;
  if (remA <= 0) return { additions: Math.max(0, remB), deletions: 0 };
  if (remB <= 0) return { additions: 0, deletions: Math.max(0, remA) };

  // Bounded LCS for medium hunks; O(N) multiset approximation for huge generated files.
  if (remA * remB <= 400_000) {
    let prev = new Uint16Array(remB + 1);
    let curr = new Uint16Array(remB + 1);
    for (let i = 0; i < remA; i++) {
      const lineA = a[start + i];
      for (let j = 0; j < remB; j++) {
        curr[j + 1] = lineA === b[start + j]
          ? prev[j]! + 1
          : (prev[j + 1]! >= curr[j]! ? prev[j + 1]! : curr[j]!);
      }
      const tmp = prev;
      prev = curr;
      curr = tmp;
      curr.fill(0);
    }
    const common = prev[remB]!;
    return { additions: remB - common, deletions: remA - common };
  }

  const counts = new Map<string, number>();
  for (let i = start; i <= endA; i++) {
    const k = a[i]!;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let matched = 0;
  for (let j = start; j <= endB; j++) {
    const k = b[j]!;
    const c = counts.get(k) ?? 0;
    if (c > 0) {
      matched++;
      counts.set(k, c - 1);
    }
  }
  return { additions: remB - matched, deletions: remA - matched };
}

function readSentAnnotationTimestamps(workspace: string): number[] {
  const path = resolve(workspace, "annotations.jsonl");
  if (!existsSync(path)) return NO_ANNOTATION_STAMPS;
  try {
    return annotationEvents.read(path, () => {
      const stamps: number[] = [];
      for (const line of readFileSync(path, "utf8").split("\n")) {
        if (!line.trim() || !line.includes("sent_at")) continue;
        try {
          const parsed = JSON.parse(line) as { sent_at?: string };
          const ms = parsed.sent_at ? Date.parse(parsed.sent_at) : Number.NaN;
          if (Number.isFinite(ms)) stamps.push(ms);
        } catch {
          continue;
        }
      }
      return stamps.sort((a, b) => a - b);
    });
  } catch {
    return NO_ANNOTATION_STAMPS;
  }
}

function titleForBucket(
  stage: string,
  files: CollapsedFile[],
  turnIndex: number,
  startedAtMs: number,
  sentAnnotationStamps: number[],
): string {
  if (STAGE_TITLES[stage]) return STAGE_TITLES[stage];
  if (files.every((f) => f.kind === "doc" && f.path.startsWith("requirement-analysis/"))) {
    return "需求分析";
  }
  if (sentAnnotationStamps.some((ts) => ts <= startedAtMs + 5000 && startedAtMs - ts < 30 * 60 * 1000)) {
    return "检视修复";
  }
  if (turnIndex > 0) return "后续修改";
  return "任务改动";
}

function mutationStats(mutationsDir: string, beforeHash: string | null, afterHash: string | null): FileStats {
  if (!blobReadable(mutationsDir, beforeHash) || !blobReadable(mutationsDir, afterHash)) {
    return { status: "unavailable", additions: 0, deletions: 0 };
  }
  const status = beforeHash === null ? "added" : afterHash === null ? "deleted" : "modified";
  return { status, ...countLineDiff(readBlobText(mutationsDir, beforeHash), readBlobText(mutationsDir, afterHash)) };
}

function collapseBucket(
  entries: TimedMutation[],
  mutationsDir: string,
  readStats: ReadFileStats,
): { files: CollapsedFile[]; startedAtMs: number; endedAtMs: number } {
  const byKey = new Map<
    string,
    { classified: ClassifiedFile; beforeHash: string | null; afterHash: string | null }
  >();
  let startedAtMs = Number.POSITIVE_INFINITY;
  let endedAtMs = 0;

  for (const item of entries) {
    if (item.tsMs < startedAtMs) startedAtMs = item.tsMs;
    if (item.tsMs > endedAtMs) endedAtMs = item.tsMs;
    const key = `${item.classified.kind}:${item.classified.path}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        classified: item.classified,
        beforeHash: item.beforeHash,
        afterHash: item.afterHash,
      });
    } else {
      existing.afterHash = item.afterHash;
    }
  }

  const files: CollapsedFile[] = [];
  for (const item of byKey.values()) {
    // Drop net no-op entries (e.g., iCode `implicit` same-hash mutations or create+delete in same period).
    if (item.beforeHash === item.afterHash) continue;
    files.push({
      ...item.classified,
      beforeHash: item.beforeHash,
      afterHash: item.afterHash,
      mutationsDir,
      ...readStats(item.beforeHash, item.afterHash),
    });
  }

  // Show code files first, then docs, sorted by path for predictable UI display.
  files.sort((a, b) => (a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === "code" ? -1 : 1));
  return { files, startedAtMs, endedAtMs };
}

function readSnapshot(file: string): SessionSnapshot | undefined {
  try {
    const path = realpathSync(file);
    return sessionSnapshots.read(path, () => {
      const raw = JSON.parse(readFileSync(path, "utf8")) as RawICodeSession;
      const turns = raw?.state?.chrys_mutations?.turns;
      return { turns: Array.isArray(turns) ? turns : [] };
    });
  } catch {
    return undefined;
  }
}

function buildPeriods(input: ICodeMutationsInput): BuiltPeriod[] | undefined {
  let transitions: StageTransition[] | undefined;
  let annotationStamps: number[] | undefined;
  let built: BuiltPeriod[] | undefined;
  for (const sessionId of readICodeSessionIds(input.agentDir)) {
    const resolved = resolveICodeSessionDir(sessionId, input.agentDir, input.sessionsRoot);
    if (!resolved) continue;
    const snapshot = readSnapshot(resolved.sessionFile);
    if (!snapshot?.turns.length) continue;
    built ??= [];
    transitions ??= readStageTransitions(input.workspace);
    annotationStamps ??= readSentAnnotationTimestamps(input.workspace);
    const mutationsDir = resolve(resolved.mutationsDir);
    // 快照引用按内容寻址的 blob。目录变化时重新识别晚到或被清理的 blob。
    let blobVersion = "";
    try {
      const stat = statSync(mutationsDir, { bigint: true, throwIfNoEntry: false });
      if (stat) blobVersion = `${stat.dev}:${stat.ino}:${stat.mtimeNs}:${stat.ctimeNs}`;
    } catch { /* 不可读取的 blob 按缺失处理。 */ }
    const cached = snapshot.projection;
    const reusableStats = cached?.mutationsDir === mutationsDir && cached.blobVersion === blobVersion;
    if (!cached || !reusableStats || cached.workspace !== input.workspace || cached.repoRoot !== input.repoRoot
        || cached.transitions !== transitions || cached.annotationStamps !== annotationStamps) {
      const stats = new Map<string, FileStats>();
      const readStats: ReadFileStats = (beforeHash, afterHash) => {
        const key = `${beforeHash ?? ""}:${afterHash ?? ""}`;
        const value = stats.get(key) ?? (reusableStats ? cached.stats.get(key) : undefined)
          ?? mutationStats(mutationsDir, beforeHash, afterHash);
        stats.set(key, value);
        return value;
      };
      const periods = buildSessionPeriods(input, sessionId, snapshot.turns, mutationsDir, transitions, annotationStamps, readStats);
      snapshot.projection = { workspace: input.workspace, repoRoot: input.repoRoot, mutationsDir, blobVersion,
        transitions, annotationStamps, periods, stats };
    }
    const offset = built.filter(entry => entry.files.length).length;
    for (const entry of snapshot.projection!.periods) {
      if (!offset) {
        built.push(entry);
        continue;
      }
      const turnNumber = entry.period.turnNumber + offset;
      const period = entry.files.length
        ? { ...entry.period, turnNumber, id: `r${turnNumber}`, label: `第 ${turnNumber} 轮` }
        : entry.period;
      periodMutations.set(period, entry.mutations);
      built.push({ ...entry, period });
    }
  }
  return built;
}

function buildSessionPeriods(
  input: ICodeMutationsInput,
  nativeSessionId: string,
  turns: RawICodeTurn[],
  mutationsDir: string,
  transitions: StageTransition[],
  sentAnnotationStamps: number[],
  readStats: ReadFileStats,
): BuiltPeriod[] {
  const repoRootCanonical = input.repoRoot ? canonicalPath(input.repoRoot) : undefined;
  const workspaceCanonical = input.workspace ? canonicalPath(input.workspace) : undefined;
  const built: BuiltPeriod[] = [];
  let roundCounter = 0;

  for (let turnIdx = 0; turnIdx < turns.length; turnIdx++) {
    const turn = turns[turnIdx];
    const rawMutations = Array.isArray(turn?.mutations) ? turn.mutations : [];
    if (!rawMutations.length) continue;

    const classifiedMutations: TimedMutation[] = [];

    for (const m of rawMutations) {
      if (!m || typeof m.path !== "string") continue;
      const classified = classifyMutationPath(m.path, repoRootCanonical, workspaceCanonical);
      if (!classified) continue;
      const tsMs = typeof m.timestamp === "number" && Number.isFinite(m.timestamp)
        ? Math.round(m.timestamp * 1000)
        : Date.now();
      classifiedMutations.push({
        classified,
        beforeHash: normalizeHash(m.before_hash),
        afterHash: normalizeHash(m.after_hash),
        tsMs,
      });
    }

    if (!classifiedMutations.length) continue;
    classifiedMutations.sort((a, b) => a.tsMs - b.tsMs);

    const minTs = classifiedMutations[0]!.tsMs;
    const maxTs = classifiedMutations[classifiedMutations.length - 1]!.tsMs;
    const innerTransitions = transitions.filter((t) => t.tsMs > minTs && t.tsMs < maxTs);

    // Determine whether this turn spans multiple workflow stages (common when
    // AskUserQuestion pauses inside a single ACP session/prompt turn).
    const buckets: Array<{ stage: string; items: typeof classifiedMutations }> = [];
    if (innerTransitions.length > 0) {
      const defaultStage = classifiedMutations.every(
        (m) => m.classified.kind === "doc" && m.classified.path.startsWith("requirement-analysis/"),
      )
        ? "analysis"
        : "grill";
      for (const item of classifiedMutations) {
        const stage = stageForTimestamp(item.tsMs, transitions, defaultStage);
        const last = buckets.at(-1);
        if (last && last.stage === stage) last.items.push(item);
        else buckets.push({ stage, items: [item] });
      }
    } else {
      const stage = transitions.length
        ? stageForTimestamp(minTs, transitions, classifiedMutations.every(
            (m) => m.classified.kind === "doc" && m.classified.path.startsWith("requirement-analysis/"),
          )
            ? "analysis"
            : "grill")
        : classifiedMutations.every(
              (m) => m.classified.kind === "doc" && m.classified.path.startsWith("requirement-analysis/"),
            )
          ? "analysis"
          : "";
      buckets.push({ stage, items: classifiedMutations });
    }

    for (const bucket of buckets) {
      const { files, startedAtMs, endedAtMs } = collapseBucket(bucket.items, mutationsDir, readStats);
      const id = files.length ? `r${++roundCounter}`
        : `${nativeSessionId}/${turnIdx}/${startedAtMs}`;
      const label = `第 ${roundCounter} 轮`;
      const title = titleForBucket(bucket.stage, files, turnIdx, startedAtMs, sentAnnotationStamps);
      const totalAdditions = files.reduce((sum, f) => sum + f.additions, 0);
      const totalDeletions = files.reduce((sum, f) => sum + f.deletions, 0);
      const fileStats: PeriodFileStat[] = files.map((f) => ({
        path: f.path,
        kind: f.kind,
        ...(f.label ? { label: f.label } : {}),
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
      }));
      built.push({
        period: {
          kind: "agent",
          id,
          label,
          title,
          turnNumber: roundCounter,
          native_session_id: nativeSessionId,
          native_turn_id: turn.turn_id,
          ...(bucket.stage ? { stage: bucket.stage } : {}),
          additions: totalAdditions,
          deletions: totalDeletions,
          fileStats,
          startedAt: new Date(startedAtMs).toISOString(),
          at: new Date(endedAtMs).toISOString(),
          files: files.map((f) => f.path),
        },
        files, mutationsDir, mutations: bucket.items,
      });
      periodMutations.set(built.at(-1)!.period, bucket.items);
    }
  }

  return built;
}

/**
 * Returns true if this task has at least one native iCode session file with
 * `chrys_mutations` state on disk.
 */
export function createICodeMutationsInput(workspace: string, repoRoot: string | undefined): ICodeMutationsInput {
  const agentDir = join(workspace, "agent");
  const isolated = join(agentDir, "icode-home", ".chrys", "sessions");
  return { workspace, agentDir: existsSync(isolated) ? agentDir : join(workspace, "pi-agent"), repoRoot,
    ...(existsSync(isolated) ? { sessionsRoot: isolated } : {}) };
}

export function hasICodeMutations(input: ICodeMutationsInput): boolean {
  const sessionIds = readICodeSessionIds(input.agentDir);
  for (const sessionId of sessionIds) {
    const resolved = resolveICodeSessionDir(sessionId, input.agentDir, input.sessionsRoot);
    if (!resolved) continue;
    if (readSnapshot(resolved.sessionFile)?.turns.length) return true;
  }
  return false;
}

export function listICodeChangePeriods(input: ICodeMutationsInput): ChangePeriod[] {
  return readICodeChangePeriods(input) ?? [];
}

/** undefined 表示没有 iCode 快照，调用方可以读取旧会话的改动记录。 */
export function readICodeChangePeriods(input: ICodeMutationsInput): ChangePeriod[] | undefined {
  return buildPeriods(input)?.filter(entry => entry.files.length).map(({ period, mutations }) => {
    const copy = { ...period, files: [...period.files], fileStats: period.fileStats.map(stat => ({ ...stat })) };
    periodMutations.set(copy, mutations);
    return copy;
  });
}

export function readICodeRoundTitle(input: ICodeMutationsInput, turnId: string): string | undefined {
  const found = buildPeriods(input)?.find((entry) => entry.period.id === turnId);
  return found?.period.title;
}

export function readICodeAgentRound(
  input: ICodeMutationsInput,
  turnId: string,
  selection?: { path: string; kind: string },
): ReviewChangesResult {
  const found = buildPeriods(input)?.find((entry) => entry.period.id === turnId);
  return found ? renderRoundFiles(found.files, selection) : { available: false };
}

function renderRoundFiles(files: CollapsedFile[], selection?: { path: string; kind: string }): ReviewChangesResult {
  if (!selection) {
    return {
      available: true,
      partial: files.some((f) => f.status === "unavailable"),
      files: files.map((f) => ({
        path: f.path,
        kind: f.kind,
        ...(f.label ? { label: f.label } : {}),
        related: false,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
      })),
    };
  }

  const target = files.find((f) => f.path === selection.path && f.kind === selection.kind);
  if (!target) return { available: false };

  const previous = readBlobText(target.mutationsDir, target.beforeHash);
  const current = readBlobText(target.afterMutationsDir ?? target.mutationsDir, target.afterHash);
  if (previous === undefined || current === undefined) return { available: false };
  return { available: true, previous, current };
}

/**
 * Matches a sent/answered review annotation to the exact iCode Turn (`r1`, `r2`...)
 * that modified its target file or produced its response.
 */
export function annotationForDisplay(item: Annotation): Annotation {
  if (!item.response?.fixing_native_turn) return item;
  const { fixing_native_turn: _nativeTurn, ...response } = item.response;
  return { ...item, response };
}

export function matchAnnotationFixingTurn(
  annotation: {
    sent_at?: string;
    file?: string;
    artifact?: string;
    response?: { outcome?: string; responded_at?: string; fixing_native_turn?: { session_id: string; turn_id: number } };
  },
  periods: ChangePeriod[],
): { id: string; turnNumber: number; label: string; title?: string; file?: string } | undefined {
  if (!periods.length || !annotation.sent_at) return undefined;
  const sentMs = Date.parse(annotation.sent_at);
  if (!Number.isFinite(sentMs)) return undefined;

  const targetCandidates = [annotation.file, annotation.artifact]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.replace(/\\/g, "/").replace(/^\.mae-flow-work\//, ""));

  const responseMs = Date.parse(annotation.response?.responded_at ?? "");
  if (!Number.isFinite(responseMs) || responseMs < sentMs) return undefined;
  const insideRound = (ms: number) => ms >= sentMs && ms <= responseMs;
  const fileMatches = (p: ChangePeriod): string | undefined => {
    const mutations = periodMutations.get(p);
    const files = mutations ? mutations.filter(item => insideRound(item.tsMs)).map(item => item.classified.path) : p.files ?? [];
    for (const f of files) {
      const norm = f.replace(/\\/g, "/");
      if (targetCandidates.some((cand) => cand === norm || norm.endsWith(`/${cand}`) || cand.endsWith(`/${norm}`))) {
        return f;
      }
    }
    return undefined;
  };

  const agentPeriods = periods.filter(period => period.kind === "agent");
  const native = annotation.response?.fixing_native_turn;
  if (!native) return undefined;
  const matchingSession = agentPeriods.filter(period => period.native_session_id === native.session_id);
  const withinWindow = (period: ChangePeriod) => periodMutations.get(period)?.some(item => insideRound(item.tsMs))
    ?? insideRound(Date.parse(period.at));
  const sameTurn = matchingSession.filter(period => period.native_turn_id === native.turn_id && withinWindow(period));
  let chosen: ChangePeriod | undefined = sameTurn.findLast(period => fileMatches(period));
  if (!chosen) {
    chosen = matchingSession.filter(period => period.native_turn_id !== undefined
      && period.native_turn_id <= native.turn_id && withinWindow(period) && fileMatches(period))
      .reduce<ChangePeriod | undefined>((latest, period) =>
        !latest || period.native_turn_id! >= latest.native_turn_id! ? period : latest, undefined);
  }
  chosen ??= sameTurn.at(-1);
  if (!chosen) return undefined;
  const file = fileMatches(chosen);
  return { id: chosen.id, turnNumber: chosen.turnNumber ?? (Number(chosen.id.replace(/^r/, "")) || 1),
    label: chosen.label, ...(chosen.title ? { title: chosen.title } : {}), ...(file ? { file } : {}) };
}

interface HistoricalRespondOp {
  id: string;
  sent_at?: string;
  response: NonNullable<Annotation["response"]>;
}

const historicalAnnotationResponses = new FileProjectionCache<HistoricalRespondOp[]>(64);

function collectAnnotationResponses(workspace: string, annotations: readonly Annotation[]): Array<{
  annotation: Annotation;
  sent_at?: string;
  response: NonNullable<Annotation["response"]>;
}> {
  const byId = new Map(annotations.map(item => [item.id, item]));
  const logPath = join(workspace, "annotations.jsonl");
  const historical = historicalAnnotationResponses.read(logPath, () => {
    const raw = readFileSync(logPath, "utf8");
    const sentById = new Map<string, string>();
    const out: HistoricalRespondOp[] = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as Record<string, any>;
        const initial = parsed.op === "add" ? parsed.record : parsed.op === "create" ? parsed.record ?? parsed : undefined;
        const sent = parsed.op === "sent" ? parsed.at : parsed.op === "mark_sent" ? parsed.sent_at : undefined;
        if (initial?.id && initial.sent_at) sentById.set(initial.id, initial.sent_at);
        if (Array.isArray(parsed.ids) && typeof sent === "string") {
          for (const id of parsed.ids) sentById.set(String(id), sent);
        } else if (parsed.op === "respond" && typeof parsed.id === "string" && parsed.response?.responded_at) {
          out.push({ id: parsed.id, sent_at: sentById.get(parsed.id), response: parsed.response });
          sentById.delete(parsed.id);
        } else if (parsed.op === "clarified" && typeof parsed.id === "string" && typeof parsed.at === "string") {
          sentById.set(parsed.id, parsed.at);
        } else if (["reopen", "edit", "clarification_reply"].includes(parsed.op)) {
          sentById.delete(parsed.id);
        }
      } catch {
        // ignore malformed lines
      }
    }
    return out;
  }) ?? [];

  const results: Array<{ annotation: Annotation; sent_at?: string; response: NonNullable<Annotation["response"]> }> = [];
  const seen = new Set<string>();
  for (const row of historical) {
    const ann = byId.get(row.id);
    if (!ann) continue;
    const key = `${row.id}\0${row.response.responded_at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ annotation: ann, sent_at: row.sent_at, response: row.response });
  }
  const hasHistory = new Set(historical.map(row => row.id));
  for (const ann of annotations) {
    if (hasHistory.has(ann.id)) continue;
    const responses = (ann as Annotation & { responses?: NonNullable<Annotation["response"]>[] }).responses
      ?? (ann.response ? [ann.response] : []);
    const ordered = [...responses].sort((a, b) => a.responded_at.localeCompare(b.responded_at));
    for (const [index, response] of ordered.entries()) {
      results.push({ annotation: ann, sent_at: ordered[index - 1]?.responded_at ?? ann.sent_at ?? ann.created_at, response });
    }
  }
  results.sort((a, b) => a.response.responded_at.localeCompare(b.response.responded_at));
  return results;
}

/** 只有回执的改动范围等于整轮时，才能向页面提供整轮入口。 */
export function listICodeReviewPeriods(input: ICodeMutationsInput, annotations: readonly Annotation[]): ChangePeriod[] {
  if (!annotations.length) return [];
  const periods = buildPeriods(input) ?? [];
  const responses = collectAnnotationResponses(input.workspace, annotations);
  const counts = new Map<string, number>();
  for (const entry of responses) counts.set(entry.annotation.id, (counts.get(entry.annotation.id) ?? 0) + 1);
  const agent = periods.map(entry => entry.period);
  return responses.flatMap(({ annotation, sent_at, response }) => {
    const fixing = matchAnnotationFixingTurn({ sent_at, file: annotation.file, artifact: annotation.artifact, response }, agent);
    const selected = fixing && periods.find(entry => entry.period.id === fixing.id);
    if (!selected) return [];
    const from = Date.parse(sent_at!), to = Date.parse(response.responded_at);
    const sameTurn = periods.filter(entry => entry.period.native_session_id === selected.period.native_session_id
      && entry.period.native_turn_id === selected.period.native_turn_id);
    const wholeRound = counts.get(annotation.id) === 1 && sameTurn.length === 1 && selected.files.length > 0
      && selected.mutations.every(item => item.tsMs >= from && item.tsMs <= to);
    return [{
      kind: "review", id: annotation.id, at: response.responded_at,
      label: response.revision > 0 ? `第 ${response.revision} 次返工` : "首次处理",
      title: annotation.file || annotation.artifact,
      ...(wholeRound ? { responseTurn: selected.period.id } : {}),
    }];
  });
}

export function readICodeReviewRound(
  input: ICodeMutationsInput,
  annotations: readonly Annotation[],
  annotationId: string,
  at: string,
  selection?: { path: string; kind: string },
): ReviewChangesResult | undefined {
  const periods = buildPeriods(input);
  if (!periods) return undefined;
  const responses = collectAnnotationResponses(input.workspace, annotations)
    .filter(entry => entry.annotation.id === annotationId && (at === "all" || entry.response.responded_at === at));
  const agentPeriods = periods.map(entry => entry.period);
  const matched = new Map<TimedMutation, string>();
  for (const { annotation, sent_at, response } of responses) {
    const fixing = matchAnnotationFixingTurn({ sent_at, file: annotation.file, artifact: annotation.artifact, response }, agentPeriods);
    const period = fixing && agentPeriods.find(entry => entry.id === fixing.id);
    if (!period) continue;
    const from = Date.parse(sent_at!), to = Date.parse(response.responded_at);
    for (const entry of periods) {
      if (entry.period.native_session_id !== period.native_session_id || entry.period.native_turn_id !== period.native_turn_id) continue;
      for (const mutation of entry.mutations) if (mutation.tsMs >= from && mutation.tsMs <= to) {
        matched.set(mutation, entry.mutationsDir);
      }
    }
  }
  if (!matched.size) return { available: false };
  const net = new Map<string, Pick<CollapsedFile, keyof ClassifiedFile | "beforeHash" | "afterHash" | "mutationsDir" | "afterMutationsDir">>();
  for (const [mutation, mutationsDir] of [...matched].sort(([a], [b]) => a.tsMs - b.tsMs)) {
    const { classified, beforeHash, afterHash } = mutation;
    const key = `${classified.kind}:${classified.path}`, first = net.get(key);
    net.set(key, first ? { ...first, afterHash, afterMutationsDir: mutationsDir }
      : { ...classified, beforeHash, afterHash, mutationsDir });
  }
  const files = [...net.values()].filter(file => file.beforeHash !== file.afterHash).map(file => {
    const previous = readBlobText(file.mutationsDir, file.beforeHash);
    const current = readBlobText(file.afterMutationsDir ?? file.mutationsDir, file.afterHash);
    const status = previous === undefined || current === undefined ? "unavailable" as const
      : file.beforeHash === null ? "added" as const : file.afterHash === null ? "deleted" as const : "modified" as const;
    return { ...file, status, ...countLineDiff(previous, current) };
  });
  files.sort((a, b) => a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === "code" ? -1 : 1);
  return renderRoundFiles(files, selection);
}
