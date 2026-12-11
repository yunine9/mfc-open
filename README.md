# MFC Open

在浏览器提交需求，开发者确认规格和设计后，Agent 在本机 Git 工作区写代码、测试并提交。最后一次 Web 审批会显示工作分支和提交 SHA。确认推送后，服务核对远端 SHA 并结束任务。

## 安装步骤

在 macOS 或 Linux 上准备 Node.js 24 或更高版本、npm、Git，以及一个支持流式 Chat Completions 和工具调用的 OpenAI 兼容模型。服务和 Agent 在当前用户权限下运行，请使用可信的代码仓。

```sh
git clone https://github.com/yunine9/mfc-open.git
cd mfc-open
npm ci
npm ci --prefix web
npm run build --prefix web
cp .env.example .env
```

在 `.env` 填写 `OPENAI_MODEL` 和 `OPENAI_API_KEY`。使用其他服务商时，将 `OPENAI_BASE_URL` 改为它的 API 根地址。保存后启动服务。

```sh
npm run serve
```

打开 [本地工作台](http://127.0.0.1:8787)，用账号 `dev` 登录。首次启动会在终端打印随机密码，也可以提前在 `.env` 设置至少 10 个字符的 `MFC_WEB_PASSWORD`。任务和审批记录默认保存在 `.tasks/`。

## 使用说明

1. 点击「发起新任务」，填写需求和代码仓。可使用已有提交的本地 Git 仓的绝对路径，或有推送权限的 HTTPS 克隆地址。基线留空会跟随仓库的默认分支。
2. 在任务页阅读规格和实施设计，分别批准或填写修改意见。Agent 会在独立工作区创建任务分支，完成修改、测试和 Git 提交。
3. 核对推送确认卡里的分支和 SHA，选择「确认推送」或「退回修改」。推送成功后可在原仓查看工作分支，基线分支保留原提交。

运行 `npm test` 可检查公开版的 Git 地址、工作台数据和端到端交付。单独运行 `npm run test:acceptance` 可复验下单、审批、重启和 Git 推送。测试只带入 TS 源码与静态资源，使用本地模型协议样例及临时 Git 远端。它检查退回修改、重启恢复、远端拒绝推送后的重试，以及最终提交的 SHA 和内容。

[运行依赖与缺省行为](DEPENDENCIES.md)
