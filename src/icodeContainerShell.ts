import { constants, accessSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

export function resolveICodeDocker(env: NodeJS.ProcessEnv, configured?: string): string {
  const command = configured ?? env.ICODE_DOCKER_BIN ?? "docker";
  const candidates = command.includes("/") ? [resolve(command)]
    : (env.PATH ?? "/usr/bin:/usr/local/bin").split(delimiter).map(directory => resolve(directory, command));
  for (const candidate of candidates) {
    try { accessSync(candidate, constants.X_OK); return candidate; }
    catch { /* try the next directory */ }
  }
  throw new Error("任务容器需要 Docker，但宿主找不到可执行的 Docker 命令");
}

const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

export function createICodeContainerShell(input: {
  workspace: string;
  docker?: { bin: string; name: string; user?: string };
  bridge?: { url: string };
}): { directory: string; shell: string } {
  const directory = mkdtempSync(join(tmpdir(), "mae-flow-icode-shell-"));
  const shell = join(directory, "container-shell.sh");
  let execute = 'echo "当前会话无法使用任务容器执行命令" >&2; exit 2';
  if (input.bridge) {
    const client = join(directory, "exec.cjs");
    writeFileSync(client, `
const http = require("node:http");
const [cwd, ...args] = process.argv.slice(2);
const quote = value => "'" + value.replaceAll("'", ${JSON.stringify("'\"'\"'")}) + "'";
const command = args.length === 2 && args[0] === "-c" ? args[1] : ["/bin/sh", ...args].map(quote).join(" ");
const request = http.request(${JSON.stringify(input.bridge.url)}, {
  method: "POST", headers: { authorization: "Bearer " + process.env.MFC_ICODE_SHELL_TOKEN },
}, response => {
  response.pipe(process.stdout);
  response.on("end", () => {
    process.exitCode = response.statusCode === 200 ? Number(response.trailers["x-exit-code"] ?? 1) : 1;
  });
  response.on("error", report);
});
function report(error) {
  console.error("无法执行任务容器命令：" + error.message);
  process.exitCode = 1;
}
request.on("error", report);
request.end(JSON.stringify({ cwd, command }));
`, { mode: 0o600 });
    execute = `exec ${quote(process.execPath)} ${quote(client)} "$target_cwd" "$@"`;
  } else if (input.docker) {
    const { bin, name, user } = input.docker;
    execute = `exec ${quote(bin)} exec -i${user ? " -u " + quote(user) : ""} -w "$target_cwd" ${quote(name)} /bin/sh "$@"`;
  }
  writeFileSync(shell, [
    "#!/bin/sh",
    "target_cwd=$(pwd -P) || exit 1",
    'case "$target_cwd" in',
    `  ${quote(input.workspace)}|${quote(input.workspace)}/*) ;;`,
    `  *) target_cwd=${quote(input.workspace)} ;;`,
    "esac",
    'if [ "${1-}" = "-o" ] && [ "${2-}" = "pipefail" ]; then',
    '  shift 2',
    '  case "${1-}" in',
    '    -c|-lc|-cl) mode="$1"; shift; command="$1"; shift;',
    '      set -- "$mode" "if (set -o pipefail) 2>/dev/null; then set -o pipefail; fi',
    '$command" "$@" ;;',
    '  esac',
    'fi',
    execute,
    "",
  ].join("\n"), { mode: 0o700 });
  for (const name of ["sh", "bash", "zsh"]) {
    writeFileSync(join(directory, name), `#!/bin/sh\nexec ${quote(shell)} "$@"\n`, { mode: 0o700 });
  }
  return { directory, shell };
}
