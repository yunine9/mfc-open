import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, stop } from "../web/node_modules/esbuild/lib/main.js";
import { browserResultDump } from "./fixtures/browserResultDump.ts";
const chrome = process.env.MFC_TEST_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

test("配置中心桌面：PL 归属随 Owner 和组员变化、共享仓独立 Owner、保存重试、导出与删除", { skip: !existsSync(chrome) && "需要 Chrome" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-team-config-browser-"));
  try {
    const bundle = await build({ entryPoints: [resolve("tests/browser/teamConfiguration.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic", jsxImportSource: resolve("web/node_modules/react"), loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"' } });
    const assets = resolve("web/dist/assets"), css = readdirSync(assets).filter(name => name.endsWith(".css")).map(name => readFileSync(join(assets, name), "utf8")).join("\n");
    const html = join(dir, "check.html");
    writeFileSync(html, '<!doctype html><html data-theme="light"><meta charset="utf-8"><style>' + css + ' #result{display:none}</style><div id="app"></div><pre id="result"></pre><script>' + bundle.outputFiles[0].text.replaceAll("</script", "<\\/script") + '</script></html>');
    const screenshots = process.env.MFC_TEAM_CONFIG_SCREENSHOT_DIR;
    if (screenshots) mkdirSync(screenshots, { recursive: true });
    for (const scene of screenshots ? ["groups", "edit", "modules", "repo", "complete"] : ["complete"]) {
      const dom = await browserResultDump(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions", `--user-data-dir=${join(dir, scene)}`, "--window-size=1920,1080", "--virtual-time-budget=20000", "--dump-dom",
        ...(screenshots ? [`--screenshot=${join(screenshots, `configuration-${scene}.png`)}`] : []), `file://${html}?tab=pl-groups&scene=${scene}`], join(dir, `${scene}.html`));
      const match = dom.match(/<pre[^>]*id="result"[^>]*>([^<]+)<\/pre>/)?.[1]; assert.ok(match, `${scene} 没有完成`);
      const result = JSON.parse(match); assert.equal(result.error, undefined, `${scene}: ${result.error}`); assert.equal(result.passed, true);
    }
  } finally { stop(); rmSync(dir, { recursive: true, force: true }); }
});
