import { resolveBusinessModuleIds } from "./businessModuleIdentity.ts";
import { isComponentKnowledge, componentCards, componentCardHit, localComponentCards, componentQueryLanguage } from "./componentKnowledgeCards.ts";
import { componentIndexDocuments, componentIndexSources, saveComponentIndexSources, removeComponentIndexSources } from "./componentCardIndex.ts";
/** Unified read-only retrieval over published assets and adopted experiences.
 * Source catalogs remain authoritative; mirrors are disposable search input.
 * No workflow gates, inferred approvals, or edits to the original knowledge.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from "node:fs";
import { setImmediate as yieldToEventLoop, setTimeout as delay } from "node:timers/promises";
import { retryKnowledgeDeletions } from "./componentKnowledgeDeletion.ts";
import { join } from "node:path";
import { listBusinessModules } from "./businessModuleLibrary.ts";
import { repositoryIdentity } from "./knowledgeAssetModel.ts";
import { MemoryStore, memoryAccessible, repoSlug } from "./taskMemory.ts";
import { MemorySidecar } from "./memorySidecar.ts";
import { listFormalKnowledgeDocuments, type KnowledgeDocument } from "./knowledgeDocuments.ts";

export interface KnowledgeApplicability {
  modules: string[];
  repositories: string[];
  languages: string[];
  versions: string[];
  localPaths?: string[];
}

export interface KnowledgeContext {
  repo: string;
  repositories: string[];
  moduleIds: string[];
  productVersion?: string;
}
export interface SearchableKnowledge {
  id: string;
  title: string;
  kind: "experience" | "document" | "skill" | "rule" | "example";
  scope: string;
  summary: string;
  whenToUse: string;
  content: string;
  revision: string;
  productVersions: string[];
  path?: string;
  applicability?: KnowledgeApplicability;
}

/** Only explicit frontmatter metadata is machine-filtered. A version mentioned in
 * prose may be an example or exception; never infer scope from a loose regex. */
export function knowledgeProductVersions(content: string): string[] {
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content)?.[1];
  const value = front && /^product_versions:\s*(\[[^\r\n]*\])\s*$/m.exec(front)?.[1];
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every(v => typeof v === "string" && v.trim())
      ? [...new Set(parsed.map(v => v.trim()))] : [];
  } catch { return []; }
}

/** 明确选择优先；只有仓库唯一对应一个模块时才自动使用该模块。 */
export function resolveKnowledgeModules(dataDir: string, context: Pick<KnowledgeContext, "repositories" | "moduleIds">, all = false) {
  const repos = new Set(context.repositories.map(repositoryIdentity));
  const warnings: string[] = [];
  const catalog = listBusinessModules(dataDir);
  warnings.push(...catalog.warnings);
  const activeModules = catalog.modules.filter(m => m.status === "active");
  const mapped = activeModules.filter(m => m.repositories.some(r => repos.has(repositoryIdentity(r))));
  const explicit = new Set(resolveBusinessModuleIds(dataDir, context.moduleIds));
  // A shared repository is not evidence that two business modules share rules.
  const modules = all ? activeModules : explicit.size
    ? activeModules.filter(m => explicit.has(m.id)) : mapped.length === 1 ? mapped : [];
  if (!all && !explicit.size && mapped.length > 1) warnings.push("仓库关联多个业务模块，未自动混用模块知识；请先明确本任务的业务模块。");
  return { modules, warnings };
}

