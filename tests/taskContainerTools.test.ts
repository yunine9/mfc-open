import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { listHostSkillShelfRoot } from "../src/hostSkillShelf.ts";
import { createTaskContainerTools } from "../src/taskContainerTools.ts";
import { TaskService } from "../src/taskService.ts";
import { mfcTemp } from "./mfcTmp.ts";
import { FakeTaskContainerHarness } from "./support/fakeTaskContainer.ts";

test("开单固定的团队 Skill 包在任务容器内只读挂载并从原包执行脚本", async t => {
  const dataDir = mfcTemp("mfc-team-script-");
  const source = join(dataDir, "skills", "team-check");
  mkdirSync(join(source, "scripts"), { recursive: true });
  writeFileSync(join(source, "SKILL.md"), "---\nname: team-check\ndescription: 检查配置\nknowledge_nature: engineering\ntechnologies: [agnostic]\n---\n运行 scripts/check.sh\n");
  writeFileSync(join(source, "scripts", "value.txt"), "固定包的结果");
  writeFileSync(join(source, "scripts", "check.sh"), 'printf "%s|%s" "$(cat "$(dirname "$0")/value.txt")" "$1"\n');
  const harness = new FakeTaskContainerHarness();
  const service = new TaskService({ dataDir, maxConcurrent: 0, provider: "test", model: "test", modelsJson: {},
    isolation: { image: "fixture", containerFactory: input => {
      const container = harness.factory(input);
      const mount = input.volumes.find(volume => volume.endsWith(":/mfc-task-skills/team-check:ro"));
      return { ...container, exec: (command, cwd, options) => {
        assert.ok(mount);
        assert.match(command, /\/mfc-task-skills\/team-check\//);
        return container.exec(command.replace("/mfc-task-skills/team-check", mount.split(":")[0]), cwd,
          { ...options, timeout: undefined });
      } };
    } } });
  t.after(() => service.shutdown());
  const summary = service.create("开单固定团队检查脚本", { account: "owner", selectedHostSkillPaths: ["team-check/SKILL.md"] });
  const task = service["tasks"].get(summary.id)!;
  const root = join(summary.workspace, "host-skill-snapshot");
  const [skill] = listHostSkillShelfRoot(root).skills;
  assert.equal(skill.name, "team-check");
  assert.match(dirname(skill.path), /^[0-9a-f]{20}$/);
  task.cwd = join(summary.workspace, "repository");
  mkdirSync(task.cwd);
  task.containerWorkspace = task.cwd;
  task.summary.status = "running";
  writeFileSync(join(source, "scripts", "value.txt"), "后来修改的版本");
  task.container = await service["startCodingContainer"](task);
  assert.ok(harness.records[0].volumes.includes(`${join(root, dirname(skill.path))}:/mfc-task-skills/team-check:ro`));
  const tool = createTaskContainerTools({ task: task.summary, cwd: task.cwd, analysis: false,
    assertActive: () => {}, container: async () => task.container! }).find(tool => tool.name === "run_task_skill_script");
  assert.ok(tool);
  const result = await tool.execute("fixture", { skill: "team-check", script: "scripts/check.sh", args: ["有空格的参数 & 原样"] }, undefined, undefined, {} as never);
  assert.deepEqual(result.content, [{ type: "text", text: "固定包的结果|有空格的参数 & 原样" }]);
  assert.equal(readFileSync(join(root, dirname(skill.path), "scripts", "value.txt"), "utf8"), "固定包的结果");
  await assert.rejects(tool.execute("invalid", { skill: "team-check", script: "../check.sh" }, undefined, undefined, {} as never), /包内/);
  assert.equal(harness.records[0].commands.length, 1);
});

test("候选仓源码工具跳过目录链接与 Git 元数据，也拒绝未列入本任务的仓", async t => {
  const dir = mfcTemp("mfc-analysis-source-");
  const service = new TaskService({ dataDir: dir, maxConcurrent: 0, provider: "test", model: "test", modelsJson: {} });
  t.after(() => service.shutdown());
  const summary = service.create("只分析已授权的候选仓");
  summary.repositories = ["https://example.invalid/first.git"];
  const cwd = join(summary.workspace, "repositories");
  const repo = join(cwd, "1-first");
  mkdirSync(join(repo, ".git"), { recursive: true });
  mkdirSync(join(cwd, "2-other"));
  writeFileSync(join(repo, ".git", "config"), "outsideMarker");
  writeFileSync(join(cwd, "2-other", "outside.txt"), "outsideMarker");
  symlinkSync(join(cwd, "2-other"), join(repo, "nested-link"));
  const harness = new FakeTaskContainerHarness();
  const container = harness.factory({ image: "fixture", name: "analysis", workspace: cwd, volumes: [], limits: {}, options: {} });
  await container.start();
  t.after(() => container.stop());
  const tools = createTaskContainerTools({ task: summary, cwd, analysis: true, assertActive: () => {},
    container: async () => ({ ...container, exec: (command, dir, options) => container.exec(command, dir, { ...options, timeout: undefined }) }) });
  const tool = tools.find(tool => tool.name === "analysis_source")!;
  const found = await tool.execute("search", { repository: "1-first", action: "search", query: "outsideMarker" }, undefined, undefined, {} as never);
  assert.deepEqual(found.content, [{ type: "text", text: "未找到结果" }]);
  const linked = await tool.execute("read", { repository: "1-first", action: "read", path: "nested-link/outside.txt" }, undefined, undefined, {} as never);
  assert.equal(linked.isError, true);
  await assert.rejects(tool.execute("denied", { repository: "2-other", action: "list" }, undefined, undefined, {} as never), /需求分析清单/);
});
