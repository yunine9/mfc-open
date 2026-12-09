import type { PersonIdentity } from "./api";

export function configurationPeople(people: PersonIdentity[], selected: string[]) {
  return [...people, ...selected.filter(username => !people.some(person => person.username === username))
    .map(username => ({ username, detail: "已配置账号" }))];
}
export function PersonName({ username, people }: { username?: string; people: PersonIdentity[] }) {
  if (!username) return <span className="text-sm text-attention">未配置</span>;
  const name = people.find(person => person.username === username)?.display_name;
  return <span className="inline-flex min-w-0 flex-col break-words"><span>{name || username}</span>
    {name && <span className="text-xs text-muted-foreground">{username}</span>}</span>;
}
