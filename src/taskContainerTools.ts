import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { parse } from "yaml";
import { shellQuote } from "./containerTimeout.ts";
import { analysisRepositoryName } from "./requirementAnalysisRepositories.ts";
import type { TaskCommandContainer } from "./taskHostOptions.ts";
import type { TaskSummary } from "./taskSummary.ts";

export function readICodeSkillName(directory: string): string | undefined {
  try {
    const file = join(directory, "SKILL.md");
    const metadata = lstatSync(file);
    if (!metadata.isFile() || metadata.size > 128 * 1024) return;
    const header = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(readFileSync(file, "utf8"))?.[1];
    const name = header && parse(header)?.name;
    if (typeof name === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) && name.length <= 64) return name;
  } catch { /* 只使用格式有效且可读的 Skill。 */ }
}

function checkedDirectory(parent: string, name: string): string | undefined {
  if (!name || /[/\\:\x00-\x1f]/.test(name) || name === "." || name === "..") return;
  const path = resolve(parent, name);
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry?.isDirectory() && realpathSync(path) === join(realpathSync(parent), name)) return path;
}

function analysisRoots(task: TaskSummary, cwd: string): Map<string, string> {
  const roots = new Map<string, string>();
  for (const [index, repository] of (task.repositories ?? []).entries()) {
    const name = analysisRepositoryName(repository, index);
    const path = checkedDirectory(cwd, name);
    if (path) roots.set(name, path);
  }
  return roots;
}

const CONTAINER_SKILLS = "/mfc-task-skills";

function pinnedSkillPackages(task: TaskSummary): Map<string, string> {
  const packages = new Map<string, string>();
  const ambiguous = new Set<string>();
  const root = task.host_skills_pinned && checkedDirectory(task.workspace, "host-skill-snapshot");
  if (!root) return packages;
  for (const entry of readdirSync(root)) {
    const directory = checkedDirectory(root, entry);
    if (!directory) continue;
    const skill = readICodeSkillName(directory);
    if (!skill || ambiguous.has(skill)) continue;
    if (packages.has(skill)) {
      ambiguous.add(skill);
      packages.delete(skill);
    } else {
      packages.set(skill, directory);
    }
  }
  return packages;
}

export function taskReadOnlyContainerMounts(task: TaskSummary, cwd: string, analysis: boolean): string[] {
  if (analysis) return [...analysisRoots(task, cwd).values()].map(path => `${path}:${path}:ro`);
  // 固定包可由容器用户读取，宿主的整个快照目录仍保持原有权限。
  return [...pinnedSkillPackages(task)].map(([name, path]) => `${path}:${CONTAINER_SKILLS}/${name}:ro`);
}

// 在挂载候选仓的容器中读取文件。逐级拒绝链接，枚举从不跟随目录链接。
const LOOKUP_SOURCE = String.raw`
import json, os, pathlib, stat, sys
root, mode, path, query, first = sys.argv[1:]
root = pathlib.Path(root)
target = root
for segment in path.split("/") if path else ():
    if segment in ("", ".", "..", ".git") or "\\" in segment:
        sys.exit("请输入候选仓内的相对路径")
    target /= segment
    if target.is_symlink():
        sys.exit("分析工具不跟随文件或目录链接")
if mode == "read":
    if not target.is_file():
        sys.exit("请选择候选仓内的普通文件")
    with target.open("rb") as source:
        data = source.read(2 * 1024 * 1024 + 1)
    for index, line in enumerate(data.splitlines()[int(first)-1:int(first)+79], int(first)):
        print(f"{index}: {line[:500].decode('utf-8', 'replace').rstrip()}")
    if len(data) > 2 * 1024 * 1024:
        print("文件超过 2 MiB，仅显示文件开头范围内的内容")
    sys.exit()
if not target.is_dir():
    sys.exit("请选择候选仓内的目录")
remaining, matches = 10000, 0
for directory, dirs, files in os.walk(target, followlinks=False):
    parent = pathlib.Path(directory)
    dirs[:] = sorted(d for d in dirs if d != ".git" and not (parent / d).is_symlink())
    for name in sorted(dirs) + sorted(f for f in files if f != ".git"):
        entry = parent / name
        remaining -= 1
        if remaining < 0 or matches >= 80:
            print("结果已截断，请缩小目录范围")
            sys.exit()
        info = entry.lstat()
        rel = str(entry.relative_to(root))
        if mode == "list":
            if stat.S_ISREG(info.st_mode) or stat.S_ISDIR(info.st_mode):
                print(json.dumps(rel, ensure_ascii=False) + ("/" if stat.S_ISDIR(info.st_mode) else ""))
                matches += 1
            continue
        if not stat.S_ISREG(info.st_mode) or info.st_size > 1024 * 1024:
            continue
        try:
            data = entry.read_bytes()
        except OSError:
            continue
        if b"\0" in data:
            continue
        for number, line in enumerate(data.decode("utf-8", "replace").splitlines(), 1):
            if query in line:
                print(f"{json.dumps(rel, ensure_ascii=False)}:{number}: {line[:500]}")
                matches += 1
                if matches >= 80:
                    print("结果已截断，请缩小目录范围")
                    sys.exit()
    if mode == "list":
        break
if not matches:
    print("未找到结果")
`;

