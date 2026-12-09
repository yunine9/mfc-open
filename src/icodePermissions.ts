import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWrite, containedWorkSubdir } from "./taskWorkMaterials.ts";
import { assertTaskReadRoot } from "./taskHostDiagnostics.ts";
import type { CloudSessionOptions } from "./sessionDriver.ts";

const materials = ["reviews", "pipeline", "artifacts", "attachments", "requirement-history"];
const privatePaths = new Set(["host-proofs", "task.json", "models.json", "events.jsonl", "transcript.jsonl", "icode-home",
  "icode-session-id.txt", "icode-session-history.jsonl", "container-bin"]);

function inside(root: string, path: string): boolean {
  const local = relative(root, path);
  return local !== ".." && !local.startsWith(".." + sep) && !isAbsolute(local);
}

function publicPath(path: string): boolean {
  return !path.split(sep).some(segment => privatePaths.has(segment.toLowerCase()) || segment.startsWith("mae-flow-icode-shell-"));
}

function canAccess(root: string, target: string, privateRoot: string, protectPrivateTree: boolean): boolean {
  if (!publicPath(target) || inside(privateRoot, target) || (protectPrivateTree && inside(target, privateRoot))) return false;
  let actualRoot: string;
  try { actualRoot = realpathSync(root); } catch { return false; }
  if (!inside(root, target) && !inside(actualRoot, target)) return false;
  let ancestor = target;
  while (!lstatSync(ancestor, { throwIfNoEntry: false })) {
    const parent = dirname(ancestor);
    if (parent === ancestor) return false;
    ancestor = parent;
  }
  try {
    assertTaskReadRoot(root, ancestor);
    const actual = resolve(realpathSync(ancestor), relative(ancestor, target));
    const realPrivate = realpathSync(privateRoot);
    return inside(actualRoot, actual) && !inside(realPrivate, actual) && !(protectPrivateTree && inside(actual, realPrivate)) && publicPath(actual);
  } catch { return false; }
}

const pathKey = /^(?:(?:file|source|target|destination|working|directory)[_-]?)?(?:paths?|directories|directory|dir|cwd|workdir|working_dir|uris?)$/i;
const toolNames = {
  shell: /^(?:bash|shell|exec|terminal|run_command|execute|execute_command)$/,
  read: /^(?:read|read_file|view|ls|list|list_files|list_directory|glob|grep|search|search_files)$/,
  write: /^(?:write|write_file|edit|edit_file|replace|replace_file|delete|delete_file|move|move_file|create|create_file|apply_patch|patch|append_file)$/,
};

export function usesICodeContainerFiles(options: CloudSessionOptions): boolean {
  return Boolean(options.containerExec || options.bashOperations);
}

