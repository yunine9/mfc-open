import { useEffect, useId, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getDtsRegistrationCandidates, type DtsRegistrationCandidate } from "../api";

interface DtsRegistrationPickerProps {
  ticket: string;
  account: string;
  moduleId?: string;
  disabled: boolean;
  selected?: DtsRegistrationCandidate;
  error?: string;
  onChange: (selection: DtsRegistrationCandidate | undefined) => void;
}

export function DtsRegistrationPicker({
  ticket, account, moduleId, disabled, selected, error, onChange,
}: DtsRegistrationPickerProps) {
  const [open, setOpen] = useState(false);
  const [registrations, setRegistrations] = useState<DtsRegistrationCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const errorId = useId();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    getDtsRegistrationCandidates(ticket, account, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setRegistrations(result.registrations);
        setLoading(false);
      },
      (reason) => {
        if (controller.signal.aborted) return;
        setLoadError(reason instanceof Error ? reason.message : "登记列表暂时无法加载");
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [open, ticket, account, moduleId]);

  function pick(selection?: DtsRegistrationCandidate) {
    onChange(selection);
    setOpen(false);
  }

  return <div>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button type="button" variant="outline" size="sm" disabled={disabled}
          className="w-full justify-between"
          aria-label={`${ticket} 接续登记`} aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          title={selected?.title} />}>
        <span className="min-w-0 truncate">{selected?.title ?? "选择登记"}</span>
        <ChevronDown data-icon="inline-end" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="tw-root w-80 gap-0 p-0">
        <Command>
          <CommandInput autoFocus placeholder="搜索登记" aria-label="搜索登记" />
          <CommandList aria-label="待接续登记">
            {!loading && !loadError && <CommandEmpty>没有匹配的登记</CommandEmpty>}
            {loading && <div role="status" className="p-3 text-sm text-muted-foreground">正在加载登记…</div>}
            {!loading && loadError && <div role="alert" className="p-3 text-sm text-destructive">{loadError}</div>}
            <CommandGroup>
              {selected && <CommandItem value="清除选择" onSelect={() => pick()}>清除选择</CommandItem>}
              {!loading && !loadError && registrations.map(registration => (
                <CommandItem key={registration.id} value={registration.id} keywords={[registration.title]}
                  onSelect={() => pick(registration)}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{registration.title}</div>
                    <div className="text-xs text-muted-foreground">{registration.id}</div>
                  </div>
                  {selected?.id === registration.id && <Check aria-label="已选中" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
    {error && <p id={errorId} className="mt-1 break-words text-xs text-destructive" role="alert">{error}</p>}
  </div>;
}
