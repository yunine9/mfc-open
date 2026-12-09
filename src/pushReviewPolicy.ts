import { recoverQuotedGitPaths } from "./gitPaths.ts";
import { TaskControlError } from "./errors.ts";

/** 脏路径给人看的形态:前几条点名,余量说总数——三万个产物文件不能
 * 整版倒进 detail,但"哪个目录在渗产物"必须一眼可见。 */
export function describeDirtyPaths(paths: string[]): string {
  const shown = paths.slice(0, 5).join("、");
  return paths.length > 5 ? `${shown} 等 ${paths.length} 个路径` : shown;
}

/** 交付清单路径归一:去 ./ 前缀、反斜杠转正、去重排序;绝对路径、..、控制字符
 * 一律拒绝——清单是要拿去 git 操作的,不能让一条路径逃出工作区。 */
export function normalizedDeliveryPaths(values: string[], knownPaths?: string[]): string[] {
  if (knownPaths) values = recoverQuotedGitPaths(values, knownPaths);
  const paths = values.map((value) => String(value).trim()
    .replace(/\\/g, "/").replace(/^(?:\.\/)+/, "")).filter(Boolean);
  for (const path of paths) {
    if (path.startsWith("/") || path === ".." || path.startsWith("../")
        || path.includes("/../") || /[\0\r\n]/.test(path)) {
      throw new TaskControlError(`交付清单包含不安全路径：${path}`);
    }
  }
  return [...new Set(paths)].sort((left, right) => left.localeCompare(right));
}

/** 两份已归一化的路径清单是否同一集合(调用方保证已排序去重)。 */
export function samePaths(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** 前缀按路径段闭合:src/filter 匹配 src/filter 与 src/filter/**,不吞
 * src/filterX(裸 startsWith 会把邻居目录错认成面内)。 */
export function pathWithinScope(path: string, scopePaths: readonly string[]): boolean {
  return scopePaths.some((prefix) => {
    const clean = prefix.replace(/\/+$/, "");
    return path === clean || path.startsWith(`${clean}/`);
  });
}

/** 越界=不在负责面、没被主责任人豁免、也不是内核流程自己要求写的规格
 * (docs/specs 等:每个单元都得写,是全仓共用的流程真相,不是谁的文件面;
 * 私有网络实锤 pnp-deploy-contract 单元因 docs/specs/index.md 被判越界)。 */
export function deliveryScopeViolations(input: {
  committed: readonly string[];
  scopePaths: readonly string[];
  exempt: ReadonlySet<string>;
  processArtifact: (path: string) => boolean;
}): string[] {
  return input.committed.filter((path) => !pathWithinScope(path, input.scopePaths)
    && !input.exempt.has(path) && !input.processArtifact(path));
}

export function listedPaths(paths: readonly string[]): string {
  return paths.slice(0, 20).join("、")
    + (paths.length > 20 ? ` 等 ${paths.length} 个` : "");
}

/** 分支上有外来提交时越界文件很可能根本不是本单元干的:不点名这件事,
 * 裁决人会对着别人的改动追问本单元责任人。 */
export function scopeViolationDetail(
  scopeName: string,
  listed: string,
  foreignCount: number | undefined,
): string {
  return `本单元(${scopeName})的提交改动越出负责文件面:`
    + `${listed}。可能是实现确有需要(如修改接口契约),也可能是`
    + "拆分方案有误;请主责任人裁决:放行(改动随本单元 MR 一起检视)"
    + "或打回(撤出越界改动)。"
    + (foreignCount
      ? `另外:本分支上有 ${foreignCount} 条别人直接推的提交,`
        + "越界文件可能来自它们,不一定是本单元的改动。" : "");
}
