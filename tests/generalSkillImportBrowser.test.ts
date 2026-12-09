import { existsSync } from "node:fs";
import { test } from "node:test";
import { localBrowserPages } from "./fixtures/localBrowserPage.ts";

const chrome = process.env.MFC_TEST_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
test("桌面上传通用 Skill，目录与 CLI 二进制完整传递", { skip: !existsSync(chrome) && "需要 Chrome" }, async () => {
  await localBrowserPages(chrome, "tests/browser/generalSkillImport.tsx", [
    { width: 1920, height: 1080, screenshot: process.env.MFC_GENERAL_SKILL_SCREENSHOT },
  ]);
});
