import { spawn } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync } from "node:fs";

async function within<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })]); }
  finally { clearTimeout(timer); }
}

function screenshotReady(path: string): boolean {
  // PNG 以 IEND 块结束。Chrome 写完截图前不能清理进程组。
  return existsSync(path) && readFileSync(path).subarray(-8).equals(Buffer.from("49454e44ae426082", "hex"));
}

/** 等断言输出和可选截图写完，再清理整个浏览器进程组。 */
export async function browserResultDump(browser: string, args: string[], output: string, screenshot?: string): Promise<string> {
  const fd = openSync(output, "w");
  const child = spawn(browser, args, { detached: true, stdio: ["ignore", fd, "ignore"] });
  let exited = false;
  child.once("exit", () => { exited = true; });
  const closed = new Promise<void>((resolve, reject) => { child.once("error", reject); child.once("close", () => { exited = true; resolve(); }); });
  void closed.catch(() => undefined);
  let finished = false;
  try {
    await within(Promise.race([closed, (async () => {
      const deadline = Date.now() + 25_000;
      while (!finished && Date.now() < deadline) {
        if (/<pre[^>]*id="result"[^>]*>[^<]+<\/pre>/.test(readFileSync(output, "utf8")) && (!screenshot || screenshotReady(screenshot))) return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      if (!finished) throw new Error("桌面浏览器未在25秒内打印断言结果");
    })()]), 25_000, "桌面浏览器超过25秒执行预算");
    if (screenshot && !screenshotReady(screenshot)) throw new Error(`浏览器退出时未写完截图 ${screenshot}`);
    return readFileSync(output, "utf8");
  } finally {
    finished = true;
    try {
      if (child.pid && !exited) {
        try { process.kill(-child.pid, "SIGKILL"); }
        catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          // macOS 上 Chrome 自行退出与进程组清理可能同时发生；只在确认退出后忽略 EPERM。
          if (code === "EPERM") await within(closed, 5_000, "浏览器进程组无法停止，且浏览器未自行退出");
          else if (code !== "ESRCH") throw error;
        }
      }
      await within(closed, 5_000, "桌面浏览器终止后超过5秒退出预算");
    } finally { closeSync(fd); }
  }
}
