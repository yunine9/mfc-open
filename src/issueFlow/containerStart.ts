import { DockerCommandError, type TaskContainer } from "../containerRuntime.ts";

const RETRY_DELAYS_MS = [2_000, 5_000] as const;

/** 创建失败时，无法确认当前清理结果会返回聚合错误，不进行重试。 */
export async function startIssueContainer(
  container: Pick<TaskContainer, "start">,
  options: {
    checkActive: () => void;
    log: (message: string) => void;
    wait?: (ms: number) => Promise<void>;
    random?: () => number;
  },
): Promise<void> {
  const wait = options.wait ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  let hadTimeout = false;
  for (let attempt = 0; ; attempt += 1) {
    options.checkActive();
    try {
      await container.start();
      return;
    } catch (error) {
      const runError = error instanceof DockerCommandError && error.args[0] === "run";
      const timedOut = runError && error.timedOut;
      // 超时后 Docker 仍可能晚些创建同名容器；start 已核对归属并清理，
      // 这时的名称冲突也可重试。无法确认归属或清理失败时不会到这里。
      const lateNameConflict = runError && hadTimeout
        && /\bconflict\b[\s\S]*\bcontainer name\b[\s\S]*\balready in use\b/i.test(error.stderr);
      if ((!timedOut && !lateNameConflict) || attempt >= RETRY_DELAYS_MS.length) throw error;
      if (timedOut) hadTimeout = true;
      options.checkActive();
      const delay = RETRY_DELAYS_MS[attempt] + Math.floor(random() * 1_000);
      options.log(`容器创建${timedOut ? "超时" : "遇到上次的同名容器"}，`
        + `${delay}ms 后重试（${attempt + 2}/${RETRY_DELAYS_MS.length + 1}）`);
      await wait(delay);
    }
  }
}
