import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Annotation } from "../src/annotations.ts";
import {
  buildInterventionPrompt,
  draftTextFromAnnotations,
  formatCompactAnnotationLine,
} from "../src/unifiedIntervention.ts";

function sampleAnnotation(overrides: Partial<Annotation> = {}): Annotation {
  return {
    id: "an-1001",
    author: "dev",
    created_at: "2026-12-04T10:00:00.000Z",
    artifact: "src/math.js",
    file: "src/math.js",
    line: 12,
    anchor: "export function divide(a, b) {",
    note: "除数为 0 时抛 RangeError，不要返回 Infinity",
    kind: "code",
    status: "draft",
    ...overrides,
  };
}

describe("unifiedIntervention", () => {
  it("formats annotations into compact 1-line entries without dumping surrounding context", () => {
    const a1 = sampleAnnotation({
      context_before: "huge 50 lines before...",
      context_after: "huge 50 lines after...",
      quote: "export function divide(a, b) { return a / b; }",
    });
    const line = formatCompactAnnotationLine(a1);
    assert.equal(line, "- [an-1001] src/math.js:12 → 除数为 0 时抛 RangeError，不要返回 Infinity");
    assert.ok(!line.includes("huge 50 lines"));

    const a2 = sampleAnnotation({
      id: "an-1002",
      artifact: "__task_requirement__",
      file: "__task_requirement__",
      line: 3,
      note: "补充负数边界说明",
      kind: "doc",
    });
    assert.equal(formatCompactAnnotationLine(a2), "- [an-1002] 需求原文:3 → 补充负数边界说明");
  });

  it("keeps long instructions and adds the full line when user text only mentions an ID", () => {
    const note = "保留全部条件，".repeat(100) + "\n最后一条也必须满足。";
    const item = sampleAnnotation({ note });
    const line = formatCompactAnnotationLine(item);
    assert.ok(line.includes(note.replace("\n", " ")));
    assert.equal(line.split("\n").length, 1);
    assert.ok(buildInterventionPrompt({ text: "请核对 [an-1001]", annotations: [item] }).includes(line));
    assert.match(formatCompactAnnotationLine(sampleAnnotation({ note: " ", quote: "原文不发送" })), /未填写具体说明/);
    assert.doesNotMatch(formatCompactAnnotationLine(sampleAnnotation({ note: " ", quote: "原文不发送" })), /原文不发送/);
  });

  it("keeps the full owner supplement on the current revision's compact line", () => {
    const supplement = "补充条件必须保留。".repeat(70) + "\n保留“a  b”里的双空格。";
    const item = sampleAnnotation({
      rework: 1,
      agent_context: { revision: 1, text: supplement, by: "dev", at: "2026-12-04T10:00:00Z" },
      quote: "附近原文",
      context_after: "后续代码",
    });
    const line = formatCompactAnnotationLine(item);
    assert.equal(line, `- [an-1001@r1] src/math.js:12 → ${item.note}（责任人补充：${supplement.replace("\n", " ")}）`);
    assert.match(buildInterventionPrompt({ text: "", annotations: [item] }), /@rN.*revision/);
    assert.doesNotMatch(formatCompactAnnotationLine({ ...item, rework: 2 }), /责任人补充/);
    const initial = sampleAnnotation({ agent_context: { ...item.agent_context!, revision: 0, text: "初版补充" } });
    assert.match(formatCompactAnnotationLine(initial), /\[an-1001\].*（责任人补充：初版补充）/);
  });

  it("passes pure user messages verbatim with zero wrapper bloat", () => {
    const out = buildInterventionPrompt({
      text: "除法函数顺便支持 BigInt",
      annotations: [],
      stage: "build",
    });
    assert.equal(out, "除法函数顺便支持 BigInt");
  });

  it("deduplicates annotations already edited into user text and appends concise return-to-mainline hint", () => {
    const a1 = sampleAnnotation();
    const a2 = sampleAnnotation({
      id: "an-1002",
      file: "test/math.test.js",
      artifact: "test/math.test.js",
      line: 25,
      line_end: 30,
      note: "补一条 -0 除数单测",
    });

    const drafted = draftTextFromAnnotations([a1]);
    const editedByUser = `先处理下面这两个小问题：\n${drafted}（记住报错文案用英文）`;
    const prompt = buildInterventionPrompt({
      text: editedByUser,
      annotations: [a1, a2],
      stage: "build",
    });

    // a1 is already present in user's edited draft -> not duplicated
    assert.equal(prompt.split("[an-1001]").length - 1, 1);
    // a2 was missing from text -> appended concisely
    assert.match(prompt, /\[an-1002\] test\/math\.test\.js:25-30 → 补一条 -0 除数单测/);
    // Concise mainline return instruction
    assert.match(prompt, /以上 2 条检视意见请逐条处理.*task_feedback_reply.*写代码/);
  });

  it("frames only explicit rejections as revision requests", () => {
    const a1 = sampleAnnotation({ file: "spec.md", artifact: "spec.md", line: 8, note: "把边界条件写全" });
    const prompt = buildInterventionPrompt({
      text: "整体再精简一下",
      annotations: [a1],
      stage: "open",
      explicitReject: true,
    });
    assert.match(prompt, /^暂不通过当前确认，请先按以下意见调整：/);
    assert.match(prompt, /全部处理完后重新发起本阶段确认/);
  });
});
