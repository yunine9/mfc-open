import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const tool = (name: string, input: Record<string, unknown>) => ({ name, arguments: JSON.stringify(input) });
const write = (path: string, content: string) => tool("write", { path, content });
const next = (target: string) => tool("advance_stage", { target, summary: "已完成本阶段" });
const ask = (question: string) => tool("AskUserQuestion", { purpose: "confirmation",
  questions: [{ question, options: ["确认", "需要修改"], recommended: "确认" }] });

// 服务使用真实 Git、审批账本与模型会话。协议样例只负责返回流式工具调用。
test("新安装通过 Web 下单和审批，OpenAI 工具调用修改代码，宿主推送获准的 SHA", { timeout: 100_000 }, async t => {
  const temp = mkdtempSync(join(tmpdir(), "mfc-open-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const home = join(temp, "home"), bin = join(temp, "bin"), seed = join(temp, "seed");
  for (const dir of [home, bin, seed]) mkdirSync(dir);
  const runtime = join(temp, "runtime");
  mkdirSync(runtime);
  for (const dir of ["src", "assets"]) cpSync(resolve(dir), join(runtime, dir), { recursive: true });
  cpSync(resolve("package.json"), join(runtime, "package.json"));
  symlinkSync(resolve("node_modules"), join(runtime, "node_modules"), "dir");
  git(seed, "init", "-q", "-b", "trunk");
  writeFileSync(join(seed, "result.js"), "export const result = 0;\n");
  git(seed, "add", "result.js");
  git(seed, "-c", "user.name=Example", "-c", "user.email=dev@example.org", "commit", "-qm", "Initial");
  const remote = join(temp, "work remote.git");
  git(seed, "clone", "--quiet", "--bare", ".", remote);
  const base = git(remote, "rev-parse", "trunk");
  for (const name of ["git", "sh", "bash", "env", "mkdir", "cat", "dirname", "basename", "chmod",
    "rm", "cp", "mv", "pwd", "ls", "grep", "sed", "tr", "head", "uname", "which", "touch", "date", "id"]) {
    const binary = ["/usr/bin", "/bin"].map(dir => join(dir, name)).find(existsSync);
    if (binary) symlinkSync(binary, join(bin, name));
  }
  symlinkSync(process.execPath, join(bin, "node"));
  const dir = ".mae-flow-work/task-1/";
  const scenes = [
    write(dir + "survey.md", "result.js 导出常量。"), write(dir + "decisions.md", "将常量修改为 42。"), next("open"), null,
    write(dir + "spec.md", "AC-1 导出 42。"), ask("批准规格？"), next("story"), null,
    write(dir + "story.md", "修改 result.js。"), write(dir + "implementation.md", "按 AC-1 检查导出值。"),
    ask("批准实施设计？"), next("build"), null,
    write("result.js", "// draft\nexport const result = 42;\n"),
    tool("bash", { command: "node --input-type=module -e \"import {result} from './result.js'; if (result !== 42) process.exit(1)\" && git add result.js && git commit -m 'Implement approved result'" }),
    next("external_verify"), null,
    write("result.js", "export const result = 42;\n"),
    tool("bash", { command: "git add result.js && git commit -m 'Remove draft comment'" }),
    next("external_verify"), null,
  ];
  let index = 0, port = 0, log = "", cookie = "";
  const offeredTools = new Set<string>();
  const model = createServer(async (req, res) => {
    if (req.url !== "/v1/chat/completions" || req.headers.authorization !== "Bearer fixture-key") {
      res.writeHead(404).end(); return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const main = body.tools?.some((entry: any) => entry.function.name === "advance_stage");
    if (main) for (const entry of body.tools) offeredTools.add(entry.function.name);
    const action = main ? scenes[index++] : null;
    const payload = { id: "chatcmpl-local", object: "chat.completion.chunk", created: 1, model: "fixture" };
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (delta: object, finish_reason: string | null) =>
      res.write("data: " + JSON.stringify({ ...payload, choices: [{ index: 0, delta, finish_reason }] }) + "\n\n");
    send(action ? { role: "assistant", tool_calls: [{ index: 0, id: "call_" + index, type: "function", function: action }] }
      : { role: "assistant", content: "阶段完成。" }, null);
    send({}, action ? "tool_calls" : "stop");
    res.end("data: [DONE]\n\n");
  });
  model.listen(0, "127.0.0.1"); await once(model, "listening");
  t.after(() => { model.closeAllConnections(); model.close(); });
  const env = { HOME: home, PATH: bin, SHELL: join(bin, "bash"), OPENAI_API_KEY: "fixture-key", OPENAI_MODEL: "fixture",
    OPENAI_BASE_URL: `http://127.0.0.1:${(model.address() as { port: number }).port}/v1`,
    MFC_WEB_PASSWORD: "local-fixture-password" };
  let child: ChildProcess | undefined;
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode) return;
    const closed = once(child, "exit");
    child.kill("SIGTERM"); await closed;
  }
  t.after(stop);
  async function start() {
    port = 0;
    child = spawn(process.execPath, ["--import", "tsx", "src/serve.ts", "--data", join(temp, "data"), "--port", "0"],
      { cwd: runtime, env, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout!.on("data", data => { log += data; const m = String(data).match(/\[serve\] http:\/\/127\.0\.0\.1:(\d+)/); if (m) port = Number(m[1]); });
    child.stderr!.on("data", data => { log += data; });
    for (let i = 0; i < 200 && !port && child.exitCode === null; i++) await delay(50);
    assert.ok(port, log.slice(-4000));
    const login = await fetch(`http://127.0.0.1:${port}/auth/login`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "dev", password: env.MFC_WEB_PASSWORD }) });
    assert.equal(login.status, 200);
    cookie = login.headers.get("set-cookie")!.split(";")[0];
  }
  async function api(path: string, body?: object) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method: body ? "POST" : "GET",
      headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const result = await response.json() as any;
    assert.ok(response.ok, JSON.stringify(result)); return result;
  }
  await start();
  const page = await fetch(`http://127.0.0.1:${port}/`, { headers: { cookie } });
  assert.equal(page.status, 503);
  assert.match(await page.text(), /npm run build --prefix web/);
  const launch = await api("/launch-options");
  assert.deepEqual(launch.blockers, []); assert.equal(launch.repo.enabled, true);
  for (const endpoint of ["/knowledge-answers", "/launch-knowledge-preview", "/memory-insights"]) {
    const response = await fetch(`http://127.0.0.1:${port}${endpoint}`, { headers: { cookie, accept: "application/json" } });
    assert.equal(response.status, 404, endpoint);
  }
  const created = await api("/tasks", { title: "交付常量", requirement: "将 result.js 的导出值改为 42。", repo: remote });
  assert.equal(created.flow_engine, "ts");
  const path = "/tasks/" + created.id, approvals: string[] = [];
  let task = created;
  let rejectedSha: string | undefined;
  let conflictingRef: string | undefined;
  for (let i = 0; i < 400 && task.status !== "completed"; i++) {
    assert.notEqual(task.status, "failed", task.detail + "\n" + log.slice(-2500));
    if (task.waiting?.status === "waiting") {
      const waiting = task.waiting, q = waiting.question.questions[0];
      let answer = q.options[0];
      assert.equal(git(remote, "for-each-ref", "--format=%(refname:short)", "refs/heads"), "trunk");
      if (waiting.step === "cloud_git_publish") {
        const sha = waiting.preface.match(/\b[0-9a-f]{40}\b/)?.[0];
        assert.ok(sha);
        if (!rejectedSha) {
          rejectedSha = sha;
          answer = "退回修改";
        } else {
          assert.notEqual(sha, rejectedSha);
          // 另一个提交抢先占用同名远端分支，宿主必须保留它并报告失败。
          const branch = waiting.preface.split(" · ")[0];
          conflictingRef = "refs/heads/" + branch;
          git(seed, "-c", "user.name=Example", "-c", "user.email=dev@example.org", "commit", "--allow-empty", "-qm", "Concurrent update");
          git(seed, "push", "--quiet", remote, "HEAD:" + conflictingRef);
        }
        await stop(); await start();
        assert.equal((await api(path)).waiting.waiting_id, waiting.waiting_id);
      }
      approvals.push(q.question);
      await api(path + "/decision", { waiting_id: waiting.waiting_id, state_version: waiting.state_version,
        notes: answer === "退回修改" ? "请删除草稿注释后重新提交。" : "", selected_options: { [q.question]: answer } });
      if (conflictingRef) {
        const failed = await api(path);
        assert.equal(failed.status, "failed", failed.detail);
        assert.equal(failed.delivery?.git_push, undefined);
        const occupied = git(seed, "rev-parse", "HEAD");
        assert.equal(git(remote, "rev-parse", conflictingRef), occupied);
        git(remote, "update-ref", "-d", conflictingRef, occupied);
        await api(path + "/retry", {});
      }
    }
    await delay(80); task = await api(path);
  }
  assert.equal(task.status, "completed", [task.detail, "模型请求 " + index, log.slice(-4000)].join("\n"));
  assert.deepEqual(approvals, ["批准规格？", "批准实施设计？", "将本次提交推送到工作分支？", "将本次提交推送到工作分支？"]);
  for (const name of ["knowledge", "corpus_write", "task_knowledge", "task_control", "task_pipeline"]) {
    assert.ok(!offeredTools.has(name), name);
  }
  assert.ok(!existsSync(join(temp, "data", created.id, "host-skill-snapshot")));
  for (const name of ["knowledge-publication-tmp", "memsearch", "delivery-improvement-policy.json"]) {
    assert.ok(!existsSync(join(temp, "data", name)), name);
  }
  const receipt = task.delivery.git_push;
  assert.equal(git(remote, "rev-parse", receipt.ref), receipt.sha);
  assert.equal(git(remote, "show", receipt.sha + ":result.js"), "export const result = 42;");
  assert.equal(git(remote, "diff", "--name-only", base, receipt.sha), "result.js");
  assert.equal(git(remote, "rev-parse", "trunk"), base);
  assert.equal(task.delivery.mr_url, undefined);
  await stop(); await start(); assert.equal((await api(path)).status, "completed");
});

test("缺少本地搜索工具时，服务不会向外部仓库请求下载", t => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-local-search-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // 在独立进程启动真实入口，让 SDK 使用空 HOME 和 PATH。记录下载尝试，即使请求失败也能发现。
  const probe = `
    import assert from "node:assert/strict";
    let requests = 0;
    globalThis.fetch = async () => {
      requests++;
      throw new Error("网络不可用");
    };
    await import("./src/serve.ts");
    const { createGrepTool, createFindTool } = await import("@earendil-works/pi-coding-agent");
    for (const tool of [createGrepTool(process.cwd()), createFindTool(process.cwd())]) {
      await assert.rejects(tool.execute("probe", { pattern: "example" }), /not available/);
    }
    assert.equal(requests, 0, "缺少可选工具时不应访问网络");
    process.kill(process.pid, "SIGTERM");
  `;
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", probe,
    "--", "--data", dir, "--port", "0"], {
    env: { HOME: dir, PATH: dir, OPENAI_API_KEY: "fixture", OPENAI_MODEL: "fixture",
      OPENAI_BASE_URL: "http://127.0.0.1:1/v1", MFC_WEB_PASSWORD: "fixture-password" },
    timeout: 30_000,
    stdio: "pipe",
  });
});
