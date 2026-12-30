# Changelog

All notable changes to this project are documented here. This project follows
[Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-12-30

### Changed
- **收敛为单一入口**：移除 Basic / Full 双版本与两套 Skill。
  - 统一 CLI `insightify`（`src/cli.js`）：HTML/PNG/both、L7、dashboard、远程 URL、refine 全部可用，默认 `--format html`；新增 `mcp` 子命令启动 stdio MCP。
  - 移除 `insightify-basic` / `insightify-full` / `setup-basic.sh`；`insightify` bin 改为统一 CLI（无参数且非 TTY 启动时仍兼容进入 stdio MCP）。
  - 单一 Skill `skills/insightify/SKILL.md`；`insightify-install-skill` 不再需要版本参数；npm scripts 改为 `install:skill` / `chart`。
  - 能力按实际依赖降级：缺少 `canvas` 时 `--format both` 自动降级为 HTML、`--format png` 明确报错；`--omit=optional` 保留为进阶安装选项（仅 HTML、跳过原生依赖）。

## [0.1.1] - 2026-12-30

### Changed
- 发布流程迁移到 **npm Trusted Publishing (OIDC)**：`release.yml` 移除 `NODE_AUTH_TOKEN`，GitHub Actions 推送 `v*` tag 自动发布，无需长期 token 或交互式 2FA。
- 发布工作流使用 Node 22 + npm 11（满足 Trusted Publishing 要求 npm ≥ 11.5.1 且保持 canvas 预编译兼容）。

## [0.1.0] - 2026-12-25

### Added
- **npm 发布**
  - 包名定为 `@blinkbean/insightify`（`insightify` 已被 npm 占用），`publishConfig.access=public`。
  - 新增 `insightify-install-skill` bin；全局安装提供 `insightify` / `insightify-basic` / `insightify-full` / `insightify-http`。
  - 修复 `files` 遗漏 `assets/`（离线地理底图），否则 npm 安装后地图图报错。
  - README / Skill 增加 `npm install -g @blinkbean/insightify`、`npx -y @blinkbean/insightify`、`npx skills add blinkbean/insightify` 用法。
- **发布 npm + 跨平台**
  - `package.json` 增加 `files`、`engines (>=20)`、`exports`、`bin`、`license`、`keywords`。
  - `canvas` 与 `@antv/g2-ssr` 改为 `optionalDependencies`；PNG 不可用时给出明确提示，`format: both` 自动降级为仅 HTML。
  - G2 / L7 UMD 资源改用 `createRequire` 解析，修复发布为依赖后路径失效的问题。
  - 跨平台字体候选（macOS / Linux / Windows）+ `CHART_FONT_FAMILY` 覆盖。
- **远程数据 URL 输入**
  - `source` 新增 `url`：服务端拉取 csv/tsv/json/jsonl，带 30s 超时、200MB 上限、SSRF 私网拦截、`CHART_ALLOWED_HOSTS` 放行、`CHART_ALLOW_URL=0` 关闭。
- **HTTP 模式 + Docker**
  - 新增 `src/http.js`：Streamable HTTP transport、`/mcp`、`/healthz`、会话管理、优雅退出。
  - `createServer()` 工厂（`src/mcp.js`），stdio 与 http 共用。
  - HTTP 模式禁用本地 `path`、固定输出目录，防远程读写本机文件。
  - 新增 `Dockerfile`、`.dockerignore`、`docker-compose.yml`（含 canvas 运行库与 Noto CJK 字体）。
- **工程完善**
  - 新增 `LICENSE`（MIT）、英文 README（现默认 `README.md`，中文为 `README.zh-CN.md`）、本 `CHANGELOG.md`。
  - 新增 `test/url.test.js`、`test/http.test.js`。
- **国际化**
  - 新增 `src/i18n.js` 与 `CHART_LANG=zh|en`：切换工具标题、描述、参数说明、意图标签（`INTENTS_EN`）。
  - 图表目录与运行时结果文本暂保持中文（后续阶段）。
- **开源基础设施**
  - `git init`，扩充 `.gitignore`，新增 `.nvmrc`。
  - `package.json` 增加 `author` / `repository` / `homepage` / `bugs`（blinkbean/insightify）。
  - 新增 `CONTRIBUTING.md`、`SECURITY.md`、`CODE_OF_CONDUCT.md`、`NOTICE`（含 AntV 商标声明）。
  - README 增加 license / node / MCP 徽章。
- **CI 与质量门禁**
  - `.github/workflows/ci.yml`：lint+pack、`ubuntu/macos/windows × node 20/22` 测试矩阵、覆盖率。
  - `.github/dependabot.yml`：npm 与 GitHub Actions 每周依赖更新。
  - 新增 ESLint（flat config）、`.editorconfig`；脚本 `lint` / `lint:fix` / `test:coverage`。
  - README 增加 CI 徽章。
- **协作模板与发布**
  - `.github/ISSUE_TEMPLATE/`（bug / feature / config）、`PULL_REQUEST_TEMPLATE.md`、`CODEOWNERS`。
  - `.github/workflows/release.yml`：推送 `v*` tag 时自动 lint + test + `npm publish --provenance`。
  - `package.json` 增加 `devDependencies`（eslint / @eslint/js）。
- **借鉴 dataviz（P0）**
  - `lint.js` 改为结构化：`lintDetailed()` 返回 `{ code, message, fix }`，`fix` 可直接合并进 spec；新增防误导规则（堆叠图含负值）。
  - `render_chart` 结果新增 `fixes`、`meta`（库版本 / 生成时间 / 行数）；过滤后为空时返回 `{ empty: true, reason }` 友好空状态。
  - `recommend_chart` 首选候选附结论式标题与 `insight`（第一名 / 占比 / 峰值位置）。
  - `list_charts` 目录新增 `avoid`（何时别用）与 `examples`（可直接照抄的 spec）。
  - 新增 `test/insights.test.js`。
- **借鉴 dataviz（P1）**
  - 新增 `refine_chart` 工具与 `src/refine.js`：一句话确定性修改 spec（图表类型 / topN / 排序 / 对数 / 平滑 / 堆叠 / 主题 / 聚合 / 格式 / 尺寸 / 标题）。
  - `line / area / step_line` 支持 `referenceLines`（水平参考线）与 `annotatePeak`（峰值点 + 数值）。
  - HTML 产物增加 `role="img"`、`aria-label`、`meta description`，并按 `CHART_LANG` 设置 `<html lang>`。
  - 新增色盲友好色板（`CHART_PALETTE=colorblind`，Okabe–Ito）。
  - 新增 `test/refine.test.js`。
- **国际化（运行时反馈）**
  - `lint` 全部规则、`refine_chart` 改动理由、过滤空状态提示均改为中英双语，跟随 `CHART_LANG`。
  - 新增 `test/i18n-en.test.js`（子进程隔离验证 `CHART_LANG=en`）。
- **继续完善（P2）**
  - `list_charts` 目录英文化：`src/catalog-en.js` 提供 label / when / options / avoid 英文覆盖；字段描述改为英文结构化（required/optional + 类型）。
  - `recommend_chart` 候选 `label` 与理由按 `CHART_LANG` 输出英文（英文理由按图表类型生成）。
  - 新增 TypeScript 声明 `types/*.d.ts`，`package.json` 增加 `types` 与 `exports` 的 `types` 条件，新增 `./refine` 导出。
  - 新增 `render_dashboard` 工具：同一份数据 + 多个 spec → 单个离线 HTML 仪表盘（网格、各图独立交互，只支持 html）。
  - 示例数据改为原子写入，修复多测试进程并发读写竞态。
  - 新增 `test/dashboard.test.js`。

### Changed
- `profileTool` / `recommendTool` 改为异步（支持 URL 拉取）；`dataset()` 保持同步以兼容既有调用。
