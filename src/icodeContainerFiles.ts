import { relative, resolve, sep } from "node:path";
import { Type } from "typebox";
import { shellQuote } from "./containerTimeout.ts";
import type { CloudSessionOptions } from "./sessionDriver.ts";

// 文件访问在任务容器内完成。逐级打开目录后使用同一个目录句柄处理文件。
const FILE_COMMAND = String.raw`
import fcntl, json, os, stat, sys, uuid

root, path, raw = sys.argv[1:]
args = json.loads(raw)
action = args["action"]
directory = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
try:
    segments = path.split("/")
    for part in segments[:-1]:
        child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=directory)
        os.close(directory)
        directory = child
    name = segments[-1]
    if action != "read":
        fcntl.flock(directory, fcntl.LOCK_EX)
    mode = 0o644
    content = args.get("content", "")
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=directory)
    except FileNotFoundError:
        if action != "write":
            raise
    else:
        with os.fdopen(fd, "rb") as file:
            info = os.fstat(file.fileno())
            if not stat.S_ISREG(info.st_mode) or (action != "read" and info.st_nlink != 1):
                sys.exit("请选择仓库内的普通文件")
            mode = info.st_mode & 0o777
            if action == "read":
                start = args.get("first_line", 1)
                lines = file.read(2_000_001).decode("utf-8", "replace").splitlines()
                for index, line in enumerate(lines[start-1:start+199], start):
                    print(f"{index}: {line[:800]}")
                sys.exit()
            if action == "edit":
                if info.st_size > 2_000_000:
                    sys.exit("文件过大，请在容器内编辑")
                text = file.read().decode("utf-8")
                if text.count(args["old_text"]) != 1:
                    sys.exit("old_text 必须在文件中恰好出现一次")
                content = text.replace(args["old_text"], content, 1)
    tmp = ".mfc-file-" + uuid.uuid4().hex
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode, dir_fd=directory)
    try:
        with os.fdopen(fd, "wb") as output:
            os.fchmod(output.fileno(), mode)
            output.write(content.encode("utf-8"))
        os.replace(tmp, name, src_dir_fd=directory, dst_dir_fd=directory)
    finally:
        try:
            os.unlink(tmp, dir_fd=directory)
        except FileNotFoundError:
            pass
    print("文件已保存")
finally:
    os.close(directory)

`;

export function createICodeContainerFileTool(options: CloudSessionOptions, signal: AbortSignal) {
  const operations = options.bashOperations;
  if (!operations || (options.allowedTools && !options.allowedTools.some(tool => ["read", "edit", "write"].includes(tool)))) return;
  return {
    name: "workspace_file",
    description: "在任务容器中读取、创建或编辑普通文件。path 相对仓库根。read 可指定 first_line。edit 提供唯一的 old_text 和替换后的 content，write 提供完整 content。",
    parameters: { ...Type.Object({
      action: Type.Union([Type.Literal("read"), Type.Literal("write"), Type.Literal("edit")]),
      path: Type.String({ maxLength: 2048 }),
      first_line: Type.Optional(Type.Integer({ minimum: 1, maximum: 100000 })),
      content: Type.Optional(Type.String({ maxLength: 24000 })),
      old_text: Type.Optional(Type.String({ maxLength: 24000 })),
    }) },
    async execute(callId: string, args: Record<string, unknown>) {
      const { action, path, first_line, content, old_text } = args;
      if (action !== "read" && action !== "write" && action !== "edit") throw new Error("文件操作无效");
      if (typeof path !== "string" || !path || /[\\\x00-\x1f]/.test(path)
          || path.split("/").includes("..") || path.split("/").includes(".git")) throw new Error("请输入仓库内的文件路径");
      if (first_line !== undefined && (!Number.isSafeInteger(first_line) || Number(first_line) < 1 || Number(first_line) > 100000)) {
        throw new Error("起始行号无效");
      }
      if (action !== "read" && typeof content !== "string") throw new Error("请填写文件内容");
      if (action === "edit" && (typeof old_text !== "string" || !old_text)) throw new Error("请填写要替换的原文");
      const cwd = resolve(options.workspace);
      const target = resolve(cwd, path);
      const file = relative(cwd, target);
      if (!file || file === ".." || file.startsWith(".." + sep)) throw new Error("文件必须在任务仓库内");
      if (options.allowedTools && !options.allowedTools.includes(action)) throw new Error("当前会话没有此文件操作权限");
      if (action !== "read" && options.guardNativeRead) throw new Error("当前会话只可读取仓库文件");
      const operation = { read: "Read", write: "Write", edit: "Edit" }[action];
      const decision = options.gate.decide({
        kind: "tool_requested", eventId: 0, sessionId: options.sessionId ?? "main", taskId: options.taskId,
        ts: new Date().toISOString(), payload: { call_id: callId, name: operation, input: { path: target } },
      });
      if (decision.action === "deny") throw new Error(decision.reason || "文件操作超出任务范围");
      const inputs = JSON.stringify({ action, first_line, content, old_text });
      const command = ["python3", "-I", "-c", FILE_COMMAND, cwd, file, inputs].map(shellQuote).join(" ");
      if (Buffer.byteLength(command) > 100_000) throw new Error("请缩小单次文件修改范围");
      let text = "";
      const result = await operations.exec(command, cwd, {
        signal, timeout: 30, onData: data => { text = (text + data.toString()).slice(0, 64000); },
      });
      if (result.exitCode === 0 && action !== "read") options.onContainerFileMutation?.(target);
      return { content: [{ type: "text" as const, text }], isError: result.exitCode !== 0 };
    },
  };
}
