import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { build } from "../web/node_modules/esbuild/lib/main.js";
import { browserResultDump } from "./fixtures/browserResultDump.ts";

const chrome = process.env.MFC_TEST_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
test("下单范围紧凑展示：技术栈必填可见，参与人和补仓按需编辑，选择完整提交", {
  skip: !existsSync(chrome) && "需要真实 Chrome；设置 MFC_TEST_CHROME 后运行",
}, async () => {
  const dir=mkdtempSync(join(tmpdir(),"mfc-launch-scope-browser-"));
  let pending:ServerResponse|undefined;
  const server=createServer((request,response)=>{
    if(request.url==='/pending'){pending=response;return;}
    if(request.url==='/complete'){pending?.end();response.end();return;}
    response.setHeader('content-type','text/html; charset=utf-8'); response.end(readFileSync(join(dir,'index.html')));
  });
  try {
    const bundle=await build({entryPoints:[resolve('tests/browser/launchScope.tsx')],bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty'},jsxImportSource:resolve('web/node_modules/react'),define:{'process.env.NODE_ENV':'"production"'}});
    const css=readdirSync('web/dist/assets').filter(file=>file.endsWith('.css')).map(file=>readFileSync(join('web/dist/assets',file),'utf8')).join('\n');
    const html='<!doctype html><meta charset="utf-8"><style>'+css+' #result{display:none}</style><img hidden src="/pending"><div id="app"></div><pre id="result"></pre><script>'+bundle.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>';
    writeFileSync(join(dir,'index.html'),html);
    if(process.env.MFC_LAUNCH_SCOPE_EVIDENCE) writeFileSync(process.env.MFC_LAUNCH_SCOPE_EVIDENCE,html);
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const dump=await browserResultDump(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-extensions','--force-prefers-reduced-motion',`--user-data-dir=${join(dir,'chrome')}`,'--window-size=1920,1080','--dump-dom',`http://127.0.0.1:${(server.address() as AddressInfo).port}`],join(dir,'dump.html'));
    const result=dump.match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
    assert.ok(result,'浏览器未完成验证');
    assert.deepEqual(JSON.parse(result),{compact:true,requiredVisible:true,selectionsPersisted:true,supplement:true,submitted:true,width:1920});
  } finally {pending?.end();server.closeAllConnections();server.close();rmSync(dir,{recursive:true,force:true});}
});
