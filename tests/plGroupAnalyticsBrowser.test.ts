import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, stop } from "../web/node_modules/esbuild/lib/main.js";
import { browserResultDump } from "./fixtures/browserResultDump.ts";
const chrome = process.env.MFC_TEST_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

test("交付分析桌面：PL 成果与问题单处理统计的筛选、明细及操作", { skip: !existsSync(chrome) && "需要 Chrome" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-pl-results-browser-"));
  try {
    const bundle = await build({ entryPoints: [resolve("tests/browser/plGroupAnalytics.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic", jsxImportSource: resolve("web/node_modules/react"),
      loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"', "import.meta.env": '{}' } });
    const assets = resolve("web/dist/assets");
    const css = readdirSync(assets).filter(name => name.endsWith(".css")).map(name => readFileSync(join(assets, name), "utf8")).join("\n").replaceAll(/url\(([^)]*\.woff2)\)/g, (_match, path) => `url(file://${join(assets, String(path).replace(/^.*\//, ""))})`);
    const html = join(dir, "check.html");
    writeFileSync(html, '<!doctype html><html data-theme="light" data-density="comfortable"><meta charset="utf-8"><style>' + css + ' #result{display:none} *,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important}</style><div id="app"></div><pre id="result"></pre><script>' + bundle.outputFiles[0].text.replaceAll("</script", "<\\/script") + '</script></html>');
    const screenshots = process.env.MFC_PL_RESULTS_SCREENSHOT_DIR;
    if (screenshots) { mkdirSync(screenshots, { recursive: true }); writeFileSync(join(screenshots, "pl-results-validation.html"), readFileSync(html)); }
    for (const scene of screenshots ? ["overview", "detail", "dts-overview", "dts-detail", "dts-compact", "dts-improvement", "complete"] : ["complete", "dts-compact"]) {
      const viewport = scene === "dts-compact" ? "1440,900" : "1920,1080";
      const dom = await browserResultDump(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions", `--user-data-dir=${join(dir, scene)}`, `--window-size=${viewport}`, "--virtual-time-budget=20000", "--dump-dom",
        ...(screenshots ? [`--screenshot=${join(screenshots, `pl-results-${scene}.png`)}`] : []), `file://${html}?deliveryAnalysis=1&scene=${scene}`], join(dir, `${scene}.html`));
      const result = JSON.parse(dom.match(/<pre[^>]*id="result"[^>]*>([^<]+)<\/pre>/)?.[1] ?? '{"error":"未完成浏览器检查"}');
      assert.equal(result.error, undefined, `${scene}: ${result.error}`); assert.equal(result.passed, true);
    }
  } finally { stop(); rmSync(dir, { recursive: true, force: true }); }
});
