import { useEffect, useState, type FormEvent } from "react";
import {
  createTask,
  type AuthUser,
  type TaskSummary,
} from "./api";
import { RequirementEditor } from "./RequirementEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Draft = { title: string; requirement: string; repo: string; baseline: string };

function loadDraft(key: string): Draft {
  const empty = { title: "", requirement: "", repo: "", baseline: "" };
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved) return empty;
    return { title: saved.title || "", requirement: saved.requirement || "",
      repo: saved.repo || saved.supplementalRepos?.[0] || saved.repos?.[0] || "", baseline: saved.baseline || "" };
  } catch { return empty; }
}

export function LaunchWorkspace({ session, onCreated, onClose }: {
  session: AuthUser;
  onCreated: (task: TaskSummary) => void | Promise<void>;
  onClose: () => void;
}) {
  const key = "mae-flow:launch:draft:" + session.username;
  const [draft, setDraft] = useState(() => loadDraft(key));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(draft)); } catch { /* 浏览器可能关闭了存储。 */ }
  }, [key, draft]);
  const set = (field: keyof Draft, value: string) => setDraft(current => ({ ...current, [field]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const task = await createTask(draft.requirement.trim(), session.username, {
        title: draft.title.trim(), repo: draft.repo.trim(), baseline: draft.baseline.trim() || undefined,
      });
      try { localStorage.removeItem(key); } catch { /* 可继续打开已创建的任务。 */ }
      await onCreated(task);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "创建任务失败");
    } finally { setSubmitting(false); }
  }
  return <section className="fixed inset-0 z-50 flex flex-col bg-(--canvas)" role="dialog" aria-modal="true" aria-labelledby="launch-title">
    <header className="ws-head"><Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>取消</Button>
      <strong id="launch-title">创建交付任务</strong></header>
    <main className="min-h-0 flex-1 overflow-y-auto px-8 py-9">
      <form className="mx-auto grid w-full max-w-4xl gap-5 rounded-xl border border-line bg-surface p-8" onSubmit={submit}>
        <label className="grid gap-2 text-sm font-semibold">任务名称
          <Input value={draft.title} maxLength={80} autoFocus required placeholder="例如：修复通知模板变量缺失" onChange={e => set("title", e.target.value)} /></label>
        <div className="grid gap-2"><label className="text-sm font-semibold" htmlFor="launch-requirement">需求说明</label>
          <RequirementEditor id="launch-requirement" value={draft.requirement} onChange={value => set("requirement", value)}
            required disabled={submitting} placeholder="描述目标和验收标准" /></div>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <label className="grid gap-2 text-sm font-semibold">交付代码仓
            <Input id="launch-git-repo" value={draft.repo} required spellCheck={false} onChange={e => set("repo", e.target.value)} placeholder="本地 Git 仓库绝对路径或 HTTPS 地址" /></label>
          <label className="grid gap-2 text-sm font-semibold">基线分支（可选）
            <Input value={draft.baseline} spellCheck={false} onChange={e => set("baseline", e.target.value)} placeholder="仓库默认分支" /></label>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end"><Button type="submit" disabled={submitting || !draft.title.trim() || !draft.requirement.trim() || !draft.repo.trim()}>
          {submitting ? "正在创建" : "确认发起"}</Button></div>
      </form>
    </main>
  </section>;
}