export function icodePermissionResponse(params: Record<string, unknown> | undefined,
  options: CloudSessionOptions, roleRoot: string, inContainer: boolean, disposed: boolean) {
  const request = params ?? {};
  const toolCall = request.toolCall as Record<string, unknown> | undefined;
  const tool = toolCall?.tool ?? request.tool;
  const name = typeof tool === "string" ? tool : (tool as { name?: string } | undefined)?.name;
  const kind = String(toolCall?.kind ?? request.kind ?? "").toLowerCase();
  const meta = (toolCall?._meta as { chrys?: { toolName?: string } } | undefined)?.chrys;
  const title = String(name ?? meta?.toolName ?? toolCall?.title ?? "").toLowerCase().trim().replaceAll("-", "_");
  const paths: string[] = [];
  let command: string | undefined;
  function collect(value: unknown, key = ""): void {
    if (typeof value === "string") {
      if (pathKey.test(key)) paths.push(value);
      if (/^(?:command|cmd|script)$/i.test(key)) command = value;
      return;
    }
    if (Array.isArray(value)) for (const child of value) collect(child, key);
    else if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) collect(child, key);
    }
  }
  collect([request.input, request.rawInput, request.locations, toolCall?.input,
    toolCall?.rawInput, toolCall?.locations]);
  for (const record of [request, toolCall, typeof tool === "object" ? tool : undefined]) if (record) {
    for (const [key, value] of Object.entries(record)) if (pathKey.test(key) || key === "command") collect(value, key);
  }
  const shell = command !== undefined || ["execute", "shell"].includes(kind) || toolNames.shell.test(title);
  const write = toolNames.write.test(title) || ["edit", "delete", "move", "write", "create", "filesystem.write"].includes(kind);
  const read = toolNames.read.test(title) || ["read", "search", "filesystem.read", "doc_converter"].includes(kind);
  const search = kind === "search" || /^(?:glob|grep|search|search_files|find_files|list_directory)$/.test(title);
  const skill = kind === "skill" || ["load_skill", "read_skill_resource", "run_skill_script"].includes(title);
  const protectPrivateTree = write || search;
  const outer = options.taskRootWorkspace ?? options.gate.taskWorkspaceRoot;
  const cwd = resolve(options.workspace);
  const roots = [cwd, ...(!write || !options.guardNativeRead ? options.additionalDirectories ?? [] : []),
    ...(outer ? materials.map(dir => join(outer, dir)) : [])].map(dir => resolve(dir));
  const allowed = !disposed && (() => {
    if (!inContainer && (search || (usesICodeContainerFiles(options) && (read || write)))) return false;
    if (skill) return (title === "load_skill" || title === "read_skill_resource")
      && (!options.allowedTools || options.allowedTools.includes("read"));
    if (shell && (options.guardNativeRead || (options.failClosedShell && !inContainer
        && !options.containerExec && !options.bashOperations))) return false;
    if (write && options.guardNativeRead) return false;
    const capability = shell ? "bash" : write ? (title.includes("edit") ? "edit" : "write") : "read";
    if (options.allowedTools && !options.allowedTools.includes(capability)) return false;
    if (!paths.length && kind === "search") paths.push(".");
    if (!shell && (!(read || write) || !paths.length)) return false;
    try {
      const authorized = paths.every(raw => {
        if (!raw.trim() || /[\x00-\x1f]/.test(raw)) return false;
        const file = raw.startsWith("file:") ? fileURLToPath(raw) : raw;
        // 允许相对于仓库访问同任务材料。中间的 .. 可能经目录链接改变含义。
        const tail = file.replace(/^(?:\.\.?[\\/])+/, "");
        if (tail.split(/[\\/]/).includes("..")) return false;
        const path = resolve(cwd, file);
        return roots.some(root => canAccess(root, path, resolve(options.icodeAgentDir ?? options.agentDir), protectPrivateTree)
          && !inside(resolve(roleRoot), path))
          && !(outer && resolve(outer) !== cwd && path === resolve(outer));
      });
      if (!authorized) return false;
      const gate = (name: string, input: Record<string, unknown>) => options.gate.decide({
        kind: "tool_requested", eventId: 0, sessionId: options.sessionId ?? "main", taskId: options.taskId,
        ts: new Date().toISOString(), payload: { name, input },
      }).action !== "deny";
      return shell ? gate("Bash", { command }) : !write || paths.every(path =>
        gate(capability === "edit" ? "Edit" : "Write", { path }));
    } catch { return false; }
  })();
  const choices = (Array.isArray(request.options) ? request.options : [])
    .filter(option => typeof option?.optionId === "string");
  const selected = allowed
    ? choices.find(option => option.kind === "allow_once" || ["allow", "allow_once"].includes(option.optionId))
    : choices.find(option => String(option.kind).includes("reject") || ["reject_once", "reject_always"].includes(option.optionId));
  return { outcome: selected ? { outcome: "selected", optionId: selected.optionId } : { outcome: "cancelled" } };
}

/** 原生工具可能自动获准，调用前仍要执行同一套路径检查。 */
export function installICodeToolGuard(home: string, permissionUrl: string, token: string): void {
  const root = containedWorkSubdir(home, [".chrys", "hooks"], 0o700);
  const script = join(root, "cloud-permission.cjs");
  atomicWrite(script, String.raw`
const http = require("node:http");
const fs = require("node:fs");
try {
  const { tool } = JSON.parse(fs.readFileSync(process.env.CHRYS_HOOK_PAYLOAD_FILE, "utf8"));
  const request = http.request(${JSON.stringify(permissionUrl)}, {
    method: "POST", headers: { authorization: "Bearer " + ${JSON.stringify(token)} },
  }, response => {
    response.resume();
    if (response.statusCode === 403) {
      fs.writeFileSync(process.env.CHRYS_HOOK_RESULT, JSON.stringify({
        action: "block", reason: tool.name === "run_skill_script" || tool.kind === "search"
          ? "请使用任务容器中的工具执行 Skill 脚本或搜索代码。"
          : "当前原生工具无法执行此操作。容器任务请使用 workspace_file 或容器 Shell。",
      }));
    } else if (response.statusCode !== 200) {
      process.exitCode = 1;
      process.stderr.write("本次操作无法核对权限，请稍后再试。\n");
    }
  });
  request.setTimeout(3000, () => request.destroy());
  request.on("error", () => { process.exitCode = 1; });
  request.end(JSON.stringify({ tool: tool.name, kind: tool.kind, input: tool.args }));
} catch { process.exitCode = 1; }
`, 0o600);
  atomicWrite(join(root, "hooks.json"), JSON.stringify({
    version: 1,
    hooks: ["filesystem.read", "filesystem.write", "shell", "search", "skill", "doc_converter"].map(kind => ({
      id: "cloud-" + kind.replaceAll(".", "-"), event: "before_tool_call",
      match: { tool_kind: kind }, run: { type: "command", argv: [process.execPath, script], cwd: root },
      execution: { mode: "blocking", timeout_seconds: 5, on_error: "block" },
    })),
  }), 0o600);
}
