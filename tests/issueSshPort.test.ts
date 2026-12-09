import { execFile } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  issueFixedOpeningPrompt,
  issueRegistrationMeta,
  issueResumePrompt,
} from "../src/issueFlow/prompt.ts";
import { createIssueTools } from "../src/issueFlow/tools.ts";
import { metaState } from "./issueFlowFixed.helpers.ts";

const skipEngine = process.platform === "linux" && ["x64", "arm64"].includes(process.arch)
  ? false : `SSH 采集程序仅提供 Linux x64/arm64 二进制，当前为 ${process.platform}/${process.arch}`;

test("问题单开场、续聊和元信息工具都带上配置的 SSH 端口", async () => {
  const state = metaState({
    environment: {
      credential_ref: "cred-1", name: "test", hosts: ["127.0.0.1"],
      port: 2228, env_type: "virtualized",
    },
  });
  assert.match(issueFixedOpeningPrompt(state), /SSH 端口: 2228/);
  assert.match(issueResumePrompt(state, "继续"), /SSH 端口: 2228/);

  const tools = createIssueTools({
    state, workspace: "/tmp/ws", dataRoot: "/tmp/data",
    persist: () => undefined,
    pullRepo: async (url) => ({ dir: url, cloned: false, head: "a".repeat(12) }),
  }) as Array<{
    name: string;
    execute: (id: string, params: object) => Promise<unknown>;
  }>;
  const meta = tools.find((tool) => tool.name === "get_issue_meta")!;
  const result = await meta.execute("test", {});
  const text = (result as { content: Array<{ text: string }> }).content[0].text;
  assert.equal(JSON.parse(text).environment.port, 2228);

  const legacy = metaState();
  delete (legacy.environment as { port?: number }).port;
  assert.equal(issueRegistrationMeta(legacy).environment?.port, 22);
});

for (const [engine, hostFlag] of [
  ["fetch-logs", "--host"],
  ["fetch-logs", "--single-host"],
  ["fetch-logs-k8s", "--host"],
] as const) {
  test(`${engine} ${hostFlag} 连接指定的 SSH 端口`, { skip: skipEngine }, async () => {
    let connected = false;
    const server = createServer((socket) => {
      connected = true;
      socket.destroy();
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const port = (server.address() as AddressInfo).port;
    const localDir = mkdtempSync(join(tmpdir(), "mfc-ssh-port-"));
    try {
      const command = join(process.cwd(), "assets/issue-skills/fetch-logs/bin", engine);
      await new Promise<void>((resolve) => {
        execFile(command, [hostFlag, "127.0.0.1", "--port", String(port),
          "--service", "TestService", "--pwd", "test", "--local-dir", localDir],
        { timeout: 5_000 }, () => resolve());
      });
      assert.equal(connected, true, `引擎没有连接配置的端口 ${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(localDir, { recursive: true, force: true });
    }
  });
}

for (const engine of ["fetch-logs", "fetch-logs-k8s"]) {
  test(`${engine} 支持配置文件端口和命令行覆盖`, { skip: skipEngine }, async () => {
    for (const viaFlag of [false, true]) {
      let connected = false;
      const server = createServer((socket) => {
        connected = true;
        socket.destroy();
      });
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const port = (server.address() as AddressInfo).port;
      const root = mkdtempSync(join(tmpdir(), "mfc-ssh-config-"));
      try {
        const arch = process.arch === "arm64" ? "arm64" : "amd64";
        const command = join(root, engine);
        copyFileSync(join(process.cwd(), "assets/issue-skills/fetch-logs/bin",
          `${engine}-linux-${arch}`), command);
        const hostKey = engine === "fetch-logs" ? "hosts" : "host";
        const services = engine === "fetch-logs"
          ? 'services = ["TestService"]' : 'service = "TestService"';
        writeFileSync(join(root, "config.toml"), [
          `${hostKey} = "127.0.0.1"`, `port = ${viaFlag ? 22 : port}`,
          'pwd = "test"', services, `local_dir = ${JSON.stringify(root)}`,
        ].join("\n"));
        await new Promise<void>((resolve) => {
          execFile(command, viaFlag ? ["--port", String(port)] : [],
            { timeout: 5_000 }, () => resolve());
        });
        assert.equal(connected, true, `引擎没有连接配置的端口 ${port}`);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
        rmSync(root, { recursive: true, force: true });
      }
    }
  });

  test(`${engine} 拒绝无效 SSH 端口`, { skip: skipEngine }, async () => {
    const command = join(process.cwd(), "assets/issue-skills/fetch-logs/bin", engine);
    for (const port of [0, 65_536]) {
      const output = await new Promise<string>((resolve) => {
        execFile(command, ["--port", String(port)], { timeout: 5_000 },
          (_error, stdout, stderr) => resolve(stdout + stderr));
      });
      assert.match(output, /SSH 端口必须是 1-65535/);
    }
  });

  test(`${engine} 未指定端口及旧配置文件默认使用 22`, { skip: skipEngine }, async () => {
    const root = mkdtempSync(join(tmpdir(), "mfc-ssh-default-"));
    try {
      const arch = process.arch === "arm64" ? "arm64" : "amd64";
      const command = join(root, engine);
      copyFileSync(join(process.cwd(), "assets/issue-skills/fetch-logs/bin",
        `${engine}-linux-${arch}`), command);
      // 畸形地址使拨号立即失败，输出包含目标地址，无需访问网络。
      const run = (args: string[]) => new Promise<string>((resolve) => {
        execFile(command, args, { timeout: 5_000 },
          (_error, stdout, stderr) => resolve(stdout + stderr));
      });
      assert.match(await run(["--host", "[::1", "--service", "TestService",
        "--pwd", "test", "--local-dir", root]), /SSH 连接失败 \[::1:22/);
      const hostKey = engine === "fetch-logs" ? "hosts" : "host";
      const services = engine === "fetch-logs"
        ? 'services = ["TestService"]' : 'service = "TestService"';
      writeFileSync(join(root, "config.toml"), [
        `${hostKey} = "[::1"`, 'pwd = "test"', services,
        `local_dir = ${JSON.stringify(root)}`,
      ].join("\n"));
      assert.match(await run([]), /SSH 连接失败 \[::1:22/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