export function collectSearchableKnowledge(dataDir: string, context: KnowledgeContext, all = false,
  documents?: KnowledgeDocument[]): {
  assets: SearchableKnowledge[]; warnings: string[];
} {
  const assets: SearchableKnowledge[] = [];
  const warnings: string[] = [];
  const repos = new Set(context.repositories.map(repositoryIdentity));
  const matchesRepos = (values: string[]) => all || !values.length || values.some(r => repos.has(repositoryIdentity(r)));
  const selection = resolveKnowledgeModules(dataDir, context, all);
  const modules = selection.modules;
  warnings.push(...selection.warnings);
  const moduleIds = new Set(modules.map(m => m.id));
  for (const doc of documents ?? listFormalKnowledgeDocuments(dataDir, warnings)) {
    if (!doc.active || !matchesRepos(doc.repositories)
        || (doc.module_ids.length && !doc.module_ids.some(id => moduleIds.has(id)))) continue;
    assets.push({ id: doc.id, title: doc.title, kind: "document", scope: doc.scope === "platform" ? "平台通用"
      : doc.scope === "module" ? `业务模块：${doc.module_ids.join("、")}` : `代码仓：${doc.repositories.join("、")}`,
      summary: doc.when_to_use, whenToUse: [doc.when_to_use, doc.technologies.join("、"), doc.source ? `来源：${doc.source.repository} · ${doc.source.branch} · ${doc.source.path}` : ""].filter(Boolean).join("；"),
      content: doc.content, revision: doc.revision, productVersions: doc.product_versions,
      applicability: {modules:doc.module_ids,repositories:doc.repositories,languages:doc.technologies,versions:doc.product_versions} });
  }
  // 业务正文统一从正式 Git 快照读取，未配置来源时也不退回旧模块资产。
  const store = new MemoryStore(dataDir);
  for (const row of store.list()) {
    if (all ? !memoryAccessible(row, row.repo, row.module ? [row.module] : []) : ![context.repo, ...context.repositories.map(repoSlug)].some(repo => memoryAccessible(row, repo, [...moduleIds], context.productVersion))) continue;
    const content = store.read(row.id);
    if (!content) continue;
    assets.push({ id: row.id, title: row.trigger, kind: "experience",
      scope: row.module ? `业务模块：${row.module}` : row.scope === "platform" ? "平台通用经验" : `代码仓：${row.repo}`,
      summary: row.conclusion, whenToUse: row.trigger, content,
      revision: String(row.revision ?? 1), productVersions: row.product_versions ?? knowledgeProductVersions(content),
      path: join(store.root, row.file),
      applicability:{modules:row.module?[row.module]:[],repositories:row.scope==="platform"?[]:[row.repo],languages:[],versions:row.product_versions??[],localPaths:row.scope==="local"?row.paths??[]:[]} });
  }
  // Explicit product scope narrows the current task; missing metadata remains
  // visible as unconfirmed rather than being guessed from document revisions.
  const scoped = assets.filter(a => !context.productVersion || !a.productVersions.length
    || a.productVersions.includes(context.productVersion));
  return {assets: scoped,warnings};
}

export interface KnowledgeHit {
  id: string; title: string; kind: SearchableKnowledge["kind"]; scope: string;
  revision: string; productVersions: string[]; whenToUse: string;
  summary: string | undefined; versionNote: string;
  card_id?: string; paradigm_id?: string; retrieval?: "memsearch" | "local" | "full";
  contracts?: Array<{ id: string; revision: string; start_line: number; end_line: number }>;
  heading?: string;
  start_line?: number;
  end_line?: number;
}
export interface KnowledgeSearchResult { available: boolean; hits: KnowledgeHit[]; warnings: string[] }

type IndexFailure = { attempts: number; firstAt: number; at: number; retryAt: number; message: string };
type IndexWork = { key: string; assetId: string; state: "queued" | "indexing" | "failed"; failure?: IndexFailure };
export interface KnowledgeIndexStatus {
  state: "queued" | "indexing" | "failed" | "ready";
  key?: string;
  error?: string;
  sections?: number;
  failed_at?: string;
  next_retry_at?: string;
}
const INDEX_RETRY_INITIAL_MS = 10 * 60_000;
const INDEX_RETRY_MAX_MS = 60 * 60_000;
const INDEX_RECOVERY_BATCH = 32;

async function within<T>(operation: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([operation, new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), ms); })]); }
  finally { if (timer) clearTimeout(timer); }
}

