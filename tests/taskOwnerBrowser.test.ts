import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, stop } from "../web/node_modules/esbuild/lib/main.js";
import { browserResultDump } from "./fixtures/browserResultDump.ts";
const chrome = process.env.MFC_TEST_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

test("任务详情：非责任人也可直接换人，失败保留选择，成功刷新负责人", { skip: !existsSync(chrome) && "需要 Chrome" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-task-owner-browser-"));
  try {
    const bundle = await build({ entryPoints: [resolve("tests/browser/taskOwner.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic", jsxImportSource: resolve("web/node_modules/react"), loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"' } });
    const assets = resolve("web/dist/assets"), css = readdirSync(assets).filter(name => name.endsWith(".css")).map(name => readFileSync(join(assets, name), "utf8")).join("\n");
    const html = join(dir, "check.html");
    writeFileSync(html, '<!doctype html><html data-theme="light"><meta charset="utf-8"><style>' + css + ' #result{display:none}</style><div id="app"></div><pre id="result"></pre><script>' + bundle.outputFiles[0].text.replaceAll("</script", "<\\/script") + '</script></html>');
    const screenshots = process.env.MFC_TASK_OWNER_SCREENSHOT_DIR;
    if (screenshots) mkdirSync(screenshots, { recursive: true });
    for (const scene of screenshots ? ["details", "edit", "complete"] : ["complete"]) {
      const dom = await browserResultDump(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions", `--user-data-dir=${join(dir, scene)}`, "--window-size=1920,1080", "--virtual-time-budget=15000", "--dump-dom",
        ...(screenshots ? [`--screenshot=${join(screenshots, `task-owner-${scene}.png`)}`] : []), `file://${html}?scene=${scene}`], join(dir, `${scene}.html`));
      const raw = dom.match(/<pre[^>]*id="result"[^>]*>([^<]+)<\/pre>/)?.[1]; assert.ok(raw, `${scene} 没有完成`);
      const result = JSON.parse(raw); assert.equal(result.error, undefined, `${scene}: ${result.error}`); assert.equal(result.passed, true);
    }
  } finally { stop(); rmSync(dir, { recursive: true, force: true }); }
});
