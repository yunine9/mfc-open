export interface PlGroup {
  id: string;
  name: string;
  members: string[];
  updated_at: string;
  updated_by: string;
}

export interface RepositoryOwner {
  module_id: string;
  repository: string;
  owner: string;
}

export interface PlGroupInput {
  name: string;
  members: string[];
}

export interface PlGroupModule { id: string; name: string; owner: string }

export function effectivePlGroups(groups: readonly PlGroup[]): PlGroup[] {
  const latest = [...groups].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at) || a.id.localeCompare(b.id));
  const groupIdByAccount = new Map<string, string>();
  // 旧配置允许一人多组，保留原配置供编辑，统计只取最后更新的一组。
  for (const group of latest) for (const account of group.members) {
    if (!groupIdByAccount.has(account)) groupIdByAccount.set(account, group.id);
  }
  return groups.map(group => ({ ...group,
    members: [...new Set(group.members)].filter(account => groupIdByAccount.get(account) === group.id),
  }));
}

function ownsModule(group: PlGroup, owner?: string): boolean {
  return !!owner && group.members.includes(owner);
}

export function modulesForPlGroup<T extends PlGroupModule>(group: PlGroup, modules: readonly T[]): T[] {
  return modules.filter(module => ownsModule(group, module.owner));
}

export function plGroupsForOwner(groups: readonly PlGroup[], owner?: string): PlGroup[] {
  return groups.filter(group => ownsModule(group, owner));
}