export class KnowledgeSearch {
  private indexed = new Map<string, string>();
  private indexing = new Map<string, Promise<boolean | undefined>>();
  private indexQueue: Promise<unknown> = Promise.resolve();
  private recovering?: Promise<void>;
  private preparing?: Promise<void>;
  private prepareAgain = false;
  private stopped = false;
  private states = new Map<string, IndexWork>();
  private lastSuccessAt?: number;
  constructor(private dataDir: string, private sidecar?: MemorySidecar,
    private readonly foregroundBusy: () => boolean = () => false) {}

  stop(): void {
    this.stopped = true;
    this.states.clear();
  }

  private busy(): boolean { return this.foregroundBusy() || !!this.sidecar?.searching; }

  private async waitForIdle(): Promise<boolean> {
    while (!this.stopped && this.busy()) await delay(100, undefined, { ref: false });
    return !this.stopped;
  }

  private ready(path: string, key: string): boolean {
    return !!key && (this.sidecar?.indexedKey?.(path) ?? this.indexed.get(path)) === key;
  }

  catalog(context: KnowledgeContext, all = false) { return collectSearchableKnowledge(this.dataDir, context, all); }

  indexHealth() {
    let queued = 0, indexing = 0, failed = 0;
    let oldest = Infinity, retry = Infinity;
    for (const { state, failure } of this.states.values()) {
      if (state === "queued") queued++;
      if (state === "indexing") indexing++;
      if (!failure) continue;
      failed++;
      oldest = Math.min(oldest, failure.firstAt);
      if (state === "failed") retry = Math.min(retry, failure.retryAt);
    }
    return { queued_sources: queued, indexing_sources: indexing, failed_sources: failed,
      oldest_failure_at: Number.isFinite(oldest) ? new Date(oldest).toISOString() : undefined,
      next_retry_at: Number.isFinite(retry) ? new Date(retry).toISOString() : undefined,
      last_success_at: this.lastSuccessAt === undefined ? undefined : new Date(this.lastSuccessAt).toISOString() };
  }

  documentStatus(asset: SearchableKnowledge): KnowledgeIndexStatus {
    if (isComponentKnowledge(asset)) {
      const result = componentCards([asset]);
      if (result.warnings.length) return { state: "failed", error: result.warnings.join("；") };
      const states = result.cards.map(card => this.indexStatus(card.asset));
      return states.find(state => state.state === "failed") ?? states.find(state => state.state === "indexing")
        ?? states.find(state => state.state === "queued") ?? { state: "ready", sections: result.cards.length };
    }
    return this.indexStatus(asset);
  }

  private indexStatus(asset: SearchableKnowledge): KnowledgeIndexStatus {
    const path = asset.path ?? this.mirrorPath(asset.id);
    const key = asset.path ? this.sidecar?.indexedKey?.(path) || this.indexKey(path) : path + ":" + createHash("sha256").update(this.mirrorText(asset)).digest("hex");
    if (this.ready(path, key)) return { state: "ready", sections: this.sidecar?.indexedSections?.(path) };
    if (!this.sidecar) return { state: "failed", error: "知识检索服务未配置，原文已保存。" };
    const work = this.states.get(path);
    if (work?.key !== key) return { state: "queued" };
    const { state, failure } = work;
    return { state, key, ...(failure ? { error: failure.message, failed_at: new Date(failure.at).toISOString(),
      next_retry_at: new Date(failure.retryAt).toISOString() } : {}) };
  }

