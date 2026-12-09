import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { materializeAnalysisDecisions } from "./analysisDecisionContext.ts";
import { DELIVERY_SPLIT_GUIDANCE } from "./deliverySplitGuidance.ts";
import { TaskControlError } from "./errors.ts";
import { discoverKernelRoot } from "./kernelDiscovery.ts";
import { analysisRepositoryName } from "./requirementAnalysisRepositories.ts";
import { assertSafeTicketSegment } from "./requirementFlowEngine.ts";
import { REQUIREMENT_ASSESSMENT_EXAMPLE, REQUIREMENT_UNIT_EXAMPLE } from "./requirementProjection.ts";
import { requirementContext } from "./requirementDocument.ts";
import { SEMANTIC_ARCHITECTURE_GUIDANCE } from "./semanticArchitecture.ts";
import { STORY_ARCHITECTURE_GUIDANCE } from "./storyArchitecture.ts";
import type { TaskServiceOptions } from "./taskHostOptions.ts";
import type { TaskSummary } from "./taskSummary.ts";

/** 分析清单里的仓库名,按下单顺序对应机读序号 repo-1、repo-2…
 * (与 create() 建图节点的规则一致);名字取仓库地址末段。 */
export function analysisRepositoryNames(repositories: TaskSummary["repositories"]): Array<{ id: string; name: string }> {
  return (repositories ?? []).map((url, index) => ({
    id: `repo-${index + 1}`,
    name: basename(url).replace(/\.git$/, "") || `仓库 ${index + 1}`,
  }));
}

function requirementStoryTemplate(kernelRoot: string | undefined): string {
  const relative = "skills/mae-flow/assets/STORY-TEMPLATE.md";
  for (const root of [kernelRoot, discoverKernelRoot(resolve(process.cwd()))]) {
    if (root && existsSync(join(root, relative))) return readFileSync(join(root, relative), "utf-8");
  }
  throw new TaskControlError("未找到原 Story 模板，请检查内核安装路径");
}

