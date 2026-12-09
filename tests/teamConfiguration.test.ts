import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { createBusinessModule, migrateBusinessModule, updateBusinessModule } from "../src/businessModuleLibrary.ts";
import { listPlGroups, savePlGroup, deletePlGroup, listRepositoryOwners, saveRepositoryOwner, exportPlGroups } from "../src/teamConfiguration.ts";
import { LocalAuth } from "../src/auth.ts";
import { TaskService } from "../src/taskService.ts";
import { createTaskServer } from "../src/server.ts";

const people = [{ username: "dev", display_name: "张明" }, { username: "expert", display_name: "李雪" }];
const repository = "https://code.example/team/shared.git";
function seed(dir: string) {
  for (const [id, name] of [["access", "接入管理"], ["device", "设备管理"], ["new", "新模块"]]) createBusinessModule(dir,
    { id, name, description: name, owner: "dev", repositories: [repository] }, "dev");
}
function unzip(bytes: Buffer): Map<string, string> {
  const files = new Map<string, string>(); let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const method = bytes.readUInt16LE(offset + 8), size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26), extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString();
    const start = offset + 30 + nameLength + extraLength, packed = bytes.subarray(start, start + size);
    files.set(name, (method === 8 ? inflateRawSync(packed) : packed).toString()); offset = start + size;
  }
  return files;
}
function workbookRows(bytes: Buffer): Record<string, string[][]> {
  const parsed = spawnSync("python3", ["-c", "import io,sys,json,zipfile,xml.etree.ElementTree as E\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\nassert z.testzip() is None\nfor f in z.namelist(): E.fromstring(z.read(f))\nns={'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}\nprint(json.dumps({str(i): [[''.join(c.itertext()) for c in row] for row in E.fromstring(z.read(f'xl/worksheets/sheet{i}.xml')).findall('s:sheetData/s:row',ns)] for i in range(1,4)}))"], { input: bytes, encoding: "utf8" });
  assert.equal(parsed.status, 0, parsed.stderr);
  return JSON.parse(parsed.stdout);
}

