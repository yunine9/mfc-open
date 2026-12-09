import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { HostGitSandbox, runGitProcess } from "./hostGitSandbox.ts";
import { hostSkillNames } from "./hostSkillRuntime.ts";
import { validateRepositoryAddress } from "./repositoryAddress.ts";
import { readResourceBlocks } from "./repositoryResourcePolicy.ts";
import { validRepositorySkillPath, type SelectedRepositorySkill } from "./repositorySkillRuntime.ts";
import { discoverRepositorySkills, type RepositorySkillCatalog, type RepositorySkillDescriptor } from "./repositorySkills.ts";
import type { TaskServiceOptions } from "./taskHostOptions.ts";

export interface RepositorySkillCatalogInput {
  repositories: string[];
  previewBlocked?: boolean;
  baseline?: string;
  account?: string;
}

export interface RepositoryProbeInput {
  repositories: string[];
  account?: string;
}

interface RepositorySkillCatalogTicket {
  account?: string;
  repositories: string[];
  baseline?: string;
  expiresAt: number;
  catalogs: RepositorySkillCatalog[];
}

export interface RepositorySkillCatalogResponse {
  catalog_token: string;
  repositories: RepositorySkillCatalog[];
}

export interface RepositoryProbeResult {
  repository: string;
  reachable: boolean;
  message: string;
}

export interface RepositoryProbeResponse {
  repositories: RepositoryProbeResult[];
}

export class TaskRepositoryLaunch {
  private readonly catalogs = new Map<string, RepositorySkillCatalogTicket>();

  constructor(private readonly options: Pick<TaskServiceOptions, "host" | "dataDir" | "gitCredential" | "log">) {}

  /**
   * 用户在下单页显式触发的只读目录发现。令牌把“谁、哪些仓、哪条
   * 基线、当时看到的 Skill”绑在一起；创建任务只交所选 id，不接受
   * 浏览器自报路径或正文。
   */
  async scanSkills(input: RepositorySkillCatalogInput): Promise<RepositorySkillCatalogResponse> {
    if (!this.options.host) throw new Error("本部署未接代码仓，无法读取仓内能力");
    const repositories = input.repositories
      .map((item) => String(item).trim()).filter(Boolean)
      .filter((item, index, all) => all.indexOf(item) === index);
    if (!repositories.length) throw new Error("请先填写至少一个代码仓");
    if (repositories.length > 12) throw new Error("一次最多读取 12 个代码仓");
    repositories.forEach(validateRepositoryAddress);
    const baseline = input.baseline?.trim() || "master";
    if (/\s/.test(baseline)) throw new Error("基线分支不能含空白字符");

    const credential = this.options.gitCredential?.(input.account);
    // 只读发现同样带着用户的个人令牌上网,和 clone/push 用同一套加固
    // 沙箱:部署机全局配置里的 insteadOf 改道不能把令牌带去别处。
    const sandbox = new HostGitSandbox(this.options.dataDir, this.options.log);
    const prepared = credential ? sandbox.prepare(credential) : undefined;
    const catalogs: RepositorySkillCatalog[] = [];
    try {
      for (const repository of repositories) {
        const discovered = await discoverRepositorySkills({
          repository,
          blockedPaths: readResourceBlocks(this.options.dataDir), previewBlocked: input.previewBlocked,
          baseline,
          credentialHelper: prepared?.helper,
          credentialArgs: prepared?.args,
          credentialEnv: prepared?.env,
          timeoutMs: 30_000,
        });
        catalogs.push(this.catalogWithConflicts({
          ...discovered,
          // 服务端选择与任务 summary 均使用用户输入的规范化字符串；
          // 发现器内部即使为本地相对路径做了绝对化，也不能让 key 漂移。
          repository,
        }));
      }
    } finally {
      sandbox.cleanup(prepared);
    }

    const now = Date.now();
    for (const [key, value] of this.catalogs) {
      if (value.expiresAt <= now) this.catalogs.delete(key);
    }
    while (this.catalogs.size >= 64) {
      const oldest = this.catalogs.keys().next().value;
      if (!oldest) break;
      this.catalogs.delete(oldest);
    }
    const catalogToken = randomUUID();
    this.catalogs.set(catalogToken, {
      account: input.account,
      repositories,
      baseline,
      expiresAt: now + 10 * 60_000,
      catalogs,
    });
    return { catalog_token: catalogToken, repositories: catalogs };
  }