const TOOL_COMMANDS = new Map([
  [".sh", "sh"], [".bash", "bash"], [".py", "python3"], [".js", "node"], [".mjs", "node"], [".cjs", "node"],
]);

function skillScript(packagePath: string, skill: string, path: string): string {
  let script = packagePath;
  const parts = path.split("/");
  for (const part of parts.slice(0, -1)) {
    const directory = checkedDirectory(script, part);
    if (!directory) throw new Error("脚本路径必须位于固定的 Skill 包内，且不能经过链接");
    script = directory;
  }
  const filename = parts.at(-1)!;
  if (!/^[^/\\:\x00-\x1f]+$/.test(filename) || !TOOL_COMMANDS.has(extname(filename))) {
    throw new Error("请输入 Skill 包内的 Shell、Python 或 JavaScript 脚本路径");
  }
  script = join(script, filename);
  if (!lstatSync(script, { throwIfNoEntry: false })?.isFile()) throw new Error("固定的 Skill 包中没有这个脚本");
  return `${CONTAINER_SKILLS}/${skill}/${path}`;
}

export function createTaskContainerTools(input: {
  task: TaskSummary;
  cwd: string;
  analysis: boolean;
  assertActive: () => void;
  container: () => Promise<Pick<TaskCommandContainer, "exec">>;
}) {
  const { task, cwd, analysis, assertActive, container } = input;
  const run = async (argv: string[], signal: AbortSignal | undefined) => {
    assertActive();
    const active = await container();
    assertActive();
    let output = "";
    const result = await active.exec(argv.map(shellQuote).join(" "), cwd, {
      signal, timeout: 60, onData(data) {
        if (output.length < 64_000) output = (output + data.toString()).slice(0, 64_000);
      },
    });
    assertActive();
    const text = output.trim() || (result.exitCode === 0 ? "执行完成" : "执行失败");
    return { content: [{ type: "text" as const, text }], details: { exitCode: result.exitCode }, isError: result.exitCode !== 0 };
  };
  if (analysis) return [defineTool({
    name: "analysis_source",
    label: "查找候选仓源码",
    description: "只读查看本任务候选仓。repository 填清单中的本地仓目录名。list 列出目录，search 按原文查找源码，read 按路径读取文件。path 相对所选仓，留空从仓根开始。",
    parameters: Type.Object({
      repository: Type.String({ maxLength: 256 }),
      action: Type.Union([Type.Literal("list"), Type.Literal("search"), Type.Literal("read")]),
      path: Type.Optional(Type.String({ maxLength: 1024 })),
      query: Type.Optional(Type.String({ maxLength: 256 })),
      first_line: Type.Optional(Type.Integer({ minimum: 1, maximum: 100000 })),
    }),
    async execute(_id, { repository, action, path = "", query = "", first_line = 1 }, signal) {
      assertActive();
      const root = analysisRoots(task, cwd).get(repository);
      if (!root) throw new Error("请使用需求分析清单中的本地仓目录名");
      if (action === "search" && !query.trim()) throw new Error("请输入要在代码中查找的文字");
      return run(["python3", "-I", "-c", LOOKUP_SOURCE, root, action, path, query, String(first_line)], signal);
    },
  })];
  const skills = pinnedSkillPackages(task);
  if (!skills.size) return [];
  return [defineTool({
    name: "run_task_skill_script",
    label: "运行团队 Skill 随包脚本",
    description: "在任务容器中运行本任务固定的团队 Skill 脚本。先阅读 Skill，再提供声明的 Skill 名、包内脚本相对路径及参数列表。工作目录为本任务的代码仓。",
    parameters: Type.Object({
      skill: Type.String({ maxLength: 64 }),
      script: Type.String({ maxLength: 1024 }),
      args: Type.Optional(Type.Array(Type.String({ maxLength: 1024 }), { maxItems: 32 })),
    }),
    async execute(_id, { skill, script, args = [] }, signal) {
      assertActive();
      const packagePath = skills.get(skill);
      if (!packagePath) throw new Error("请填写本任务已固定的团队 Skill 名称");
      const file = skillScript(packagePath, skill, script);
      return run([TOOL_COMMANDS.get(extname(file))!, file, ...args], signal);
    },
  })];
}
