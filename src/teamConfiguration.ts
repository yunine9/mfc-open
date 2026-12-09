import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { durableWriteFileSync } from "./durableWrite.ts";
import { listBusinessModules } from "./businessModuleLibrary.ts";
import { resolveBusinessModuleId } from "./businessModuleIdentity.ts";
import { repositoryIdentity } from "./knowledgeAssetModel.ts";
import { createXlsxWorkbook } from "./xlsxWorkbook.ts";
import { modulesForPlGroup, plGroupsForOwner, type PlGroup, type RepositoryOwner } from "./teamConfigurationTypes.ts";

interface TeamConfiguration { groups: PlGroup[]; repository_owners: RepositoryOwner[] }
type StoredRepositoryOwner = Omit<RepositoryOwner, "module_id"> & { module_id?: string };
export interface ConfigurationPerson { username: string; display_name?: string }
const file = (dir: string) => join(dir, "team-configuration.json");
const accountPattern = /^[A-Za-z0-9._-]{2,48}$/;
const stringList = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string" && !!item.trim());
const ownerKey = (row: StoredRepositoryOwner) => JSON.stringify([row.module_id ?? "", repositoryIdentity(row.repository)]);

function read(dir: string): TeamConfiguration {
  if (!existsSync(file(dir))) return { groups: [], repository_owners: [] };
  const config: { groups: PlGroup[]; repository_owners: StoredRepositoryOwner[] } = JSON.parse(readFileSync(file(dir), "utf8"));
  if (!config || !Array.isArray(config.groups) || !Array.isArray(config.repository_owners)
    || config.groups.some(group => !group || typeof group.id !== "string" || !group.id || typeof group.name !== "string" || !group.name.trim()
      || !stringList(group.members) || typeof group.updated_by !== "string" || !Number.isFinite(Date.parse(group.updated_at)))
    || config.repository_owners.some(row => !row || typeof row.repository !== "string" || !row.repository.trim() || typeof row.owner !== "string" || !accountPattern.test(row.owner)
      || (row.module_id !== undefined && (typeof row.module_id !== "string" || !row.module_id.trim())))
    || new Set(config.groups.map(group => group.id)).size !== config.groups.length
    || new Set(config.repository_owners.map(ownerKey)).size !== config.repository_owners.length) {
    throw new Error("团队配置文件格式错误，请修复 team-configuration.json 后重试");
  }
  const owners = new Map<string, RepositoryOwner>();
  // 旧版全局 Owner 按当前模块展开；后续保存只修改指定模块中的仓。
  const legacy = config.repository_owners.filter(row => row.module_id === undefined);
  if (legacy.length) for (const module of listBusinessModules(dir).modules) {
    for (const row of legacy) if (module.repositories.some(repo => repositoryIdentity(repo) === repositoryIdentity(row.repository))) {
      const scoped = { ...row, module_id: module.id };
      owners.set(ownerKey(scoped), scoped);
    }
  }
  const scoped = config.repository_owners.filter(row => row.module_id !== undefined)
    .map(row => ({ row, module_id: resolveBusinessModuleId(dir, row.module_id!) }))
    // 模块合并时优先保留目标模块已配置的 Owner。
    .sort((a, b) => Number(a.module_id === a.row.module_id) - Number(b.module_id === b.row.module_id));
  for (const { row, module_id } of scoped) {
    const owner = { ...row, module_id };
    owners.set(ownerKey(owner), owner);
  }
  return { groups: config.groups.map(({ id, name, members, updated_at, updated_by }) => ({ id, name, members, updated_at, updated_by })),
    repository_owners: [...owners.values()] };
}
function write(dir: string, config: TeamConfiguration): void {
  durableWriteFileSync(file(dir), JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
}
function values(input: unknown, label: string): string[] {
  if (!Array.isArray(input) || input.length > 5000 || input.some(value => typeof value !== "string" || !value.trim() || value.length > 100)) throw new Error(`${label}必须是有效的列表`);
  return [...new Set(input.map(value => value.trim()))];
}
function assertPerson(username: string, people: ConfigurationPerson[]): void {
  if (!accountPattern.test(username) || !people.some(person => person.username === username)) throw new Error(`人员账号 ${username} 不存在，请刷新后重新选择`);
}
export function listPlGroups(dir: string): PlGroup[] {
  return read(dir).groups.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
}
export function savePlGroup(dir: string, id: string | undefined, input: Record<string, unknown>, people: ConfigurationPerson[], operator: string): PlGroup {
  const config = read(dir);
  const old = id ? config.groups.find(group => group.id === id) : undefined;
  if (id && !old) throw new Error("PL 组已不存在，请刷新列表");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) throw new Error("PL 组名称必填，最多 80 字符");
  if (config.groups.some(group => group.id !== id && group.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error("PL 组名称已存在");
  const members = values(input.members, "组成员");
  for (const username of members) {
    // 已配置但后来移除的平台账号可保留；新增人员必须来自当前人员列表。
    if (!old?.members.includes(username)) assertPerson(username, people);
    const otherGroup = config.groups.find(group => group.id !== id && group.members.includes(username));
    if (otherGroup) {
      const displayName = people.find(person => person.username === username)?.display_name?.trim();
      const person = displayName ? `${displayName}（${username}）` : username;
      throw new Error(`${person}已属于「${otherGroup.name}」，请先从该组移除`);
    }
  }
  const group: PlGroup = { id: old?.id ?? randomUUID(), name, members, updated_at: new Date().toISOString(), updated_by: operator };
  config.groups = old ? config.groups.map(row => row.id === id ? group : row) : [...config.groups, group];
  write(dir, config);
  return group;
}
export function deletePlGroup(dir: string, id: string): void {
  const config = read(dir);
  if (!config.groups.some(group => group.id === id)) throw new Error("PL 组已不存在，请刷新列表");
  config.groups = config.groups.filter(group => group.id !== id);
  write(dir, config);
}
export function listRepositoryOwners(dir: string): RepositoryOwner[] { return read(dir).repository_owners; }
export function saveRepositoryOwner(dir: string, input: Record<string, unknown>, people: ConfigurationPerson[]): RepositoryOwner {
  if (typeof input.module_id !== "string" || !input.module_id.trim()) throw new Error("请选择业务模块后配置代码仓 Owner");
  const module_id = resolveBusinessModuleId(dir, input.module_id.trim());
  const repository = typeof input.repository === "string" ? input.repository.trim() : "";
  const owner = typeof input.owner === "string" ? input.owner.trim() : "";
  const identity = repositoryIdentity(repository);
  const module = listBusinessModules(dir).modules.find(module => module.id === module_id);
  if (!identity || !module?.repositories.some(repo => repositoryIdentity(repo) === identity)) throw new Error("代码仓未关联到该业务模块，请刷新列表");
  const row = { module_id, repository, owner };
  const config = read(dir), old = config.repository_owners.find(item => ownerKey(item) === ownerKey(row));
  if (old?.owner !== owner) assertPerson(owner, people);
  config.repository_owners = [...config.repository_owners.filter(item => ownerKey(item) !== ownerKey(row)), row];
  write(dir, config);
  return row;
}

export function exportPlGroups(dir: string, people: ConfigurationPerson[]): Buffer {
  const groups = listPlGroups(dir), owners = listRepositoryOwners(dir);
  const modules = listBusinessModules(dir).modules;
  const name = (username?: string) => username ? people.find(person => person.username === username)?.display_name || username : "未配置";
  const label = (username: string) => name(username) === username ? username : `${name(username)}（${username}）`;
  const groupNames = (owner?: string) => plGroupsForOwner(groups, owner).map(group => group.name).join("、") || "未关联";
  const responsibilities = modules.flatMap(module => {
    return (module.repositories.length ? module.repositories : [""]).map(repository => {
      const owner = owners.find(row => row.module_id === module.id && repositoryIdentity(row.repository) === repositoryIdentity(repository))?.owner;
      return [module.name, name(module.owner), module.owner, groupNames(module.owner), repository, name(owner), owner ?? "", groupNames(owner)];
    });
  });
  return createXlsxWorkbook([
    { name: "PL 组总览", headers: ["PL 组", "业务模块", "看护代码仓", "组成员", "人数"], widths: [28, 48, 80, 70, 10],
      rows: groups.map(group => [group.name, modulesForPlGroup(group, modules).map(module => module.name).join("、") || "未关联",
        responsibilities.filter(row => row[6] && group.members.includes(row[6])).map(row => `${row[0]} / ${row[4]}`).join("\n") || "未关联",
        group.members.map(label).join("、") || "未配置", group.members.length]) },
    { name: "业务与代码仓", headers: ["业务模块", "模块 Owner", "模块 Owner 账号", "模块 PL 组", "代码仓", "代码仓 Owner", "代码仓 Owner 账号", "代码仓 PL 组"], widths: [28, 20, 24, 36, 70, 20, 24, 36], rows: responsibilities },
    { name: "人员明细", headers: ["PL 组", "姓名", "账号"], widths: [28, 22, 28],
      rows: groups.flatMap(group => group.members.length ? group.members.map(username => [group.name, name(username), username]) : [[group.name, "未配置", ""]]) },
  ]);
}
