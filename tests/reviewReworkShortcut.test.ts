/** 统一提交复用正式检视决定；澄清问题仍排队，不能代替用户回答。 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

test("检视统一提交复用决定，澄清期间排队且不覆盖人的选择", () => {
  const panel = read("web/src/AnnotationPanel.tsx");
  assert.doesNotMatch(panel, /oneStepRework|await decide\(/,
    "抽屉不应再绕过当前决定卡自己代答");
  // 状态词已经收敛到服务端唯一判定处(feedbackPolicy),页面只渲染。
  assert.match(read("src/feedbackPolicy.ts"), /text: "已排队·等决定"/,
    "排队的意见不再冒充已提交");
  assert.match(panel, /交办所选/, "责任人使用统一提交入口");
  assert.match(read("src/reviewDecisionContract.ts"), /submitAnnotationReviewDecision/, "提交复用正式检视决定，澄清继续排队");
  const workspace = read("web/src/TaskWorkspace.tsx");
  assert.match(workspace, /queuedAnnotationIds=\{queuedIds\}/,
    "工作台要把已入队意见交给当前决定卡");
  // 澄清期间保留排队，正式检视走已有决定处理链。
  const service = read("src/taskService.ts");
  assert.match(service, /markSentFor\(\s*picked, "queued_decision", sentBy\)/);
  // 回执登记前不再写"已提交/已被改动·请你确认":那时确认按钮根本不在。
  // 这些状态词现在只有服务端一份(feedbackPolicy),页面照抄。
  const policy = read("src/feedbackPolicy.ts");
  assert.match(policy, /text: viaRepair \? "等待 Agent 回执" : "已交给 Agent"/,
    "没回执时统一等回执,原文在不在只进提示不当进度");
  assert.doesNotMatch(policy, /text: "Agent 已改动这处/);
  assert.match(policy, /text: `Agent 回执：\$\{outcome\}·等复检`/,
    "有回执按回执结论显示");
  assert.match(service, /const reviewNode = await this\.workspaceReviewNodeAnswer\(task\);/,
    "修复轮中途举卡先读回执并由平台过内部节点");
  assert.match(policy, /text: "已被改动·等作者确认"/,
    "到点了但不是作者:说清裁决权在谁");
  assert.doesNotMatch(policy, /text: "已被改动·请你确认"/);
  // 收敛的硬约束:状态词只有服务端一份,页面里不许再出现。
  assert.doesNotMatch(panel, /"待你确认"|"等待 Agent 回执"|"已交给 Agent"/,
    "状态词只有服务端一份,页面不许再拼");
  assert.match(service, /pushConfirmCard \|\| item\.sent_via !== "review_repair"\)/,
    "推送卡允许携带明确交办的修复轮意见");
  assert.match(service, /closesFeedback \|\| \(stageReview && !adjusting\)/, "阶段决定前检查意见闭环");
  assert.match(service, /const picked = confirmingPush \? \[\] : handlesFeedback/, "确认推送不随带意见");
  assert.match(service, /\.list\(\)\.filter\(queuedDecisionAnnotation\)/);
});