  componentContext(context: KnowledgeContext, offset = 0) {
    const catalog = this.catalog(context), derived = componentCards(catalog.assets);
    // 固定顺序避免文档更新时间变化打乱下一页；每次仍重新核对当前适用范围与版本。
    const cards = derived.cards.sort((a, b) => a.asset.id < b.asset.id ? -1 : a.asset.id > b.asset.id ? 1 : 0);
    const validOffset = Number.isSafeInteger(offset) && offset >= 0;
    const start = validOffset ? Math.min(offset, cards.length) : 0, pageSize = 12, maxChars = 12_000;
    const hits: KnowledgeHit[] = [];
    for (const card of cards.slice(start, start + pageSize)) {
      const hit = componentCardHit(card, "full");
      if (JSON.stringify([...hits, hit]).length > maxChars) break;
      hits.push(hit);
    }
    return { mode: start === 0 && hits.length === cards.length ? "full" : "paged", count: cards.length, offset: start, page_size: pageSize,
      next_offset: start + hits.length < cards.length ? start + hits.length : null, hits,
      warnings: [...catalog.warnings, ...derived.warnings, ...(!validOffset ? ["目录 offset 无效，已从第一页返回。"] : [])] };
  }

  private registerCards(assets: SearchableKnowledge[]) {
    const derived = componentCards(assets);
    for (const asset of assets.filter(isComponentKnowledge)) {
      const before = componentIndexSources(this.dataDir, asset.id);
      const sources = [...new Set([...(before ?? [asset.id]), ...derived.cards.filter(c => c.source.id === asset.id).map(c => c.asset.id)])];
      if (JSON.stringify(before) !== JSON.stringify(sources)) saveComponentIndexSources(this.dataDir, asset.id, sources);
    }
    return derived;
  }

  /** 组件索引包含正式用法和接入配置；对外命中仍只返回短卡片及原文位置。 */
  prepare(): Promise<void> {
    if (!this.sidecar || this.stopped) return Promise.resolve();
    this.prepareAgain = true;
    return this.preparing ??= this.preparePending().finally(() => {
      this.preparing = undefined;
      this.sidecar?.flushIndexProgress?.();
    });
  }

  private async preparePending(): Promise<void> {
    do {
      this.prepareAgain = false;
      try { await this.prepareCatalog(); }
      catch (error) { if (!this.prepareAgain) throw error; }
    } while (this.prepareAgain && !this.stopped);
  }

  private async prepareCatalog(): Promise<void> {
    if (!await this.waitForIdle()) return;
    await retryKnowledgeDeletions(this.dataDir, this);
    const readCatalog = () => this.catalog({ repo: "", repositories: [], moduleIds: [] }, true);
    let catalog = readCatalog();
    const derived = this.registerCards(catalog.assets);
    let cleaned = false;
    for (const id of componentIndexDocuments(this.dataDir)) {
      const live = derived.cards.filter(c => c.source.id === id).map(c => c.asset.id), retained = [...live];
      for (const retired of (componentIndexSources(this.dataDir, id) ?? []).filter(source => !live.includes(source))) {
        cleaned = true;
        if (!await this.removeIndexSource(retired)) retained.push(retired);
      }
      if (retained.length) saveComponentIndexSources(this.dataDir, id, retained);
      else removeComponentIndexSources(this.dataDir, id);
    }
    // 旧索引清理期间可能发布了新版。重新读取后再写镜像，避免排入过期正文。
    if (cleaned) catalog = readCatalog();
    const cards = cleaned ? this.registerCards(catalog.assets) : derived;
    const inputs = this.indexInputs(catalog.assets, cards);
    const paths = new Set(inputs.map(asset => asset.path ?? this.mirrorPath(asset.id)));
    this.sidecar!.retainIndexedSources?.(paths);
    for (const path of this.states.keys()) if (!paths.has(path)) this.states.delete(path);
    let failed = 0;
    let yieldAt = performance.now() + 10;
    for (const asset of inputs) {
      if (this.prepareAgain || !await this.waitForIdle()) return;
      const path = this.mirror(asset);
      if (await this.ensureIndexed(path, asset.id) === false) failed++;
      if (performance.now() >= yieldAt) {
        await yieldToEventLoop();
        yieldAt = performance.now() + 10;
      }
    }
    if (failed) throw new Error(`${failed} 份资料未完成索引；原文仍可读取，后续查询可重试索引`);
  }

