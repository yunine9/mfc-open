import assert from "node:assert/strict";
import test from "node:test";
import { IssueFlowService } from "../src/issueFlow/service.ts";
import { mfcTemp } from "./mfcTmp.ts";

test("提交检视意见后，Agent 工作期间不再显示验证卡，结束后恢复", async () => {
  const root = mfcTemp("issue640-conversation-");
  const state: any = {
    id: "issue-640", account: "dev", status: "waiting_user", scenario: "ticket",
    stage: "mr_green", title: "修复登录问题", round: 1,
    stage_states: ["done", "done", "done", "active"],
    transitions: [], pushes: [], mrs: [],
    gate: { id: "gate-verify", kind: "env_verify", state_version: 1,
      created_at: new Date().toISOString(), question: { questions: [{
        question: "MR 流水线均已通过。请到目标环境验证修复效果",
        options: [{ code: "fail", label: "验证发现问题" }],
      }] } },
  };
  const live: any = { id: state.id, root, state, humanGate: {
    pending: () => [], all: () => [],
  }, driver: { pendingSteers: () => [] } };
  const service: any = Object.create(IssueFlowService.prototype);
  service.options = { dataDir: root };
  service.require = () => live;
  service.turning = new Set();
  service.turnSeq = 0;
  service.log = () => {};
  let finish!: () => void;
  service.runTurn = () => new Promise<void>((resolve) => { finish = resolve; });
  service.endTurnSlot = () => {};

  const currentCards = async () => (await service.conversation(state.id)).items.filter(
    (item: any) => item.kind === "card" && item.waiting_id === "gate-verify");
  assert.equal((await currentCards()).length, 1, "等待验证时显示验证卡");
  service.addReview(state.id, { line: 1, anchor: "旧代码", note: "请处理检视意见" });
  service.submitReviews(state.id);
  assert.equal(state.status, "running");
  assert.equal(state.gate.id, "gate-verify", "原验证事项仍然保留");
  assert.equal((await currentCards()).length, 0, "Agent 处理中不显示等待验证卡");
  state.status = "waiting_user";
  assert.equal((await currentCards()).length, 1, "处理完毕后恢复原验证卡");

  for (const kind of ["analysis_confirm", "conclude", "env_verify", "skill_select",
    "pipeline_unfixable", "pipeline_evidence"]) {
    state.gate.kind = kind;
    state.status = "running";
    assert.equal((await currentCards()).length, 0, `${kind} 在工作期间不显示`);
    state.status = "waiting_user";
    assert.equal((await currentCards()).length, 1, `${kind} 在等待时显示`);
  }
  state.gate.kind = "env_needed";
  for (const status of ["running", "idle", "waiting_user"]) {
    state.status = status;
    assert.equal((await currentCards()).length, 1, `环境配置卡在 ${status} 状态可见`);
  }
  for (const status of ["queued", "archived", "canceled", "failed", "waiting_dts_continuation"]) {
    state.status = status;
    assert.equal((await currentCards()).length, 0, `环境配置卡在 ${status} 状态不可见`);
  }
  finish();
});
