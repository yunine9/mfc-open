import type { BashOperations } from "@earendil-works/pi-coding-agent";
import type { TaskContainer } from "../containerRuntime.ts";
import { CODECHECK_CLI_DESTINATION } from "../buildCacheMounts.ts";
import { shellQuote } from "../containerTimeout.ts";
import { createContainerBashOperations } from "./containerBash.ts";

export class CodecheckEnvironmentError extends Error {}

/** 检查实际的容器挂载；权限位和 test -w 不能发现已删除的挂载源。 */
export async function probeCodecheckRuntime(
  container: Pick<TaskContainer, "exec">,
  workspace: string,
): Promise<"passed" | "custom_directory"> {
  const path = shellQuote(`${CODECHECK_CLI_DESTINATION}/.mfc-probe.XXXXXX`);
  // 自定义路径可能由不同版本的 CLI 处理，不能把默认挂载当作它的运行目录。
  const script = `case "\${CODECHECK_CLI_DIR:-}" in ""|${shellQuote(CODECHECK_CLI_DESTINATION)}|${shellQuote(`${CODECHECK_CLI_DESTINATION}/`)}) ;; *) printf MFC_CODECHECK_CUSTOM_DIRECTORY; exit 0 ;; esac; `
    + `file=$(mktemp ${path}) || exit 1; rm -- "$file"`;
  let result: { exitCode: number | null };
  let output = "";
  try {
    result = await container.exec(`timeout --kill-after=1 5 sh -c ${shellQuote(script)}`,
      workspace, { onData: data => { output = (output + data.toString()).slice(-512); }, timeout: 8 });
  } catch {
    throw new CodecheckEnvironmentError("无法确认 CodeCheck 运行目录是否可写，本次检查和推送已停止；请检查容器及运行目录后重试。");
  }
  if (result.exitCode === 124 || result.exitCode === 137 || result.exitCode === null) {
    throw new CodecheckEnvironmentError("CodeCheck 运行目录探测超时或中断，无法确认是否可写；本次检查和推送已停止。");
  }
  if (result.exitCode !== 0) {
    throw new CodecheckEnvironmentError("CodeCheck 运行目录无法创建或删除文件，本次检查和推送已停止；请检查挂载及磁盘状态，安全停止容器后重建。");
  }
  return output.includes("MFC_CODECHECK_CUSTOM_DIRECTORY") ? "custom_directory" : "passed";
}

/** 检查使用独立容器；命令超时后销毁该容器，包括脱离进程组的后台程序。 */
export function createCodecheckBashOperations(
  container: Pick<TaskContainer, "exec">,
  stop: () => Promise<void>,
): { operations: BashOperations; assertComplete: () => void } {
  const base = createContainerBashOperations(() => container, {
    timeoutMessage: seconds => `\n[mae-flow] CodeCheck 命令超过 ${seconds} 秒，正在停止检查容器。`,
  });
  let failure: Error | undefined;
  const fail = async (message: string): Promise<never> => {
    failure ??= new CodecheckEnvironmentError(message);
    try { await stop(); }
    catch (error) { throw new AggregateError([failure, error], "检查超时后未能确认检查容器已停止"); }
    throw failure;
  };
  return {
    operations: {
      async exec(command, dir, options) {
        if (failure) throw failure;
        let result: { exitCode: number | null };
        try { result = await base.exec(command, dir, options); }
        catch (error) {
          if (options.signal?.aborted || (error instanceof Error && error.name === "TaskContainerExecTimeoutError")) {
            return fail("CodeCheck 命令已中断或超时，本次检查和推送已停止。");
          }
          throw error;
        }
        if (result.exitCode === 124 || result.exitCode === 137) {
          return fail("CodeCheck 命令超时或被终止，本次检查和推送已停止；请核对检查环境后重试。");
        }
        return result;
      },
    },
    assertComplete: () => { if (failure) throw failure; },
  };
}
