import { useState } from "react";
import { changeTaskOwner, listPeople, type PersonIdentity, type TaskSummary } from "./api";
import { PersonName } from "./People";
import { UserPicker } from "./UserPicker";
import { Button } from "@/components/ui/button";

export function TaskOwner({ task, onChanged }: { task: TaskSummary; onChanged?: () => void }) {
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<PersonIdentity[]>([]);
  const [selected, setSelected] = useState(""), [error, setError] = useState("");
  const account = task.luban_account;
  async function open() {
    setBusy(true); setError(""); setSelected(account ?? "");
    try { setPeople(await listPeople()); setEditing(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setError("");
    try {
      await changeTaskOwner(task.id, selected);
      setEditing(false); onChanged?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  return <section aria-label="任务责任人" className="mb-5 rounded-lg border border-line p-4">
    <div className="flex items-center gap-3"><span className="text-muted-foreground">责任人</span><PersonName account={account} />
      {!editing && <Button className="ml-auto" variant="outline" size="sm" disabled={busy} onClick={() => void open()}>{busy ? "正在加载…" : "变更责任人"}</Button>}
    </div>
    {editing && <form className="mt-3 flex items-center gap-3" onSubmit={event => { event.preventDefault(); void save(); }}>
      <div className="min-w-0 flex-1"><UserPicker ariaLabel="选择任务责任人" value={selected} disabled={busy}
        options={people}
        emptyLabel="选择责任人" onChange={setSelected} /></div>
      <Button type="submit" disabled={busy || !selected || selected === account}>{busy ? "保存中…" : "保存"}</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => { setEditing(false); setError(""); }}>取消</Button>
    </form>}
    {error && <p className="mb-0 mt-3 text-sm text-danger" role="alert">{error}</p>}
  </section>;
}
