/** Local, single-process host for the TypeScript requirement workflow. */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  mkdirSync,
} from "node:fs";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { LocalAuth } from "./auth.ts";
import {
  acquireInstanceLock,
} from "./instanceLock.ts";
import { muzzleBrokenPipes } from "./processOutput.ts";
import { createTaskServer } from "./server.ts";
import { RuntimeSettings } from "./settings.ts";
import {
  TaskService,
} from "./taskService.ts";

// 使用本机搜索工具，跳过 SDK 的工具下载和在线目录刷新。配置的模型 API 仍正常调用。
process.env.PI_OFFLINE = "1";
muzzleBrokenPipes();
const { values } = parseArgs({ options: { data: { type: "string" }, port: { type: "string" } } });
const port = Number(values.port ?? 8787);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("端口必须是 0 到 65535 的整数");
const root = fileURLToPath(new URL("../", import.meta.url));
const dataDir = resolve(values.data ?? join(root, ".tasks"));
const model = process.env.OPENAI_MODEL?.trim();
if (!model || !process.env.OPENAI_API_KEY?.trim()) throw new Error("请在 .env 设置 OPENAI_MODEL 和 OPENAI_API_KEY。");
const baseUrl = new URL(process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1");
if (!["http:", "https:"].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) {
  throw new Error("OPENAI_BASE_URL 需要 HTTP(S) API 地址");
}
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const lock = acquireInstanceLock(dataDir);
process.once("exit", () => lock.release());
const auth = new LocalAuth(join(dataDir, "auth.json"));
if (!auth.hasUsers()) {
  const password = process.env.MFC_WEB_PASSWORD || randomBytes(18).toString("base64url");
  auth.createUser("dev", password, "developer");
  console.log(process.env.MFC_WEB_PASSWORD ? "[serve] 登录账号 dev，使用 MFC_WEB_PASSWORD。" : `[serve] 首次登录 dev，密码 ${password}`);
}
// Resolve the operator's Git identity once, outside the agent checkout.
const gitConfig = (key: string) => spawnSync("git", ["config", "--global", "--get", key],
  { encoding: "utf8", timeout: 5000 }).stdout?.trim();
const provider = "mfc-open";
const service = new TaskService({
  dataDir, provider, model, host: {}, settings: new RuntimeSettings(dataDir),
  modelsJson: { providers: { [provider]: {
    api: "openai-completions", baseUrl: baseUrl.href.replace(/\/$/, ""), apiKey: "$OPENAI_API_KEY", models: [{ id: model }],
  } } },
  commitIdentity: {
    username: process.env.GIT_AUTHOR_NAME || gitConfig("user.name") || "dev",
    email: process.env.GIT_AUTHOR_EMAIL || gitConfig("user.email") || "dev@localhost",
  },
  gitCredential: account => auth.gitCredential(account),
  log: message => console.log(`[task] ${message}`),
});
service.recover();
const server = createTaskServer(service, { auth, webRoot: join(root, "web/dist") });
server.listen(port, "127.0.0.1", () => {
  console.log(`[serve] http://127.0.0.1:${(server.address() as AddressInfo).port}`);
});
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  const closed = new Promise<void>(done => server.close(() => done()));
  server.closeAllConnections();
  try { await service.shutdown(); await closed; }
  finally { lock.release(); }
  process.exit(0);
}
process.once("SIGTERM", () => void close());
process.once("SIGINT", () => void close());