test("PL 组仅保存名称和成员：拒绝一人多组、去重、保留旧成员、改名及删除", () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-pl-groups-"));
  try {
    seed(dir);
    const first = savePlGroup(dir, undefined, { name: "接入 PL 组", members: ["dev", "dev", "expert"] }, people, "dev");
    assert.throws(() => savePlGroup(dir, undefined, { name: "稳定性 PL 组", members: ["expert"] }, people, "expert"), /李雪.*已属于.*接入 PL 组/);
    const second = savePlGroup(dir, undefined, { name: "稳定性 PL 组", members: [] }, people, "expert");
    assert.throws(() => savePlGroup(dir, second.id, { ...second, members: ["expert"] }, people, "expert"), /已属于/);
    assert.deepEqual(first.members, ["dev", "expert"]);
    assert.equal(listPlGroups(dir).filter(group => group.members.includes("expert")).length, 1);
    assert.throws(() => savePlGroup(dir, undefined, { ...first, name: " 接入 PL 组 " }, people, "dev"), /已存在/);
    assert.throws(() => savePlGroup(dir, undefined, { name: "坏配置", members: ["missing"] }, people, "dev"), /账号/);
    assert.throws(() => savePlGroup(dir, "missing", { ...first }, people, "dev"), /不存在/);
    const updated = savePlGroup(dir, first.id, { ...first, name: "更名 PL 组" }, people.slice(0, 1), "dev");
    assert.deepEqual(updated.members, ["dev", "expert"], "已移除的平台账号不会因改组名而消失");
    const empty = savePlGroup(dir, undefined, { name: "待配置组", members: [] }, people, "dev");
    assert.equal(listPlGroups(dir).length, 3);
    deletePlGroup(dir, empty.id); assert.equal(listPlGroups(dir).length, 2);
    const stored = JSON.parse(readFileSync(join(dir, "team-configuration.json"), "utf8"));
    assert.equal(stored.groups.find(group => group.id === first.id).name, "更名 PL 组");
    assert.ok(stored.groups.every((group: object) => !("module_ids" in group)));
    writeFileSync(join(dir, "team-configuration.json"), "broken");
    assert.throws(() => savePlGroup(dir, undefined, { name: "覆盖", members: [] }, people, "dev"));
    assert.equal(readFileSync(join(dir, "team-configuration.json"), "utf8"), "broken");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("代码仓 Owner 按模块隔离，共享仓地址别名仅更新当前模块，拒绝无模块或错配仓", () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-repository-owner-"));
  try {
    seed(dir);
    const group = savePlGroup(dir, undefined, { name: "接入组", members: ["dev"] }, people, "dev");
    saveRepositoryOwner(dir, { module_id: "access", repository, owner: "dev" }, people);
    saveRepositoryOwner(dir, { module_id: "device", repository, owner: "dev" }, people);
    saveRepositoryOwner(dir, { module_id: "access", repository: "HTTPS://CODE.EXAMPLE/team/shared/", owner: "expert" }, people);
    assert.equal(listRepositoryOwners(dir).length, 2);
    assert.equal(listRepositoryOwners(dir).find(row => row.module_id === "access")?.owner, "expert");
    assert.equal(listRepositoryOwners(dir).find(row => row.module_id === "device")?.owner, "dev");
    assert.equal(listPlGroups(dir)[0].id, group.id);
    assert.throws(() => saveRepositoryOwner(dir, { repository, owner: "dev" }, people), /业务模块/);
    assert.throws(() => saveRepositoryOwner(dir, { module_id: "missing", repository, owner: "dev" }, people), /未关联/);
    assert.throws(() => saveRepositoryOwner(dir, { module_id: "access", repository: "https://unknown.example/x.git", owner: "dev" }, people), /未关联/);
    assert.throws(() => saveRepositoryOwner(dir, { module_id: "access", repository, owner: "missing" }, people), /账号/);
    updateBusinessModule(dir, "new", { repositories: ["https://code.example/team/another.git"] }, "dev");
    assert.throws(() => saveRepositoryOwner(dir, { module_id: "new", repository, owner: "dev" }, people), /未关联/);
    assert.equal(saveRepositoryOwner(dir, { module_id: "access", repository, owner: "expert" }, []).owner, "expert");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("旧全局 Owner 按模块保留后独立修改，旧的手动模块关联不再保存", () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-owner-upgrade-"));
  try {
    seed(dir);
    writeFileSync(join(dir, "team-configuration.json"), JSON.stringify({
      groups: [{ id: "legacy", name: "旧组", members: ["dev"], module_ids: ["missing"], updated_at: new Date().toISOString(), updated_by: "dev" }],
      repository_owners: [{ repository, owner: "dev" }],
    }));
    assert.equal(listRepositoryOwners(dir).length, 3);
    assert.ok(listRepositoryOwners(dir).every(row => row.owner === "dev"));
    saveRepositoryOwner(dir, { module_id: "access", repository, owner: "expert" }, people);
    assert.deepEqual(Object.fromEntries(listRepositoryOwners(dir).map(row => [row.module_id, row.owner])), { access: "expert", device: "dev", new: "dev" });
    const stored = JSON.parse(readFileSync(join(dir, "team-configuration.json"), "utf8"));
    assert.ok(stored.repository_owners.every((row: { module_id?: string }) => row.module_id));
    assert.equal(stored.groups[0].module_ids, undefined);
    createBusinessModule(dir, { id: "later", name: "后来模块", description: "后来模块", owner: "dev", repositories: [repository] }, "dev");
    assert.ok(!listRepositoryOwners(dir).some(row => row.module_id === "later"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("模块迁移后仓 Owner 跟随模块，目标模块已配置的同仓 Owner 优先", () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-owner-module-migration-"));
  try {
    seed(dir);
    saveRepositoryOwner(dir, { module_id: "access", repository, owner: "dev" }, people);
    saveRepositoryOwner(dir, { module_id: "device", repository, owner: "expert" }, people);
    migrateBusinessModule(dir, "access", "new", "dev");
    assert.equal(listRepositoryOwners(dir).find(row => row.module_id === "new")?.owner, "dev");
    assert.equal(saveRepositoryOwner(dir, { module_id: "access", repository, owner: "dev" }, people).module_id, "new");
    migrateBusinessModule(dir, "new", "device", "dev");
    assert.deepEqual(listRepositoryOwners(dir), [{ module_id: "device", repository, owner: "expert" }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Excel 导出按各自 Owner 映射模块和仓，组员及 Owner 变化立即生效，支持空组及公式文本", () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-pl-export-"));
  try {
    seed(dir);
    const first = savePlGroup(dir, undefined, { name: '=SUM(1,2) & <组>', members: ["dev"] }, people, "dev");
    const second = savePlGroup(dir, undefined, { name: "第二组", members: ["expert"] }, people, "dev");
    savePlGroup(dir, undefined, { name: "空组", members: [] }, people, "dev");
    updateBusinessModule(dir, "device", { name: "新设备名称", owner: "expert" }, "dev");
    saveRepositoryOwner(dir, { module_id: "access", repository, owner: "expert" }, people);
    saveRepositoryOwner(dir, { module_id: "device", repository, owner: "dev" }, people);
    const bytes = exportPlGroups(dir, people), files = unzip(bytes);
    assert.match(files.get("xl/workbook.xml")!, /PL 组总览/); assert.match(files.get("xl/workbook.xml")!, /业务与代码仓/); assert.match(files.get("xl/workbook.xml")!, /人员明细/);
    assert.match(files.get("xl/worksheets/sheet1.xml")!, /=SUM\(1,2\) &amp; &lt;组&gt;/);
    assert.doesNotMatch(files.get("xl/worksheets/sheet1.xml")!, /<f[ >]/);
    assert.match(files.get("xl/worksheets/sheet2.xml")!, /新设备名称/);
    assert.equal((files.get("xl/worksheets/sheet2.xml")!.match(/https:\/\/code.example\/team\/shared.git/g) ?? []).length, 3);
    assert.match(files.get("xl/worksheets/sheet3.xml")!, /张明/); assert.match(files.get("xl/worksheets/sheet3.xml")!, /expert/);
    assert.match(files.get("xl/worksheets/sheet1.xml")!, /空组/);
    const sheets = workbookRows(bytes);
    assert.deepEqual(sheets["2"][0], ["业务模块", "模块 Owner", "模块 Owner 账号", "模块 PL 组", "代码仓", "代码仓 Owner", "代码仓 Owner 账号", "代码仓 PL 组"]);
    assert.deepEqual(sheets["2"].find(row => row[0] === "接入管理"), ["接入管理", "张明", "dev", first.name, repository, "李雪", "expert", second.name]);
    assert.deepEqual(sheets["2"].find(row => row[0] === "新设备名称"), ["新设备名称", "李雪", "expert", second.name, repository, "张明", "dev", first.name]);
    assert.equal(sheets["2"].find(row => row[0] === "新模块")?.[7], "未关联", "没有仓 Owner 时不继承模块的组");
    assert.equal(sheets["1"].find(row => row[0] === second.name)?.[2], `接入管理 / ${repository}`, "仓的组不能受模块归属限制");
    savePlGroup(dir, second.id, { name: second.name, members: [] }, people, "dev");
    savePlGroup(dir, first.id, { name: first.name, members: ["dev", "expert"] }, people, "dev");
    updateBusinessModule(dir, "access", { owner: "expert" }, "dev");
    const changed = workbookRows(exportPlGroups(dir, people))["2"].find(row => row[0] === "接入管理")!;
    assert.equal(changed[2], "expert"); assert.equal(changed[3], first.name); assert.equal(changed[7], first.name);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("团队配置 API：匿名禁止读写与导出，普通成员管理及下载，服务端生成组 ID", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mfc-team-config-api-"));
  const auth = new LocalAuth(join(dir, "auth.json")); auth.bootstrapAdmin("admin", "admin-password"); auth.createUser("dev", "dev-password", "developer");
  seed(dir);
  const server = createTaskServer(new TaskService({ dataDir: dir, provider: "test", model: "test", modelsJson: {}, maxConcurrent: 0 }), { auth });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    for (const path of ["/pl-groups", "/pl-groups/export", "/repository-owners"]) assert.equal((await fetch(base + path)).status, 401);
    assert.equal((await fetch(base + "/pl-groups", { method: "POST", body: "{}" })).status, 401);
    const login = await fetch(base + "/auth/login", { method: "POST", body: JSON.stringify({ username: "dev", password: "dev-password" }) });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const call = (path: string, method = "GET", body?: unknown) => fetch(base + path, { method, headers: { cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const created = await call("/pl-groups", "POST", { id: "spoof", name: "接入组", members: ["dev"] });
    assert.equal(created.status, 201); const group = await created.json() as { id: string }; assert.notEqual(group.id, "spoof");
    const conflict = await call("/pl-groups", "POST", { name: "第二组", members: ["dev"] });
    assert.equal(conflict.status, 400);
    assert.match((await conflict.json() as { error: string }).error, /dev.*已属于.*接入组/);
    assert.equal((await call("/pl-groups", "POST", { name: "第二组", members: [] })).status, 201);
    assert.equal((await call("/repository-owners", "PUT", { repository, owner: "dev" })).status, 400);
    assert.equal((await call("/repository-owners", "PUT", { module_id: "access", repository, owner: "dev" })).status, 200);
    assert.equal((await call("/repository-owners", "PUT", { module_id: "device", repository, owner: "admin" })).status, 200);
    assert.equal((await call("/repository-owners", "PUT", { module_id: "access", repository, owner: "missing" })).status, 400);
    const saved = await (await call("/repository-owners")).json() as { owners: Array<{ module_id: string; owner: string }> };
    assert.equal(saved.owners.find(row => row.module_id === "access")?.owner, "dev");
    assert.equal(saved.owners.find(row => row.module_id === "device")?.owner, "admin");
    assert.equal((await call(`/pl-groups/${group.id}`, "PUT", { name: "新组名", members: [] })).status, 200);
    const download = await call("/pl-groups/export"); assert.equal(download.status, 200);
    assert.match(download.headers.get("content-type")!, /spreadsheetml.sheet/); assert.match(download.headers.get("content-disposition")!, /attachment/);
    assert.ok(unzip(Buffer.from(await download.arrayBuffer())).has("xl/workbook.xml"));
    assert.equal((await call(`/pl-groups/${group.id}`, "DELETE")).status, 200);
    assert.equal(listPlGroups(dir).length, 1);
    assert.equal((await call("/business-modules/access", "PUT", { owner: "admin" })).status, 200);
    assert.equal((await call("/business-modules/access", "PUT", { owner: "unknown" })).status, 400);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); rmSync(dir, { recursive: true, force: true }); }
});
