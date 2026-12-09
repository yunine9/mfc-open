import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { FileText, Maximize2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "./markdown";

/** 需求正文编辑：卡片内直接编辑；全屏时左侧编辑、右侧实时 Markdown。
 *  全屏只放大同一份草稿，提交仍用外层表单里的 value。 */
export function RequirementEditor({
  id,
  value,
  onChange,
  disabled = false,
  required = false,
  placeholder,
  children,
  bare = false,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  /** 需求资料上传等附属动作，跟在编辑器底部，避免另起一张割裂的卡。 */
  children?: ReactNode;
  /** 外层已经是带边框的卡片时不再套第二层。 */
  bare?: boolean;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  const previewBody = value.trim()
    ? <Markdown text={value} />
    : <p className="m-0 text-sm text-muted-foreground">还没有填写需求内容。</p>;

  return <>
    <div className={`${bare ? "overflow-hidden rounded-md" : "overflow-hidden rounded-lg border border-[color-mix(in_srgb,var(--accent)_22%,var(--line))] bg-[color-mix(in_srgb,var(--accent-soft)_20%,var(--surface))] transition-[border-color,box-shadow] focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10"}${className ? ` ${className}` : ""}`}>
      <Textarea id={id} value={value} required={required} disabled={disabled}
        placeholder={placeholder} rows={6}
        className="min-h-[150px] flex-1 resize-none border-0 bg-transparent px-4 py-3 shadow-none focus-visible:ring-0"
        onChange={(event) => onChange(event.target.value)} />
      <div className="flex items-center justify-between border-t border-line/70 bg-surface-2/40 px-2 py-1">
        <span className="inline-flex items-center gap-1 text-[11px] text-faint">
          <FileText aria-hidden className="size-3" /> Markdown
        </span>
        <Button type="button" variant="ghost" size="xs" disabled={disabled}
          aria-label="全屏编辑需求内容"
          className="h-7 gap-1 px-1.5 text-xs text-muted-foreground"
          onClick={() => setExpanded(true)}>
          <Maximize2 aria-hidden className="size-3" /> 全屏
        </Button>
      </div>
      {children && <div className="border-t border-line/70">{children}</div>}
    </div>

    {expanded && createPortal(
      <div className="fixed inset-0 z-(--z-modal) flex flex-col overflow-hidden bg-(--page)" role="dialog"
        aria-modal="true" aria-label="编辑需求内容">
        <header className="flex min-h-14 items-center justify-between gap-4 border-b border-line bg-surface px-6">
          <div className="grid gap-0.5">
            <strong className="text-sm text-text-strong">需求说明</strong>
            <span className="text-xs text-muted-foreground">左侧编辑，右侧按 Markdown 实时渲染</span>
          </div>
          <Button type="button" size="sm" onClick={() => setExpanded(false)}>完成</Button>
        </header>
        <main className="grid min-h-0 flex-1 grid-cols-2 gap-4 p-4 max-[1000px]:grid-cols-1">
          <Textarea id={`${id}-full`} value={value} disabled={disabled} placeholder={placeholder}
            className="h-full min-h-0 resize-none rounded-lg border-line bg-surface p-4 font-mono text-sm"
            onChange={(event) => onChange(event.target.value)} />
          <div className="min-h-0 overflow-auto rounded-lg border border-line bg-surface px-6 py-5">
            {previewBody}
          </div>
        </main>
      </div>,
      document.body,
    )}
  </>;
}
