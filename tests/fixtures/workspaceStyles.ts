import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "../../web/node_modules/vite/dist/node/index.js";

/** 用当前工作区样式做布局断言，独立于 web/dist 的构建与清理。 */
export async function workspaceStyles(tempDir: string): Promise<string> {
  const outDir = join(tempDir, "styles");
  const input = resolve("web/src/tailwind.css");
  await build({ root: resolve("web"), logLevel: "error", build: {
    outDir, copyPublicDir: false, assetsInlineLimit: Infinity,
    rollupOptions: { input, output: { assetFileNames: "[name][extname]" } },
  } });
  const layers = readFileSync(input, "utf8").match(/^@layer [^;\n]+;/m)?.[0];
  if (!layers) throw new Error("工作台样式缺少层顺序声明");
  return layers + readFileSync(join(outDir, "tailwind.css"), "utf8");
}
