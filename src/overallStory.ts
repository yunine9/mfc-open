import { StateConflictError } from "./humanGate.ts";
import { bindArchifyArtifact } from "./storyArchitecture.ts";
import { readArchitectureInput, validateStoryArchitecture, type ArchitectureInput } from "./storyArchitectureValidation.ts";
import { compileSemanticArchitecture } from "./semanticArchitecture.ts";
import { readArchitectureStory } from "./storyArchitectureSource.ts";
import { requirementDiff } from "./documentDiff.ts";
import { readStoryOutput } from "./overallStoryAgent.ts";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { AnnotationStore, type Annotation } from "./annotations.ts";
import { collectStoryInput, restoreAnalysisStoryInput, type StoryInput } from "./overallStoryInput.ts";
import { auxiliarySessionEpoch } from "./auxiliarySessions.ts";
import { TaskControlError, NotFoundError } from "./errors.ts";
import { reanchorRequirementAnnotations } from "./requirementDocument.ts";
import { readDocumentReviewDraft } from "./documentReviewReceipts.ts";
import type { TaskSummary } from "./taskService.ts";
import { OVERALL_STORY_ARTIFACT, readStoryState, readCurrentStory, readCurrentStoryArchitecture, storyHash,
  storyPath, storyRevisionPath, writeStoryState, storySourceChanges,
  type StorySourceChange, type StorySnapshot, type StoryState } from "./overallStoryStore.ts";

export { collectStoryInput } from "./overallStoryInput.ts";
export type { StoryInput } from "./overallStoryInput.ts";
export interface StoryRun {
  sourceChanges?: StorySourceChange[];
  architectureOnly?: boolean;
  architectureError?: string;
  assertCurrent?(): void;
  validateDraft?(): Promise<void>;
  onProgress?(message: string): void;
  root: string; id: string; before: string; input: StoryInput; annotations: Annotation[]; signal: AbortSignal;
}
export interface StoryStatus extends StoryState {
  eligible: boolean; sources: StorySnapshot["sources"]; stale: boolean;
  pending_reviews: number; can_confirm: boolean; label: string;
}
interface Owner { summary: TaskSummary }
interface Options<T extends Owner> {
  /** 图源缺失或无效时自动调用 Agent；测试和固定剧本可关闭，默认开启。 */
  autoArchitecture?: boolean;
  task(id: string): T | undefined;
  annotations?(task: T): AnnotationStore;
  artifactRoot(id: string): string | undefined;
  run(task: T, job: StoryRun): Promise<void>;
  ready(): void;
  beforePublishReviews?(task: T, items: Annotation[]): void;
  published?(task: T, content: string, revision: string): void;
  log?(message: string): void;
}

