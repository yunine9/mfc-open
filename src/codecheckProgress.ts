export type CodecheckScanActivity = (activity: "started" | "output" | "finished") => void;

/** 只在实际执行检查时计时，推送重试复用结果时不再显示一次自查。 */
export async function withCodecheckProgress<T extends { summary: string }>(
  report: ((text: string, recordEvent: boolean) => void) | undefined,
  check: (onScan?: CodecheckScanActivity) => Promise<T>,
): Promise<T> {
  if (!report) return check();
  const start = Date.now();
  let stage = "正在准备检查";
  let scans = 0;
  let lastOutputAt: number | undefined;
  const elapsed = () => Math.floor((Date.now() - start) / 60_000);
  const publish = (record: boolean) => {
    const minutes = elapsed();
    const slow = minutes >= 15 ? "，检查时间较长，可查看工作过程" : "";
    const quiet = lastOutputAt === undefined ? 0 : Math.floor((Date.now() - lastOutputAt) / 60_000);
    const output = quiet > 0 ? `，近 ${quiet} 分钟没有新的扫描输出` : "";
    report(`CodeCheck 自查：${stage}，已耗时 ${minutes} 分钟${output}${slow}`, record);
  };
  publish(true);
  const timer = setInterval(() => publish(elapsed() % 5 === 0), 60_000);
  timer.unref();
  try {
    const result = await check(activity => {
      if (activity === "output") { lastOutputAt = Date.now(); return; }
      if (activity === "started") {
        lastOutputAt = Date.now();
        stage = `正在执行第 ${++scans} 次增量扫描`;
      } else {
        lastOutputAt = undefined;
        stage = `第 ${scans} 次扫描命令已结束，正在核对结果`;
      }
      publish(true);
    });
    report(`CodeCheck 自查结束，已耗时 ${elapsed()} 分钟。${result.summary.slice(0, 300)}`, true);
    return result;
  } catch (error) {
    report(`CodeCheck 自查中断，已耗时 ${elapsed()} 分钟`, true);
    throw error;
  } finally {
    clearInterval(timer);
  }
}
