# mfc-open

基于 Spec-Driven Development 的本地人机协同 AI 研发工作台，支持需求拆解、规格与设计 Web 审批、自动编码与测试、防脏提交和 Git 分支推送。

```mermaid
flowchart LR
    A[提交需求与仓库] --> B[Web 审批规格与设计]
    B --> C[Agent 编码、测试、本地提交]
    C --> D{终审分支与 SHA}
    D -->|确认推送| E[推送到远端工作分支]
    D -->|退回修改| C
```

![已推送的工作分支、提交 SHA 和审批记录](docs/assets/git-delivery-receipt.png)

## 5 分钟快速启动

**Node.js ≥ 24**（含 npm）· **Git ≥ 2.28** · **OpenAI 兼容模型 API Key**（支持流式 Chat Completions 和工具调用）。无需 Python、Docker 或外部托管平台。

### 安装与配置

从团队 Git 服务或本地仓库克隆工作台。已有源码包可直接进入解压目录。

```sh
printf '工作台仓库地址：'; IFS= read -r source_repo && git clone -- "$source_repo" mfc-open && cd mfc-open
```

在源码根目录安装依赖并构建：

```sh
cp .env.example .env
npm ci && npm ci --prefix web && npm run build --prefix web
```

在 `.env` 填写可访问的模型网关，以下为 DeepSeek 示例。

```dotenv
OPENAI_BASE_URL=https://api.deepseek.com
OPENAI_MODEL=deepseek-flash
OPENAI_API_KEY=your-api-key
```

### 启动与交付

```sh
npm run serve
```

1. 登录[本地工作台](http://127.0.0.1:8787)。账号 `dev`，初始密码见终端。
2. 点 **发起新任务**，填写名称、需求和仓库（本地绝对路径或团队 Git 服务的 HTTPS 克隆地址）。基线留空即用默认分支。
3. 在右侧依次批准规格和设计。编码完成后，核对分支与 SHA，选 **确认推送**，点 **提交决定**。

<details>
<summary>可选示例 · 用本地裸仓验证完整交付</summary>

新终端中运行

```sh
demo=$(mktemp -d)
repo="$demo/origin.git"
git init -q -b trunk "$demo/seed"
printf 'export const result = 0;\n' > "$demo/seed/result.mjs"
cat > "$demo/seed/test.mjs" <<'JS'
import assert from 'node:assert/strict';
import { result } from './result.mjs';
assert.equal(result, 42);
console.log('PASS: result = 42');
JS
git -C "$demo/seed" add result.mjs test.mjs
git -C "$demo/seed" -c user.name=Demo -c user.email=demo@example.org commit -qm "Seed demo"
git clone -q --bare "$demo/seed" "$repo"
echo "$repo"
```

将输出路径填入「交付代码仓」，任务命名为 `让测试通过`，提交以下需求。

> 将 result.mjs 导出的 result 从 0 改为 42。只修改并提交 result.mjs，保留原测试，运行 node test.mjs 验收。

推送完成后，在同一终端验证。

```sh
branch=$(git --git-dir="$repo" for-each-ref --format='%(refname:short)' refs/heads | grep -vx trunk)
git --git-dir="$repo" rev-parse "$branch"  # 对照网页 SHA
git --git-dir="$repo" diff --name-only trunk "$branch"  # 只有 result.mjs
check=$(mktemp -d)
git clone -q --branch "$branch" "$repo" "$check" && node "$check/test.mjs"
```

预期输出 `PASS: result = 42`。

</details>

## 核心配置

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `OPENAI_API_KEY` | 是 | 模型服务商签发的 API Key |
| `OPENAI_MODEL` | 是 | 模型 ID，如 `deepseek-flash` |
| `OPENAI_BASE_URL` | 否 | 服务商 API 根地址，默认 `https://api.openai.com/v1` |
| `MFC_WEB_PASSWORD` | 否 | 首次启动生效，至少 10 个字符，留空随机生成 |

[完整依赖与默认值](DEPENDENCIES.md)

## 工程保障

- 规格和设计独立审批，支持带意见退回。
- 独立 Git 工作区隔离任务，交付前拦截暂存区和提交中的运行产物。
- 终审绑定分支和 SHA，提交变化须重新确认，推送后核对远端 SHA。
- 任务和审批账本保存在 `.tasks/`，重启后继续原任务。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 401 或找不到模型 | 核对 Key、模型 ID 和根地址（不含 `/chat/completions`），改后重启。 |
| 默认端口被占用 | 用 `npm run serve -- --port 8788` 改端口。 |
| 任务在等，远端没有新分支 | 检查右侧待审批卡，终审通过后才推送。 |
| 推送被拒 | 检查写权限或「个人设置」的 Git 凭据。解决分支冲突后点 **重跑续推** 或 **重新尝试交付**。 |
