/**
 * 极小的 ZIP 生成器：只为服务端把少量已知文件打成标准 ZIP。
 *
 * 不落临时目录、不调用宿主 zip 命令，部署镜像无需额外依赖。条目名
 * 在这里统一做 zip-slip 防护；调用方仍负责限制文件数量与总字节数。
 */

import { createDeflateRaw, deflateRawSync } from "node:zlib";
import { Transform, type Readable } from "node:stream";

export interface ZipArchiveEntry {
  name: string;
  content: Buffer;
  modifiedAt?: Date;
}

/** 流式条目:open() 每次给出新的读流,是否免压(store)由调用方
 * 按内容性质预先决定——流式下无法先压缩再比较大小。 */
export interface ZipStreamEntry {
  name: string;
  modifiedAt?: Date;
  store: boolean;
  open(): Readable;
}

const UTF8_FLAG = 0x0800;
const ZIP_VERSION = 20;
const MAX_UINT16 = 0xffff;
const MAX_UINT32 = 0xffffffff;

const CRC32_TABLE = new Uint32Array(256);
for (let index = 0; index < CRC32_TABLE.length; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  CRC32_TABLE[index] = value >>> 0;
}

/** CRC32 增量步进:crc 从 0xffffffff 起,喂完所有字节后再 ^0xffffffff
 * 收尾。一次性形态的 crc32 由它派生,流式打包逐块喂同一套表。 */
function crc32Step(crc: number, chunk: Uint8Array): number {
  for (const byte of chunk) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return crc;
}

function crc32(bytes: Uint8Array): number {
  return (crc32Step(0xffffffff, bytes) ^ 0xffffffff) >>> 0;
}

function safeEntryName(raw: string): string {
  const name = String(raw ?? "").replaceAll("\\", "/");
  if (!name || name.includes("\0") || name.startsWith("/")
      || name.split("/").some((part) => part === "..")) {
    throw new Error(`ZIP 条目名不合法:${raw}`);
  }
  return name;
}

/** ZIP 使用 DOS 本地时间字段。这里固定按 UTC 写，避免部署机器时区让
 * 同一个 mtime 产生不同包；ZIP 时间最早只能表达 1980 年。 */
function dosDateTime(input?: Date): { date: number; time: number } {
  const candidate = input && Number.isFinite(input.getTime())
    ? input : new Date();
  const year = Math.min(Math.max(candidate.getUTCFullYear(), 1980), 2107);
  const month = candidate.getUTCMonth() + 1;
  const day = candidate.getUTCDate();
  const hours = candidate.getUTCHours();
  const minutes = candidate.getUTCMinutes();
  const seconds = Math.floor(candidate.getUTCSeconds() / 2);
  return {
    date: ((year - 1980) << 9) | (month << 5) | day,
    time: (hours << 11) | (minutes << 5) | seconds,
  };
}

/** 生成非 ZIP64 档案。Markdown 通常压缩收益明显；若压缩后反而更大，
 * 自动改用 store，避免“打包”让文件膨胀。 */
export function createZipArchive(entries: ZipArchiveEntry[]): Buffer {
  if (entries.length > MAX_UINT16) throw new Error("ZIP 条目数量超过 65535");

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const name = Buffer.from(safeEntryName(entry.name), "utf-8");
    if (name.length > MAX_UINT16) throw new Error("ZIP 条目名过长");
    if (entry.content.length > MAX_UINT32) throw new Error("ZIP 单条目超过 4 GiB");

    const deflated = deflateRawSync(entry.content);
    const stored = deflated.length >= entry.content.length;
    const method = stored ? 0 : 8;
    const packed = stored ? entry.content : deflated;
    const checksum = crc32(entry.content);
    const stamp = dosDateTime(entry.modifiedAt);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(ZIP_VERSION, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(stamp.time, 10);
    local.writeUInt16LE(stamp.date, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(entry.content.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // Unix, ZIP 2.0
    central.writeUInt16LE(ZIP_VERSION, 6);
    central.writeUInt16LE(UTF8_FLAG, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(stamp.time, 12);
    central.writeUInt16LE(stamp.date, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(entry.content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);

    localOffset += local.length + name.length + packed.length;
    if (localOffset > MAX_UINT32) throw new Error("ZIP 档案超过 4 GiB");
  }

  const centralDirectory = Buffer.concat(centralParts);
  if (centralDirectory.length > MAX_UINT32
      || localOffset + centralDirectory.length > MAX_UINT32) {
    throw new Error("ZIP 档案超过 4 GiB");
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, end]);
}

// ---- 流式形态:边读边产出字节块,内存占用与档案总量无关 ----
//
// 与同步版同一套表和条目纪律(safeEntryName/dosDateTime/UTF8 标志),
// 但 CRC 与尺寸在收尾前未知,走 ZIP 的 data descriptor 标准做法:本地
// 头按位 3 先写 0,数据流完后补 16 字节描述符,集中目录最后写真值。
// 逐块产出交给调用方直发(如 HTTP 响应),不整包落内存。

/** 单条目的管线:原始流 → 计数 tap(边喂边算 CRC 与原始长)→
 * [deflate]。计数 tap 统一挂在原始侧,两种压缩方式下 CRC 口径
 * 都是不压缩前的字节。 */
function countTap(onChunk: (chunk: Buffer) => void): Transform {
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      onChunk(chunk);
      callback(null, chunk);
    },
  });
}

