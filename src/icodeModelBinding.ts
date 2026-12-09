import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { createHash } from "node:crypto";

export type ICodeModelBinding = { compatible: true; profileId: string; profileYaml: string }
  | { compatible: false; reason: string };

const profiles = new Set(["openai", "anthropic", "deepseek-openai", "glm-openai", "mock"]);
const styles = new Set(["chat_completions", "responses"]);
export const validICodeProfileId = (id: unknown): id is string =>
  typeof id === "string" && /^[\w][\w.-]{0,127}$/.test(id);

function resolveValue(value: unknown, source: "personal" | "escaped-personal" | "deployment"): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (source === "personal") return value;
  if (source === "escaped-personal") return value.replace(/\$([!$])/g, "$1");
  if (value.startsWith("!")) return undefined;
  let missing = false;
  const resolved = value.replace(/\$\$|\$!|\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)/g, (match, braced, bare) => {
    if (match === "$$" || match === "$!") return match.slice(1);
    const value = process.env[braced ?? bare];
    if (!value) missing = true;
    return value ?? "";
  });
  return missing ? undefined : process.env[value] ?? resolved;
}

// iCode 运行时也支持双花括号模板，已解析的连接信息必须按字面量传给它。
const icodeLiteral = (value: string) => value.replaceAll("{{", "{{{{").replaceAll("}}", "}}}}");

function httpEndpoint(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return ["http:", "https:"].includes(new URL(value).protocol); }
  catch { return false; }
}

export function resolveICodeModelBinding(input: {
  provider?: string; model?: string; agentDir: string; hostHome?: string;
}): ICodeModelBinding {
  const incompatible = (reason: string): ICodeModelBinding => ({ compatible: false, reason });
  try {
    const configPath = join(input.agentDir, "models.json");
    const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, "utf8")) : undefined;
    const custom = config?.providers;
    const provider = input.provider && Object.hasOwn(custom ?? {}, input.provider) ? custom[input.provider] : undefined;
    if (provider) {
      const model = input.model ? provider.models?.find((m: { id: string }) => m.id === input.model) : provider.models?.[0];
      if (!model?.id) return incompatible("任务所选模型不在个人网关配置中");
      const api = model.api ?? provider.api ?? "openai-completions";
      const baseUrl = model.baseUrl ?? provider.baseUrl;
      const source = Array.isArray(config.personalCredentialProviders) && config.personalCredentialProviders.includes(input.provider)
        ? "escaped-personal" : input.provider === "maeflow-personal" ? "personal" : "deployment";
      const apiKey = resolveValue(model.apiKey ?? provider.apiKey, source);
      if (!["anthropic-messages", "openai-responses", "openai-completions"].includes(api) || !httpEndpoint(baseUrl) || !apiKey) {
        return incompatible("任务所选模型的接口或凭据无法用于 iCode");
      }
      const target = [input.provider, baseUrl, model.id].join(" ").toLowerCase();
      const apiStyle = api === "openai-responses" ? "responses" : "chat_completions";
      const adapter = api === "anthropic-messages" || input.provider === "anthropic" ? "anthropic"
        : apiStyle === "responses" ? "openai" : target.includes("deepseek") ? "deepseek-openai"
        : /glm|bigmodel/.test(target) ? "glm-openai" : "openai";
      const headers: Record<string, string> = {};
      for (const [name, raw] of Object.entries({ ...provider.headers, ...model.headers })) {
        const value = resolveValue(raw, source);
        if (value === undefined) return incompatible("任务所选模型的请求头无法解析");
        headers[name] = icodeLiteral(value);
      }
      const profileId = "task-" + createHash("sha256").update(JSON.stringify([input.provider, model.id, baseUrl])).digest("hex").slice(0, 20);
      return { compatible: true, profileId, profileYaml: stringify({
        id: profileId, name: model.name ?? model.id, provider: adapter, api_style: apiStyle,
        model_id: model.id, base_url: icodeLiteral(baseUrl), api_key: icodeLiteral(apiKey), stream: true,
        max_context_tokens: model.contextWindow ?? 128_000, max_output_tokens: model.maxTokens ?? 8192,
        vision: Array.isArray(model.input) && model.input.includes("image"),
        ...(Object.keys(headers).length ? { http_headers: JSON.stringify(headers) } : {}),
      }) };
    }
    const root = join(input.hostHome ?? homedir(), ".chrys");
    const settings = join(root, "settings.yaml");
    const chrysSettings = existsSync(settings) ? parse(readFileSync(settings, "utf8")) : undefined;
    const selected = input.model || (input.provider === "icode" || !input.provider
      ? chrysSettings?.active_model_id ?? chrysSettings?.model?.profile?.active : undefined);
    const directory = join(root, "models");
    if (selected && existsSync(directory)) for (const name of readdirSync(directory).sort()) {
      if (!/\.ya?ml$/i.test(name)) continue;
      const source = readFileSync(join(directory, name), "utf8");
      const profile = parse(source);
      if (profile?.id !== selected && profile?.model_id !== selected) continue;
      if (!validICodeProfileId(profile.id) || !profiles.has(profile.provider) || !styles.has(profile.api_style)) continue;
      return { compatible: true, profileId: profile.id, profileYaml: source };
    }
    return incompatible("未找到与任务所选模型匹配的 iCode 配置");
  } catch {
    return incompatible("无法读取任务所选模型的配置");
  }
}