export class OverallStoryCoordinator<T extends Owner> {
  private active = new Map<string, { promise: Promise<void>; controller: AbortController }>();
  private stopped = false;
  constructor(private options: Options<T>) {}
  private owner(id: string): T {
    const task = this.options.task(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    return task;
  }
  private store(task: T) {
    return this.options.annotations?.(task) ?? new AnnotationStore(join(task.summary.workspace, "annotations.jsonl"));
  }
  private queued(task: T) {
    return this.store(task).list().filter(item => item.status === "sent" && item.sent_via === "overall_story_queue");
  }
  private eligible(task: T) { return !task.summary.parent_task_id
    && task.summary.requirement_graph?.stage === "confirmed"
    && (task.summary.requirement_graph.source_document === "story.md"
      || Boolean(task.summary.requirement_graph.repositories.length)); }
  /** 分析 Agent 的 Story 直接进入现有版本库，不再等待子任务后另写汇总。 */
  adoptAnalysis(id: string, content: string, by: string, architecture?: string,
    semanticArchitecture?: string): void {
    const task = this.owner(id);
    const state = this.recover(task);
    if (this.active.has(id) && state.job?.kind !== "architecture") throw new TaskControlError("整体 Story 正在更新，请稍后重试");
    if (state.current) {
      const published = readCurrentStory(task.summary.workspace);
      if (published) this.options.published?.(task, published, state.current);
      return; // 重试不覆盖已发布版本，但补齐派生材料和通知。
    }
    const revision = randomUUID(), path = storyRevisionPath(task.summary.workspace, revision);
    const input = collectStoryInput(task, this.options, { revision, content });
    const diff = requirementDiff("", content);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, { mode: 0o600 });
    writeFileSync(join(dirname(path), "inputs.json"), JSON.stringify(input), { mode: 0o600 });
    writeFileSync(join(dirname(path), "receipts.json"), "[]", { mode: 0o600 });
    writeFileSync(storyRevisionPath(task.summary.workspace, revision, "diff.patch"), diff.text, { mode: 0o600 });
    state.revisions.push({ id: revision, at: new Date().toISOString(), by,
      fingerprint: input.fingerprint, sources: input.sources, annotation_ids: [],
      additions: diff.additions, deletions: diff.deletions });
    state.current = revision;
    state.confirmed = { revision, by, at: new Date().toISOString() };
    writeStoryState(task.summary.workspace, state);
    this.options.published?.(task, content, revision);
    this.startPublishedArchitecture(task, revision, content, {
      legacy: architecture?.trim() ? architecture : undefined,
      semantic: semanticArchitecture?.trim() ? semanticArchitecture : undefined,
    });
  }
  private mutable(task: T) {
    if (task.summary.parent_task_id) throw new TaskControlError("请在主任务中生成、更新或确认整体 Story");
    if (this.stopped || this.options.task(task.summary.id) !== task || task.summary.status === "canceled") throw new TaskControlError("任务已停止，不能更新整体 Story");
    if (!this.eligible(task)) throw new TaskControlError("确认模块拆分后才能生成整体 Story");
  }
  private recover(task: T): StoryState {
    const state = readStoryState(task.summary.workspace);
    // 兼容升级前没有错误归属的 state.json；新错误均由写入点精确标记。
    if (state.error && !state.error_kind) state.error_kind = /架构图|图源|渲染|arch(?:itecture|ify)|diagram/i.test(state.error)
      ? "architecture" : "story";
    if (!this.active.has(task.summary.id)) {
      const store = this.store(task);
      for (const item of store.list()) {
        if (item.status === "sent" && ["overall_story_queue", "overall_story_processing"].includes(item.sent_via ?? "")) {
          // 发布文档与登记回执之间重启时，先恢复已发布修订中的回执，避免重复改文档。
          const recovered = [...state.revisions].reverse().find((r) => r.annotation_ids.includes(item.id));
          let receipt;
          if (recovered) {
            try {
              const rows = JSON.parse(readFileSync(storyPath(task.summary.workspace,
                `revisions/${recovered.id}/receipts.json`), "utf8"));
              receipt = rows.find((r: { annotation_id: string; revision: number }) => r.annotation_id === item.id && r.revision === (item.rework ?? 0));
            } catch { /* 未发布的回执不能充当处理结果 */ }
          }
          if (receipt) { store.markSent([item.id], "overall_story"); store.respond(item.id, receipt); }
          else store.resetRequirementDelivery(item.id, "整体 Story 会话已中断，意见可重新提交");
        }
      }
      if (state.job) {
        const interruptedKind = state.job.kind === "architecture" ? "architecture" : "story";
        state.job = undefined;
        state.error_kind = interruptedKind;
        state.error = interruptedKind === "architecture"
          ? "上次架构图生成会话已中断；已发布版本保留，可重新生成"
          : "上次整体 Story 会话已中断；已发布版本保留，可重新更新";
        writeStoryState(task.summary.workspace, state);
      }
    }
    return state;
  }
  recoverTask(id: string): void { this.recover(this.owner(id)); }
  status(id: string): StoryStatus {
    const task = this.owner(id), state = this.recover(task);
    const input = collectStoryInput(task, this.options);
    const current = state.revisions.find((r) => r.id === state.current);
    let previousFingerprint = current?.fingerprint;
    if (current?.sources.some(source => source.task_id === id && source.missing)
        && task.summary.requirement_graph?.source_document === "story.md") {
      try {
        const frozen: StoryInput = JSON.parse(readFileSync(storyPath(task.summary.workspace,
          `revisions/${current.id}/inputs.json`), "utf8"));
        previousFingerprint = restoreAnalysisStoryInput(task, frozen, true).fingerprint;
      } catch { /* 旧来源不可恢复时仍显示待同步，不修改已发布记录。 */ }
    }
    const stale = Boolean(current && previousFingerprint !== input.fingerprint);
    const pending = this.store(task).list().filter((a) => a.artifact === OVERALL_STORY_ARTIFACT
      && ["draft", "sent"].includes(a.status)).length;
    const complete = task.summary.requirement_graph?.source_document === "story.md"
      || (input.sources.length > 0 && input.sources.every((s) => !s.missing));
    return { ...state, eligible: this.eligible(task), sources: input.sources, stale, pending_reviews: pending,
      can_confirm: Boolean(this.eligible(task) && current && complete && !stale
        && (!this.active.has(id) || state.job?.kind === "architecture") && !pending && task.summary.status !== "canceled"),
      label: this.active.has(id) || state.job ? state.job?.kind === "architecture" ? "Agent 正在更新架构图" : "Agent 正在整理整体 Story" : !current ? "尚未生成整体 Story"
        : stale ? "子任务或需求已变化 · 待同步" : !complete ? "部分 Story 尚未产出"
          : pending ? "有检视意见待闭环" : state.confirmed?.revision === current.id ? "责任人已确认" : "待检视与确认" };
  }
  generate(id: string, by: string): StoryStatus {
    const task = this.owner(id); this.mutable(task); this.recover(task);
    if (this.active.has(id)) return this.status(id);
    this.options.ready();
    this.launch(task, by, true);
    return this.status(id);
  }
  /** 图源更新共用文档会话互斥，但不修改正文、确认状态或检视回执。 */
  generateArchitecture(id: string, by: string): StoryStatus {
    const task = this.owner(id);
    if (this.stopped || task.summary.status === "canceled") throw new TaskControlError("任务已停止，不能更新架构图");
    this.recover(task);
    if (this.active.has(id)) throw new TaskControlError("Story 或架构图正在更新，请稍后重试");
    const load = () => readArchitectureStory(task.summary, this.options.artifactRoot(id));
    const document = load();
    if (!document?.content.trim()) throw new TaskControlError(task.summary.parent_task_id
      ? "尚未找到可读取的模块 Story，请先完成当前模块设计" : "尚未找到可读取的 Story，请先完成主任务分析");
    if (document.truncated) throw new TaskControlError("Story 超过读取上限，无法完整生成架构图");
    this.startArchitecture(task, by, document.content, () => load()?.content,
      storyPath(task.summary.workspace, "architecture.json"));
    return this.status(id);
  }

