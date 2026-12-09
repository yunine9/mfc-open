import { Input } from "@/components/ui/input";

export interface ModelTokenLimitsDraft {
  contextWindow: string;
  maxOutputTokens: string;
}

export function modelTokenLimitsDraft(values?: {
  context_window?: number; max_output_tokens?: number;
}): ModelTokenLimitsDraft {
  return {
    contextWindow: values?.context_window?.toString() ?? "",
    maxOutputTokens: values?.max_output_tokens?.toString() ?? "",
  };
}

/** 切换模型时，未填写的值不覆盖目标模型原有的配置。 */
export function modelTokenLimitsPatch(values: ModelTokenLimitsDraft, sameModel: boolean) {
  return {
    ...(values.contextWindow || sameModel
      ? { context_window: values.contextWindow ? Number(values.contextWindow) : null } : {}),
    ...(values.maxOutputTokens || sameModel
      ? { max_output_tokens: values.maxOutputTokens ? Number(values.maxOutputTokens) : null } : {}),
  };
}

export function ModelTokenLimitsFields({ values, onChange }: {
  values: ModelTokenLimitsDraft;
  onChange: (values: ModelTokenLimitsDraft) => void;
}) {
  return <>
    <label className="grid gap-1.5">
      <span className="text-[13px] font-medium text-muted-foreground">上下文窗口（Token）</span>
      <Input type="number" min={1} step={1} inputMode="numeric"
        value={values.contextWindow} placeholder="留空使用默认值"
        onChange={(event) => onChange({ ...values, contextWindow: event.target.value })} />
    </label>
    <label className="grid gap-1.5">
      <span className="text-[13px] font-medium text-muted-foreground">最大输出长度（Token）</span>
      <Input type="number" min={1} step={1} inputMode="numeric"
        value={values.maxOutputTokens} placeholder="留空使用默认值"
        onChange={(event) => onChange({ ...values, maxOutputTokens: event.target.value })} />
    </label>
  </>;
}
