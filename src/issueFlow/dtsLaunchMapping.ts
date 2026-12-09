import { listBusinessModules, readBusinessModule } from "../businessModuleLibrary.ts";
import { listProductVersions, matchProductVersion } from "../configurationCenter.ts";
import { readDtsModuleBindings } from "../dtsModuleBindings.ts";
import type { DtsTicketDetail } from "./gateways.ts";

/** 分支匹配的配置读取(ADR-0038):配置文件损坏时按"零配置"处理——
 * 列表分支列全体按未配置呈现,发起全部拒绝,不为坏配置炸掉拉单页。
 * 自动接单扫描(ADR-0061)同款消费。 */
export function configuredVersionRows(dataDir: string) {
  try {
    return listProductVersions(dataDir);
  } catch {
    return [];
  }
}

/** DTS 模块强匹配的模块库索引(ADR-0056):在架业务模块按「名称
 * trim 后」建 name→ids 映射;重名收敛到同键多 id,查询端多命中即
 * 未匹配。每次请求建一次,列表与详情共用。自动接单扫描(ADR-0061)
 * 每拍建一次,同款消费。 */
export function dtsFeatureModuleIndex(dataDir: string): Map<string, string[]> {
  try {
    return indexDtsFeatureNames(listBusinessModules(dataDir).modules);
  } catch {
    // 模块库不可读按零配置处理(与分支配置同一姿态):全体未匹配,
    // 发起走必填,不为坏数据炸拉单页。
  }
  return new Map();
}

export function indexDtsFeatureNames(modules: ReadonlyArray<{ id: string; name: string; status: string }>): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const module of modules) {
    const name = module.name.trim();
    if (module.status === "active" && name) index.set(name, [...(index.get(name) ?? []), module.id]);
  }
  return index;
}

/** 特性名→模块 ID 的强匹配单点(ADR-0056):完全相等且唯一命中才
 * 返回,未命中/多命中 undefined。列表带出与自动接单(ADR-0061)
 * 共用这一个判定,永不漂移。 */
export function matchDtsModule(
  index: Map<string, string[]>, featureName: string | undefined,
): string | undefined {
  const feature = featureName?.trim();
  const hits = feature ? index.get(feature) : undefined;
  return hits?.length === 1 ? hits[0] : undefined;
}

export type DtsLaunchTicketFacts = Pick<DtsTicketDetail, "version" | "featureName">;

export function resolveDtsContinuationMatch(
  dataDir: string, ticket: string, detail: DtsLaunchTicketFacts,
) {
  const version = matchProductVersion(configuredVersionRows(dataDir), detail.version);
  const moduleId = readDtsModuleBindings(dataDir)[ticket]?.module_id
    ?? matchDtsModule(dtsFeatureModuleIndex(dataDir), detail.featureName);
  let activeModuleId: string | undefined;
  if (moduleId) {
    try {
      const module = readBusinessModule(dataDir, moduleId);
      if (module.status === "active" && module.repositories.length) activeModuleId = module.id;
    } catch {
      // 绑定指向的模块已不可用。
    }
  }
  return { version, moduleId: activeModuleId };
}