  /** 由既有知识仓同步调度唤醒。只续做待处理的来源。 */
  async recoverIndex(): Promise<void> {
    if (this.recovering) return this.recovering;
    if (this.stopped || this.preparing || this.busy() || !this.sidecar || !this.states.size || this.indexing.size || this.sidecarCoolingDown()) return Promise.resolve();
    const now = Date.now();
    const candidates = [...this.states].filter(([, work]) => !work.failure || now >= work.failure.retryAt);
    if (!candidates.length) return Promise.resolve();
    // 以当前发布目录核对候选，排除冷却期间撤回/停用的资料。不重跑全量准备或删除。
    const catalog = this.catalog({ repo: "", repositories: [], moduleIds: [] }, true);
    const current = new Set(this.indexInputs(catalog.assets, componentCards(catalog.assets)).map(asset => asset.id));
    this.recovering = this.resumeIndexBatches(candidates, current).finally(() => { this.recovering = undefined; });
    return this.recovering;
  }

  private indexInputs(assets: SearchableKnowledge[], derived: ReturnType<typeof componentCards>): SearchableKnowledge[] {
    return [...assets.filter(asset => !isComponentKnowledge(asset)), ...derived.cards.map(card => card.asset)];
  }

  private async resumeIndexBatches(candidates: Array<[string, IndexWork]>, current: Set<string>): Promise<void> {
    for (let start = 0; start < candidates.length; start += INDEX_RECOVERY_BATCH) {
      if (!await this.waitForIdle() || this.sidecarCoolingDown()) return;
      const sidecar = this.sidecar!;
      if (sidecar.recoveryStatus?.().available === false && !await sidecar.start()) return;
      const jobs = candidates.slice(start, start + INDEX_RECOVERY_BATCH).flatMap(([path, work]) => {
        if (this.states.get(path) !== work) return [];
        if (!current.has(work.assetId) || !existsSync(path)) { this.states.delete(path); return []; }
        return [this.ensureIndexed(path, work.assetId)];
      });
      await Promise.all(jobs);
      if (start + INDEX_RECOVERY_BATCH < candidates.length) await yieldToEventLoop();
    }
  }

  /** 用户重试只处理选中的当前文档及其派生卡片。 */
  async retryDocument(id: string): Promise<boolean> {
    if (!this.sidecar || !await this.waitForIdle()) return false;
    const asset = this.catalog({ repo: "", repositories: [], moduleIds: [] }, true).assets.find(item => item.id === id);
    if (!asset) return false;
    const inputs = isComponentKnowledge(asset) ? this.registerCards([asset]).cards.map(card => card.asset) : [asset];
    const results = await Promise.all(inputs.map(input => this.ensureIndexed(this.mirror(input), input.id, true)));
    this.sidecar.flushIndexProgress?.();
    return results.length > 0 && results.every(Boolean);
  }

  async search(context: KnowledgeContext, query: string, limit = 5, componentsOnly = false, all = false): Promise<KnowledgeSearchResult> {
    return this.query(context, query, { limit, componentsOnly, all });
  }

  /** 问答不在提问时生成向量；索引不可用时仍可从正式组件用法中检索原文。 */
  async searchDocuments(context: KnowledgeContext, query: string, options: { limit?: number; all?: boolean; documentId?: string } = {}): Promise<KnowledgeSearchResult> {
    return this.query(context, query, { ...options, limit: options.limit ?? 8, preparedOnly: true });
  }

