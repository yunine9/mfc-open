import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { ScriptedModelServer } from "../src/scriptedModel.ts";
import { TaskService } from "../src/taskService.ts";

for (const analysis of [true, false]) {
  test(`需求${analysis ? "分析" : "开发"}连续停在原处时只自动提醒一次`, async () => {
    const root = mkdtempSync(join(tmpdir(), "mfc-requirement-nudge-"));
    const repo = join(root, "repo");
    execFileSync("git", ["init", "-q", "-b", "master", repo]);
    execFileSync("git", ["-C", repo, "-c", "user.name=test", "-c", "user.email=test@example.test",
      "commit", "-q", "--allow-empty", "-m", "baseline"]);
    const model = new ScriptedModelServer([analysis ? { text: "本轮到此结束。" } : {}]);
    await model.start();
    const service = new TaskService({
      dataDir: join(root, "tasks"), provider: "maeflow", model: "scripted-v1",
      modelsJson: model.modelsJson(), maxConcurrent: 1,
      host: { kernelRoot: resolve("kernel") },
    });
    try {
      const created = service.create("按现有需求继续工作", {
        account: "owner", ticket: "REQ-NUDGE",
        ...(analysis ? { repos: [repo], requirementAnalysis: true } : { repo }),
      });
      const untilFailed = async () => {
        const deadline = Date.now() + 10_000;
        let current = service.get(created.id)!;
        while (current.status !== "failed" && Date.now() < deadline) {
          await delay(20);
          current = service.get(created.id)!;
        }
        assert.equal(current.status, "failed", current.detail);
        return current;
      };
      const current = await untilFailed();
      assert.match(current.detail ?? "", analysis ? /需求方案未能送审/ : /Agent 提前结束/);
      assert.equal(current.waiting, undefined);
      assert.equal(current.delivery?.git_push, undefined);
      assert.equal(model.requests.length, 2, "首轮结束后只给原会话一次继续机会");
      service.retry(created.id, "owner");
      await untilFailed();
      assert.equal(model.requests.length, 4, "人工重跑有新的继续机会，原处未推进仍只提醒一次");
    } finally {
      await service.shutdown();
      await model.stop();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
