# mfc-open

mfc-open 是基于规格驱动开发（Spec-Driven Development）的本地人机协同 AI 研发工作台，将需求拆解、规格与设计的 Web 审批、自动编码和测试串在一起，并在 Git 推送前拦截混入提交的运行文件，确保推到工作分支的是你批准的版本。

## 从需求到推送

```mermaid
flowchart LR
    A["你：提交需求和仓库"] --> B["你：批准规格，再批准设计"]
    B --> C["Agent：编码、测试、本地提交"]
    C --> D["你：核对分支和提交 SHA"]
    D -->|确认推送| E["Git 远端：收到提交"]
    D -->|退回修改| C
```

<details>
<summary>查看一次真实交付的完成页</summary>

![本地示例的交付回执，左侧是已推送的工作分支和提交 SHA，右侧是审批记录](docs/assets/git-delivery-receipt.png)

</details>

## 5 分钟快速启动

在 macOS 或 Linux 上只需准备 **Node.js 24 或更高版本**（实测 24.17.0，自带 npm）、**Git 2.28 或更高版本**，以及一个**支持流式 Chat Completions 和工具调用的 OpenAI 兼容模型 API Key**。无需 Python、Docker 或额外的代码托管、审批平台。下面用本地裸仓充当远端，示例无需 Git 托管账号。请先备好 Key，首次下载依赖和等待模型响应会影响实际用时。

### 1. 终端 A · 启动工作台

```sh
git clone --depth 1 --branch codex/local-git-delivery https://github.com/yunine9/mfc-open.git
cd mfc-open
cp .env.example .env
npm ci
npm ci --prefix web
npm run build --prefix web
```

用文本编辑器打开仓库根目录的 `.env`。以 DeepSeek 为例，替换下面三项，把你自己的密钥填在最后一个等号右侧。

```dotenv
OPENAI_BASE_URL=https://api.deepseek.com
OPENAI_MODEL=deepseek-flash
OPENAI_API_KEY=
```

```sh
npm run serve
```

保持终端 A 运行。打开[本地工作台](http://127.0.0.1:8787)，账号填 `dev`，密码用终端首次启动时打印的随机密码。

### 2. 终端 B · 准备一个有验收标准的仓库

复制整段执行。初始代码导出 `0`，测试要求返回 `42`。Git 身份只用于这次示例提交。

```sh
demo=$(mktemp -d)
repo="$demo/origin.git"
git init -q -b trunk "$demo/seed"
printf '%s\n' 'export const result = 0;' > "$demo/seed/result.mjs"
cat > "$demo/seed/test.mjs" <<'JS'
import assert from 'node:assert/strict';
import { result } from './result.mjs';
assert.equal(result, 42);
console.log('PASS: result = 42');
JS
git -C "$demo/seed" add result.mjs test.mjs
git -C "$demo/seed" -c user.name=Demo -c user.email=demo@example.org commit -qm "Seed demo"
git clone -q --bare "$demo/seed" "$repo"
printf '交付代码仓：%s\n' "$repo"
```

### 3. 浏览器 · 提交需求并审批

1. 点击 **发起新任务**。任务名称填 `让示例测试通过`，**交付代码仓**粘贴终端 B 打印的绝对路径（以 `origin.git` 结尾）。基线分支留空，工作台会使用 `trunk`。
2. 将下面这句话粘贴进**需求说明**，点击 **确认发起**。

   > 将 result.mjs 导出的常量 result 从 0 改为 42。只修改并提交 result.mjs，保留原测试，运行 node test.mjs 验收。

3. 在任务页等第一张审批卡。确认规格里写明 `result = 42` 后，点 **确认进入写设计**。第二张卡里核对只改一个文件、用原测试验收，再点 **确认进入写代码**。
4. 编码结束后，在终审卡核对工作分支和提交 SHA，选 **确认推送**，点 **提交决定**。要改代码就选 **退回修改** 并写明原因。看到 **已推送到工作分支** 后即可验收。

### 4. 回到终端 B · 从远端验证

在刚才创建仓库的同一个终端执行。这个全新的裸仓只有 `trunk` 和工作台推送的一个分支。

```sh
branch=$(git --git-dir="$repo" for-each-ref --format='%(refname:short)' refs/heads | grep -vx trunk)
git --git-dir="$repo" rev-parse "$branch"
git --git-dir="$repo" diff --name-only trunk "$branch"
check=$(mktemp -d)
git clone -q --branch "$branch" "$repo" "$check"
node "$check/test.mjs"
```

第一条输出的提交 SHA 应与网页回执相同，文件列表应只有 `result.mjs`，最后应看到 **`PASS: result = 42`**。此时任务已在独立分支交付。

## 最小配置

| 变量 | 是否必填 | 填什么 |
| --- | --- | --- |
| `OPENAI_BASE_URL` | 使用其他服务商时必填 | API 根地址。默认 `https://api.openai.com/v1`，DeepSeek 用 `https://api.deepseek.com`。 |
| `OPENAI_API_KEY` | 必填 | 上述服务商签发的 API Key。 |
| `OPENAI_MODEL` | 必填 | 该 Key 可调用的模型 ID，例如 `deepseek-flash`。 |

更换模型时，可以在服务商文档中核对根地址和模型 ID。[DeepSeek 接入文档](https://api-docs.deepseek.com/)

<details>
<summary>可选的登录密码与其他默认值</summary>

首次启动前，可在 `.env` 设置至少 10 个字符的 `MFC_WEB_PASSWORD`。留空会生成随机密码，重启后沿用已有账号。更多默认值见[运行依赖说明](DEPENDENCIES.md)。

</details>

## 核心特性与工程保障

- **规格和设计分别审批。** 先确认验收标准，再确认实现范围。需要返工时，意见和下一轮决定都留在任务里。
- **防止运行文件混入交付。** 每个任务在独立 Git 工作区执行。提交历史若带入受保护的运行文件，交付检查会拦截并提示清理。
- **审批绑定具体提交。** 终审批的是分支和 SHA。提交变化需要重新确认。推送后工作台再读取远端分支核对 SHA。
- **审批可以跨重启。** 任务状态和审批记录写入本地 `.tasks/`。保留这个目录，重新启动服务即可回到原任务，继续处理待审批事项。

## 常见问题

**模型报 401 或找不到模型？** 核对 `.env` 里的 Key、模型 ID 和 API 根地址是否属于同一家服务商。根地址不要附加 `/chat/completions`。保存后在终端 A 按 Ctrl+C，重新运行 `npm run serve`。

**打开网页看到构建提示，或端口已占用？** 前者在仓根运行 `npm run build --prefix web` 后刷新。后者可用 `npm run serve -- --port 8788` 启动，再打开 [127.0.0.1:8788](http://127.0.0.1:8788)。

**一直在等，远端只有 trunk？** 回到任务页右侧检查审批卡。规格、设计和最终推送分别需要你确认。终审批过后，回执才会出现。

**推送被拒后怎么继续？** 本地裸仓检查写权限。HTTPS 私有仓在「个人设置」检查 Git 凭据。如果远端同名分支已有其他提交，先核对并解决分支冲突，再在失败任务里点 **重跑续推** 或 **重新尝试交付**。
