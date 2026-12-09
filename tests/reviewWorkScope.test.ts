import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { kernelReviewWork } from "../src/reviewWorkScope.ts";

test("轮次沿用当前内核阶段、实现项与修复批次，同阶段步骤、轮询和重复登记不换目标", t => {
  const cwd = mkdtempSync(join(tmpdir(),"mfc-work-"));
  t.after(() => rmSync(cwd, {recursive:true,force:true}));
  const project = kernelReviewWork(resolve("kernel"));
  const state = join(cwd,".mae-flow.json");
  const write = (current: string, delivery_loop = {}) => writeFileSync(state, JSON.stringify({current, step_heads:{build:"h1"}, delivery_loop}));
  assert.equal(project(cwd),undefined);
  write("grill"); const phase = project(cwd)!;
  assert.equal(phase.title,"澄清需求");
  write("grill_ask"); assert.equal(project(cwd)?.key,phase.key);
  write("build");
  const task = (task_id:string, event:string) => writeFileSync(state+".build-milestones",JSON.stringify({events:[{task_id,task_title:task_id,step:"build",step_head:"h1",event}]}));
  task("实现 A","started"); const a=project(cwd)!;
  task("实现 A","completed"); assert.equal(project(cwd)?.key,a.key);
  task("实现 B","started"); const b=project(cwd)!; assert.notEqual(b.key,a.key);
  const loop = (status:string) => ({active_batch_id:"batch1",batches:[{batch_id:"batch1",status,items:[{source:"pipeline",source_id:"p"}]}]});
  write("build",loop("queued")); assert.equal(project(cwd)?.key,b.key);
  write("build",loop("repairing")); assert.equal(project(cwd)?.key,b.key);
  assert.equal(kernelReviewWork(resolve("kernel"))(cwd,true)?.key,"feedback:batch1");
  write("feedback_triage",loop("repairing")); assert.equal(project(cwd)?.title,"流水线修复");
  write("build",loop("repairing")); assert.equal(project(cwd)?.key,"feedback:batch1");
  write("external_verify",loop("awaiting_verification")); const wait=project(cwd)!;
  write("delivery_watch",loop("closed")); assert.equal(project(cwd)?.key,wait.key);
  write("build",{controls:[{operation_id:"defer",feedback_id:"已延期的反馈"}]}); assert.equal(project(cwd)?.key,b.key);
  write("build",{controls:[{operation_id:"owner-2",target:"新目标"}]}); assert.notEqual(project(cwd)?.key,b.key);
});

test("旧任务在 external_verify 接手流水线修复，只有同版本红灯可归入本轮", t => {
  const cwd = mkdtempSync(join(tmpdir(), "mfc-repair-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const project = kernelReviewWork(resolve("kernel"));
  const update = (failed: string, checked: string, verdict: string) => writeFileSync(join(cwd, ".mae-flow.json"), JSON.stringify({
    current: "external_verify", external_repair_authorization: { schema: "mae-flow-external-repair/1", status: "ready", failed_sha: failed },
    quality: { external_verification: { sha: checked, verdict } },
  }));
  update("v1", "v1", "RED");
  assert.equal(project(cwd)?.title, "检视与验证");
  assert.equal(project(cwd, true)?.key, "pipeline:v1");
  assert.equal(project(cwd)?.key, "pipeline:v1");
  update("v1", "v2", "RED");
  assert.equal(project(cwd,true)?.title, "检视与验证");
  update("v2", "v2", "RED");
  assert.equal(project(cwd,true)?.key, "pipeline:v2");
  update("v2", "v2", "GREEN");
  assert.equal(project(cwd)?.title, "检视与验证");
});
