import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import {
  closeKernelDelivery,
  createKernelHostProof,
  kernelHostCapabilityPresent,
  openKernelFeedback,
  trustedKernelHostLifecycle,
} from "../src/kernelDelivery.ts";

const kernelRoot = join(process.cwd(), "kernel");
const scripts = join(kernelRoot, "scripts");
const host = { kernelRoot };

function git(cwd: string, ...args: string[]): string {
  const result = spawnSync("git", args, { cwd, encoding: "utf-8" });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.trim();
}

function setupRepository(cwd: string): string {
  git(cwd, "init", "--quiet", "-b", "master");
  writeFileSync(join(cwd, "main.txt"), `Initial content for ${cwd}\n`);
  git(cwd, "add", "main.txt");
  git(cwd, "-c", "user.name=layout test", "-c", "user.email=layout@example.invalid",
    "commit", "--quiet", "-m", "initial");
  const head = git(cwd, "rev-parse", "HEAD");
  writeFileSync(join(cwd, ".mae-flow.json"), JSON.stringify({
    current: "external_verify", revision: 3,
    execution_contract: {
      schema: "mae-flow-execution/1", host: "cloud",
      compile: "pipeline", ut_write: "agent", ut_run: "pipeline",
      codecheck: "pipeline", git_push: "host",
      continuous_review: true, source: "order",
    },
    config: { "分支名": "feature", "基线分支": "master" },
    step_heads: { branch_create: head, external_verify: head },
    history: [], initial_dirty: [],
  }));
  return head;
}

test("Cloud 与真实 Python 内核在单仓、多仓和分析目录使用同一数据目录下的信任根", async (t) => {
  const data = realpathSync(mkdtempSync(join(tmpdir(), "mfc-host-capability-layout-")));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  const root = join(data, ".host-capabilities");

  for (const { taskId, relativeCwd } of [
    { taskId: "task-single", relativeCwd: "repo" },
    { taskId: "task-multi", relativeCwd: "repositories/1-api" },
    { taskId: "task-multi", relativeCwd: "repositories/2-web" },
  ]) {
    await t.test(relativeCwd, () => {
      const workspace = join(data, taskId);
      const cwd = join(workspace, relativeCwd);
      mkdirSync(cwd, { recursive: true });
      const head = setupRepository(cwd);
      const input = { cwd, workspace, taskId };
      const facts = {
        sha: head, status: "success", source: "layout-test",
        git_push: { sha: head, ref: "refs/heads/feature", remote: "origin" },
      };
      const factsPath = join(cwd, "pipeline.json");
      writeFileSync(factsPath, JSON.stringify(facts));
      const proof = createKernelHostProof({ ...input, action: "pipeline-record", payload: facts });
      assert.equal(dirname(proof.path), root);
      assert.equal(kernelHostCapabilityPresent(input), true);
      const bindingHash = createHash("sha256").update(cwd).digest("hex");
      const binding = JSON.parse(readFileSync(join(root, `binding-${bindingHash}.json`), "utf-8"));
      assert.equal(binding.workspace, workspace);
      assert.equal(binding.cwd, cwd);
      assert.equal(binding.task_id, taskId);

      const pipeline = [join(scripts, "mae-flow.py"), "pipeline", "record", "--file", factsPath];
      try {
        const statePath = join(cwd, ".mae-flow.json");
        const before = readFileSync(statePath, "utf-8");
        const edited = JSON.parse(before);
        // A change to the Agent-writable flag must not remove the host proof requirement.
        edited.execution_contract.continuous_review = false;
        writeFileSync(statePath, JSON.stringify(edited));
        const unsigned = spawnSync("python3", pipeline, { cwd, encoding: "utf-8" });
        writeFileSync(statePath, before);
        const signed = spawnSync("python3", [...pipeline, "--host-proof", proof.path], {
          cwd, encoding: "utf-8",
        });
        assert.equal(signed.status, 0, signed.stderr || signed.error?.message);
        assert.equal(unsigned.status, 2, unsigned.stderr || unsigned.error?.message);
        assert.match(unsigned.stderr, /必须携带 Cloud 宿主凭据/);
        const pipelineRecord = JSON.parse(signed.stdout.trim().split("\n").at(-1)!);
        assert.equal(pipelineRecord.verdict, "PASS");
        assert.equal(pipelineRecord.sha, head);
      } finally {
        proof.cleanup();
      }
      assert.equal(trustedKernelHostLifecycle({ host, cwd, actions: ["pipeline-record"] }), true);

      const batch = {
        schema: "mae-flow-feedback-batch/1" as const,
        batch_id: "fb-review-1", task_id: taskId, base_sha: head,
        opened_at: new Date().toISOString(),
        items: [{ id: "mr:d-1", source: "mr_discussion", source_id: "d-1",
          source_revision: 0, kind: "code_review", summary: "请补空值分支",
          verification: "reviewer" }],
      };
      const opened = openKernelFeedback({ host, cwd, workspace, batch });
      assert.equal(opened.current, "feedback_triage");
      assert.equal(opened.status, "repairing");

      const eventId = `mr-merged:${head}`;
      const closed = closeKernelDelivery({ host, ...input, sha: head, eventId });
      assert.equal(closed.event_id, eventId);
      assert.equal(closed.sha, head);
      const state = JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf-8"));
      assert.equal(state.current, "end");
      assert.equal(trustedKernelHostLifecycle({ host, cwd, actions: ["close"] }), true);
    });
  }

  await t.test("分析 cwd 为 repositories 容器目录", () => {
    const taskId = "task-analysis";
    const workspace = join(data, taskId);
    const cwd = join(workspace, "repositories");
    mkdirSync(join(cwd, "1-api"), { recursive: true });
    mkdirSync(join(cwd, "2-web"));
    const proof = createKernelHostProof({ cwd, workspace, taskId, action: "pipeline-record", payload: {} });
    assert.equal(dirname(proof.path), root);
    try {
      const verified = spawnSync("python3", ["-c", [
        "import sys",
        "from mae_flow_core import cli_runtime",
        "from mae_flow_core.cli_commands.host_capability import host_managed_continuous_review, verify_host_proof",
        "print(host_managed_continuous_review())",
        "print(verify_host_proof({}, sys.argv[1], 'pipeline-record', {})['root'])",
      ].join("\n"), proof.path], { cwd, encoding: "utf-8", env: { ...process.env, PYTHONPATH: scripts } });
      assert.equal(verified.status, 0, verified.stderr || verified.error?.message);
      assert.deepEqual(verified.stdout.trim().split("\n"), ["True", root]);
    } finally {
      proof.cleanup();
    }
  });
});
