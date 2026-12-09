import { randomUUID } from "node:crypto";
import { closeSync, constants, fchmodSync, fchownSync, fstatSync, linkSync, lstatSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

/** 每个子任务文档只有一个检视标识。派发时的原稿用于初始化工作区，工作稿供编辑和检视。 */
export const DELIVERY_CHAIN = {
  seed: "chain-plan.md", working: ".mae-flow-chain.md", artifact: "task-materials/chain-plan.md",
  label: "需求设计", purpose: "delivery_plan",
} as const;
export const DELIVERY_UNIT = {
  seed: "unit-brief.md", working: ".mae-flow-unit.md", artifact: "task-materials/unit-brief.md",
  label: "开发任务说明", purpose: "delivery_unit_brief",
} as const;
export const DELIVERY_DOCUMENTS = [DELIVERY_UNIT, DELIVERY_CHAIN] as const;
export const ARCHIVED_DOCUMENTS_DIR = "archived-documents";
export type DeliveryUnitDocument = (typeof DELIVERY_DOCUMENTS)[number];

/** 下单文件在工作稿写好后才记录入口。旧版只下发方案，后来任务书成为入口。 */
export function readDeliveryOrderEntry(cwd: string): DeliveryUnitDocument | undefined {
  const path = join(cwd, ".mae-flow-order.json");
  const info = documentInfo(path);
  if (!info) return undefined;
  if (info.size > 64 * 1024) throw new Error("任务下单记录超出读取范围");
  const text = readDocument(path);
  if (text === undefined) throw new Error("读取期间任务下单记录已移除");
  const order = JSON.parse(text);
  if (!order || typeof order !== "object" || Array.isArray(order)) throw new Error("任务下单记录格式无效");
  const name = order["需求文档"];
  return DELIVERY_DOCUMENTS.find(document => document.working === name);
}

export function orderIncludesDocument(entry: DeliveryUnitDocument | undefined, document: DeliveryUnitDocument): boolean {
  return entry?.working === document.working || (entry === DELIVERY_UNIT && document.working === DELIVERY_CHAIN.working);
}

/** 排队时先展示原稿。有工作稿就以它为准；损坏的工作稿不能让旧原稿冒充当前正文。 */
export function locateDeliveryDocument(document: DeliveryUnitDocument, workspace: string, cwd?: string) {
  const root = realpathSync(workspace);
  const path = join(root, document.seed);
  const info = documentInfo(path);
  if (cwd) {
    const working = workingPath(workspace, cwd, document);
    const current = documentInfo(working);
    if (current && (info || (document === DELIVERY_CHAIN && current.size > 0
        && orderIncludesDocument(readDeliveryOrderEntry(cwd), document)))) {
      return { root, path: working, info: current, workingFile: document.working };
    }
  }
  if (!info) return undefined;
  const source = sourceBeforeInitialization(workspace, cwd, document);
  if (source === "deleted") return undefined;
  return { root, ...(source === "published" ? { path, info } : source), workingFile: document.working };
}

function workingPath(workspace: string, directory: string, document: DeliveryUnitDocument): string {
  const root = realpathSync(workspace);
  const actual = realpathSync(directory);
  const local = relative(resolve(workspace), resolve(directory));
  if ((actual !== root && !actual.startsWith(root + sep))
      || (!local.startsWith(".." + sep) && actual !== resolve(root, local))) {
    throw new Error("交付文档目录超出任务现场或包含符号链接");
  }
  return join(actual, document.working);
}

function documentInfo(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (info && (!info.isFile() || info.nlink !== 1)) throw new Error("交付文档必须是独立的普通文件");
  return info;
}

function readDocument(path: string): string | undefined {
  const info = documentInfo(path);
  if (!info) return undefined;
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const current = fstatSync(fd);
    if (current.dev !== info.dev || current.ino !== info.ino || current.nlink !== 1) throw new Error("交付文档已变化");
    return readFileSync(fd, "utf8");
  } finally { closeSync(fd); }
}

export function readDeliverySeed(workspace: string, document: DeliveryUnitDocument): string | undefined {
  return readDocument(join(workspace, document.seed));
}

export function hasDeliverySeed(workspace: string, document: DeliveryUnitDocument): boolean {
  return Boolean(documentInfo(join(workspace, document.seed)));
}

