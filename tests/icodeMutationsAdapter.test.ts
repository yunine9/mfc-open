import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  hasICodeMutations,
  listICodeChangePeriods,
  listICodeReviewPeriods,
  matchAnnotationFixingTurn,
  readICodeAgentRound,
  readICodeReviewRound,
  readICodeRoundTitle,
  readICodeSessionIds,
} from "../src/icodeMutationsAdapter.ts";
import { ReviewRoundChanges } from "../src/reviewRoundChanges.ts";
import { TaskChangeHistory } from "../src/taskChangeHistory.ts";
import { AnnotationStore } from "../src/annotations.ts";


function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function writeBlob(mutationsDir: string, content: string | Buffer): string {
  mkdirSync(mutationsDir, { recursive: true });
  const hash = sha256(content);
  writeFileSync(join(mutationsDir, hash), content);
  return hash;
}

describe("icodeMutationsAdapter", () => {
  it("shows mutations from the active recovery file until a newer finalized session is saved", (t) => {
    const workspace = mkdtempSync(join(tmpdir(), "icode-mut-recovery-"));
    t.after(() => rmSync(workspace, { recursive: true, force: true }));
    const repoRoot = join(workspace, "repo");
    const agentDir = join(workspace, "pi-agent");
    const sessionsRoot = join(workspace, "sessions");
    const sessionDir = join(sessionsRoot, "12bc951c213f");
    const mutationsDir = join(sessionDir, "mutations");
    mkdirSync(repoRoot);
    mkdirSync(agentDir);
    writeFileSync(join(agentDir, "icode-session-id.txt"), "12bc951c-213f-43e6-a1c7-67bb05d460c8\n");

    const file = "src/stock.ts";
    const draft = "export const warehouses = 2;\n";
    const final = "export const warehouses = 3;\n";
    const oldTime = new Date("2026-12-06T10:00:00Z");
    const draftTime = new Date("2026-12-06T10:01:00Z");
    const finalTime = new Date("2026-12-06T10:02:00Z");
    const recoveryFile = join(sessionDir, "session.recovery.json");
    const finalFile = join(sessionDir, "session.json");
    function saveSnapshot(path: string, content: string | undefined, time: Date) {
      const turns = content === undefined ? [] : [{
        turn_id: 1,
        mutations: [{ path: join(repoRoot, file), operation: "create", source: "write_file",
          timestamp: time.getTime() / 1000, before_hash: null, after_hash: writeBlob(mutationsDir, content) }],
      }];
      writeFileSync(path, JSON.stringify({ state: { chrys_mutations: { turns } } }));
      utimesSync(path, time, time);
    }

    const input = { workspace, agentDir, repoRoot, sessionsRoot };
    saveSnapshot(recoveryFile, draft, draftTime);
    assert.equal(hasICodeMutations(input), true);
    saveSnapshot(finalFile, undefined, oldTime);
    assert.equal(hasICodeMutations(input), true, "older finalized session must not hide active changes");
    assert.deepEqual(listICodeChangePeriods(input).map((period) => period.files), [[file]]);
    const selection = { path: file, kind: "code" };
    assert.equal(readICodeAgentRound(input, "r1", selection).current, draft);

    saveSnapshot(finalFile, final, finalTime);
    assert.equal(readICodeAgentRound(input, "r1", selection).current, final);
  });

  it("segments single ACP turn by advance_stage events, filters out-of-repo files, and collapses net changes", () => {
    const root = mkdtempSync(join(tmpdir(), "icode-mut-"));
    try {
      const workspace = join(root, "task-1");
      const repoRoot = join(workspace, "repositories", "1-origin");
      const agentDir = join(workspace, "pi-agent");
      const sessionsRoot = join(root, "chrys-sessions");
      const sessionId = "12bc951c-213f-43e6-a1c7-67bb05d460c8";
      const sessionDir = join(sessionsRoot, "12bc951c213f");
      const mutationsDir = join(sessionDir, "mutations");

      mkdirSync(repoRoot, { recursive: true });
      mkdirSync(agentDir, { recursive: true });
      mkdirSync(mutationsDir, { recursive: true });

      writeFileSync(join(agentDir, "icode-session-id.txt"), `${sessionId}\n`, "utf8");

      const surveyHash = writeBlob(mutationsDir, "# Survey\nFound math.js\n");
      const specV1 = writeBlob(mutationsDir, "# Spec v1\n");
      const specV2 = writeBlob(mutationsDir, "# Spec v2 final\n");
      const mathBefore = writeBlob(mutationsDir, "export const add = (a, b) => a + b;\n");
      const mathAfter = writeBlob(mutationsDir, "export const add = (a, b) => a + b;\nexport const divide = (a, b) => a / b;\n");
      const tmpHash = writeBlob(mutationsDir, "print('temp')\n");

      const t0 = Date.parse("2026-12-04T08:31:50.000Z") / 1000;
      const tStageOpen = "2026-12-04T08:34:47.000Z";
      const tStageBuild = "2026-12-04T08:38:15.000Z";

      writeFileSync(
        join(workspace, "events.jsonl"),
        [
          JSON.stringify({
            eventId: 1,
            ts: tStageOpen,
            kind: "tool_finished",
            payload: { name: "advance_stage", input: { target: "open" }, is_error: false },
          }),
          JSON.stringify({
            eventId: 2,
            ts: tStageBuild,
            kind: "tool_finished",
            payload: { name: "advance_stage", input: { target: "build" }, is_error: false },
          }),
        ].join("\n") + "\n",
        "utf8",
      );

      writeFileSync(
        join(sessionDir, "session.json"),
        JSON.stringify({
          state: {
            chrys_mutations: {
              turns: [
                {
                  turn_id: 1,
                  mutations: [
                    // Stage 1: grill
                    {
                      path: join(repoRoot, ".mae-flow-work", "AR001", "survey.md"),
                      operation: "create",
                      source: "write_file",
                      timestamp: t0,
                      before_hash: null,
                      after_hash: surveyHash,
                    },
                    // Out-of-repo temp file MUST be filtered out
                    {
                      path: "/private/tmp/patch_story.py",
                      operation: "create",
                      source: "write_file",
                      timestamp: t0 + 10,
                      before_hash: null,
                      after_hash: tmpHash,
                    },
                    // Internal host file MUST be filtered out
                    {
                      path: join(repoRoot, ".mae-flow.json"),
                      operation: "modify",
                      source: "write_file",
                      timestamp: t0 + 12,
                      before_hash: null,
                      after_hash: tmpHash,
                    },
                    // Stage 2: open (two edits to spec.md should collapse into single net added null -> specV2)
                    {
                      path: join(repoRoot, ".mae-flow-work", "AR001", "spec.md"),
                      operation: "create",
                      source: "write_file",
                      timestamp: Date.parse("2026-12-04T08:34:57.000Z") / 1000,
                      before_hash: null,
                      after_hash: specV1,
                    },
                    {
                      path: join(repoRoot, ".mae-flow-work", "AR001", "spec.md"),
                      operation: "modify",
                      source: "edit_file",
                      timestamp: Date.parse("2026-12-04T08:35:00.000Z") / 1000,
                      before_hash: specV1,
                      after_hash: specV2,
                    },
                    // Stage 3: build (modify + implicit no-op should collapse cleanly)
                    {
                      path: join(repoRoot, "src", "math.js"),
                      operation: "modify",
                      source: "edit_file",
                      timestamp: Date.parse("2026-12-04T08:38:18.000Z") / 1000,
                      before_hash: mathBefore,
                      after_hash: mathAfter,
                    },
                    {
                      path: join(repoRoot, "src", "math.js"),
                      operation: "modify",
                      source: "implicit",
                      timestamp: Date.parse("2026-12-04T08:39:54.000Z") / 1000,
                      before_hash: mathAfter,
                      after_hash: mathAfter,
                    },
                  ],
                },
              ],
            },
          },
        }),
        "utf8",
      );

      const input = { workspace, agentDir, repoRoot, sessionsRoot };
      assert.equal(hasICodeMutations(input), true);

      const periods = listICodeChangePeriods(input);
      assert.equal(periods.length, 3);
      assert.deepEqual(
        periods.map((p) => ({ id: p.id, label: p.label, title: p.title, files: p.files })),
        [
          { id: "r1", label: "第 1 轮", title: "澄清需求", files: ["AR001/survey.md"] },
          { id: "r2", label: "第 2 轮", title: "定规格", files: ["AR001/spec.md"] },
          { id: "r3", label: "第 3 轮", title: "写代码", files: ["src/math.js"] },
        ],
      );

      assert.equal(readICodeRoundTitle(input, "r2"), "定规格");
      assert.equal(readICodeRoundTitle(input, "r3"), "写代码");

      // Check r2 file listing & collapsed diff content
      const r2Index = readICodeAgentRound(input, "r2");
      assert.equal(r2Index.available, true);
      assert.equal(r2Index.files?.length, 1);
      assert.equal(r2Index.files?.[0]?.kind, "doc");
      assert.equal(r2Index.files?.[0]?.status, "added");

      const r2Diff = readICodeAgentRound(input, "r2", { path: "AR001/spec.md", kind: "doc" });
      assert.equal(r2Diff.available, true);
      assert.equal(r2Diff.previous, "");
      assert.equal(r2Diff.current, "# Spec v2 final\n");

      // Check r3 code diff content
      const r3Diff = readICodeAgentRound(input, "r3", { path: "src/math.js", kind: "code" });
      assert.equal(r3Diff.available, true);
      assert.equal(r3Diff.previous, "export const add = (a, b) => a + b;\n");
      assert.match(r3Diff.current ?? "", /divide/);

      // Verify per-turn turnNumber, line diff stats, and annotation->turn matching
      assert.equal(periods[0]?.turnNumber, 1);
      assert.equal(periods[2]?.turnNumber, 3);
      assert.equal(periods[2]?.additions, 1);
      assert.equal(periods[2]?.deletions, 0);
      assert.equal(periods[2]?.fileStats?.[0]?.additions, 1);

      const matched = matchAnnotationFixingTurn(
        {
          sent_at: "2026-12-04T08:37:00.000Z",
          file: "src/math.js",
          artifact: "未提交改动",
          response: {
            outcome: "fixed",
            responded_at: "2026-12-04T08:39:55.000Z",
            fixing_native_turn: { session_id: sessionId, turn_id: 1 },
          },
        },
        periods,
      );
      assert.deepEqual(matched, {
        id: "r3",
        turnNumber: 3,
        label: "第 3 轮",
        title: "写代码",
        file: "src/math.js",
      });

      // Verify untouched origin/main UI ReviewRoundLink ("查看本轮改动") resolves kind="review" period & diff via iCode mutations
      const store = new AnnotationStore(join(workspace, "annotations.jsonl"), true);
      const ann = store.add({
        author: "dev",
        artifact: "__workspace_diff__",
        file: "src/math.js",
        line: 1,
        anchor: "add",
        note: "补充 divide",
        kind: "code",
      });
      const history = join(workspace, "annotations.jsonl");
      const dispatch = { op: "sent", ids: [ann.id], via: "interrupt", at: "2026-12-04T08:37:00.000Z" };
      writeFileSync(history, readFileSync(history, "utf8") + JSON.stringify(dispatch) + "\n");
      const responded = store.respond(ann.id, {
        outcome: "fixed",
        summary: "已在 math.js 新增 divide",
        evidence: ["src/math.js:2"],
        responded_at: "2026-12-04T08:39:55.000Z",
        fixing_native_turn: { session_id: sessionId, turn_id: 1 },
      });
      const reviewPeriods = listICodeReviewPeriods(input, store.list());
      assert.equal(reviewPeriods.length, 1);
      assert.equal(reviewPeriods[0]?.kind, "review");
      assert.equal(reviewPeriods[0]?.id, ann.id);
      assert.equal(reviewPeriods[0]?.responseTurn, undefined, "一次原生会话轮次覆盖多个阶段时保留精确检视范围");
      const reviewDiff = readICodeReviewRound(input, store.list(), ann.id, responded.response!.responded_at, {
        path: "src/math.js",
        kind: "code",
      });
      assert.equal(reviewDiff?.available, true);
      assert.match(reviewDiff?.current ?? "", /divide/);

    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps a reply on its native session and turn despite later edits and leaves missing native identity unattributed", () => {
    const change = (id: string, at: string, turn: number, session = "session-abc") => ({
      kind: "agent" as const, id, at, label: id, files: ["src/math.js"], native_session_id: session, native_turn_id: turn,
    });
    const early = change("r1", "2026-12-04T08:37:20Z", 7);
    const threeSecondsAfterReply = change("r2", "2026-12-04T08:37:43Z", 8);
    const later = change("r3", "2026-12-04T08:39:50Z", 9);
    const other = change("r4", "2026-12-04T08:40:00Z", 7, "another-session");
    const annotation = { file: "src/math.js", sent_at: "2026-12-04T08:37:00Z",
      response: { outcome: "fixed", responded_at: "2026-12-04T08:37:40Z" } };
    const nativeReply = (turn_id: number) => ({ ...annotation, response: { ...annotation.response,
      fixing_native_turn: { session_id: "session-abc", turn_id } } });
    assert.equal(matchAnnotationFixingTurn(nativeReply(7), [early, threeSecondsAfterReply, later, other])?.id, "r1");
    assert.equal(matchAnnotationFixingTurn(nativeReply(8), [early, later, other])?.id, "r1");
    assert.equal(matchAnnotationFixingTurn(nativeReply(8), [later, other]), undefined);
    assert.equal(matchAnnotationFixingTurn({ ...nativeReply(8), sent_at: "2026-12-04T08:37:21Z" }, [early]), undefined);
    assert.equal(matchAnnotationFixingTurn(nativeReply(6), [early]), undefined);
    assert.equal(matchAnnotationFixingTurn(annotation, [early]), undefined);
    assert.equal(matchAnnotationFixingTurn(annotation, [early, threeSecondsAfterReply]), undefined);
    assert.equal(matchAnnotationFixingTurn({ ...annotation, response: { outcome: "fixed" } }, [early, later]), undefined);
  });

  it("reads multi-session history, drops net no-ops, and rejects binary blobs", () => {
    const root = mkdtempSync(join(tmpdir(), "icode-mut-multi-"));
    try {
      const workspace = join(root, "task-2");
      const repoRoot = join(workspace, "repositories", "1-origin");
      const agentDir = join(workspace, "pi-agent");
      const sessionsRoot = join(root, "chrys-sessions");
      const s1 = "aaaa1111-2222-3333-4444-555566667777";
      const s2 = "bbbb1111-2222-3333-4444-555566667777";

      mkdirSync(repoRoot, { recursive: true });
      mkdirSync(agentDir, { recursive: true });

      writeFileSync(
        join(agentDir, "icode-session-history.jsonl"),
        [
          JSON.stringify({ sessionId: s1 }),
          JSON.stringify({ sessionId: s2 }),
        ].join("\n") + "\n",
        "utf8",
      );
      writeFileSync(join(agentDir, "icode-session-id.txt"), `${s2}\n`, "utf8");

      assert.deepEqual(readICodeSessionIds(agentDir), [s1, s2]);

      const m1 = join(sessionsRoot, "aaaa11112222", "mutations");
      const m2 = join(sessionsRoot, "bbbb11112222", "mutations");
      const planHash = writeBlob(m1, "# Analysis Plan\n");
      const binHash = writeBlob(m2, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x0d]));
      const noopHash = writeBlob(m2, "same\n");

      writeFileSync(
        join(sessionsRoot, "aaaa11112222", "session.json"),
        JSON.stringify({
          state: {
            chrys_mutations: {
              turns: [
                {
                  turn_id: 1,
                  mutations: [
                    {
                      path: join(workspace, "requirement-analysis", "analysis-plan.md"),
                      operation: "create",
                      timestamp: 1796373000,
                      before_hash: null,
                      after_hash: planHash,
                    },
                  ],
                },
              ],
            },
          },
        }),
        "utf8",
      );

      writeFileSync(
        join(sessionsRoot, "bbbb11112222", "session.json"),
        JSON.stringify({
          state: {
            chrys_mutations: {
              turns: [
                {
                  turn_id: 1,
                  mutations: [
                    // Net no-op: should be dropped completely
                    {
                      path: join(repoRoot, "noop.txt"),
                      operation: "modify",
                      timestamp: 1796373100,
                      before_hash: noopHash,
                      after_hash: noopHash,
                    },
                    // Binary file: listed as modified/added, but diff content returns available: false
                    {
                      path: join(repoRoot, "logo.png"),
                      operation: "create",
                      timestamp: 1796373105,
                      before_hash: null,
                      after_hash: binHash,
                    },
                  ],
                },
              ],
            },
          },
        }),
        "utf8",
      );

      const input = { workspace, agentDir, repoRoot, sessionsRoot };
      const periods = listICodeChangePeriods(input);
      assert.equal(periods.length, 2);
      assert.equal(periods[0]?.title, "需求分析");
      assert.deepEqual(periods[0]?.files, ["requirement-analysis/analysis-plan.md"]);
      assert.deepEqual(periods[1]?.files, ["logo.png"]);

      const binDiff = readICodeAgentRound(input, "r2", { path: "logo.png", kind: "code" });
      assert.equal(binDiff.available, false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

it("reads exact historical review rounds and the net diff across all rounds after reopening", async t => {
  const workspace = mkdtempSync(join(tmpdir(), "icode-round-history-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const repoRoot = join(workspace, "repo");
  mkdirSync(repoRoot);
  const agentDir = join(workspace, "agent");
  const sessionsRoot = join(agentDir, "icode-home", ".chrys", "sessions");
  const sessionId = "78b1fd79-342b-4526-aa94-659738b3ab99";
  const sessionDir = join(sessionsRoot, "78b1fd79342b");
  const mutations = join(sessionDir, "mutations");
  const first = writeBlob(mutations, "初始内容\n");
  const next = writeBlob(mutations, "修改内容\n");
  const log = join(workspace, "annotations.jsonl");
  const events: unknown[] = [];
  const store = new AnnotationStore(log, true);
  const item = store.add({ author: "owner", artifact: "__workspace_diff__", file: "A.ts",
    line: 1, anchor: "初始内容", note: "检查这轮修改", kind: "code" });
  const at = (second: number) => new Date(Date.UTC(2026, 11, 4, 8, 37, second)).toISOString();
  const respond = (turn: number, second: number) => ({ op: "respond", id: item.id, response: {
    revision: turn - 1, outcome: "fixed", summary: "已修改", evidence: [],
    responded_at: at(second), fixing_native_turn: { session_id: sessionId, turn_id: turn },
  } });
  events.push({ op: "sent", ids: [item.id], via: "interrupt", at: at(0) },
    { ...respond(1, 2), response: { ...respond(1, 2).response, outcome: "needs_clarification", fixing_native_turn: undefined } },
    { op: "clarified", id: item.id, at: at(4), answer: "请继续修复" },
    respond(1, 9), { op: "reopen", id: item.id, at: at(11) },
    { op: "mark_sent", ids: [item.id], sent_at: at(15) }, respond(2, 29),
    { op: "reopen", id: item.id, at: at(31) });
  writeFileSync(log, readFileSync(log, "utf8") + events.map(row => JSON.stringify(row)).join("\n") + "\n");
  writeFileSync(join(agentDir, "icode-session-id.txt"), sessionId);
  const mutation = (file: string, before: string, after: string, second: number) => ({
    path: join(repoRoot, file), before_hash: before, after_hash: after, timestamp: Date.parse(at(second)) / 1000,
  });
  writeFileSync(join(sessionDir, "session.json"), JSON.stringify({ state: { chrys_mutations: { turns: [
    { turn_id: 1, mutations: [mutation("before-clarification.ts", first, next, 3), mutation("A.ts", first, next, 5), mutation("reverted.ts", first, next, 6),
      mutation("late.ts", first, next, 10), mutation("A.ts", next, first, 11)] },
    { turn_id: 2, mutations: [mutation("B.ts", first, next, 20), mutation("reverted.ts", next, first, 21)] },
  ] } } }));
  const input = { workspace, repoRoot, agentDir };
  const read = (round: string) => readICodeReviewRound(input, store.list(), item.id, round);
  assert.equal(store.list()[0].sent_at, undefined);
  assert.deepEqual(read(at(9))?.files?.map(file => file.path), ["A.ts", "reverted.ts"]);
  assert.equal(readICodeReviewRound(input, store.list(), item.id, at(9), { path: "A.ts", kind: "code" })?.current, "修改内容\n");
  assert.deepEqual(read(at(29))?.files?.map(file => file.path), ["B.ts", "reverted.ts"]);
  assert.deepEqual(read("all")?.files?.map(file => file.path), ["A.ts", "B.ts"]);
  assert.equal(read("")?.available, false);
  assert.equal(read(at(55))?.available, false);
  const displayed = listICodeReviewPeriods(input, store.list());
  assert.deepEqual(displayed.map(period => [period.at, period.responseTurn]), [[at(9), undefined], [at(29), undefined]]);

  let piText = "旧说明";
  const archive = new ReviewRoundChanges(join(workspace, "mixed-replies"), () => ({
    workspace, documents: () => [], texts: () => [{ name: "pi.md", label: "Pi 说明", content: piText }],
  }));
  const continued = store.list()[0];
  await archive.submitted([continued]);
  await archive.begin([continued]);
  store.markSent([item.id], "interrupt", "owner");
  piText = "新说明";
  const piReply = store.respond(item.id, { outcome: "fixed", summary: "已由 Pi 更新说明",
    evidence: [], responded_at: at(42) });
  await archive.finish(piReply);
  const combined = new TaskChangeHistory(input, archive);
  const result = await combined.review(store.list(), item.id, "all");
  assert.deepEqual(result.files?.map(file => file.path).sort(), ["A.ts", "B.ts", "pi.md"]);
  assert.deepEqual(await combined.review(store.list(), item.id, "all", { kind: "doc", path: "pi.md" }),
    { available: true, previous: "旧说明", current: "新说明" });
});

it("以来源区分相同轮号，混合任务的 Pi 标题和文件详情仍可读取", async t => {
  const workspace = mkdtempSync(join(tmpdir(), "mixed-review-rounds-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const agentDir = join(workspace, "agent");
  const repoRoot = join(workspace, "repo");
  mkdirSync(repoRoot);
  const sid = "abcdef0abcde-12345";
  const native = join(agentDir, "icode-home", ".chrys", "sessions", sid);
  const mutations = join(native, "mutations");
  const a = writeBlob(mutations, "before"), b = writeBlob(mutations, "after");
  writeFileSync(join(agentDir, "icode-session-id.txt"), sid);
  writeFileSync(join(native, "session.json"), JSON.stringify({ state: { chrys_mutations: { turns: [
    { turn_id: 1, mutations: [{ path: join(repoRoot, "native.ts"), before_hash: a, after_hash: b, timestamp: 1770000000 }] },
  ] } } }));
  const dir = join(workspace, "pi-review");
  let piContent = "旧文档";
  const archive = new ReviewRoundChanges(dir, () => ({
    workspace, documents: () => [], texts: () => [{ name: "pi.md", label: "Pi 材料", content: piContent }],
  }), undefined, async () => "Pi 已补充材料");
  await archive.takeInstruction("handover");
  piContent = "新文档";
  await archive.endTask();
  const history = new TaskChangeHistory({ workspace, agentDir, repoRoot }, archive);
  const log = join(workspace, "annotations.jsonl");
  const notes = new AnnotationStore(log, true);
  const note = notes.add({ author: "owner", artifact: "__workspace_diff__", file: "native.ts", line: 1,
    anchor: "before", note: "请核对本轮修改", kind: "code" });
  const at = new Date(1770000001000).toISOString();
  writeFileSync(log, readFileSync(log, "utf8") + [
    { op: "mark_sent", ids: [note.id], sent_at: new Date(1769999999000).toISOString() },
    { op: "respond", id: note.id, response: { outcome: "fixed", revision: 0, summary: "已核对", evidence: [],
      responded_at: at, fixing_native_turn: { session_id: sid, turn_id: 1 } } },
  ].map(row => JSON.stringify(row)).join("\n") + "\n");
  const periods = await history.periods(notes.list());
  assert.deepEqual(periods.filter(p => p.kind === "agent").map(p => p.id).sort(), ["r-icode-r1", "r1", "r2"]);
  const review = periods.find(p => p.kind === "review" && p.id === note.id);
  assert.equal(review?.responseTurn, "r-icode-r1");
  const target = review?.responseTurn?.startsWith("r") && periods.find(p => p.kind === "agent" && p.id === review.responseTurn);
  assert.ok(target);
  assert.equal((await history.title(target.id)).title, target.title);
  assert.equal((await history.read(target.id, { path: "native.ts", kind: "code" })).current, "after");
  assert.deepEqual(await history.title("r2"), { title: "Pi 已补充材料" });
  assert.equal((await history.read("r2", { path: "pi.md", kind: "doc" })).current, "新文档");
  assert.equal((await history.read("icode-r1", { path: "native.ts", kind: "code" })).current, "after");
  assert.ok(!(await history.read("r1")).files?.some(file => file.path === "native.ts"));
});