  /**
   * 下单前的轻量可达性探测。这里只问远端“能否读取引用”，不 clone、
   * 不扫描内容，也不在浏览器里碰个人令牌。与真正 clone/push 共用同一
   * 套临时凭据和隔离 Git 环境，避免表单探测绿、真正执行却因身份不同红。
   */
  async probeRepositories(input: RepositoryProbeInput): Promise<RepositoryProbeResponse> {
    if (!this.options.host) {
      throw new Error("本部署未接代码仓，无法探测仓库地址");
    }
    const repositories = input.repositories
      .map((item) => String(item).trim()).filter(Boolean)
      .filter((item, index, all) => all.indexOf(item) === index);
    if (repositories.length > 12) throw new Error("一次最多探测 12 个代码仓");
    const credential = this.options.gitCredential?.(input.account);
    const git = new HostGitSandbox(this.options.dataDir, this.options.log);
    const sandbox = git.prepare(credential);
    try {
      const results = await Promise.all(repositories.map(async (repository) => {
        try {
          validateRepositoryAddress(repository);
          const windowsDrive = /^[a-z]:[\\/]/i.test(repository);
          if (!windowsDrive
              && /^[a-z][a-z\d+.-]*:/i.test(repository)
              && !/^(?:https?|file):\/\//i.test(repository)) {
            throw new Error("代码仓传输协议不受支持，只允许 HTTPS 或本地仓");
          }
          const remote = /^(?:https?|file):\/\//i.test(repository)
            ? repository : resolve(repository);
          const checked = await runGitProcess([
            ...sandbox.args, "ls-remote", "--symref", remote, "HEAD",
          ], {
            timeoutMs: 8_000,
            maxBuffer: 64 * 1024,
            env: sandbox.env,
          });
          if (checked.status === 0 && !checked.error && !checked.timedOut) {
            return { repository, reachable: true,
              message: "地址有效，仓库可访问" };
          }
          const detail = `${checked.stderr}\n${checked.error?.message ?? ""}`;
          const message = checked.timedOut
            ? "连接超时，请检查仓库服务或网络"
            : /authentication|authorization|access denied|forbidden|403|401|could not read username|terminal prompts disabled/i.test(detail)
              ? "仓库需要权限，请检查个人 Git Token"
              : /not found|does not exist|repository.*not found|no such file|not a git repository|does not appear to be a git repository/i.test(detail)
                ? "仓库不存在或地址填写有误"
                : /could not resolve host|name or service not known/i.test(detail)
                  ? "无法解析仓库主机，请检查域名"
                  : /failed to connect|couldn't connect|connection refused|network is unreachable/i.test(detail)
                    ? "无法连接仓库服务，请检查网络或地址"
                    : "仓库无法访问，请检查地址和个人 Git Token";
          return { repository, reachable: false, message };
        } catch (error) {
          return { repository, reachable: false,
            message: error instanceof Error ? error.message : "仓库地址无效" };
        }
      }));
      return { repositories: results };
    } finally {
      git.cleanup(sandbox);
    }
  }

