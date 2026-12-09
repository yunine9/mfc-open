import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { GateService } from "../src/gateService.ts";
import { HumanGate } from "../src/humanGate.ts";
import { ScriptedModelServer, type Scene } from "../src/scriptedModel.ts";
import { EventLog } from "../src/semanticEvents.ts";
import { CloudSession } from "../src/sessionDriver.ts";
import { TranscriptStore } from "../src/transcriptStore.ts";
import { mfcTemp } from "./mfcTmp.ts";

const summary = "压缩摘要：范围已确认，下一步按交付计划实现功能。";
const instruction = /必须先[^。]*python3 [^。]*mae-flow\.py[^。]*current/;

for (const replaceTail of [false, true]) {
  test(`交付会话压缩后按内核步骤继续（${replaceTail ? "重建" : "保留"}上下文末尾）`, async () => {
    const root = mfcTemp("mfc-607-compaction-");
    const agentDir = join(root, "agent");
    mkdirSync(agentDir);
    const statePath = join(root, ".mae-flow.json");
    const writeStep = (current: string) => writeFileSync(statePath, JSON.stringify({ current }));
    writeStep("grill");
    writeFileSync(join(root, "notes.md"), "已答复的问题记录");
    const recoveryRequests: string[] = [];
    const history = "需求澄清期间收集的历史材料。".repeat(4_000);
    const readNotes: Scene = { tool: { name: "read", input: { path: "notes.md" } } };
    let requestedEvidence = false;
    const server = new ScriptedModelServer([], "scripted-v1", {
      linear: true,
      beforeScene: ({ request, index }) => {
        if (JSON.stringify(request.system).includes("你在整理 Coding Agent")) {
          server.script[index] = { text: summary };
          return;
        }
        const messages = JSON.stringify(request.messages);
        if (!messages.includes(summary)) {
          server.script[index] = replaceTail && !requestedEvidence
            ? { tool: { name: "read_evidence", input: {} } } : { text: "未收到压缩摘要" };
          requestedEvidence = true;
          return;
        }
        recoveryRequests.push(messages);
        if (recoveryRequests.length === 2) writeStep("open");
        server.script[index] = recoveryRequests.length < 3 ? readNotes : { text: "继续当前步骤" };
      },
    });
    let driver: CloudSession | undefined;
    try {
      await server.start();
      writeFileSync(join(agentDir, "models.json"), JSON.stringify({ providers: {
        maeflow: { baseUrl: server.baseUrl, api: "anthropic-messages", apiKey: "scripted",
          models: [{ id: "scripted-v1", contextWindow: 16_000, maxTokens: 2048 }] },
      } }));
      driver = await CloudSession.create({
        taskId: "task-607", workspace: root, agentDir, provider: "maeflow", model: "scripted-v1",
        requirementWorkflow: true, managedRequirementWorkflow: true,
        eventLog: new EventLog(join(root, "events.jsonl")),
        transcript: new TranscriptStore(join(root, "transcript.jsonl"), "main"),
        humanGate: new HumanGate(join(root, "waiting.json")), gate: new GateService({ workspace: root }),
        allowedTools: ["read", "read_evidence"], allowHumanQuestions: false, allowSubagents: false, excludeAgentFiles: true,
        extraTools: [defineTool({
          name: "read_evidence", label: "读取证据", description: "读取需求澄清历史",
          parameters: Type.Object({}),
          execute: async () => ({ content: [{ type: "text", text: history }], details: {} }),
        })],
      });
      const manager = driver["checkpoint"]!.manager;
      if (!replaceTail) {
        manager.appendMessage({ role: "user", content: history, timestamp: Date.now() });
      }
      const userPrompt = replaceTail ? "核对已有材料后继续。" : "USER-607 继续需求交付。";
      assert.equal((await driver.start(userPrompt)).status, "turn_finished");
      const compacted = manager.getBranch().findLast(entry => entry.type === "compaction");
      assert.ok(compacted);
      const kept = manager.getEntry(compacted.firstKeptEntryId);
      assert.ok(kept?.type === "message" && kept.message.role === "user");
      assert.equal(JSON.stringify(kept.message.content).includes("USER-607"), !replaceTail);
      assert.equal(recoveryRequests.length, 3);
      assert.ok(instruction.test(recoveryRequests[0]), "压缩摘要指向实现时，下一次模型请求仍必须要求核对内核");
      assert.ok(instruction.test(recoveryRequests[1]), "内核仍停留在 grill 时继续提供对齐指令");
      assert.ok(!instruction.test(recoveryRequests[2]), "内核离开 grill 后移除旧步骤的对齐指令");
    } finally {
      driver?.dispose();
      await server.stop();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
