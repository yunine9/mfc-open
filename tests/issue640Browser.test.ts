import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { build } from "../web/node_modules/esbuild/lib/main.js";
import { browserResultDump } from "./fixtures/browserResultDump.ts";

const chrome = process.env.MFC_TEST_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
async function check(entry: string) {
  const dir = mkdtempSync(join(tmpdir(), "issue640-browser-"));
  try {
    const bundle = await build({ entryPoints: [resolve(entry)],
      tsconfig: resolve("web/tsconfig.json"), bundle: true, write: false, format: "iife",
      jsx: "automatic", loader: { ".css": "empty" }, jsxImportSource: resolve("web/node_modules/react"),
      define: { "process.env.NODE_ENV": '"production"' } });
    const html = join(dir, "check.html"), output = join(dir, "output.html");
    writeFileSync(html, '<!doctype html><meta charset="utf-8"><div id="app"></div><pre id="result" hidden></pre><script>'
      + bundle.outputFiles[0].text.replaceAll("</script", "<\\/script") + "</script>");
    await browserResultDump(chrome, ["--headless=new", "--disable-gpu", "--no-first-run",
      `--user-data-dir=${join(dir, "profile")}`, "--window-size=1920,1080",
      "--virtual-time-budget=15000", "--dump-dom", `file://${html}`], output);
    const value = readFileSync(output, "utf8").match(/<pre[^>]*id="result"[^>]*>([^<]+)<\/pre>/)?.[1];
    assert.ok(value, "浏览器未完成测试");
    const result = JSON.parse(value);
    assert.equal(result.error, undefined, result.error);
    assert.equal(result.passed, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("检视处理中，旧的聊天记录不会重新显示验证卡", { skip: !existsSync(chrome) && "需要 Chrome" }, async () => {
  await check("tests/browser/issue640.tsx");
});

test("需求检视处理中不显示确认卡，处理结束后恢复", { skip: !existsSync(chrome) && "需要 Chrome" }, async () => {
  await check("tests/browser/taskWaiting640.tsx");
});