  /** 旧任务打开架构页时也能补图；轮询只观察同一份 Story 已经启动的生成工作。 */
  ensureArchitecture(id: string, story: string): string {
    const task = this.options.task(id);
    if (!task || this.stopped || task.summary.status === "canceled" || task.summary.workspace_reclaimed_at)
      return "当前任务已停止或工作区已回收";
    if (!story.trim()) return "当前 Story 还没有设计内容";
    const state = readStoryState(task.summary.workspace);
    if (this.active.has(id)) return state.job?.progress ?? "正在等待当前 Story 更新完成";
    if (this.options.autoArchitecture === false) return "当前环境未开启自动绘图";
    if (state.architecture_error_story_sha256 === storyHash(story) && state.error) return state.error;
    const load = () => readArchitectureStory(task.summary, this.options.artifactRoot(id));
    try {
      this.startArchitecture(task, "系统", story, () => {
        const document = load();
        return document?.truncated ? undefined : document?.content;
      }, storyPath(task.summary.workspace, "architecture.json"));
      return "正在根据当前 Story 自动生成架构图";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  prepareAnalysisArchitecture(id: string, input: ArchitectureInput): void {
    const task = this.owner(id);
    const load = () => {
      const published = readCurrentStory(task.summary.workspace);
      if (published) return published;
      const draft = readArchitectureStory(task.summary, this.options.artifactRoot(id));
      return draft?.truncated ? undefined : draft?.content;
    };
    try {
      const story = load();
      if (story) this.startAutomaticArchitecture(task, story, load, storyPath(task.summary.workspace, "architecture.json"), input);
    } catch (error) { this.options.log?.(`分析 Story 架构图预览未启动 ${id}：${String(error)}`); }
  }

  private startPublishedArchitecture(task: T, revision: string, story: string, input: ArchitectureInput) {
    this.startAutomaticArchitecture(task, story, () => readCurrentStory(task.summary.workspace),
      storyRevisionPath(task.summary.workspace, revision, "architecture.json"), input);
  }

  private startAutomaticArchitecture(task: T, story: string, load: () => string | undefined,
    destination: string, input: ArchitectureInput) {
    const id = task.summary.id;
    if (this.stopped || task.summary.status === "canceled" || task.summary.parent_task_id || !story.trim()
        || (!input.legacy?.trim() && !input.semantic?.trim() && this.options.autoArchitecture === false)) return;
    try {
      const published = readCurrentStoryArchitecture(task.summary.workspace, story);
      if (published) {
        if (!existsSync(destination)) writeFileSync(destination, published, { mode: 0o600 });
        return;
      }
      if (readStoryState(task.summary.workspace).architecture_error_story_sha256 === storyHash(story)) return;
      const active = this.active.get(id);
      if (active) {
        const epoch = auxiliarySessionEpoch(task);
        void active.promise.then(() => {
          if (!active.controller.signal.aborted && auxiliarySessionEpoch(task) === epoch && this.options.task(id) === task && load() === story) {
            this.startAutomaticArchitecture(task, story, load, destination, input);
          }
        }).catch(error => this.options.log?.(`架构图后续任务未启动 ${id}：${String(error)}`));
        return;
      }
      this.startArchitecture(task, "系统", story, load, destination, input);
    } catch (error) { this.options.log?.(`分析 Story 自动补充架构图未启动 ${id}：${String(error)}`); }
  }

  private startArchitecture(task: T, by: string, before: string, load: () => string | undefined,
    destination: string, input: ArchitectureInput = {}) {
    const id = task.summary.id, state = readStoryState(task.summary.workspace);
    const supplied = input.semantic || input.legacy;
    if (!supplied) this.options.ready();
    const jobId = randomUUID(), controller = new AbortController();
    const epoch = auxiliarySessionEpoch(task), root = storyPath(task.summary.workspace, `jobs/${jobId}`);
    state.job = { id: jobId, by, started_at: new Date().toISOString(), kind: "architecture", progress: "正在准备 Story 与绘图资料" };
    state.error = undefined; state.error_kind = undefined; state.architecture_error_story_sha256 = undefined;
    writeStoryState(task.summary.workspace, state);
    const progress = (message: string) => {
      if (controller.signal.aborted || this.options.task(id) !== task || !existsSync(task.summary.workspace)) return;
      const current = readStoryState(task.summary.workspace);
      if (current.job?.id !== jobId) return;
      current.job.progress = message; writeStoryState(task.summary.workspace, current);
    };
    const checkCurrent = () => {
      if (controller.signal.aborted || this.stopped || task.summary.status === "canceled" || auxiliarySessionEpoch(task) !== epoch
        || this.options.task(id) !== task) throw new Error("架构图生成已停止");
      const current = readStoryState(task.summary.workspace);
      if (current.job?.id !== jobId || load() !== before) throw new Error("Story 已更新，请重新补充架构图");
      return current;
    };
    const promise = Promise.resolve().then(async () => {
      checkCurrent();
      let artifact: string | undefined, architectureError: string | undefined;
      if (supplied) {
        try {
          progress("正在布局并校验已有图源");
          const candidate = input.semantic ? await compileSemanticArchitecture(before, input.semantic)
            : bindArchifyArtifact(before, supplied);
          await validateStoryArchitecture(before, candidate, controller.signal);
          artifact = candidate;
        } catch (error) {
          checkCurrent();
          if (this.options.autoArchitecture === false) throw error;
          architectureError = error instanceof Error ? error.message : String(error);
          this.options.ready();
        }
      }
      if (!artifact) {
        mkdirSync(root, { recursive: true });
        if (input.semantic) writeFileSync(join(root, "architecture.semantic.json"), input.semantic, { mode: 0o600 });
        await this.options.run(task, { id: jobId, root, before, input: collectStoryInput(task, this.options),
          annotations: [], signal: controller.signal, architectureOnly: true, architectureError,
          assertCurrent: checkCurrent, onProgress: progress });
        checkCurrent();
        artifact = bindArchifyArtifact(before, readStoryOutput(join(root, "architecture.json"), 2 * 1024 * 1024));
        await validateStoryArchitecture(before, artifact, controller.signal);
      }
      const current = checkCurrent();
      progress("架构图已通过渲染校验，正在发布");
      const temporary = `${destination}.${jobId}.tmp`;
      writeFileSync(temporary, artifact, { mode: 0o600 }); renameSync(temporary, destination);
      current.job = undefined; current.error = undefined; current.error_kind = undefined;
      writeStoryState(task.summary.workspace, current);
    }).catch((error) => {
      if (this.options.task(id) !== task || !existsSync(task.summary.workspace)) return;
      const current = readStoryState(task.summary.workspace);
      if (current.job?.id !== jobId) return;
      current.job = undefined;
      current.error = error instanceof Error ? error.message : String(error);
      current.error_kind = "architecture";
      current.architecture_error_story_sha256 = storyHash(before);
      writeStoryState(task.summary.workspace, current);
    }).finally(() => {
      this.active.delete(id);
      if (!controller.signal.aborted && !this.stopped && auxiliarySessionEpoch(task) === epoch
          && this.options.task(id) === task && task.summary.status !== "canceled" && this.queued(task).length) {
        this.launch(task, by, false);
      }
    });
    this.active.set(id, { promise, controller });
  }
  submit(id: string, picked: Annotation[], by?: string) {
    const task = this.owner(id); this.mutable(task); this.recover(task); this.options.ready();
    if (!readStoryState(task.summary.workspace).current) throw new TaskControlError("整体 Story 尚未生成");
    if (picked.some((a) => a.artifact !== OVERALL_STORY_ARTIFACT)) throw new TaskControlError("请将整体 Story 与其他材料的意见分开提交");
    const store = this.store(task);
    const selected = new Set(picked.map((a) => a.id));
    const pending = store.list().filter((a) => selected.has(a.id)
      && (a.status === "draft" || a.sent_via === "owner_pending"));
    store.markSent(pending.map((a) => a.id), "overall_story_queue", by);
    if (pending.length && !this.active.has(id)) this.launch(task, by ?? "检视人", false);
    return { sent: picked.map((a) => a.id), text: "已排队，Agent 将修改整体 Story，完成后请检视改动" };
  }
  private launch(task: T, by: string, generate: boolean) {
    const id = task.summary.id, controller = new AbortController();
    const epoch = auxiliarySessionEpoch(task);
    const starting = readStoryState(task.summary.workspace);
    starting.job = { id: randomUUID(), by, started_at: new Date().toISOString() };
    starting.error = undefined; starting.error_kind = undefined;
    writeStoryState(task.summary.workspace, starting);
    let followup: { revision: string; story: string; input: ArchitectureInput } | undefined;
    // 在异步创建会话前占住写者位置，重复请求只返回已有工作。
    const promise = Promise.resolve().then(async () => {
      let initial = generate;
      while (true) {
        const batch = this.queued(task);
        if (!initial && !batch.length) return;
        const refreshSources = initial;
        initial = false;
        if (controller.signal.aborted || auxiliarySessionEpoch(task) !== epoch) throw new Error("任务已停止");
        this.mutable(task);
        const state = readStoryState(task.summary.workspace), jobId = state.job?.id ?? randomUUID();
        // 批注只修当前文档；只有责任人“更新”才引入新的子任务来源。
        const input: StoryInput = !refreshSources && state.current
          ? restoreAnalysisStoryInput(task, JSON.parse(readFileSync(storyPath(task.summary.workspace,
            `revisions/${state.current}/inputs.json`), "utf8")))
          : collectStoryInput(task, this.options);
        const previous = state.revisions.find(revision => revision.id === state.current);
        const sourceChanges = previous ? storySourceChanges(
          restoreAnalysisStoryInput(task, { ...previous, files: {} }, true), input) : [];
        const before = readCurrentStory(task.summary.workspace);
        const root = storyPath(task.summary.workspace, `jobs/${jobId}`);
        state.job = { id: jobId, by, started_at: new Date().toISOString() };
        state.error = undefined; state.error_kind = undefined;
        writeStoryState(task.summary.workspace, state);
        const store = this.store(task);
        store.markSent(batch.map((a) => a.id), "overall_story_processing");
        const assertCurrent = () => {
          controller.signal.throwIfAborted();
          if (auxiliarySessionEpoch(task) !== epoch || this.stopped || this.options.task(id) !== task) {
            throw new Error("任务已停止，本轮文档未发布");
          }
          this.mutable(task);
        };
        const readDraft = () => readDocumentReviewDraft({ directory: root, document: "story.md", annotations: batch,
          documentLimit: 512 * 1024, receiptLimit: 256 * 1024, signal: controller.signal });
        let validatedDraft: Awaited<ReturnType<typeof readDraft>> | undefined;
        const validateDraft = async () => { validatedDraft = await readDraft(); };
        await this.options.run(task, { id: jobId, root, before, input, sourceChanges, assertCurrent, validateDraft,
          annotations: reanchorRequirementAnnotations(before, batch), signal: controller.signal });
        assertCurrent();
        const { after, receipts } = validatedDraft ?? await readDraft();
        assertCurrent();
        const diff = requirementDiff(before, after);
        const path = storyRevisionPath(task.summary.workspace, jobId);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, after, { mode: 0o600 });
        writeFileSync(join(dirname(path), "inputs.json"), JSON.stringify(input), { mode: 0o600 });
        writeFileSync(storyRevisionPath(task.summary.workspace, jobId, "diff.patch"), diff.text, { mode: 0o600 });
        writeFileSync(join(dirname(path), "receipts.json"), JSON.stringify(receipts), { mode: 0o600 });
        const current = readStoryState(task.summary.workspace);
        current.revisions.push({ id: jobId, at: new Date().toISOString(), by,
          fingerprint: input.fingerprint, sources: input.sources,
          ...(sourceChanges.length ? { source_changes: sourceChanges } : {}),
          annotation_ids: batch.map((a) => a.id), additions: diff.additions, deletions: diff.deletions });
        if (batch.length) this.options.beforePublishReviews?.(task, batch);
        current.current = jobId; current.job = undefined; current.confirmed = undefined;
        current.error = undefined; current.error_kind = undefined; current.architecture_error_story_sha256 = undefined;
        writeStoryState(task.summary.workspace, current);
        const applied = new Set(store.markSentFor(batch, "overall_story"));
        for (const receipt of receipts) {
          if (!applied.has(receipt.annotation_id)) continue;
          store.respond(receipt.annotation_id, { ...receipt, evidence: receipt.evidence ?? [] });
        }
        // 子任务同步是发布后的副作用；失败可重试，但不能抹掉已经发布的处理回执。
        this.options.published?.(task, after, jobId);
        followup = { revision: jobId, story: after, input: readArchitectureInput(root) };
      }
    }).catch((error) => {
      // 清空重跑/删除可能已替换任务，不允许旧回调重新创建工作区或污染新任务。
      if (this.options.task(id) !== task || !existsSync(task.summary.workspace)) return;
      try {
        const state = readStoryState(task.summary.workspace);
        state.job = undefined;
        state.error = error instanceof Error ? error.message : String(error);
        state.error_kind = "story";
        writeStoryState(task.summary.workspace, state);
        const store = this.store(task);
        for (const item of store.list()) {
          if (item.status === "sent" && ["overall_story_queue", "overall_story_processing"].includes(item.sent_via ?? "")) {
            store.resetRequirementDelivery(item.id, `整体 Story 修改未完成：${state.error}`);
          }
        }
      } catch (storageError) {
        this.options.log?.(`整体 Story ${id} 失败状态未落盘：${String(storageError)}`);
      }
    }).finally(() => {
      this.active.delete(id);
      if (followup && !controller.signal.aborted && auxiliarySessionEpoch(task) === epoch && this.options.task(id) === task
          && readStoryState(task.summary.workspace).current === followup.revision) {
        this.startPublishedArchitecture(task, followup.revision, followup.story, followup.input);
      }
    });
    this.active.set(id, { promise, controller });
  }
  async stop(id: string) {
    this.active.get(id)?.controller.abort();
    await this.active.get(id)?.promise;
    return this.status(id);
  }
  async shutdown() {
    this.stopped = true;
    for (const job of this.active.values()) job.controller.abort();
    await Promise.all([...this.active.values()].map((job) => job.promise));
  }
  async settled(id: string) {
    while (this.active.has(id)) await this.active.get(id)?.promise;
  }
  confirm(id: string, revision: string, by: string): StoryStatus {
    const task = this.owner(id); this.mutable(task);
    const status = this.status(id);
    if (status.current !== revision || !status.can_confirm) throw new StateConflictError("整体 Story 已变化、来源不完整或仍有检视意见，请刷新后确认");
    const state = readStoryState(task.summary.workspace);
    state.confirmed = { revision, by, at: new Date().toISOString() };
    writeStoryState(task.summary.workspace, state);
    return this.status(id);
  }
  revision(id: string, revision: string) {
    const task = this.owner(id), state = readStoryState(task.summary.workspace);
    const entry = state.revisions.find((r) => r.id === revision);
    if (!entry) throw new NotFoundError("整体 Story 修订不存在");
    return { diff: readFileSync(storyRevisionPath(task.summary.workspace, revision, "diff.patch"), "utf8"),
      content: readFileSync(storyRevisionPath(task.summary.workspace, revision), "utf8"),
      sources: entry.sources, source_changes: entry.source_changes ?? [] };
  }
}
