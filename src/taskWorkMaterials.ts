import { randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assertTaskReadRoot } from "./taskHostDiagnostics.ts";

export function atomicWrite(filePath: string, content: string, mode?: number): void {
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, content, { encoding: "utf8", flag: "wx", mode });
    renameSync(tmp, filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") rmSync(tmp, { force: true });
    throw error;
  }
}

export function assertSafeTicketSegment(ticket: string): string {
  const segment = ticket.trim();
  if (!/^(?!\.{1,2}$)[^\x00-\x1f\x7f/\\]{1,128}$/.test(segment)) {
    throw new Error("单号必须是 1 到 128 个字符，且不能包含路径分隔符或控制字符");
  }
  return segment;
}

export function ensureContainedWorkSubdir(cwd: string, ...segments: string[]): string {
  return containedWorkSubdir(cwd, segments);
}

export function containedWorkSubdir(cwd: string, segments: readonly string[], mode?: number): string {
  const root = realpathSync(cwd);
  let path = root;
  for (const segment of segments) {
    path = join(path, segment);
    if (!lstatSync(path, { throwIfNoEntry: false })) {
      try { mkdirSync(path, { mode }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    }
    if (!lstatSync(path).isDirectory()) throw new Error("任务材料目录必须是真实目录");
    assertTaskReadRoot(root, path);
  }
  return path;
}

export function assertRegularMaterial(path: string): boolean {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error("任务材料必须是普通文件");
  return Boolean(stat);
}

/** Linux 上用已打开的目录定位文件，宿主操作和目录校验使用同一个对象。 */
function withMaterialDirectory<T>(
  cwd: string, segments: readonly string[], create: boolean, use: (directory: string) => T,
): T {
  for (const segment of segments) {
    if (segment !== assertSafeTicketSegment(segment)) throw new Error("任务材料路径无效");
  }
  const flags = constants.O_DIRECTORY | constants.O_RDONLY | constants.O_NOFOLLOW;
  if (process.platform !== "linux") {
    const directory = create ? containedWorkSubdir(cwd, segments) : join(cwd, ...segments);
    assertTaskReadRoot(cwd, directory);
    for (let index = 0; index < segments.length; index++) {
      if (!lstatSync(join(cwd, ...segments.slice(0, index + 1))).isDirectory()) {
        throw new Error("任务材料目录必须是真实目录");
      }
    }
    return use(directory);
  }
  let fd = openSync(cwd, flags);
  try {
    for (const segment of segments) {
      const path = join("/proc/self/fd", String(fd), segment);
      if (create && !lstatSync(path, { throwIfNoEntry: false })) {
        try { mkdirSync(path); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
      }
      if (!lstatSync(path).isDirectory()) throw new Error("任务材料目录必须是真实目录");
      const child = openSync(path, flags);
      closeSync(fd);
      fd = child;
    }
    return use(join("/proc/self/fd", String(fd)));
  } finally { closeSync(fd); }
}

export function writeTaskMaterial(cwd: string, segments: readonly string[], content: string): string {
  const filename = segments.at(-1);
  if (!filename || filename !== assertSafeTicketSegment(filename)) throw new Error("任务材料文件名无效");
  withMaterialDirectory(cwd, segments.slice(0, -1), true, directory => {
    const path = join(directory, filename);
    assertRegularMaterial(path);
    atomicWrite(path, content);
  });
  return join(cwd, ...segments);
}

export function readTaskMaterial(cwd: string, segments: readonly string[]): string {
  const filename = segments.at(-1);
  if (!filename || filename !== assertSafeTicketSegment(filename)) throw new Error("任务材料文件名无效");
  return withMaterialDirectory(cwd, segments.slice(0, -1), false, directory => {
    const fd = openSync(join(directory, filename), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1) throw new Error("任务材料必须是普通文件");
      return readFileSync(fd, "utf8");
    } finally { closeSync(fd); }
  });
}

export function ensureTicketWorkDir(cwd: string, input: string): string {
  const ticket = assertSafeTicketSegment(input);
  const segments = [".mae-flow-work", ticket];
  withMaterialDirectory(cwd, segments, true, directory => {
    const marker = join(directory, ".ticket-id");
    if (!assertRegularMaterial(marker)) writeFileSync(marker, ticket + "\n", { flag: "wx" });
  });
  return join(cwd, ...segments);
}
