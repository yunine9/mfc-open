// 六分之一 token 为一个单位，分段时可以累计到行边界而不重复扫描整包。
const UNITS_PER_TOKEN = 6;

function textUnits(point: string): number {
  return 2 * point.length + (point.charCodeAt(0) > 0x7f ? 7 : 0);
}

export function estimateContextText(text: string): number {
  let units = 0;
  for (const point of text) units += textUnits(point);
  return Math.ceil(units / UNITS_PER_TOKEN);
}

/** 装满当前分段，保留文本行及 JSON 转义换行。只有单行超过整段预算时才拆行。 */
export function packCompactionSummaryChunks(records: readonly string[], tokenBudget: number): string[] {
  const limit = tokenBudget * UNITS_PER_TOKEN;
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error("摘要输入预算不足");
  const text = records.join("\n");
  const chunks: string[] = [];
  let chunkStart = 0;
  let chunkUnits = 0;
  let lineStart = 0;
  let lineUnits = 0;

  const flush = (end: number) => {
    if (end > chunkStart) chunks.push(text.slice(chunkStart, end));
    chunkStart = end;
    chunkUnits = 0;
  };
  const appendLine = (end: number) => {
    if (lineUnits <= limit) {
      if (chunkUnits + lineUnits > limit) flush(lineStart);
      chunkUnits += lineUnits;
    } else {
      let offset = lineStart;
      for (const point of text.slice(lineStart, end)) {
        const units = textUnits(point);
        if (units > limit) throw new Error("摘要输入预算不足");
        if (chunkUnits + units > limit) flush(offset);
        chunkUnits += units;
        offset += point.length;
      }
    }
    lineStart = end;
    lineUnits = 0;
  };

  let offset = 0;
  let backslashes = 0;
  for (const point of text) {
    lineUnits += textUnits(point);
    offset += point.length;
    if (point === "\n" || (point === "n" && backslashes % 2 === 1)) appendLine(offset);
    backslashes = point === "\\" ? backslashes + 1 : 0;
  }
  appendLine(offset);
  flush(offset);
  return chunks;
}