  private async query(context: KnowledgeContext, query: string, options: {
    limit: number; componentsOnly?: boolean; all?: boolean; preparedOnly?: boolean; documentId?: string;
  }): Promise<KnowledgeSearchResult> {
    const { limit, componentsOnly, all = false, preparedOnly = false, documentId } = options;
    const readCatalog = () => {
      const value = this.catalog(context, all);
      return { ...value, assets: value.assets.filter(a => (!componentsOnly || isComponentKnowledge(a))
        && (!preparedOnly || a.kind !== "experience") && (!documentId || a.id === documentId)) };
    };
    const catalog = readCatalog(), derived = this.sidecar && !preparedOnly ? this.registerCards(catalog.assets) : componentCards(catalog.assets);
    const language = componentQueryLanguage(query);
    if (language) derived.cards = derived.cards.filter(c => c.paradigm.language === language);
    const ordinary = catalog.assets.filter(a => !isComponentKnowledge(a));
    const warnings = [...catalog.warnings, ...derived.warnings];
    const fresh = (hits: KnowledgeHit[]) => {
      const current = new Map(readCatalog().assets.map(a => [a.id, a]));
      return hits.filter(h => current.get(h.id)?.revision === h.revision);
    };
    const inputs = [...ordinary, ...derived.cards.map(c => c.asset)];
    if (!inputs.length) return { available: true, hits: [], warnings };
    const fallback = (extra: string[]): KnowledgeSearchResult => {
      const hits = fresh(localComponentCards(derived.cards, query, limit));
      return { available: preparedOnly ? hits.length > 0 : derived.cards.length > 0 || !ordinary.length,
        hits, warnings: [...warnings, ...extra, ...(preparedOnly && hits.length
          ? ["本次改用已发布组件用法的本地关键词检索，并读取正式原文；普通文档和不同说法的相关内容可能遗漏。"] : [])] };
    };
    if (!this.sidecar) return fallback([preparedOnly ? "知识检索服务未配置，暂时无法搜索文档。" : "memsearch 暂不可用；组件改用本地正式用法检索，普通文档仍可按 ID 读取。继续当前任务，不反复等待。"]);
    const deferIndex = !preparedOnly && this.busy();
    if (deferIndex && !this.preparing) void this.prepare().catch(() => undefined);
    const sources = inputs.map(asset => {
      const path = asset.path ?? this.mirrorPath(asset.id);
      const expectedKey = asset.path ? this.sidecar!.indexedKey?.(path) || this.indexKey(path)
        : this.mirrorKey(path, this.mirrorText(asset));
      if (!preparedOnly && !deferIndex) this.mirror(asset);
      return { id: asset.id, path, expectedKey };
    });
    const ready = preparedOnly || deferIndex ? true
      : await within(Promise.all(sources.map(source => this.ensureIndexed(source.path, source.id))).then(values => values.every(Boolean)), 1200);
    const searchable = sources.filter(source => this.ready(source.path, source.expectedKey));
    if (!searchable.length) return fallback([preparedOnly ? "文档索引尚未就绪，请在知识库查看索引状态或重试索引后再提问。" : "索引尚未就绪，组件使用本地正式用法检索。"]);
    // 侧车分别限制启动与查询时间，外层再用查询预算计时会把正常冷启动的结果提前丢掉。
    const hits = await this.sidecar.search({ query, repo: context.repo, limit, sources: searchable }).catch(() => undefined);
    if (!hits) return fallback([preparedOnly ? "文档检索暂时不可用，请稍后重试。" : "memsearch 查询未完成，组件使用本地正式用法检索。"]);
    const byCard = new Map(derived.cards.map(c => [c.asset.id, c]));
    const found: KnowledgeHit[] = hits.flatMap(hit => {
      if (!searchable.some(source => source.id === hit.id)) return [];
      const card = byCard.get(hit.id);
      if (card) return [componentCardHit(card, "memsearch")];
      const asset = ordinary.find(a => a.id === hit.id);
      if (!asset) return [];
      const path = sources.find(s => s.id === asset.id)?.path;
      if (!path || !existsSync(path)) return [];
      const offset = !asset.path ? readFileSync(path, "utf8").split("\n").length - asset.content.split("\n").length : 0;
      if (hit.end_line !== undefined && hit.end_line <= offset) return [];
      const start = hit.start_line ? Math.max(1, hit.start_line - offset) : undefined;
      const end = hit.end_line ? Math.min(asset.content.split("\n").length, hit.end_line - offset) : undefined;
      return [{ id: asset.id, title: asset.title, kind: asset.kind, scope: asset.scope, heading: hit.heading,
        start_line: start, end_line: end && end >= (start ?? 1) ? end : undefined, revision: asset.revision,
        productVersions: asset.productVersions, whenToUse: asset.whenToUse, summary: asset.kind === "experience" ? asset.summary : hit.snippet,
        versionNote: asset.productVersions.length ? `适用产品版本：${asset.productVersions.join("、")}` : "未单独声明产品版本；使用前核对正文中的适用条件与例外。" }];
    });
    if (!ready || hits.pendingSources || (preparedOnly || deferIndex) && searchable.length < sources.length) {
      warnings.push(preparedOnly ? "部分文档的当前版本尚未完成索引，本次只检索已就绪文档。" : "部分索引尚未就绪，组件补充本地卡片结果，当前结果不是完整知识范围。");
      if (!preparedOnly) found.push(...localComponentCards(derived.cards, query, limit).filter(local => !found.some(hit => hit.id === local.id && hit.paradigm_id === local.paradigm_id)));
    }
    const unique = [...new Map(found.map(hit => [`${hit.id}:${hit.paradigm_id ?? hit.start_line ?? ""}`, hit])).values()];
    return { available: true, hits: fresh(unique).slice(0, limit), warnings };
  }

