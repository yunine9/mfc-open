import { test } from "node:test";
import assert from "node:assert/strict";
import { DockerCommandError } from "../src/containerRuntime.ts";
import { startIssueContainer } from "../src/issueFlow/containerStart.ts";

const timeout = (command = "run") => new DockerCommandError([command], "执行超时", null, true);
const conflict = () => new DockerCommandError(["run"],
  'Conflict. The container name "/mfc-issue" is already in use by container "old"', 125);

test("创建超时最多重试两次，等待时间递增并分散", async () => {
  let calls = 0;
  const waits: number[] = [];
  const logs: string[] = [];
  await startIssueContainer({ start: async () => {
    calls += 1;
    if (calls < 3) throw timeout();
  } }, {
    checkActive() {},
    log: message => logs.push(message),
    wait: async ms => { waits.push(ms); },
    random: () => 0.25,
  });
  assert.equal(calls, 3);
  assert.deepEqual(waits, [2_250, 5_250]);
  assert.match(logs.join("\n"), /超时.*2\/3[\s\S]*超时.*3\/3/);
});

test("持续超时只尝试三次，保留最后的超时错误", async () => {
  let calls = 0;
  const last = timeout();
  await assert.rejects(startIssueContainer({ start: async () => {
    calls += 1;
    throw last;
  } }, { checkActive() {}, log() {}, wait: async () => {} }), error => error === last);
  assert.equal(calls, 3);
});

test("普通创建失败、其他命令超时或清理失败都不重试", async () => {
  const failures = [
    new DockerCommandError(["run"], "permission denied", 125),
    timeout("inspect"),
    new AggregateError([timeout(), new Error("无法确认清理")], "清理失败"),
    conflict(),
  ];
  for (const failure of failures) {
    let calls = 0;
    await assert.rejects(startIssueContainer({ start: async () => {
      calls += 1;
      throw failure;
    } }, { checkActive() {}, log() {}, wait: async () => {} }), error => error === failure);
    assert.equal(calls, 1);
  }
});

test("创建超时后迟到的同名容器导致冲突时，清理成功后可继续重试", async () => {
  let calls = 0;
  await startIssueContainer({ start: async () => {
    calls += 1;
    if (calls === 1) throw timeout();
    if (calls === 2) throw conflict();
  } }, { checkActive() {}, log() {}, wait: async () => {}, random: () => 0 });
  assert.equal(calls, 3);
});

test("等待重试时会话停止则不再创建容器", async () => {
  let calls = 0;
  let stopped = false;
  await assert.rejects(startIssueContainer({ start: async () => {
    calls += 1;
    throw timeout();
  } }, {
    checkActive: () => { if (stopped) throw new Error("会话已停止"); },
    log() {},
    wait: async () => { stopped = true; },
  }), /会话已停止/);
  assert.equal(calls, 1);
});
