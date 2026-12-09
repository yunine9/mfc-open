import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeGitPlatform } from "../src/gitPlatform.ts";
import { git, makeSourceRepo, walkScript, buildService, mrModel, until } from "./mrLoop.helpers.ts";

test("代码修改已到交付点，即使缺逐条回执也自动推送，意见仍待 Agent 答复", async () => {
  const platform = new FakeGitPlatform();
  platform.initBare(makeSourceRepo(), mkdtempSync(join(tmpdir(), "mfc-p-")));
  await platform.start();
  const dataDir = mkdtempSync(join(tmpdir(), "mfc-mrl-receipt-pending-"));
  const model = mrModel([
    ...walkScript(),
    { tool: { name: "bash", input: { command: "echo reviewed >> a.txt" } } },
    { text: "检视意见已修改，但忘了回执。" },
  ], dataDir);
  await model.start();
  const service = buildService(platform, dataDir, model.modelsJson());
  try {
    const id = service.create("交付 REQ9:回执与推送独立", { lane: "完整开发" }).id;
    await until(() => service.get(id)!.status === "await_merge", "首轮绿灯");
    const previous = service.get(id)!.delivery!;
    const state = (service as any).tasks.get(id);
    state.summary.delivery.loop = { kind: "ci", round: 1, state: "green", failure: "OrderTest 曾在旧提交失败" };
    const note = service.addAnnotation(id, {
      author: "demo-owner", artifact: "未提交改动", file: "a.txt", line: 1,
      anchor: "change", note: "补上边界处理", kind: "code",
    });
    await service.sendAnnotations(id, [note.id]);

    await until(() => service.get(id)!.status === "await_merge"
      && service.get(id)!.delivery!.sha !== previous.sha, "带未答复的意见完成新一轮推送");
    const summary = service.get(id)!;
    const published = summary.delivery!.git_push!.sha;
    assert.equal(summary.waiting, undefined);
    assert.equal(summary.delivery!.mr_url, previous.mr_url);
    assert.equal(platform.pipelines.at(-1)?.sha, published);
    assert.match(git(platform.barePath!, "show", `${published}:a.txt`), /reviewed/);
    assert.deepEqual(service.listAnnotations(id).items.map(item => [item.id, item.status, item.response]),
      [[note.id, "sent", undefined]]);
    assert.ok(existsSync(join(summary.workspace, "reviews", "local-annotations.json")));
    const requests = JSON.stringify(model.requests);
    assert.doesNotMatch(requests, /现在只补回执|你的检视意见尚未处理完/);
    assert.doesNotMatch(requests, /OrderTest 曾在旧提交失败/, "检视请求不把已验证通过的旧错误当作本轮工作");
  } finally {
    await service.shutdown();
    await model.stop();
    await platform.stop();
  }
});