export function requirementAnalysisPrompt(
  summary: TaskSummary,
  host: Pick<NonNullable<TaskServiceOptions["host"]>, "kernelRoot" | "repoPinned"> | undefined,
  cwd: string,
  requirementPath?: string,
): string {
  const ticket = assertSafeTicketSegment(summary.ticket ?? summary.id);
  // 第一列是仓库名不是序号:模型会照抄第一列去提问、写方案,序号落到
  // 卡上人看不出是哪个仓(私有网络实锤 2026-09-04)。机读图按 url 照录,
  // 序号在这里没有任何用处,不再出现。
  const repositories = analysisRepositoryNames(summary.repositories).map(({ name }, index) => {
    const url = summary.repositories![index];
    const path = join(cwd, analysisRepositoryName(url, index));
    return `- ${name} | ${url} | ${path}`;
  }).join("\n");
  const artifactDir = join(cwd, ".mae-flow-work", ticket);
  if (summary.flow_engine === "ts") {
    return [
      `需求原文:\n${requirementContext(
        summary.requirement,
        summary.requirement_document,
        requirementPath,
      )}`,
      "【需求分析与拆分方案（只读前置阶段）】帮责任人快速拍板「单单元做，还是拆成多单元」。Agent 只有建议权、没有决定权；不提前写编码级 Story 或详尽 UT 用例表，不改源码，不跑 mae-flow.py。",
      `候选仓（仓库名 | 地址 | 本地只读路径）：\n${repositories}`,
      ...(host?.repoPinned ? [] : ["需查清单外仓时调用 `request_analysis_repositories`。"]),
      ...(summary.split_escalation ? [
        `拆分提议背景：${summary.split_escalation.reason}${
          summary.split_escalation.suggested_units?.length
            ? `（建议：${summary.split_escalation.suggested_units.join(" / ")}）` : ""
        }`,
      ] : []),
      "请完成以下三份文件。原生文件工具只读时，用 `save_requirement_analysis` 按文件名保存完整正文。\n"
        + `1. \`${join(artifactDir, "story.md")}\`：结论（拆或不拆及理由）、候选仓改动面、模块职责表（首列为单元 id）、跨仓接口契约与高层交互（可配 \`\`\`plantuml\`\`\` 时序图）、关键风险。\n`
        + `2. \`${join(artifactDir, "architecture.semantic.json")}\`：严格按平台语义架构 JSON 格式输出 \`{"schema_version":1,"title":"标题","modules":[{"id":"英文短ID","name":"模块名","type":"frontend|backend|database|cloud|security|messagebus|external","summary":"20字内职责摘要","responsibility":"完整职责","interfaces":"提供或消费的接口","acceptance":"设计要求","evidence":"代码或Story依据"}],"relations":[{"from":"模块ID","to":"模块ID","label":"12字内关系说明"}]}\`（禁止自造 nodes/edges 字段）。\n`
        + `3. \`${join(artifactDir, "requirement-graph.json")}\`（送审时平台自动填入 \`story_sha256\` 和 \`plan_revision\`）：\n`
        + `   \`{"repository_assessments":[${REQUIREMENT_ASSESSMENT_EXAMPLE}],"repositories":[${REQUIREMENT_UNIT_EXAMPLE}],"dependencies":[{"dependent":"下游单元id","prerequisite":"前置单元id","reason":"下游依赖前置的具体契约原因"}]}\`\n`
        + "   （`outcome` 仅限 `change_required`/`no_change`，`url` 必须原样照录上方候选仓地址，无硬前置依赖时 `dependencies` 写 `[]`；有真实业务/分工歧义才用 `AskUserQuestion` 提问，称呼一律用仓库名）。",
      "完成后简短汇报拆或不拆建议及改动边界并结束本轮，由平台交责任人拍板。",
    ].filter(Boolean).join("\n\n");
  }
  return [
    `需求原文:\n${requirementContext(
      summary.requirement,
      summary.requirement_document,
      requirementPath,
    )}`,
    // 措辞纠偏:这是**平台的**跨仓分析前置阶段,不是内核流程——
    // 内核的交付流程(init/配置确认/门禁/MR)在确认后的各仓子任务里
    // 才开始,别让模型以为此刻该跑 mae-flow 命令。
    `你正在执行云端平台的需求分析(交付前置阶段):把一个需求的职责`
      + `与依赖理清楚,拆成可分工的**交付单元**(一个单元=一个仓里的`
      + `一个功能模块（含自身实现与测试），或必要的公共准备单元),供人检视确认；一个单元即可完成时不拆子任务。注意:此阶段**不在`
      + ` Mae-Flow 内核流程里**,不要执行任何 mae-flow 命令;各单元的`
      + `正式交付流程由内核主导：单个单元在原任务继续，多个单元才分别建子任务。此阶段`
      + `只读分析,禁止修改业务代码、提交或启动交付;工作区已在 git`
      + ` 配置层禁用推送,push 必然失败。`,
    `仓库清单（仓库名 | 原始地址 | 本地只读分析路径）:\n${repositories}`,
    ...(host?.repoPinned ? [] : ["发现清单外确实需要查看的代码仓时，用 request_analysis_repositories 列出 HTTPS 克隆地址和依据，请主责任人确认。补充完成后沿用现有方案与用户答复，只核对新增仓及其影响，再同步更新方案和依赖图。拒绝后按已确认范围继续。"]),
    "称呼仓库一律用仓库名(清单第一列):提问、方案、图和清单里都不要写"
      + " repo-1/repo-2 这类序号——人看不懂序号指的是哪个仓;本地目录名"
      + "也只是路径,不当称呼。",
    // 从直接开发转过来的单子:上一位 Agent 读完仓的判断是起点,不是
    // 结论。是否拆分仍由当前分析根据代码独立判断。
    ...(summary.split_escalation ? [
      `背景:这单原本是单仓直接开发任务,上一位 Agent${
        summary.split_escalation.phase
          ? `在「${summary.split_escalation.phase}」阶段` : ""
      }读完仓后结合需求和模块边界提议拆分。它的理由:${
        summary.split_escalation.reason}${
        summary.split_escalation.suggested_units?.length
          ? `\n它建议的切法:\n${summary.split_escalation.suggested_units
              .map((unit, index) => `${index + 1}. ${unit}`).join("\n")}`
          : ""
      }\n以此为起点，仍须核实是否需要拆分；改动面要自己`
      + `重新核实,切法可以推翻。`,
    ] : []),
    materializeAnalysisDecisions(summary.workspace, cwd, ticket),
    "自行选择调查路径和分析顺序。用代码、配置及运行证据核实事实和改动面，包括必要的装配与测试。"
      + "候选仓只是排查范围；逐仓记录需要修改或无需修改及依据，只为确实要改的模块建议交付单元。"
      + "跨模块数据要查清生产者、转换者、消费者和责任系统；仓库清单之外的外部系统也要写明边界。",
    "你决定技术细节、调查深度、单元边界和依赖，沿用已有答复与批注。证据足够就直接提出完整建议。"
      + "只有缺少的信息会改变业务行为、验收或分工，且无法从已有材料确定时，"
      + "再用 AskUserQuestion（purpose 为 clarification）请人选择，说明影响和你的建议。"
      + "可逆的实现取舍说明依据即可。一个完整单元能交付就不拆，多个单元列出各自职责和实际等待关系。",
    DELIVERY_SPLIT_GUIDANCE,
    `沿用原 Story 模板，保留既有章节编号、自检表和结构，不追加 CHAIN 或流程附录。模板：\n${
      requirementStoryTemplate(host?.kernelRoot)}`,
    "4+1 是主任务分析的核心：客户场景与验收贯通全需求；逻辑模型含功能模块、关键类图和仓库/组件映射；"
      + "接口与数据模型明确跨模块契约；运行视图包含关键时序、异常/并发协作及部署关系。"
      + "关键类、接口、模块职责和场景必须相互对应，足以指导公共骨架及后续实现；不要求画完所有私有细节，"
      + "沿用架构说明依据，不以图数凑完整。图使用 PlantUML。MST 就是模块 UT，不是额外测试层级。"
      + "主任务 Story 在现有测试设计表中用“用例级别”区分函数 UT 与模块 UT（MST），不新增章节；按模块列出可检视的用例编号、被测入口、条件、操作、预期，以及内部真实执行和外部替身边界；"
      + "不能只写后续由子任务补充。子任务 Spec 承接这些场景并细化函数 UT，不新增全局 Spec。尚未执行的自检项如实保留。",
    STORY_ARCHITECTURE_GUIDANCE,
    SEMANTIC_ARCHITECTURE_GUIDANCE.replace("architecture.semantic.json",
      join(artifactDir, "architecture.semantic.json")),
    `将唯一全局设计写到 ${join(artifactDir, "story.md")}；不再生成独立 CHAIN 文档。`
      + "需求理解、已确认行为和设计结论归入模板已有章节；仓库排查证据、任务分工与启动提示写入机读投影。"
      + "Story 可随开发更新；重要职责或接口变化说明影响，由责任人判断，不把旧设计快照当作永久约束。",
    `同时将建单投影写到 ${join(artifactDir, "requirement-graph.json")}，`
      + "送审时由平台填入 plan_revision 与 story_sha256，分析文件可省略这两个字段。格式："
      + `{"repository_assessments":[${REQUIREMENT_ASSESSMENT_EXAMPLE}],`
      + `"repositories":[${REQUIREMENT_UNIT_EXAMPLE}],"dependencies":[]}。`
      + "这是字段格式示例，不是让你填写字面占位值。outcome 只能写 change_required 或 no_change，"
      + "不得自创字段名或 in_scope/out_of_scope 等枚举；有多个候选仓或交付单元时按相同结构追加。"
      + "没有硬依赖时 dependencies 写空数组；有真实依赖时每项写 dependent、prerequisite 和 reason。"
      + "responsibility 用一句通俗的话说明本模块做什么，完整职责、验收、接口和启动命令保留在 Story。"
      + "每个候选仓恰好一条排查结论；无需修改仓不建单，需要修改仓至少一个模块。"
      + "id 唯一、仓地址照录。scope.name 使用简短业务模块名称，不堆砌实现术语；依赖 reason 用一句话解释必须等什么，不复制技术契约。scope.paths 只是可选参考路径，可为空或省略，"
      + "Story 的模块职责表以交付单元 id 为第一列，每个模块独占一行，便于从分工卡定位到详细说明；详细设计仍按既有模板展开。"
      + "不是允许修改的白名单；不因计划外文件要求放行。局部兼容调整可自主完成并说明，影响验收或其他模块时优先沟通。"
      + "dependencies 只写确实必须等待前置交付的边；只有契约依赖、可以基于替身先做的关系写入 Story，"
      + "不要全部转换成合入等待。没有硬依赖写空数组，不允许执行依赖循环；同仓也只按真实依赖安排执行；先最小公共基础、再独立模块并行，不要仅因同仓添加依赖。边界不清时先解决不确定性或说明具体等待原因。"
      + "方案有修改时同步更新 Story 和建单投影，平台在再次送审时确定版本。",
    "方案就绪后结束本轮，用简短的话说明拆或不拆、理由及拟定的交付边界。平台会把方案交给责任人确认。"
      + "选择“需要修改”时，按答复和批注更新方案后重新送审。只有责任人确认，平台才按方案继续开发、生成子任务或结束分析。",
  ].join("\n\n");
}
