import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { localBrowserPages } from "./fixtures/localBrowserPage.ts";

const chrome = process.env.MFC_TEST_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
test("知识库首页桌面外观：多模块与技术栈、路径隐藏、搜索分类和打开入口", { skip: !existsSync(chrome) && "需要 Chrome" }, async () => {
  const screenshots = process.env.MFC_HOME_SCREENSHOT_DIR;
  const cases = [{ width: 1920, height: 1080, theme: "light", category: "all" }, { width: 1366, height: 768, theme: "light", category: "all" },
    ...(screenshots ? [{ width: 1920, height: 1080, theme: "light", category: "engineering" }, { width: 1366, height: 768, theme: "light", category: "engineering" }, { width: 1920, height: 1080, theme: "dark", category: "all" }] : [])];
  const views = cases.map(({ width, height, theme, category }) => ({
    width, height, query: { category, theme },
    screenshot: screenshots && join(screenshots, `knowledge-home-${category}-${width}-${theme}.png`),
  }));
  const results = await localBrowserPages(chrome, "tests/browser/knowledgeModuleHomeAppearance.tsx", views);
  for (const [index, result] of results.entries()) {
    assert.equal(result.cards, views[index]!.query.category === "engineering" ? 4 : 12);
  }
});