  read(context: KnowledgeContext, id: string, all = false) {
    return this.catalog(context, all).assets.find(a => a.id === id);
  }

  async removeFromIndex(id: string): Promise<boolean> {
    const ids = [...new Set([id, ...(componentIndexSources(this.dataDir, id) ?? [])])];
    const results = await Promise.all(ids.map(source => this.removeIndexSource(source)));
    if (results.every(Boolean)) removeComponentIndexSources(this.dataDir, id);
    return results.every(Boolean);
  }

  private async removeIndexSource(id: string): Promise<boolean> {
    const path = this.mirrorPath(id);
    rmSync(path, { force: true });
    this.indexed.delete(path); this.states.delete(path);
    try { return await this.sidecar?.remove(path) ?? false; }
    catch { return false; }
  }

  private mirrorPath(id: string) {
    return join(this.dataDir, "corpus", "_knowledge", `${createHash("sha256").update(id).digest("hex")}.md`);
  }

  private mirror(asset: SearchableKnowledge): string {
    // Memory already has its authoritative Markdown; don't duplicate it.
    if (asset.path) return asset.path;
    const text = this.mirrorText(asset);
    const root = join(this.dataDir, "corpus", "_knowledge");
    const path = this.mirrorPath(asset.id);
    const expectedKey = this.mirrorKey(path, text);
    if ((this.sidecar?.indexedKey?.(path) || this.indexKey(path)) !== expectedKey) {
      mkdirSync(root, { recursive: true });
      const temporary = `${path}.${randomUUID()}.tmp`;
      writeFileSync(temporary, text, { mode: 0o640 });
      renameSync(temporary, path);
    }
    return path;
  }

