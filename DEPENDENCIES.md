# 公开版依赖清单

范围从 `npm run serve`、Web 下单到远端收到提交。表中的模块名对应代码目录中的实际实现。

| 依赖和配置 | 负责模块 | 缺少时的行为 |
| --- | --- | --- |
| Node.js 24+、npm、根目录和 `web/` 的 npm 包 | `package.json`、`web/package.json`、`executionRuntime.ts` | 安装和运行需要 Node。已安装后运行服务无需重新联网安装包。 |
| 编译后的 `web/dist/`、浏览器 | `server.ts`、`humanGate.ts` | 缺少前端构建产物时，浏览器显示构建命令。服务运行时若无人答卡，任务停在当前审批，重启后可以继续处理。 |
| OpenAI 兼容的流式 Chat Completions、工具调用，`OPENAI_MODEL`、`OPENAI_API_KEY`、`OPENAI_BASE_URL` | `executionRuntime.ts`、`sessionDriver.ts` | URL 默认 `https://api.openai.com/v1`。模型名或密钥为空时启动报错。服务商不可用或拒绝密钥时，任务无法完成编码。 |
| Git CLI、本地 shell 和目标仓的读写权限 | `repositoryAddress.ts`、`kernelDelivery.ts`、`hostGitSandbox.ts`、`taskService.ts` | 下单先探测仓库。没有可访问的仓不会创建任务。基线留空使用远端默认分支。推送遭拒保留本地提交和审批记录，远端恢复后可重试。 |
| 可选的本地搜索工具 `rg`、`fd` | `executionRuntime.ts`、`sessionDriver.ts` | SDK 只使用已安装的工具。缺少工具时，编码会话仍可用 `git grep` 搜索内容、用 `git ls-files` 列出已跟踪文件。 |
| HTTPS 私有仓凭据 | `auth.ts`、`hostGitSandbox.ts` | 本地仓和可匿名访问的操作可直接运行。需要鉴权时使用「个人设置」中的 Git 凭据。 |
| `GIT_AUTHOR_NAME`、`GIT_AUTHOR_EMAIL`、全局 Git 身份 | `executionRuntime.ts` | 两项分别回退到全局 `user.name`、`user.email`，最后使用 `dev`、`dev@localhost`。 |
| `MFC_WEB_PASSWORD`、监听地址和可写的数据目录 | `executionRuntime.ts`、`auth.ts`、`instanceLock.ts` | 首次启动生成并打印密码。默认监听 `127.0.0.1:8787`，数据放在仓根 `.tasks/`。可用 `--port`、`--data` 覆盖。重启沿用账号和审批账本。 |
| `PATH`、`/bin/sh`、`/dev/null` | `sessionDriver.ts`、`hostGitSandbox.ts`、`requirementFlowEngine.ts` | 当前宿主使用 POSIX shell 与 Git。Git 的凭据助手、禁用钩子及任务工作区推送保护用到这些系统路径。目标项目的构建命令由项目本身决定。 |
| 可选诊断和地址限制 `MFC_MODEL_TIMING`、`MFC_GIT_WEB_HOSTS` | `sessionDriver.ts`、`repositoryAddress.ts` | 默认不开启模型耗时跟踪，Git 网页域名排除表为空。仓库可达性由 Git 实测。 |
| 设计文档的 PlantUML 插图，Java、`JAVA_HOME`、`vendor/plantuml/*.jar` | `plantumlRender.ts` | 仅在查看图时使用。查找顺序为 `JAVA_HOME`、`PATH` 和本机 Homebrew 目录（`/opt/homebrew/opt`、`/usr/local/opt`）。缺少渲染器时展示源码，审批仍可继续。 |

## 已从启动和下单移除

| 原依赖、配置或固定路径 | 原适配位置 | 公开版行为 |
| --- | --- | --- |
| Python、`kernel/`、`hooks/dispatch.py`、`MAE_FLOW_HOME`、`MAE_FLOW_PYTHON`、`--kernel-mode` | `kernelDiscovery.ts`、`kernelHost.ts` | TS 引擎保存和恢复阶段，校验规格、设计和推送审批。前端从同一份 TS 阶段表读取名称。 |
| Docker CLI、镜像、容器工具卷、`--isolate-*`、`/home/mae-flow`、构建缓存 | `containerRuntime.ts`、`taskContainerTools.ts` | Agent 在本机独立 Git 工作区运行；启动、克隆和推送均无需容器守护进程。 |
| CodeHub、平台 Adapter、MR、流水线、平台工具及令牌文件 | `platformAdapter.ts`、`mrGateClient.ts`、`pipelineClient.ts` | Git 克隆用户指定的仓，审批卡绑定分支和 SHA。远端确认同一提交后完成。 |
| 小鲁班通知、插件回调和令牌、提醒模板 | `notifier.ts`、`lubanApproval.ts` | 登录 Web 工作台处理待办。等候、退回与批准保存在本地。 |
| memsearch Python sidecar、向量嵌入、Milvus、`harness/memsearch-sidecar.py`、`memsearch/milvus.db`、`--memsearch` | 原 `memorySidecar.ts`、知识检索工具和后台同步 | 移除 sidecar、索引演练和运行依赖。启动不创建知识发布目录。下单不读知识清单；编码使用用户需求和当前工作区。 |
| 知识仓、组件研究、Skill 审核恢复和仓库扫描、技术画像、业务模块目录、ast-grep CLI | `taskService.ts`、`server.ts`、`LaunchWorkspace.tsx` | 公开下单无需选择团队目录、知识仓或预装 Skill，模型工具列表不注册知识检索和语料写入。 |
| iCode CLI、企业模型配置、DTS/MCP 网关、运维工具、可选 PostgreSQL | 原启动器、`icodeSessionDriver.ts`、`issueFlow/`、`platformAdapter.ts` | 公开入口仅启动需求服务。模型通过 npm 安装的 Pi SDK 调用，任务和审批写在本地数据目录。 |

`kernel/` 及部分平台适配源码保留用于同步。端到端测试从只包含 `src/`、`assets/` 和 npm 依赖的临时目录启动服务，并核对任务分支的实际 Git 对象。