  private catalogWithConflicts(
    catalog: RepositorySkillCatalog,
  ): RepositorySkillCatalog {
    const hostNames = new Set(
      hostSkillNames(this.options.dataDir).map((name) => name.toLowerCase()));
    const counts = new Map<string, number>();
    for (const skill of catalog.skills) {
      const key = skill.name.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const reserved = (name: string) => name === "mae-flow"
      || name === "build-fix"
      || /^(?:comet|openspec|ponytail)(?:-|$)/.test(name);
    const skills = catalog.skills.map((skill): RepositorySkillDescriptor => {
      const name = skill.name.toLowerCase();
      const conflict = hostNames.has(name)
        ? "与平台常驻 Skill 同名"
        : reserved(name)
          ? "与 Mae-Flow 平台能力重名"
          : (counts.get(name) ?? 0) > 1
            ? "本仓存在同名 Skill，无法确定应加载哪一个"
            : undefined;
      return conflict
        ? { ...skill, selectable: false, warning: conflict }
        : skill;
    });
    return { ...catalog, skills };
  }

  selectedResourcesFromCatalog(options: {
    catalogToken?: string;
    selectedSkillIds?: string[];
    repositories: string[];
    baseline?: string;
    account?: string;
    /** Chain 检视重新读取目录时，不能因单个仓临时扫描失败
     * 就把父任务上已经确认的 Skill 清掉。仅该场景传入旧值；
     * 新下单仍不会从扫描失败的仓带入任何选择。 */
    preserveSkillsForErroredRepositories?: SelectedRepositorySkill[];
  }): {
    skills: SelectedRepositorySkill[];
  } {
    const skillIds = [...new Set((options.selectedSkillIds ?? []).map(String))];
    if (!skillIds.length && !options.catalogToken) {
      return { skills: [] };
    }
    if (!options.catalogToken) throw new Error("选择仓内能力前请重新读取 Skill 目录");
    const ticket = this.catalogs.get(options.catalogToken);
    if (!ticket || ticket.expiresAt <= Date.now()) {
      this.catalogs.delete(options.catalogToken);
      throw new Error("仓内能力目录已过期，请重新读取后再发起任务");
    }
    if (ticket.account !== options.account) {
      throw new Error("仓内能力目录不属于当前登录用户");
    }
    if (JSON.stringify(ticket.repositories) !== JSON.stringify(options.repositories)
        || ticket.baseline !== options.baseline) {
      throw new Error("代码仓或基线已变化，请重新读取仓内能力");
    }
    if (skillIds.length > 20) throw new Error("每个任务最多选择 20 个仓内 Skill");
    const skillsById = new Map<string, {
      catalog: RepositorySkillCatalog;
      skill: RepositorySkillDescriptor;
    }>();
    const successfulRepositories = new Set(
      ticket.catalogs.filter((catalog) => !catalog.error)
        .map((catalog) => catalog.repository));
    for (const catalog of ticket.catalogs) {
      // 失败目录不参与 ID 还原。即使未来某个发现器在
      // error 上还附了部分 skills，也不能把不完整快照当成可选清单。
      if (catalog.error) continue;
      for (const skill of catalog.skills) {
        skillsById.set(skill.id, { catalog, skill });
      }
    }
    const selectedSkills = skillIds.map((id): SelectedRepositorySkill => {
      const found = skillsById.get(id);
      if (!found || !found.skill.selectable) {
        throw new Error("所选仓内 Skill 不存在或不可由 Agent 自主使用，请重新读取");
      }
      if (!validRepositorySkillPath(found.skill.relative_path)) {
        throw new Error("仓内 Skill 路径不合法");
      }
      return {
        id: found.skill.id,
        repository: found.catalog.repository,
        revision: found.catalog.revision,
        name: found.skill.name,
        description: found.skill.description,
        relative_path: found.skill.relative_path,
        source: found.skill.source,
        digest: found.skill.digest,
      };
    });
    const mergedSkills = options.preserveSkillsForErroredRepositories === undefined
      ? selectedSkills
      : ticket.repositories.flatMap((repository) => {
          if (successfulRepositories.has(repository)) {
            // 成功仓以本次 IDs 为准；没选中任何项就是显式清空。
            return selectedSkills.filter((skill) => skill.repository === repository);
          }
          // catalog.error（以及防御性的目录缺失）保留该仓旧值，
          // 不影响其他成功仓的更新。
          return options.preserveSkillsForErroredRepositories!
            .filter((skill) => skill.repository === repository)
            .map((skill) => ({ ...skill }));
        });
    if (mergedSkills.length > 20) {
      throw new Error("每个任务最多选择 20 个仓内 Skill");
    }
    this.catalogs.delete(options.catalogToken);
    return { skills: mergedSkills };
  }
}