/** 逐条目读源、逐块 yield 档案字节。条目数封顶与条目名/尺寸校验
 * 与同步版同款;读流出错或调用方中途弃收,finally 里销毁整条管线,
 * 不留打开的文件句柄。 */
export async function* zipArchiveChunks(
  entries: Iterable<ZipStreamEntry>,
): AsyncGenerator<Buffer> {
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  let entryCount = 0;

  for (const entry of entries) {
    if (++entryCount > MAX_UINT16) throw new Error("ZIP 条目数量超过 65535");
    const name = Buffer.from(safeEntryName(entry.name), "utf-8");
    if (name.length > MAX_UINT16) throw new Error("ZIP 条目名过长");
    const stamp = dosDateTime(entry.modifiedAt);
    const flag = UTF8_FLAG | 0x0008; // 位 3:随流补 data descriptor
    const method = entry.store ? 0 : 8;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(ZIP_VERSION, 4);
    local.writeUInt16LE(flag, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(stamp.time, 10);
    local.writeUInt16LE(stamp.date, 12);
    // CRC 与两个尺寸未知,先写 0,真值在数据后的 descriptor 里。
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(0, 18);
    local.writeUInt32LE(0, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    yield Buffer.concat([local, name]);

    let crc = 0xffffffff;
    let rawLength = 0;
    let packedLength = 0;
    const raw = entry.open();
    const tap = countTap((chunk) => {
      crc = crc32Step(crc, chunk);
      rawLength += chunk.length;
    });
    // pipe 不传错误,读流炸了得亲手砸穿整条管线,for await 才会醒。
    raw.on("error", (error) => {
      for (const stream of [tap, coder]) stream.destroy(error);
    });
    const tapped = raw.pipe(tap);
    const coder = entry.store ? tapped : tapped.pipe(createDeflateRaw());
    try {
      for await (const chunk of coder) {
        packedLength += chunk.length;
        yield chunk;
      }
    } finally {
      for (const stream of new Set([raw, tap, coder])) stream.destroy();
    }

    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE((crc ^ 0xffffffff) >>> 0, 4);
    descriptor.writeUInt32LE(packedLength, 8);
    descriptor.writeUInt32LE(rawLength, 12);
    yield descriptor;

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // Unix, ZIP 2.0
    central.writeUInt16LE(ZIP_VERSION, 6);
    central.writeUInt16LE(flag, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(stamp.time, 12);
    central.writeUInt16LE(stamp.date, 14);
    central.writeUInt32LE((crc ^ 0xffffffff) >>> 0, 16);
    central.writeUInt32LE(packedLength, 20);
    central.writeUInt32LE(rawLength, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);

    localOffset += local.length + name.length + packedLength + descriptor.length;
    if (localOffset > MAX_UINT32) throw new Error("ZIP 档案超过 4 GiB");
  }

  if (!entryCount) return;
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entryCount, 8);
  end.writeUInt16LE(entryCount, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  end.writeUInt16LE(0, 20);
  yield Buffer.concat([centralDirectory, end]);
}
