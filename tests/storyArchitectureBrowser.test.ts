import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { build } from "../web/node_modules/esbuild/lib/main.js";
import { renderArchify, renderArchifyForDisplay } from "../src/archifyRender.ts";
import { compileSemanticArchitecture } from "../src/semanticArchitecture.ts";
import { browserResultDump } from "./fixtures/browserResultDump.ts";

const chrome = process.env.MFC_TEST_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
for (const shape of ["chain7", "chain12", "fan8", "cycle", "wrapped", "narrow", "published-wide"] as const) test(`架构视图真实浏览器：${shape} 默认完整可读，交互及版本更新正常`, {
  skip: !existsSync(chrome) && "需要 Chrome，设置 MFC_TEST_CHROME 后运行",
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-archify-browser-"));
  let pending: ServerResponse | undefined;
  const server = createServer((request, response) => {
    if (request.url === "/pending") { pending = response; return; }
    if (request.url === "/complete") { pending?.end(); response.end(); return; }
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(readFileSync(join(dir, "test.html")));
  });
  try {
    const html: string[] = [];
    for (const title of ["旧版订单模块", "新版订单模块"]) {
      const count = shape === "chain12" ? 12 : shape === "fan8" || shape === "narrow" ? 9 : shape === "cycle" ? 4 : shape === "wrapped" ? 6 : 7;
      const modules = Array.from({length: count}, (_, index) => ({
        id: ["sync", "load", "validate", "store", "notify", "review", "archive"][index] ?? `module${index}`,
        name: ["同步订单", "读取输入", "校验资料", "保存记录", "发送通知", "检视结果", "归档数据"][index] ?? `业务模块${index + 1}`,
        summary: "处理订单数据", type: "backend",
      }));
      let relations = modules.slice(1).map((item, index) => ({ from: modules[shape === "fan8" || shape === "narrow" ? 0 : index].id, to: item.id, label: "传递结果" }));
      if (shape === "wrapped") relations = [[0,1],[0,5],[1,2],[1,3],[2,3],[2,5],[3,4],[4,5]]
        .map(([from,to]) => ({from:modules[from].id,to:modules[to].id,label:`关系${from}${to}`}));
      if (shape === "cycle") relations.push({ from: modules.at(-1)!.id, to: modules[0].id, label: "反馈结果" });
      const { diagrams } = JSON.parse(await compileSemanticArchitecture("# Story", JSON.stringify({ schema_version: 1,
        title, modules, relations,
      })));
      // 已发布的长横图在布局器不可用时仍会返回；显示层也必须保住实际字号。
      const wide = { schema_version: 1, diagram_type: "architecture", meta: { title, locale: "zh-CN", viewBox: [3400,540] },
        components: modules.map((module,index)=>({id:module.id,type:module.type,label:module.name,sublabel:module.summary,pos:[40+index*500,80],size:[260,100]})),
        connections: relations.map((relation,index)=>({id:`r${index}`,...relation,fromSide:"right",toSide:"left",via:[],labelAt:[420+index*500,150]})) };
      const rendered = shape === "published-wide"
        ? await renderArchifyForDisplay(wide, async()=>{throw Error("模拟当前布局器无法处理旧图");})
        : await renderArchify(diagrams[0].source);
      assert.equal(rendered.error, undefined);
      html.push(rendered.html!.replace("</body>", `<script>(() => {
        const svg = document.querySelector('.diagram-container > svg');
        const measure = () => {
          const label = svg.querySelector('text[data-node-label]');
          const transform = label.getScreenCTM();
          const viewport = svg.getBoundingClientRect();
          const canvas = svg.parentElement;
          const style = getComputedStyle(canvas);
          const canReach = (canvas.scrollWidth <= canvas.clientWidth || ['auto','scroll'].includes(style.overflowX))
            && (canvas.scrollHeight <= canvas.clientHeight || ['auto','scroll'].includes(style.overflowY));
          const labels = [...svg.querySelectorAll('text[data-node-label]')];
          const edges = [...svg.querySelectorAll('g[data-edge-id] > text')];
          const summaries = [...svg.querySelectorAll('g[data-node-id] > text[data-detail="context"]')];
          const font = text => parseFloat(getComputedStyle(text).fontSize) * Math.hypot(text.getScreenCTM().a, text.getScreenCTM().b);
          const nodeBoxes = [...svg.querySelectorAll('g[data-node-id] > rect.c-mask')].map(item => item.getBoundingClientRect());
          const intersects = (a,b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const edgeBoxes = edges.map(item => item.getBoundingClientRect());
          const overlaps = edgeBoxes.filter((box,index) => nodeBoxes.some(node => intersects(box,node)) || edgeBoxes.slice(index+1).some(other => intersects(box,other))).length;
          const clipped = [...labels, ...edges, ...summaries].filter(item => {
            const rect = item.getBoundingClientRect();
            return !canReach || rect.left < viewport.left || rect.right > viewport.right || rect.top < viewport.top || rect.bottom > viewport.bottom;
          }).length;
          parent.postMessage({ type: 'test:archify-camera', scale: Number(svg.dataset.viewScale),
            height: svg.clientHeight, clipped, overlaps, nodes:labels.length, edges:edges.length, expectedNodes:${count}, expectedEdges:${relations.length},
            detailFont: Math.min(...edges.map(font), ...summaries.map(font)),
            font: parseFloat(getComputedStyle(label).fontSize) * Math.hypot(transform.a, transform.b) }, '*');
        };
        const schedule = () => setTimeout(measure, 220);
        new MutationObserver(schedule).observe(svg, { attributes: true, attributeFilter: ['data-view-scale'] });
        new ResizeObserver(schedule).observe(svg);
        window.addEventListener('resize', schedule);
        schedule();
      })();</script></body>`));
    }
    const result = await build({ entryPoints: [resolve("tests/browser/storyArchitecture.tsx")], bundle: true, write: false,
      format: "iife", jsx: "automatic", loader: { ".css": "empty" }, jsxImportSource: resolve("web/node_modules/react"),
      define: { "process.env.NODE_ENV": '"production"', ARCHIFY_HTML_ONE: JSON.stringify(html[0]), ARCHIFY_HTML_TWO: JSON.stringify(html[1]) } });
    const path = join(dir, "test.html");
    const assets = resolve("web/dist/assets");
    const css = readdirSync(assets).filter(file => file.endsWith(".css")).map(file => readFileSync(join(assets, file), "utf8")).join("\n");
    writeFileSync(path, '<!doctype html><meta charset="utf-8"><style>' + css + `</style><style>body { margin:0; } #app { width:${["wrapped","narrow","published-wide"].includes(shape) ? 800 : 1100}px; margin:32px auto; } #result, #jump-class { display:none; }</style><img hidden src="/pending"><div id="app"></div><pre id="result"></pre><script>`
      + result.outputFiles[0].text.replaceAll("</script", "<\\/script") + "</script>");
    if (process.env.MFC_ARCHITECTURE_EVIDENCE) writeFileSync(process.env.MFC_ARCHITECTURE_EVIDENCE.replace(/\.html$/, `-${shape}.html`), readFileSync(path));
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const dump = join(dir, "dump.html");
    // 尺寸观察器与 iframe 的实际排版依赖真实帧。暂缓 load，断言完成后再让 Chrome 导出 DOM。
    await browserResultDump(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions",
      "--disable-site-isolation-trials", "--force-prefers-reduced-motion", `--user-data-dir=${join(dir, "chrome")}`,
      "--window-size=1920,1080", "--dump-dom", `http://127.0.0.1:${(server.address() as AddressInfo).port}`], dump);
    const outcome = readFileSync(dump, "utf8").match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
    assert.ok(outcome, "浏览器未完成测试");
    assert.deepEqual(JSON.parse(outcome), { onlyArchify: true, missingTabsHidden: true, raceProtected: true, staleRemoved: true, failureReadable: true, emptyReadable: true, opened: true, readableDefault: true, zoomControls: true, zoomApplied: true, fullscreenToggle: true });
  } finally {
    pending?.end(); server.closeAllConnections(); server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
