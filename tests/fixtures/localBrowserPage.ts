import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { build, stop } from "../../web/node_modules/esbuild/lib/main.js";
import { browserResultDump } from "./browserResultDump.ts";
import { workspaceStyles } from "./workspaceStyles.ts";

interface DesktopView {
  width: number;
  height: number;
  query?: Record<string, string>;
  screenshot?: string;
}

const page = `<!doctype html><html data-theme="light" data-density="comfortable"><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/check.css"><div id="app"></div><pre hidden id="result"></pre><img hidden src="/await-result"><script src="/check.js"></script></html>`;
const policy = "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; report-uri /csp-violation";
// 页面写出业务断言后才释放加载中的图片，Chrome 随后输出当前 DOM 和截图。
const observeResult = `new MutationObserver((_, observer) => { observer.disconnect(); navigator.sendBeacon('/finished'); }).observe(document.getElementById('result'), { childList: true });`;

async function readDesktopView(chrome: string, dir: string, script: Uint8Array, css: string, view: DesktopView) {
  let finishPage!: () => void;
  const pageDone = new Promise<void>(resolve => { finishPage = resolve; });
  const unexpected: string[] = [];
  const server = createServer(async (req, res) => {
    const path = req.url?.split("?")[0];
    if (path === "/") res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": policy }).end(page);
    else if (path === "/check.js") res.writeHead(200, { "content-type": "text/javascript" }).end(script);
    else if (path === "/check.css") res.writeHead(200, { "content-type": "text/css" }).end(css);
    else if (path === "/await-result") { await pageDone; res.writeHead(204).end(); }
    else if (path === "/finished" && req.method === "POST") { finishPage(); res.writeHead(204).end(); }
    else { unexpected.push(`${req.method} ${req.url}`); res.writeHead(404).end(); }
  });
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = new URL(`http://127.0.0.1:${address.port}/`);
    url.search = new URLSearchParams(view.query).toString();
    const png = view.screenshot ? join(dir, "view.png") : undefined;
    const dom = await browserResultDump(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions", "--disable-background-networking", "--disable-component-update", `--user-data-dir=${join(dir, "profile")}`, `--window-size=${view.width},${view.height}`, "--dump-dom",
      ...(png ? [`--screenshot=${png}`] : []), url.href], join(dir, "result.html"), png);
    assert.deepEqual(unexpected, [], "页面只能使用夹具提供的资源");
    const output = dom.match(/<pre[^>]*id="result"[^>]*>([^<]+)<\/pre>/)?.[1];
    assert.ok(output, `${view.width}×${view.height} ${url.search}: 浏览器未完成断言`);
    const result: Record<string, unknown> = JSON.parse(output);
    assert.equal(result.error, undefined, JSON.stringify(result));
    assert.equal(result.passed, true);
    assert.equal(result.width, view.width);
    if (png && view.screenshot) {
      const data = readFileSync(png);
      assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [view.width, view.height]);
      mkdirSync(dirname(view.screenshot), { recursive: true });
      copyFileSync(png, view.screenshot);
    }
    return result;
  } finally {
    finishPage();
    server.closeAllConnections();
    if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

/** 每个视口使用独立的浏览器和本地服务，同一套场景只编译一次。 */
export async function localBrowserPages(chrome: string, entry: string, views: DesktopView[]) {
  const root = mkdtempSync(join(tmpdir(), "mfc-browser-page-"));
  try {
    const bundle = await build({ entryPoints: [resolve(entry)], bundle: true, write: false, format: "iife", jsx: "automatic", jsxImportSource: resolve("web/node_modules/react"), loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"' }, banner: { js: observeResult } });
    const css = await workspaceStyles(root);
    const results: Record<string, unknown>[] = [];
    for (const view of views) {
      results.push(await readDesktopView(chrome, mkdtempSync(join(root, "view-")), bundle.outputFiles[0].contents, css, view));
    }
    return results;
  } finally {
    stop();
    rmSync(root, { recursive: true, force: true });
  }
}
