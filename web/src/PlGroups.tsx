import { useEffect, useState } from "react";
import { modulesForPlGroup } from "../../src/teamConfigurationTypes";
import { getBusinessModules, getPlGroups, listPeople, savePlGroup, deletePlGroup, downloadPlGroups,
  type BusinessModule, type PlGroup, type PlGroupInput, type PersonIdentity } from "./api";
import { UserPicker } from "./UserPicker";
import { configurationPeople } from "./ConfigurationPeople";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { confirmDialog } from "./ConfirmDialog";

const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const PAGE_SIZE = 10;
export function PlGroups() {
  const [groups, setGroups] = useState<PlGroup[]>([]), [modules, setModules] = useState<BusinessModule[]>([]);
  const [people, setPeople] = useState<PersonIdentity[]>([]);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [exporting, setExporting] = useState(false);
  const [error, setError] = useState(""), [editError, setEditError] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<PlGroupInput & { id?: string }>();
  const [notice, setNotice] = useState("");
  async function refresh() {
    setLoading(true); setError("");
    try {
      const [rows, catalog, members] = await Promise.all([getPlGroups(), getBusinessModules(), listPeople()]);
      setGroups(rows); setModules(catalog.modules); setPeople(members.length ? members : [{ username: "local", display_name: "本地用户" }]);
      if (catalog.warnings.length) setError(catalog.warnings.join("；"));
    } catch (error) { setError(message(error)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);
  const groupModules = (group: PlGroup) => modulesForPlGroup(group, modules);
  const personName = (id: string) => people.find(person => person.username === id)?.display_name || id;
  const filtered = groups.filter(group => [group.name, ...groupModules(group).map(module => module.name), ...group.members.flatMap(id => [personName(id), id])]
    .join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)), current = Math.min(page, pages);
  const memberOptions = edit && configurationPeople(people, edit.members).map(person => {
    const otherGroup = groups.find(group => group.id !== edit.id && group.members.includes(person.username));
    return otherGroup ? { ...person, detail: otherGroup.name, disabled: !edit.members.includes(person.username) } : person;
  });
  const open = (group?: PlGroup) => { setEditError(""); setEdit(group
    ? { id: group.id, name: group.name, members: [...group.members] }
    : { name: "", members: [] }); };
  async function save() {
    if (!edit) return;
    setBusy(true); setEditError("");
    try { await savePlGroup({ name: edit.name, members: edit.members }, edit.id); setEdit(undefined); setNotice("PL 组已保存"); await refresh(); }
    catch (error) { setEditError(message(error)); }
    finally { setBusy(false); }
  }
  async function remove(group: PlGroup) {
    if (!await confirmDialog({ title: `删除「${group.name}」？`, message: "将移除该 PL 组及其关联，业务模块、代码仓和人员账号保留。", confirmLabel: "删除" })) return;
    setBusy(true); setError("");
    try { await deletePlGroup(group.id); setNotice("PL 组已删除"); await refresh(); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  async function download() {
    setExporting(true); setError(""); setNotice("");
    try {
      const url = URL.createObjectURL(await downloadPlGroups());
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "PL组配置.xlsx";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setNotice("已导出全部 PL 组");
    }
    catch (error) { setError(message(error)); }
    finally { setExporting(false); }
  }
  return <div className="rounded-xl border border-line bg-surface p-5 shadow-sm">
    <div className="mb-5 flex items-center gap-3">
      <Input className="max-w-md" aria-label="搜索 PL 组" placeholder="搜索 PL 组、业务模块、人员" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} />
      <Button variant="outline" disabled={loading || busy} onClick={() => void refresh()}>刷新</Button>
      <Button className="ml-auto" variant="outline" disabled={loading || exporting || !groups.length} onClick={() => void download()}>{exporting ? "正在导出…" : "导出全部"}</Button>
      <Button disabled={loading || busy} onClick={() => open()}>＋ 新增 PL 组</Button>
    </div>
    {error && <p role="alert" className="mb-3 text-danger">{error}</p>}
    {notice && <p role="status" className="mb-3 text-sm text-muted-foreground">{notice}</p>}
    <table className="w-full table-fixed text-left text-base" aria-label="PL 组列表">
      <thead className="border-y border-line bg-surface-2"><tr><th className="w-1/5 p-4 font-medium">PL 组名称</th><th className="p-4 font-medium">业务模块</th><th className="p-4 font-medium">组成员</th><th className="w-36 p-4 font-medium">操作</th></tr></thead>
      <tbody>{!loading && filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map(group => <tr key={group.id} className="border-b border-line">
        <td className="p-4 break-words font-medium">{group.name}</td>
        <td className="p-4"><div className="flex flex-wrap gap-1.5">{groupModules(group).length ? groupModules(group).map(module => <span key={module.id} className="rounded bg-surface-2 px-2 py-1 text-sm break-words">{module.name}</span>) : <span className="text-sm text-attention">未关联</span>}</div></td>
        <td className="p-4"><div className="flex flex-wrap gap-1.5">{group.members.length ? group.members.map(id => <span key={id} title={id} className="rounded bg-surface-2 px-2 py-1 text-sm break-words">{personName(id)}</span>) : <span className="text-sm text-attention">未配置</span>}</div></td>
        <td className="p-4"><div className="flex gap-1"><Button size="sm" variant="outline" disabled={busy} aria-label={`编辑 ${group.name}`} onClick={() => open(group)}>编辑</Button><Button size="sm" variant="ghost" disabled={busy} aria-label={`删除 ${group.name}`} onClick={() => void remove(group)}>删除</Button></div></td>
      </tr>)}</tbody>
    </table>
    {(loading || !filtered.length) && <p className="p-10 text-center text-muted-foreground">{loading ? "正在读取配置…" : query ? "没有匹配项" : "暂无 PL 组"}</p>}
    <footer className="mt-5 flex items-center justify-between text-sm text-muted-foreground"><span>共 {filtered.length} 个 PL 组</span><div className="flex items-center gap-3"><Button size="sm" variant="outline" disabled={current <= 1} onClick={() => setPage(current - 1)}>上一页</Button><span>{current} / {pages}</span><Button size="sm" variant="outline" disabled={current >= pages} onClick={() => setPage(current + 1)}>下一页</Button></div></footer>
    <Dialog open={!!edit} onOpenChange={value => { if (!value && !busy) setEdit(undefined); }}>
      <DialogContent className="tw-root w-[640px] sm:max-w-[640px] max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{edit?.id ? "编辑 PL 组" : "新增 PL 组"}</DialogTitle></DialogHeader>
        {edit && <form className="grid gap-5 text-base" onSubmit={event => { event.preventDefault(); void save(); }}>
          <label className="grid gap-2">PL 组名称<Input required maxLength={80} disabled={busy} value={edit.name} onChange={event => setEdit({ ...edit, name: event.target.value })} /></label>
          <fieldset className="grid min-w-0 gap-3"><legend className="mb-2 font-medium">组成员</legend>
            <UserPicker multiple wrapSelection ariaLabel="选择 PL 组成员" options={memberOptions ?? []} value={edit.members}
              emptyLabel="选择组成员" placeholder="搜索姓名或账号" disabled={busy} onChange={members => setEdit({ ...edit, members })} />
          </fieldset>
          {editError && <p role="alert" className="text-danger">{editError}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setEdit(undefined)}>取消</Button><Button type="submit" disabled={busy || !edit.name.trim()}>{busy ? "保存中…" : "保存"}</Button></div>
        </form>}
      </DialogContent>
    </Dialog>
  </div>;
}
