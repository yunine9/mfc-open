import { CloudSession, type CloudSessionOptions } from "./sessionDriver.ts";
import { auxiliarySessionEpoch, trackAuxiliarySession, untrackAuxiliarySession } from "./auxiliarySessions.ts";
import { GateService } from "./gateService.ts";
import { createPrePushGateContract } from "./prepushAgent.ts";
import type { CodecheckRequest } from "./codecheckPrepush.ts";
import { dirname } from "node:path";

/** 辅助会话随原任务取消；没有固定总时限、交付工具或失败后自动开新轮。 */
export async function runCodecheckSkillSession(
  owner: object,
  request: CodecheckRequest,
  options: Omit<CloudSessionOptions, "gate">,
  hooks?: { onReady?: (driver: CloudSession) => void },
): Promise<string> {
  const epoch = auxiliarySessionEpoch(owner);
  const bash = options.bashOperations;
  const onScan = request.onScan;
  const driver = await CloudSession.create({ ...options,
    bashOperations: bash && onScan ? {
      ...bash,
      exec: async (command, cwd, args) => {
        if (!/\bincrecheck\s+--range(?:\s|=)/.test(command)) return bash.exec(command, cwd, args);
        onScan("started");
        try {
          return await bash.exec(command, cwd, { ...args, onData: data => {
            onScan("output"); args.onData(data);
          } });
        } finally { onScan("finished"); }
      },
    } : bash,
    resumeSession: false, sessionId: "codecheck", allowHumanQuestions: false,
    allowSubagents: false, extraTools: [], repositorySkillPaths: [request.skillPath],
    hostSkillsDir: undefined, hostHooks: undefined,
    gate: new GateService({ workspace: options.workspace, cwd: options.workspace,
      contract: createPrePushGateContract(),
      extraLedgerFiles: ["issue.json", "issue.json.tmp"],
      extraLedgerDirs: ["codecheck", "skills", dirname(request.skillPath)],
      failClosed: true, log: options.log }),
    currentStep: () => "推送前 CodeCheck 自查",
    compactAnchor: () => `仅完成本次 CodeCheck 自查，仓库 ${request.repo}，基点 ${request.base}；禁止 push 和重启流程。`,
  });
  trackAuxiliarySession(owner, driver, epoch);
  try {
    hooks?.onReady?.(driver);
    const outcome = await driver.start(request.prompt);
    if (auxiliarySessionEpoch(owner) !== epoch || outcome.status !== "turn_finished") {
      throw new Error(outcome.detail ?? outcome.reason ?? "CodeCheck 会话已停止");
    }
    return driver.finalReply();
  } finally {
    untrackAuxiliarySession(owner, driver);
    driver.dispose();
  }
}