/** 工作区尚无文件时，展示和初始化都延续上次的修改或删除。 */
function sourceBeforeInitialization(workspace: string, cwd: string | undefined, document: DeliveryUnitDocument) {
  if (cwd && orderIncludesDocument(readDeliveryOrderEntry(cwd), document)) return "deleted";
  const directory = join(workspace, ARCHIVED_DOCUMENTS_DIR);
  const archive = lstatSync(directory, { throwIfNoEntry: false });
  if (!archive) return "published";
  if (!archive.isDirectory()) throw new Error("交付归档必须是任务内的目录");
  const path = workingPath(workspace, directory, document);
  const info = documentInfo(path);
  if (info) return { path, info };
  return orderIncludesDocument(readDeliveryOrderEntry(directory), document) ? "deleted" : "published";
}

function initializeWorkingDocument(
  workspace: string, cwd: string, document: DeliveryUnitDocument, path: string, published: string, previous?: string,
): boolean {
  const source = sourceBeforeInitialization(workspace, cwd, document);
  if (source === "deleted") return false;
  let content = published;
  if (source !== "published") {
    const archived = readDocument(source.path);
    if (archived === undefined) throw new Error("读取期间交付归档已移除");
    if (archived !== previous) content = archived;
  }
  // 容器启动后才补发时，仓库已属于容器用户。新工作稿在可见之前就交给同一用户。
  const owner = process.platform === "linux" && process.getuid?.() === 0 ? lstatSync(dirname(path)) : undefined;
  writeDeliveryDocument(path, undefined, content, owner);
  return true;
}

/** 写完再替换，避免读者看到半份文档。替换保留容器用户的属主和权限。 */
export function writeDeliveryDocument(path: string, previous: string | undefined, content: string, newOwner?: { uid: number; gid: number }): void {
  if (previous === content) return;
  const info = documentInfo(path);
  const temporary = path + "." + randomUUID() + ".tmp";
  const fd = openSync(temporary, "wx", 0o600);
  try {
    writeFileSync(fd, content, "utf8");
    const owner = info ?? newOwner;
    if (owner) {
      const created = fstatSync(fd);
      if (created.uid !== owner.uid || created.gid !== owner.gid) fchownSync(fd, owner.uid, owner.gid);
    }
    if (previous === undefined) {
      linkSync(temporary, path); // 文件同时被创建时保留对方的版本。
    } else {
      if (!info || readDocument(path) !== previous) throw new Error("交付文档已变化");
      fchmodSync(fd, info.mode & 0o777);
      const current = documentInfo(path);
      if (current?.ino !== info.ino || current.dev !== info.dev || current.ctimeMs !== info.ctimeMs) throw new Error("交付文档已变化");
      renameSync(temporary, path);
    }
  } finally {
    closeSync(fd);
    rmSync(temporary, { force: true });
  }
}

/** 发布任务的原稿。有修改的工作稿交给 Agent 对照父任务新版处理。 */
export function publishDeliveryDocument(workspace: string, document: DeliveryUnitDocument, content: string, cwd?: string): void {
  const previous = readDeliverySeed(workspace, document);
  if (cwd) {
    const path = workingPath(workspace, cwd, document);
    const info = documentInfo(path);
    if (!info) {
      initializeWorkingDocument(workspace, cwd, document, path, content, previous);
    } else if (previous !== undefined && previous !== content
        && info.size === Buffer.byteLength(previous) && readDocument(path) === previous) {
      writeDeliveryDocument(path, previous, content);
    }
  }
  // 先更新未修改的工作稿，再保存新版原稿。中断重试时仍能识别上次发布的正文。
  writeDeliveryDocument(join(workspace, document.seed), previous, content);
}

/** 只初始化已派发的文档。回收后重新克隆时，从最近归档的工作稿继续。 */
export function prepareDeliveryDocument(
  workspace: string, cwd: string, document: DeliveryUnitDocument,
): { name: string; missing: boolean } | undefined {
  if (!hasDeliverySeed(workspace, document)) return undefined;
  const path = workingPath(workspace, cwd, document);
  if (documentInfo(path)) return { name: document.working, missing: false };
  const seed = readDeliverySeed(workspace, document);
  if (seed === undefined) throw new Error("读取期间交付原稿已移除");
  return { name: document.working, missing: !initializeWorkingDocument(workspace, cwd, document, path, seed) };
}