  private mirrorText(asset: SearchableKnowledge): string {
    // Metadata is already represented above the body. Blank its original lines
    // in the disposable mirror so YAML separators cannot become Setext headings.
    const body = asset.content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,
      block => block.replace(/[^\n]/g, ""));
    return asset.id.startsWith("component-card:") ? `---\nknowledge_id: ${JSON.stringify(asset.id)}\nasset_status: published\n---\n${asset.content}` : `---\nknowledge_id: ${JSON.stringify(asset.id)}\nasset_status: published\n---\n`
      + `# ${asset.title}\n\n适用范围：${asset.scope}\n适用条件：${asset.whenToUse}\n${asset.summary}\n\n${body}`;
  }

  private mirrorKey(path: string, content: string | Buffer): string {
    return path + ":" + createHash("sha256").update(content).digest("hex");
  }

  private indexKey(path: string): string {
    if (!existsSync(path)) return "";
    return this.mirrorKey(path, readFileSync(path));
  }

  private sidecarCoolingDown(): boolean {
    const recovery = this.sidecar?.recoveryStatus?.();
    const next = recovery?.next_recovery_at;
    return !!recovery?.stopped || !!next && Date.now() < Date.parse(next);
  }

  private keepCurrentIndexWork(path: string, work: IndexWork): boolean {
    if (this.states.get(path) !== work) return false;
    const key = this.indexKey(path);
    if (key === work.key) return true;
    if (key) this.states.set(path, { assetId: work.assetId, key, state: "queued" });
    else this.states.delete(path);
    return false;
  }

  async queueMemory(path: string, id: string): Promise<boolean | undefined> {
    if (!this.sidecar || !await this.waitForIdle()) return undefined;
    return this.ensureIndexed(path, id);
  }

  private ensureIndexed(path: string, assetId: string, manualRetry = false): Promise<boolean | undefined> {
    if (this.stopped || !this.sidecar) return Promise.resolve(undefined);
    const restored = this.sidecar.indexedKey?.(path);
    if (restored) {
      this.states.delete(path);
      return Promise.resolve(true);
    }
    // Includes contents: edits to a memory at the same path need reindexing.
    const key = this.indexKey(path);
    if (!key) return Promise.resolve(false);
    if (this.ready(path, key)) return Promise.resolve(true);
    const current = this.states.get(path);
    const existing = current?.key === key ? this.indexing.get(key) : undefined;
    if (existing) return existing;
    const failure = current?.key === key ? current.failure : undefined;
    if (!manualRetry && failure && Date.now() < failure.retryAt) return Promise.resolve(undefined);
    const work: IndexWork = { assetId, key, state: failure ? "failed" : "queued", failure };
    this.indexed.delete(path);
    this.states.set(path, work);
    if (this.sidecarCoolingDown()) return Promise.resolve(undefined);
    work.state = "queued";
    const job = this.indexQueue.then(async () => {
      if (this.states.get(path) !== work) return undefined;
      let message = "索引未完成，请确认检索服务可用后重试。";
      try {
        if (!await this.waitForIdle() || !this.keepCurrentIndexWork(path, work)) return undefined;
        if (this.sidecar!.recoveryStatus?.().available === false) {
          if (this.sidecarCoolingDown() || !await this.sidecar!.start()) {
            // 没发出入库请求。保留原失败和未尝试的资料，供之后接续。
            if (failure) work.state = "failed";
            return undefined;
          }
          if (!await this.waitForIdle() || !this.keepCurrentIndexWork(path, work)) return undefined;
        }
        work.state = "indexing";
        let ok = false;
        try { ok = await this.sidecar!.ingest(path, 600_000); }
        catch { message = "索引失败，原文已保存，可重试。"; }
        if (!this.keepCurrentIndexWork(path, work)) return undefined;
        if (!ok && this.sidecar!.recoveryStatus?.().stopped) {
          work.state = failure ? "failed" : "queued";
          return undefined;
        }
        if (ok) {
          this.indexed.set(path, key);
          this.states.delete(path);
          this.lastSuccessAt = Date.now();
          return true;
        }
      } catch { message = "索引失败，原文已保存，可重试。"; }
      if (this.states.get(path) !== work) return undefined;
      const at = Date.now(), attempts = (failure?.attempts ?? 0) + 1;
      const retryAt = at + Math.min(INDEX_RETRY_MAX_MS, INDEX_RETRY_INITIAL_MS * 2 ** (attempts - 1));
      work.state = "failed";
      work.failure = { attempts, firstAt: failure?.firstAt ?? at, at, retryAt, message };
      return false;
    }).finally(() => { if (this.indexing.get(key) === job) this.indexing.delete(key); });
    this.indexQueue = job;
    this.indexing.set(key, job);
    return job;
  }
}
