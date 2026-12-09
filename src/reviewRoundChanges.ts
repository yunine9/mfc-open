import type { RoundTitleEvidence } from "./reviewRoundTitle.ts";
import { requirementWork, type ReviewWorkScope } from "./reviewWorkScope.ts";
import { TaskDocumentGit, type DocumentVersion } from "./taskDocumentGit.ts";
import type { SemanticEvent } from "./semanticEvents.ts";
import type { ChangePeriod, ReviewChangeFile, ReviewChangesResult } from "./reviewRoundChangeTypes.ts";
import { isUtf8 } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import { constants, closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readdirSync, readSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import type { Annotation } from "./annotations.ts";
import { safeArtifactRelativePath } from "./artifacts.ts";
import { runSafeWorktreeGit, runSafeWorktreeGitAsync } from "./safeGit.ts";

const FILE_LIMIT = 512 * 1024;
const MAX_FILES = 160;
const MAX_BYTES = 6 * 1024 * 1024;
const digest = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
type Image = { git?: string; docBlob?: string; blob?: string; unknown?: true; stamp?: string } | null;
interface Entry { path: string; annotationName?: string; label?: string; image: Image; base?: string }
interface Snapshot { documentCommit?: string; root?: string; head?: string; code: Entry[]; docs: Entry[]; incomplete: boolean; codeComplete: boolean; docsComplete: boolean }
type ToolProof = NonNullable<ReviewChangeFile["tool"]>;
interface ObservedTurn { tools: Map<string, { at: string; tool: ToolProof }> }
interface Round {
  before: string; after: string; at: string; revision: number; returned: number; related: string[];
  startedAt?: string; responseTurn?: string; codeReview?: boolean;
  tools?: { kind: string; path: string; tool: ToolProof }[];
}
type Comparison = Pick<Round, "before" | "after" | "related" | "tools" | "codeReview">;
type AgentRound = (Round & { startedAt: string; endEventId: number; failed: boolean })
  | { startedAt: string; before: string; after?: undefined };
interface TaskRound {
  number: number; before: string; startedAt: string; at: string; version?: string;
  members: string[]; related: string[]; tools?: Round["tools"];
  scope?: ReviewWorkScope; end?: string; next?: ReviewWorkScope; answered?: string[];
}
interface BatchReceipt { batch: number; at: string; earlier?: number[] }
function currentAnswer(item: Annotation) {
  return item.clarifications?.filter(row => row.answer !== undefined && row.revision === (item.rework ?? 0)).at(-1)?.answered_at;
}
function memberKey(item: Annotation) {
  const answer = currentAnswer(item);
  return JSON.stringify(answer ? [item.id, item.rework ?? 0, answer] : [item.id, item.rework ?? 0]);
}
interface PreparedBatch { before: string; keys: string[]; at: string }
interface Sources {
  workspace: string; root?: string;
  documents(onIncomplete?: () => void): { annotationName?: string; root: string; path: string; name: string; label: string }[];
  texts(): { name: string; label: string; content: string }[];
}
interface ArchivedChanges { changes: Change[]; partial: boolean; recorded?: number }
interface Change { tool?: ToolProof; path: string; label?: string; kind: "code" | "doc"; before: Image; after: Image; related: boolean }
function jsonFile<T>(path: string): T { return JSON.parse(readFileSync(path, "utf8")); }
function atomic(path: string, content: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = path + "." + randomUUID();
  try { writeFileSync(tmp, content, { mode: 0o600 }); renameSync(tmp, path); }
  finally { rmSync(tmp, { force: true }); }
}
function canonicalPath(path: string) {
  try { return realpathSync(path); }
  catch {
    try { return join(realpathSync(dirname(path)), basename(path)); }
    catch { return resolve(path); }
  }
}
function gitImage(hash?: string): Image { return hash && !/^0+$/.test(hash) ? { git: hash } : null; }
function same(a: Image, b: Image) {
  if (!a || !b) return a === b;
  if (a.unknown || b.unknown) return !!a.stamp && a.stamp === b.stamp;
  return a.blob && b.blob ? a.blob === b.blob : !!a.git && a.git === b.git;
}
export function reviewArchiveDirectory(dataDir: string, taskId: string) {
  return join(dataDir, ".review-rounds", digest(taskId));
}

/** 已修改的工作文件和任务文档就地定格。干净的代码使用 Git 的不可变 blob。 */
export class ReviewRoundChanges {
  private documents: TaskDocumentGit;
  constructor(private dir: string, private sources: () => Sources, private baseScope: (startsSession?: boolean) => ReviewWorkScope | undefined = () => undefined,
    private summarize?: (evidence: RoundTitleEvidence) => Promise<string | undefined>) { this.documents = new TaskDocumentGit(dir); }
  private currentTurn?: ObservedTurn;

  private save(data: string | Buffer) {
    const hash = digest(data), path = join(this.dir, "objects", hash);
    if (!existsSync(path)) atomic(path, data);
    return hash;
  }
  private static pending = new Map<string, Promise<{ partial: boolean; changes: Change[] }>>();
  private snapshot() {
    const source = this.sources(), root = source.root;
    const snap: Snapshot = { root, code: [], docs: [], incomplete: false, codeComplete: true, docsComplete: true };
    let bytes = 0;
    const versions: DocumentVersion[] = [];
    const image = (data: Buffer, docPath?: string): Image => {
      if (data.length > FILE_LIMIT || bytes + data.length > MAX_BYTES) return { unknown: true };
      if (data.includes(0) || !isUtf8(data)) {
        return { unknown: true, stamp: digest(data) };
      }
      bytes += data.length;
      const hash = createHash(!docPath && snap.head?.length === 64 ? "sha256" : "sha1")
        .update(`blob ${data.length}\0`).update(data).digest("hex");
      if (docPath) {
        versions.push({ path: docPath, oid: hash, data });
        return { docBlob: hash, git: hash };
      }
      return { blob: this.save(data), git: hash };
    };
    const workspace = realpathSync(source.workspace);
    const within = (path: string) => path === workspace || path.startsWith(workspace + sep);
    const file = (base: string, path: string, docPath?: string): Image => {
      try {
        const real = realpathSync(path), parent = realpathSync(base);
        if (!within(parent) || !real.startsWith(parent + sep) || resolve(parent, relative(base, path)) !== real) return { unknown: true };
        const fd = openSync(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const stat = fstatSync(fd);
          if (!stat.isFile()) return { unknown: true };
          if (stat.size > FILE_LIMIT || stat.size + bytes > MAX_BYTES) return { unknown: true,
            stamp: [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join("/") };
          const buf = Buffer.alloc(stat.size + 1);
          const n = readSync(fd, buf, 0, buf.length, 0);
          return n === stat.size ? image(buf.subarray(0,n), docPath) : { unknown: true };
        } finally { closeSync(fd); }
      } catch (e) { return (e as NodeJS.ErrnoException).code === "ENOENT" ? null : { unknown: true }; }
    };
    for (const doc of source.texts()) snap.docs.push({ path: doc.name, label: doc.label, image: image(Buffer.from(doc.content), doc.name) });
    const docs = source.documents(() => { snap.docsComplete = false; });
    if (docs.length > MAX_FILES) snap.docsComplete = false;
    for (const doc of docs.slice(0, MAX_FILES)) snap.docs.push({ path: doc.name, annotationName: doc.annotationName, label: doc.label, image: file(doc.root, doc.path, doc.name) });
    const completeDocs = snap.docsComplete && snap.docs.every(entry => !entry.image?.unknown);
    snap.incomplete ||= !completeDocs;
    try { snap.documentCommit = this.documents.capture(versions, completeDocs); }
    catch (error) {
      // Git 暂时不可写时仍用旧格式保存正文，归档失败不能中断任务。
      console.warn("任务文档 Git 归档失败", error instanceof Error ? error.message : error);
      snap.incomplete = true;
      const blobs = new Map(versions.map(v => [v.oid, this.save(v.data)]));
      for (const entry of snap.docs) {
        if (entry.image?.docBlob) entry.image = { git: entry.image.docBlob, blob: blobs.get(entry.image.docBlob) };
      }
    }
    if (root && existsSync(join(root, ".git"))) {
      try {
        if (!within(realpathSync(root))) throw Error("代码仓超出任务目录");
        // 单次只读查询同时取得 HEAD 和未提交文件。慢仓库退化为部分记录，不阻塞交办重试。
        const standalone = resolve(root) !== resolve(source.workspace);
        // 旧任务可能把平台账本和代码放在一起，未跟踪的宿主文件不属于代码。
        if (!standalone) snap.incomplete = true;
        const untracked = standalone ? "all" : "no";
        const status = runSafeWorktreeGit(root, ["--no-optional-locks", "status", "--porcelain=v2", "--branch", "--no-ahead-behind", "-z", "--no-renames",
          "--ignore-submodules=all", "--untracked-files=" + untracked], { timeoutMs: 350, maxBuffer: 512 * 1024 });
        if (status.status !== 0) throw Error("status");
        for (const line of status.stdout.split("\0")) {
          if (line.startsWith("# branch.oid ")) { snap.head = line.slice(13); continue; }
          if (!line || line.startsWith("#")) continue;
          const tracked = /^1 \S+ \S+ \S+ \S+ \S+ ([a-f0-9]+) [a-f0-9]+ ([\s\S]+)$/.exec(line);
          const name = tracked?.[2] ?? (line.startsWith("? ") ? line.slice(2) : undefined);
          if (!name) { snap.codeComplete = false; continue; }
          const path = safeArtifactRelativePath(root, name);
          if (!path || path !== name || path.split("/").includes(".git")) continue;
          if (snap.code.length >= MAX_FILES) { snap.codeComplete = false; break; }
          snap.code.push({ path, base: tracked?.[1], image: file(root, join(root, path)) });
        }
      } catch { snap.codeComplete = false; }
    }
    snap.incomplete ||= !snap.codeComplete || !snap.docsComplete;
    return this.save(JSON.stringify(snap));
  }
  private note(id: string) { return join(this.dir, "notes", digest(id)); }
  private startFile(item: Annotation) {
    const answer = currentAnswer(item);
    return join(this.note(item.id), "start-" + (item.rework ?? 0) + (answer ? "-" + digest(answer) : ""));
  }
  private prepared = new Map<string, PreparedBatch>();
  private timeline(): TaskRound[] {
    const path = join(this.dir, "rounds.json");
    return existsSync(path) ? jsonFile(path) : [];
  }
  private saveTimeline(rounds: TaskRound[]) {
    atomic(join(this.dir, "rounds.json"), JSON.stringify(rounds));
    if (!this.summarize) return;
    for (const round of rounds.slice(-2)) {
      if (!round.end || !round.version || round.number <= this.lastScheduledTitle) continue;
      this.lastScheduledTitle = round.number;
      setImmediate(() => { void this.roundTitle("r" + round.number).catch(() => {}); });
    }
  }

  private lastScheduledTitle = 0;
  private pendingTitles = new Map<string, Promise<string | undefined>>();
  async roundTitle(id: string): Promise<string | undefined> {
    if (!/^(r)?[1-9]\d*$/.test(id)) return;
    let startedAt: string, at: string, version: string, manifest: string, work: string | undefined;
    let reviews: string[] = [];
    if (id.startsWith("r")) {
      const round = this.timeline().find(r => "r" + r.number === id);
      if (!round?.end || !round.version) return;
      ({ startedAt, at, version } = round);
      work = round.scope?.title;
      reviews = [...new Set(round.members.flatMap(key => {
        try { const [id] = JSON.parse(key); return typeof id === "string" ? [id] : []; } catch { return []; }
      }))];
      manifest = join(this.dir, "objects", version);
    } else {
      manifest = join(this.dir, "agent", id);
      if (!existsSync(manifest)) return;
      const round = jsonFile<AgentRound>(manifest);
      if (!round.after) return;
      ({ startedAt, at } = round);
      version = round.after;
    }
    const path = join(this.dir, "round-titles", id + "-" + digest([version, startedAt, at].join("|")));
    if (existsSync(path)) return readFileSync(path, "utf8");
    if (!this.summarize) return;
    const pending = this.pendingTitles.get(path);
    if (pending) return pending;
    const generate = async () => {
      const info = await this.fileIndex(manifest);
      const title = await this.summarize!({ startedAt, at, work, reviews, files: info?.files ?? [] });
      if (title) atomic(path, title);
      return title;
    };
    const job = generate().finally(() => this.pendingTitles.delete(path));
    this.pendingTitles.set(path, job);
    return job;
  }
  private legacyCount() {
    const dir = join(this.dir, "agent");
    return existsSync(dir) ? readdirSync(dir).filter(id => /^\d+$/.test(id)).length : 0;
  }
  private appendRound(rounds: TaskRound[], scope: ReviewWorkScope, before: string, at: string) {
    const number = (rounds.at(-1)?.number ?? this.legacyCount()) + 1;
    if (scope.members?.length && !scope.firstRound) scope = { ...scope, firstRound: number };
    const round: TaskRound = { number,
      before, startedAt: at, at, scope, members: scope.members ?? [], related: [...(scope.paths ?? [])] };
    rounds.push(round);
    return round;
  }
  prepare(items: Annotation[]) {
    const keys = items.map(memberKey);
    const batch = { before: this.snapshot(), keys, at: new Date().toISOString() };
    for (const key of keys) this.prepared.set(key, batch);
    return () => { for (const key of keys) if (this.prepared.get(key) === batch) this.prepared.delete(key); };
  }
  /** 交办记录只保留批次、版本和备用起点；执行方接手前不改变轮号。 */
  async submitted(items: Annotation[]) {
    const fresh = items.filter(item => !existsSync(this.startFile(item)));
    if (!fresh.length) return;
    let fallback: PreparedBatch | undefined;
    for (const item of fresh) {
      const batch = this.prepared.get(memberKey(item)) ?? (fallback ??= {
        before: this.snapshot(), at: new Date().toISOString(), keys: fresh.map(memberKey),
      });
      const file = this.startFile(item);
      atomic(file + ".at", batch.at);
      atomic(file + ".group", JSON.stringify(batch.keys));
      atomic(file, batch.before);
    }
  }
  private checkpoint(current: TaskRound, after: string, at: string) {
    const proofs = new Map(current.tools?.map(proof => [JSON.stringify([proof.kind, proof.path]), proof]));
    if (this.currentTurn) {
      for (const proof of this.toolProofs(this.currentTurn, "")) proofs.set(JSON.stringify([proof.kind, proof.path]), proof);
    }
    current.tools = [...proofs.values()];
    const record: Comparison = { before: current.before, after, related: current.related, tools: current.tools, codeReview: true };
    current.version = this.save(JSON.stringify(record));
    current.at = at;
    return this.archivedChanges(join(this.dir, "objects", current.version), record);
  }
  private lastBase = requirementWork;
  private base(startsSession = false) {
    this.lastBase = this.baseScope(startsSession) ?? this.lastBase;
    return this.lastBase;
  }

  private continuation(scope: ReviewWorkScope | undefined, base: ReviewWorkScope, rounds: TaskRound[]): ReviewWorkScope {
    while (scope?.temporary && scope.goal === base.goal) {
      if (!scope.members?.length) return scope;
      const answered = new Set(rounds.filter(r => r.scope?.key === scope!.key).flatMap(r => r.answered ?? []));
      if (scope.members.some(key => !answered.has(key))) return scope;
      scope = scope.resume;
    }
    return base;
  }

  /** 切换前后的快照共用一个版本。交回后首次产生改动时才列出接续的一轮。 */
  private async observe(at: string, options: { take?: ReviewWorkScope; checkpoint?: boolean; close?: boolean; afterWrite?: boolean; startsSession?: boolean } = {}) {
    const rounds = this.timeline();
    let last = rounds.at(-1);
    const base = this.base(options.startsSession);
    const inherited = last?.end ? last.next : last?.scope;
    const next = options.take ?? this.continuation(inherited, base, rounds);
    if (last && !options.close && !options.checkpoint && inherited?.key === next.key && !(last.end && options.afterWrite)) return;
    const image = this.snapshot();
    const jobs: Promise<ArchivedChanges>[] = [];
    if (!last && (!options.take || !this.legacyCount())) last = this.appendRound(rounds, base, image, at);
    if (last?.end && image !== last.end) {
      // 上次交回到这次观察之间已经写入的内容，属于当时接回的工作。
      last = this.appendRound(rounds, last.next ?? base, last.end, last.at);
    }
    if (options.take?.key.startsWith("review:") && options.take.members?.length && last && !last.end && last.scope?.key.startsWith("review:")
        && last.scope.goal === base.goal && !last.answered?.length && image === last.before) {
      // 模型可能先接下两批，再一起修改同一个文件。两份回执都应指向发生修改的那一轮。
      last.members = [...new Set([...last.members, ...options.take.members])].sort();
      last.scope.members = last.members;
      last.related = [...new Set([...last.related, ...(options.take.paths ?? [])])];
      this.saveTimeline(rounds);
      return;
    }
    if (last && !last.end && last.scope?.key !== next.key) {
      jobs.push(this.checkpoint(last, image, at));
      last.end = image;
      this.currentTurn?.tools.clear();
    }
    if ((!last || last.end) && !options.close) {
      if (options.take || !last) {
        const target = { ...next, goal: base.goal };
        if (target.temporary && inherited?.temporary && inherited.key !== target.key && inherited.goal === base.goal) target.resume = inherited;
        last = this.appendRound(rounds, target, image, at);
      } else {
        last.next = next;
      }
    }
    if (options.close && last?.end && inherited?.temporary) last.next = this.continuation(inherited.resume, base, rounds);
    if (last && !last.end && (options.close || options.checkpoint)) {
      jobs.push(this.checkpoint(last, image, at));
      if (options.close) {
        last.end = image;
        last.next = this.continuation(last.scope?.resume, base, rounds);
        this.currentTurn?.tools.clear();
      }
    }
    this.saveTimeline(rounds);
    await Promise.all(jobs);
  }

  async begin(items: Annotation[], eligible = items, publication?: "需求原文" | "整体 Story") {
    if (!items.length) return;
    const keys = new Set(items.map(memberKey));
    for (const item of items) {
      const file = this.startFile(item) + ".group";
      if (existsSync(file)) for (const key of jsonFile<string[]>(file)) keys.add(key);
    }
    const batch = eligible.filter(item => keys.has(memberKey(item)) && !item.response && !item.resolution);
    if (!batch.length) return;
    const members = batch.map(memberKey).sort();
    const current = this.timeline().at(-1);
    if (current && !current.end && current.scope && members.every(key => current.members.includes(key))) return;
    await this.observe(new Date().toISOString(), { take: { key: (publication ?? "review") + ":" + digest(JSON.stringify(members)),
      title: publication ? publication + "检视" : "检视意见", temporary: true, members, paths: batch.map(item => item.kind === "doc" ? item.artifact : item.file) } });
  }

  takeInstruction(id: string) {
    return this.observe(new Date().toISOString(), { take: { key: "instruction:" + id, title: "插话要求", temporary: true } });
  }
  async resumeWork() {
    const last = this.timeline().at(-1);
    if (!(last?.end ? last.next : last?.scope)?.temporary) return;
    return this.observe(new Date().toISOString(), { close: true });
  }
  async endTask() {
    if (!this.timeline().length) return;
    return this.observe(new Date().toISOString(), { close: true });
  }
  async finish(item: Annotation) {
    const response = item.response;
    if (!response) return;
    const roundFile = join(this.note(item.id), "round-" + digest(response.responded_at));
    if (existsSync(roundFile)) return;
    const key = memberKey(item);
    const prior = this.timeline().at(-1);
    let resumed: Promise<void> | undefined;
    if (prior?.end && prior.next?.members?.includes(key)) {
      // 恢复前一批后可以直接答复，期间可能只有一次写操作。
      resumed = this.observe(response.responded_at, { afterWrite: true });
    }
    const rounds = this.timeline();
    const target = [...rounds].reverse().find(round => round.members.includes(key));
    if (target) {
      const earlier = rounds.filter(r => r.number >= (target.scope?.firstRound ?? target.number)
        && r.number < target.number && r.members.includes(key)).map(r => r.number);
      const pointer: BatchReceipt = { batch: target.number, at: response.responded_at, ...(earlier.length ? { earlier } : {}) };
      let work: Promise<ArchivedChanges> | undefined;
      target.answered = [...new Set([...(target.answered ?? []), key])];
      if (target === rounds.at(-1) && !target.end) {
        for (const evidence of response.evidence) {
          const path = evidence.replace(/:\d+(?:-\d+)?$/, "");
          if (!target.related.includes(path)) target.related.push(path);
        }
        const image = this.snapshot();
        work = this.checkpoint(target, image, new Date().toISOString());
        const answered = new Set(rounds.filter(r => r.scope?.key === target.scope?.key).flatMap(r => r.answered ?? []));
        if (target.members.every(member => answered.has(member))) {
          target.end = image;
          target.next = this.continuation(target.scope?.resume, this.base(), rounds);
          this.currentTurn?.tools.clear();
        }
      }
      const last = rounds.at(-1);
      if (last?.end && last.next?.temporary) last.next = this.continuation(last.next, this.base(), rounds);
      this.saveTimeline(rounds);
      atomic(roundFile, JSON.stringify(pointer));
      await Promise.all([resumed, work]);
      return;
    }
    // 只有交办和答复记录时，提供这两刻之间的差异，不虚构精确的处理轮。
    if (!existsSync(this.startFile(item))) return;
    const before = readFileSync(this.startFile(item), "utf8");
    const after = this.snapshot();
    const related = [item.kind === "doc" ? item.artifact : item.file, ...response.evidence.map(value => value.replace(/:\d+(?:-\d+)?$/, ""))];
    const round: Round = { before, after, related, at: response.responded_at, revision: response.revision, returned: item.returned ?? 0, codeReview: item.kind === "code" };
    const startTimeFile = this.startFile(item) + ".at";
    if (existsSync(startTimeFile)) round.startedAt = readFileSync(startTimeFile, "utf8");
    if (this.currentTurn && round.startedAt) round.tools = this.toolProofs(this.currentTurn, round.startedAt);
    atomic(roundFile, JSON.stringify(round));
    await this.archivedChanges(roundFile, round);
  }
  // 只将成功写工具与同路径的归档关联。Bash 产生的文件仍由 Git 发现。
  private toolProofs(turn: ObservedTurn, since: string): NonNullable<Round["tools"]> {
    const result: NonNullable<Round["tools"]> = [];
    if (!turn.tools.size) return result;
    const source = this.sources();
    const root = source.root && canonicalPath(source.root);
    const docs = new Map(source.documents().map(d => [canonicalPath(d.path), d.name]));
    for (const [absolute, observation] of turn.tools) {
      if (observation.at < since) continue;
      const doc = docs.get(absolute);
      if (doc) result.push({ kind: "doc", path: doc, tool: observation.tool });
      if (root) {
        const path = safeArtifactRelativePath(root, relative(root, absolute));
        if (path) result.push({ kind: "code", path, tool: observation.tool });
      }
    }
    return result;
  }

  /** 主线启动时开首轮；之后执行结束只更新本轮的代码和文档。 */
  mainTurnObserver(workingDirectory?: string) {
    let active: ObservedTurn | undefined;
    this.currentTurn = undefined;
    return async (event: SemanticEvent) => {
      if (active && this.currentTurn === active && event.sessionId === "main" && event.kind === "tool_requested") {
        await this.observe(event.ts);
        return;
      }
      if (active && this.currentTurn === active && event.kind === "tool_finished" && event.payload.is_error === false
        && (event.payload.name === "Edit" || event.payload.name === "Write"
          || (event.payload.name === "workspace_file"
            && ["edit", "write"].includes(String((event.payload.input as { action?: unknown })?.action))))) {
        const input = event.payload.input as { path?: unknown; file_path?: unknown } | undefined;
        const name = input?.path ?? input?.file_path;
        if (typeof name === "string" && (event.sessionId === "main" || name.startsWith("/"))) {
          const base = workingDirectory ?? this.sources().root;
          const absolute = base ? canonicalPath(resolve(base, name)) : undefined;
          const tools = active.tools;
          if (absolute && (tools.size < MAX_FILES || tools.has(absolute))) tools.set(absolute, {
            at: event.ts, tool: { eventId: event.eventId, session: event.sessionId, name: event.payload.name },
          });
        }
        await this.observe(event.ts, { afterWrite: true });
        return;
      }
      if (event.sessionId !== "main") return;
      if (active && this.currentTurn === active && event.kind === "tool_finished" && event.payload.name === "Bash") {
        await this.observe(event.ts, { afterWrite: true });
        return;
      }
      if (event.kind === "user_message" && !event.payload.via && !active) {
        active = { tools: new Map() };
        this.currentTurn = active;
        await this.observe(event.ts, { startsSession: true });
      } else if (active && (event.kind === "turn_finished" || event.kind === "session_ended")) {
        if (this.currentTurn !== active) { active = undefined; return; }
        const work = this.observe(event.ts, { checkpoint: true });
        this.currentTurn = active = undefined;
        await work;
      }
    };
  }

  private periodFiles = new Map<string, { files: string[]; partial: boolean }>();
  private async fileIndex(path: string) {
    const cached = this.periodFiles.get(path);
    if (cached) return cached;
    try {
      const manifest: ArchivedChanges = JSON.parse(await readFile(path + ".files", "utf8"));
      const summary = { files: manifest.changes.map(f => f.path), partial: manifest.partial };
      this.periodFiles.set(path, summary);
      return summary;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  private async agentPeriod(path: string, id: string, index: number): Promise<ChangePeriod> {
    const round: AgentRound = JSON.parse(await readFile(path, "utf8"));
    const state = !round.after ? "仅有起点" : round.failed ? "中断" : undefined;
    const info = round.after ? await this.fileIndex(path) : undefined;
    return { kind: "agent", id, at: round.after ? round.at : round.startedAt, startedAt: round.startedAt,
      label: `第 ${index} 轮`, files: info?.files,
      title: state ?? (info && !info.files.length ? (info.partial ? "未找到可对比文件" : "无文件净变化") : undefined) };
  }

  async periods(notes: Pick<Annotation, "id" | "file" | "note">[]): Promise<ChangePeriod[]> {
    const periods: ChangePeriod[] = [];
    const agent = join(this.dir, "agent");
    if (existsSync(agent)) {
      const ids = (await readdir(agent)).filter(id => /^\d+$/.test(id)).sort((a,b) => Number(a) - Number(b));
      for (let offset = 0; offset < ids.length; offset += 32) {
        periods.push(...await Promise.all(ids.slice(offset, offset + 32)
          .map((id, i) => this.agentPeriod(join(agent, id), id, offset + i + 1))));
      }
    }
    const rounds = this.timeline();
    const batchInfo = new Map<number, ChangePeriod>();
    for (const round of rounds) {
      const info = round.version ? await this.fileIndex(join(this.dir, "objects", round.version)) : undefined;
      const period: ChangePeriod = { kind: "agent", id: "r" + round.number, label: `第 ${round.number} 轮`,
        startedAt: round.startedAt, at: round.at, files: info?.files, title: round.scope?.title };
      batchInfo.set(round.number, period);
      periods.push(period);
    }
    for (const note of notes) {
      const directory = this.note(note.id);
      if (!existsSync(directory)) continue;
      for (const name of await readdir(directory)) {
        if (!/^round-[0-9a-f]{64}$/.test(name)) continue;
        const path = join(directory, name);
        const round = jsonFile<Round | BatchReceipt>(path);
        if ("batch" in round) {
          const batch = batchInfo.get(round.batch);
          if (batch) periods.push({ kind: "review", id: note.id, at: round.at, responseTurn: batch.id,
            earlierTurns: round.earlier?.map(n => "r" + n),
            startedAt: batch.startedAt, label: batch.label, files: batch.files, title: (note.note || note.file).slice(0, 96) });
          continue;
        }
        const info = await this.fileIndex(path);
        periods.push({ kind: "review", id: note.id, at: round.at, startedAt: round.startedAt, responseTurn: round.responseTurn,
          title: (note.note || note.file).slice(0, 96), files: info?.files,
          label: round.returned ? `第 ${round.returned} 次返工` : "首次处理" });
      }
    }
    return periods.sort((a, b) => b.at.localeCompare(a.at));
  }

  hasAgentRound(id: string): boolean {
    if (/^r[1-9]\d*$/.test(id)) return this.timeline().some(round => "r" + round.number === id);
    return /^[1-9]\d*$/.test(id) && existsSync(join(this.dir, "agent", id));
  }

  async readAgent(id: string, selection?: { path: string; kind: string }) {
    if (/^r[1-9]\d*$/.test(id)) {
      const rounds = this.timeline();
      const round = rounds.find(one => "r" + one.number === id);
      if (!round) return { available: false };
      if (!round.end && this.currentTurn && round === rounds.at(-1)) {
        const after = this.snapshot();
        const last = round.version && jsonFile<Comparison>(join(this.dir, "objects", round.version));
        if (!last || last.after !== after) {
          const work = this.checkpoint(round, after, new Date().toISOString());
          this.saveTimeline(rounds);
          return this.present(await work, selection);
        }
      }
      if (!round.version) return { available: false, missingEnd: true };
      return this.present(await this.batchChanges(round), selection);
    }
    if (!/^\d+$/.test(id)) return { available: false };
    const path = join(this.dir, "agent", id);
    if (!existsSync(path)) return { available: false };
    const round = jsonFile<AgentRound>(path);
    if (!round.after) return { available: false, missingEnd: true };
    return this.present(await this.archivedChanges(path, round), selection);
  }

  private async compareRound(round: Comparison) {
    const load = (hash: string) => jsonFile<Snapshot>(join(this.dir, "objects", hash));
    const before = load(round.before), after = load(round.after);
    let partial = before.incomplete || after.incomplete || Boolean(round.codeReview && (!before.head || !after.head));
    const changes: Change[] = [];
    const compare = (kind: Change["kind"], a: Entry[], b: Entry[], complete: boolean,
      committed = new Map<string, [Image, Image]>()) => {
      const old = new Map(a.map(i => [i.path, i])), next = new Map(b.map(i => [i.path, i]));
      for (const path of new Set([...old.keys(), ...next.keys(), ...committed.keys()])) {
        const o = old.get(path), n = next.get(path), pair = committed.get(path);
        // 缺少一侧的清单时，不能据此判断文件新增或删除。
        if (!complete && (!o || !n) && !pair) continue;
        const first = o ? o.image : pair ? pair[0] : gitImage(n?.base);
        const last = n ? n.image : pair ? pair[1] : gitImage(o?.base);
        if (same(first, last)) continue;
        const related = [path, o?.annotationName, n?.annotationName]
          .some(name => name !== undefined && round.related.includes(name))
          || (kind === "doc" && path.startsWith("task-materials/") && round.related.includes(path.slice(15)));
        changes.push({ path, kind, label: n?.label || o?.label, before: first, after: last, related });
      }
    };
    // 旧服务用阅读入口保存未发布 Story。跨版本的一轮按同一份工作稿比较。
    for (const doc of after.docs) {
      if (!doc.annotationName || before.docs.some(entry => entry.path === doc.path)) continue;
      const old = before.docs.find(entry => entry.path === doc.annotationName);
      if (old) { old.annotationName = old.path; old.path = doc.path; }
    }
    compare("doc", before.docs, after.docs, before.docsComplete && after.docsComplete);
    const commits = new Map<string, [Image, Image]>();
    const root = this.sources().root;
    if (before.root === after.root && before.head === after.head) {
      compare("code", before.code, after.code, before.codeComplete && after.codeComplete);
    } else if (root && root === before.root && root === after.root
      && after.head && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(after.head)
      && before.head && (before.head === "(initial)" || /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(before.head))) {
      const base = before.head === "(initial)"
        ? createHash(after.head.length === 64 ? "sha256" : "sha1").update("tree 0\0").digest("hex") : before.head;
      const diff = await runSafeWorktreeGitAsync(root, ["diff-tree", "-r", "--raw", "--no-abbrev", "--no-renames", "-z",
        base, after.head], { timeoutMs: 2500, maxBuffer: 2 * 1024 * 1024 });
      if (diff.status === 0 && !diff.error) {
        const records = diff.stdout.split("\0");
        for (let i = 0; i + 1 < records.length; i += 2) {
          const [, , old, next] = records[i].split(" "), name = safeArtifactRelativePath(root, records[i+1]);
          if (name && name === records[i+1] && old && next) commits.set(name, [gitImage(old), gitImage(next)]);
        }
        compare("code", before.code, after.code, before.codeComplete && after.codeComplete, commits);
      } else partial = true;
    } else partial = true;
    const proofs = new Map(round.tools?.map(p => [JSON.stringify([p.kind, p.path]), p.tool]));
    for (const change of changes) change.tool = proofs.get(JSON.stringify([change.kind, change.path]));
    changes.sort((a, b) => Number(b.related) - Number(a.related)
      || Number(b.path === round.related[0]) - Number(a.path === round.related[0]) || a.path.localeCompare(b.path));
    return { partial, changes, root: root === after.root ? root : undefined };
  }

  private archivedChanges(path: string, round: Comparison) {
    const manifest = path + ".files";
    if (existsSync(manifest)) return Promise.resolve(jsonFile<{ partial: boolean; changes: Change[] }>(manifest));
    const pending = ReviewRoundChanges.pending.get(path);
    if (pending) return pending;
    // 两端均已定格，Git 对象可在通知发出后按哈希异步归档。后来切分支或回收仓库也能核对。
    const work = (async () => {
      const { changes, root, partial } = await this.compareRound(round);
      let complete = !partial;
      const blobs = new Map<string, Image>();
      let bytes = 0;
      if (changes.length > MAX_FILES) { changes.length = MAX_FILES; complete = false; }
      for (const change of changes) {
        for (const side of ["before", "after"] as const) {
          const ref = change[side];
          if (!ref?.git || ref.blob || ref.docBlob || ref.unknown) continue;
          if (!blobs.has(ref.git)) {
            let stored: Image = { unknown: true };
            if (root && bytes < MAX_BYTES) {
              const result = await runSafeWorktreeGitAsync(root, ["cat-file", "blob", ref.git], { maxBuffer: FILE_LIMIT, timeoutMs: 1200 });
              if (result.status === 0 && !result.stdout.includes("\0") && !result.stdout.includes("\uFFFD")) {
                if (!existsSync(path)) throw Error("轮次已清理");
                bytes += Buffer.byteLength(result.stdout);
                stored = { ...ref, blob: this.save(result.stdout) };
              }
            }
            blobs.set(ref.git, stored);
          }
          change[side] = blobs.get(ref.git)!;
        }
      }
      if (!existsSync(path)) throw Error("轮次已清理");
      const saved = { partial: !complete, changes };
      atomic(manifest, JSON.stringify(saved));
      return saved;
    })().finally(() => ReviewRoundChanges.pending.delete(path));
    ReviewRoundChanges.pending.set(path, work);
    return work;
  }

  private async batchChanges(round: TaskRound): Promise<ArchivedChanges> {
    if (!round.version) return { changes: [], partial: true };
    const path = join(this.dir, "objects", round.version);
    return this.archivedChanges(path, jsonFile(path));
  }

  private async allRounds(id: string) {
    const directory = this.note(id);
    if (!existsSync(directory)) return;
    const rounds = (await readdir(directory)).filter(name => /^round-[0-9a-f]{64}$/.test(name))
      .map(name => ({ path: join(directory, name), round: jsonFile<Round | BatchReceipt>(join(directory, name)) }))
      .sort((a, b) => a.round.at.localeCompare(b.round.at));
    if (!rounds.length) return;
    const files = new Map<string, Change>();
    let partial = false;
    const timeline = this.timeline();
    for (const { path, round } of rounds) {
      const archives = "before" in round ? [await this.archivedChanges(path, round)]
        : await Promise.all([...(round.earlier ?? []), round.batch].map(number => {
          const batch = timeline.find(one => one.number === number);
          return batch && this.batchChanges(batch);
        }));
      for (const archive of archives) {
        if (!archive) { partial = true; continue; }
        partial ||= archive.partial;
        for (const change of archive.changes) {
          const key = JSON.stringify([change.kind, change.path]);
          const first = files.get(key);
          files.set(key, first ? { ...change, before: first.before, related: first.related || change.related } : change);
        }
      }
    }
    return { changes: [...files.values()].filter(f => !same(f.before, f.after)), partial, recorded: rounds.length };
  }

  async read(id: string, at: string, selection?: { path: string; kind: string }): Promise<ReviewChangesResult> {
    const path = join(this.note(id), "round-" + digest(at));
    if (at === "all") return this.present(await this.allRounds(id), selection);
    if (!existsSync(path)) return { available: false };
    const record = jsonFile<Round | BatchReceipt>(path);
    if ("batch" in record) return this.readAgent("r" + record.batch, selection);
    return this.present(await this.archivedChanges(path, record), selection);
  }

  private present(result?: ArchivedChanges, selection?: { path: string; kind: string }): ReviewChangesResult {
    if (!result) return { available: false };
    const { partial, changes } = result;
    if (!selection) return { available: true, partial, ...(result.recorded !== undefined ? { recorded: result.recorded } : {}), files: changes.map(f => ({ path: f.path, kind: f.kind,
      label: f.label, related: f.related, ...(f.tool ? { tool: f.tool } : {}), status: f.before?.unknown || f.after?.unknown ? "unavailable"
        : !f.before ? "added" : !f.after ? "deleted" : "modified" })) };
    const file = changes.find(f => f.path === selection.path && f.kind === selection.kind);
    if (!file) return { available: false };
    const content = (v: Image) => v === null ? ""
      : v.docBlob ? this.documents.read(v.docBlob) : v.blob ? readFileSync(join(this.dir, "objects", v.blob), "utf8") : undefined;
    const previous = content(file.before), current = content(file.after);
    return previous === undefined || current === undefined ? { available: false } : { available: true, previous, current };
  }
}
