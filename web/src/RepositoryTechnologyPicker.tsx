import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  resolveRepositoryProfiles,
  saveRepositoryProfile,
  type RepositoryProfile,
} from "./api";
import { KnowledgeLanguagePicker } from "./KnowledgeLanguages";
import { useTechnologyStacks } from "./useTechnologyStacks";
import { technologyStackLabel } from "./technologyStacks";
import { Alert } from "@/components/Alert";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";

export interface RepositoryTechnologyDraft {
  repository: string;
  technologies: string[];
  confirmed: boolean;
  remembered?: boolean;
}

function label(repository: string): string {
  try {
    const url = new URL(repository);
    return `${url.host}${decodeURIComponent(url.pathname)}`.replace(/\/+$/, "").replace(/\.git$/i, "");
  } catch {
    return repository.replace(/^[^@]+@([^:]+):/, "$1/").replace(/\/+$/, "").replace(/\.git$/i, "");
  }
}

function identity(repository: string): string {
  return repository.trim().replace(/\/+$/, "").replace(/\.git$/i, "")
    .toLowerCase();
}

export function RepositoryTechnologyPicker({ repositories, value, onChange, boundRepositories, actions }: {
  repositories: string[];
  value: RepositoryTechnologyDraft[];
  onChange: (value: RepositoryTechnologyDraft[]) => void;
  boundRepositories?: string[];
  actions?: ReactNode;
}) {
  const catalog = useTechnologyStacks();
  const [loading, setLoading] = useState(false);
  const [openRepository, setOpenRepository] = useState<string>();
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const saveQueue = useRef(Promise.resolve());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [error, setError] = useState("");
  const normalized = repositories.map((item) => item.trim()).filter(Boolean);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!normalized.length) { onChange([]); return; }
    let alive = true;
    const timer = window.setTimeout(() => {
      setLoading(true); setError("");
      void resolveRepositoryProfiles(normalized).then((items) => {
        if (!alive) return;
        const local = new Map(valueRef.current.map((item) =>
          [identity(item.repository), item]));
        const resolved = new Map(items.map((item) =>
          [identity(item.repository), item]));
        onChange(normalized.map((repository) => {
          const current = local.get(identity(repository));
          const item = resolved.get(identity(repository));
          // 草稿代表“本单已经采用”的选择，优先级高于团队画像回填。
          // 特别是 remembered=false（保存失败）不能在重挂载后被抹掉。
          if (current) return {
            ...current,
            repository: item?.repository ?? repository,
            technologies: [...current.technologies],
            confirmed: current.technologies.length > 0,
          };
          return {
            repository: item?.repository ?? repository,
            technologies: item?.profile?.technologies ?? [],
            confirmed: (item?.profile?.technologies?.length ?? 0) > 0,
            remembered: !!item?.profile
              && (item.profile.technologies?.length ?? 0) > 0,
          };
        }));
      }).catch((reason) => {
        if (!alive) return;
        // 读不到历史记忆时仍可在本页完成当前选择；保存失败也不挡本单。
        setError(reason instanceof Error ? reason.message : "仓库技术画像读取失败");
        const local = new Map(valueRef.current.map((item) =>
          [identity(item.repository), item]));
        onChange(normalized.map((repository) => {
          const current = local.get(identity(repository));
          return current ? { ...current, repository,
            technologies: [...current.technologies], confirmed: current.technologies.length > 0 }
            : { repository, technologies: [], confirmed: false };
        }));
      }).finally(() => { if (alive) setLoading(false); });
    }, 350);
    return () => { alive = false; window.clearTimeout(timer); };
    // 仓库列表变化才重新解析；value 由用户编辑，不能触发回填覆盖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(normalized)]);

  const choose = useCallback((item: RepositoryTechnologyDraft, technologies: string[]) => {
    const existing = valueRef.current.find(current => current.repository === item.repository);
    if (!existing || JSON.stringify(existing.technologies) === JSON.stringify(technologies)) return;
    const next = valueRef.current.map(current => current.repository === item.repository
      ? { ...current, technologies, confirmed: technologies.length > 0, remembered: false }
      : current);
    valueRef.current = next;
    onChange(next);
    setError("");
    // 选择立即用于本单；记忆串行保存，避免快速多选时旧请求覆盖新选择。
    if (!technologies.length) return;
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        await saveRepositoryProfile({ repository: item.repository, technologies, confirmed: true });
        if (!mounted.current) return;
        const current = valueRef.current.find(row => row.repository === item.repository);
        if (JSON.stringify(current?.technologies) !== JSON.stringify(technologies)) return;
        const remembered = valueRef.current.map(row => row.repository === item.repository
          ? { ...row, remembered: true } : row);
        valueRef.current = remembered;
        onChange(remembered);
      } catch {
        if (mounted.current) setError("技术栈记忆暂未保存；本单仍采用你刚选的结果，不影响发起任务。");
      }
    });
  }, [onChange]);

  useEffect(() => {
    // 弹层未打开时也清理配置中心删除的技术栈；停用项仍保留已有选择。
    const keep = (id: string) => !catalog.deletedIds.includes(id)
      && (!catalog.loaded || !!catalog.error || id === "agnostic" || catalog.stacks.some(stack => stack.id === id));
    for (const item of valueRef.current) {
      if (item.technologies.some(id => !keep(id))) choose(item, item.technologies.filter(keep));
    }
  }, [value, catalog.stacks, catalog.loaded, catalog.error, catalog.deletedIds, choose]);

  if (!normalized.length && !actions) return null;
  const drafts = new Map(value.map(item => [identity(item.repository), item]));
  const bound = new Set(boundRepositories?.map(identity));
  const missing = normalized.filter(repository => !drafts.get(identity(repository))?.technologies.length).length;
  const pending = normalized.some(repository => !drafts.has(identity(repository)));
  return <section className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" aria-label="代码仓与技术栈">
    <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <strong className="text-sm text-text-strong">代码仓与技术栈</strong>
        <span className="text-xs text-muted-foreground">{normalized.length} 个</span>
        <span role="status" className={`text-xs ${missing && !pending ? "font-medium text-danger" : "text-muted-foreground"}`}>
          {!normalized.length ? "尚无代码仓" : loading || pending ? "读取中…" : missing ? `${missing} 个待选技术栈` : "全部已选"}
        </span>
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
    {error && <Alert variant="warning" role="status" className="m-2">{error}</Alert>}
    <ul className="m-0 max-h-60 list-none divide-y divide-line overflow-y-auto p-0" aria-label="代码仓技术栈列表">
      {normalized.map(repository => {
        const item = drafts.get(identity(repository));
        const summary = item?.technologies.map(id => technologyStackLabel(id, catalog.stacks)).join("、");
        const repositoryLabel = label(repository);
        const segments = repositoryLabel.split("/");
        const repositoryName = segments.pop() || repositoryLabel;
        const namespace = segments.join("/");
        const close = () => {
          setOpenRepository(undefined);
          triggers.current.get(repository)?.focus();
        };
        return <li key={repository} className="grid grid-cols-[minmax(0,1fr)_minmax(150px,0.75fr)] items-center gap-3 px-3 py-2">
          <div className="flex min-w-0 flex-col" title={repository}>
              <strong className="truncate text-sm font-medium text-text">{repositoryName}</strong>
            <span className="flex min-w-0 items-center gap-1.5">
              {namespace && <span className="truncate text-xs text-muted-foreground">{namespace}</span>}
            {boundRepositories && <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs ${bound.has(identity(repository)) ? "bg-surface-2 text-muted-foreground" : "bg-primary/10 text-primary"}`}>
              {bound.has(identity(repository)) ? "模块绑定" : "本单补充"}
            </span>}
            </span>
          </div>
          <Popover open={openRepository === repository} onOpenChange={open => setOpenRepository(current =>
            open ? repository : current === repository ? undefined : current)}>
            <PopoverTrigger render={<button type="button" disabled={!item}
              ref={element => { if (element) triggers.current.set(repository, element); else triggers.current.delete(repository); }}
              aria-label={`选择 ${repositoryLabel} 的技术栈`} aria-invalid={item && !summary ? true : undefined}
              title={summary || (item ? "请选择 · 必填" : "读取中…")}
              className={`flex min-w-0 items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-sm transition-colors disabled:opacity-50 ${item && !summary ? "border-danger/40 bg-danger/5 text-danger" : "border-line bg-surface text-text hover:border-primary"}`}>
              <span className="truncate">{summary || (item ? "请选择 · 必填" : "读取中…")}</span>
              <ChevronDown className="size-3.5 shrink-0" aria-hidden />
            </button>} />
            <PopoverContent align="end" className="tw-root w-96 gap-3 p-3" aria-label={`${repositoryLabel} 的技术栈`} finalFocus
              onKeyDown={event => {
                if (event.key !== "Escape") return;
                event.preventDefault(); event.stopPropagation(); close();
              }}>
              <PopoverTitle className="truncate" title={repository}>{repositoryName} 的技术栈</PopoverTitle>
              <div className="max-h-60 overflow-y-auto">
                {item && <KnowledgeLanguagePicker value={item.technologies} includeAgnostic={false}
                  onChange={technologies => choose(item, technologies)} />}
              </div>
              <div className="flex justify-end border-t border-line pt-2">
                <button type="button" className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium text-text hover:border-primary"
                  onClick={close}>完成</button>
              </div>
            </PopoverContent>
          </Popover>
        </li>;
      })}
    </ul>
  </section>;
}

export function asRepositoryProfiles(
  drafts: RepositoryTechnologyDraft[],
): Array<Pick<RepositoryProfile, "repository" | "technologies" | "confirmed">> {
  return drafts.filter((item) => item.confirmed && item.technologies.length)
    .map((item) => ({
    repository: item.repository,
    technologies: item.technologies,
    confirmed: true,
  }));
}
