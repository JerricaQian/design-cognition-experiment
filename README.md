# Fieldwork 实验工具

一个无需构建步骤的静态前端 demo。直接用浏览器打开 `index.html`，或从此目录启动本地静态服务：

```bash
python3 -m http.server 8080
```

然后访问 `http://localhost:8080`。

## 已实现

- 实验编号校验与任务会话。
- IC、HC、AC、SC 四种模式；每个模式包含 7 个认知阶段，共 28 个任务。
- 顶部进度仅呈现四种模式，任务卡展示当前模式内的阶段进度。
- IC 的类比推理任务内置 Keep 案例；每个模式均含情境构建、问题定义、方案构想、类比推理、反思、方案重构与合成。
- 每一任务先呈现阶段说明，再进入任务卡中的白底黑十字静息方框；点击十字或按 Enter / 空格键后，显示具体题目。
- IC 模式不呈现 AI 协作区；HC、AC、SC 通过右侧按钮打开 AI 抽屉。
- 90 秒倒计时与后台开始/结束时间锚点；结束页可导出 JSON 实验记录。
- 非 IC 条件在每个任务中各有一次内嵌 AI 协作机会；导出记录包含聊天内容。
- 响应式布局、语义化 HTML、键盘焦点和无障碍弹窗。

## GitHub Pages

推送到 `main` 后，GitHub Actions 会部署静态网页。首次部署后，在仓库 **Settings → Pages** 中将 Source 设为 **GitHub Actions**。

## OpenAI API 接入

`worker/` 是 Cloudflare Worker 后端，前端的 `app.js` 仅请求其 `/api/ai` 接口。API Key 绝不能写入仓库、`config.js` 或浏览器代码。

1. 在 Cloudflare 的 `design-cognition-api` Worker 设置中添加 Secret `OPENAI_API_KEY`，并将 `ALLOWED_ORIGIN` 设为网站的来源（当前为 `https://jerricaqian.github.io`）。
2. 默认使用 `gpt-6.2-sol`，推理强度设为 `low`。如需改用项目可访问的兼容模型，设置普通变量 `OPENAI_MODEL`。
3. 从 `worker/` 目录执行 `npx wrangler deploy`。现有 Worker 地址可继续使用。若另行创建 Worker，将 `config.js` 中的 `aiApiUrl` 更新为新 Worker 的完整 `/api/ai` 地址。

Worker 根据 `condition` 选择 HC、AC、SC 各自的协作指令，并向 OpenAI 发送当前题目和被试提交的文字。请求不包含被试编号，且显式设置 `store: false`。

## 提示词设置

1. 在 Cloudflare 建立 D1 数据库 `design-cognition-prompts`，为 `design-cognition-api` 添加数据库绑定 `PROMPTS_DB`。Worker 会自动创建表，并以现有模式提示词初始化 v1。
2. 在同一个 Worker 中，把网站共用入口密码保存为 Secret `SITE_PASSWORD`。入口页通过 `POST /api/site-access` 验证密码，Worker 使用有效的访问凭证授权提示词管理和实验接口。
3. 发布 Worker 并使用网站访问凭证验证 `POST /api/prompt-session` 返回 `sessionId` 和 `version`，同时发布 GitHub Pages。若通过 Wrangler 发布并管理绑定，请在 `worker/wrangler.toml` 中填入 D1 数据库 ID。

通过网站密码后可从首页右上角打开「提示词设置」，编辑、保存本机草稿、测试和发布。所有获准进入网站的人都有这些权限。每次发布新增一套版本，开场时锁定当时的版本，TXT 记录该版本号。D1 保存提示词版本、随机场次 ID、访问凭证摘要和临时登录计数。

本地回归检查使用 Node.js 24，运行 `node --test worker/test/prompt-versions.test.mjs`。
