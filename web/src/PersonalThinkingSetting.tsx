import { useState } from "react";
import { DEFAULT_THINKING_LEVEL, isThinkingLevel, type ThinkingLevel } from "../../src/agentThinking";
import { putPersonalThinkingLevel, type AuthUser } from "./api";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

const LEVEL_OPTIONS: Array<{ value: ThinkingLevel; label: string }> = [
  { value: "low", label: "低 · 快速探索" },
  { value: "medium", label: "中 · 日常开发" },
  { value: "high", label: "高 · 复杂判断" },
];

export function PersonalThinkingSetting({ session, onChanged }: {
  session: AuthUser;
  onChanged: (patch: Partial<AuthUser>) => void;
}) {
  const current = session.thinking_level ?? DEFAULT_THINKING_LEVEL;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function change(level: ThinkingLevel | null) {
    if (!isThinkingLevel(level) || level === current || saving) return;
    setSaving(true);
    setError("");
    try {
      const saved = await putPersonalThinkingLevel(level);
      onChanged({ thinking_level: saved.thinking_level });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "思考强度保存失败");
    } finally {
      setSaving(false);
    }
  }

  return <section aria-labelledby="personal-thinking-label"
    className="rounded-lg border border-line bg-surface p-4">
    <div className="flex items-center justify-between gap-4" aria-busy={saving}>
      <h2 id="personal-thinking-label" className="m-0 text-base font-bold text-text-strong">思考强度</h2>
      <Select value={current} items={LEVEL_OPTIONS} disabled={saving}
        onValueChange={(level) => void change(level)}>
        <SelectTrigger aria-labelledby="personal-thinking-label" className="w-44"
          title="适用于 GLM-5.3-NN（OpenAI Chat）"><SelectValue /></SelectTrigger>
        <SelectContent><SelectGroup>
          {LEVEL_OPTIONS.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
        </SelectGroup></SelectContent>
      </Select>
    </div>
    {error && <p role="alert" className="mb-0 mt-2 text-sm text-danger">{error}</p>}
  </section>;
}
