---
name: insightify-full
description: 本地完整版图表能力（HTML/PNG、L7 WebGL 地图、仪表盘、HTTP MCP、远程 URL、全部图表与注释）。当用户需要高质量 PNG 出图、L7 3D/流光地图、多图仪表盘、复杂地理/流向图，或要接入 MCP 客户端时使用。适用于具备本地开发环境、可按文档完成安装与命令行操作的用户。
---

# insightify 完全版（全部能力）

当前渲染层基于 AntV G2 / L7（MIT 许可，归属与许可全文见 NOTICE）；后续版本可继续接入其他可视化库。

完整版支持全部图表类型、PNG/HTML/both 输出、L7 WebGL 地理图（3D 弧线/挤出/涟漪/流光）、仪表盘、远程 URL 数据、HTTP MCP、对话式 refine，以及自动副标题、TopN 95% 覆盖、峰值/谷值/离群点标注与趋势线。

## 首次准备（需要一定基础）

npm 包名 `@blinkbean/insightify`，任选一种方式：

```bash
# 方式 A：全局安装 npm 包（推荐，无需克隆仓库；安装全部能力含可选 canvas）
npm install -g @blinkbean/insightify
# 方式 B：仓库根目录
bash setup.sh          # 安装依赖（含可选 canvas 原生包）+ 注册 Claude Code / Claude Desktop MCP
```

- PNG 依赖 `canvas`（可选依赖）；缺失时 `--format both` 会降级为仅 HTML，`--format png` 会报错并提示原因。需要 Node 20+，PNG 还需本机中文字体（`CHART_FONT` 可指定）。
- L7 是 `@antv/l7`（已随 npm install 安装），HTML 才会用 L7，PNG 始终是 G2 静态版。
- 已全局安装时，CLI 直接用 PATH 上的 `insightify-full`；Skill 也可用 `insightify-install-skill full` 或仓库脚本安装（会自动把本机项目路径写入 Skill，无需手动配置环境变量）：

```bash
npm run install:skill:full
```

如果是手动复制 Skill 目录，把下面的 `/path/to/insightify` 改成项目文件夹路径：

```bash
export CHART_HOME="/path/to/insightify"
CLI="node $CHART_HOME/src/cli-full.js"
```

## CLI 标准工作流

1. **数据画像**：
   ```bash
   $CLI profile --path data.csv        # 也可 --url https://... 或 --data '[...]'
   ```
   返回字段画像与 `quality`（重复行、空值率、小样本、离群、时间缺口）。

2. **推荐**：
   ```bash
   $CLI recommend --path data.csv --intent trend --fields '{"x":"date","y":"value"}'
   ```
   返回候选 spec、`insight`/`insights`、`whyNot`、`clarify`。

3. **渲染**：
   ```bash
   $CLI render --path data.csv \
     --spec '{"chart":"line","x":"date","y":"value"}' \
     --format both --out-dir output --name trend
   $CLI render --path data.csv --spec '{"chart":"od_map","lon":"lon","lat":"lat","lon2":"lon2","lat2":"lat2","engine":"l7","l7":{"arcHeight":0.3},"animate":"comet"}' --format html
   ```
   复杂 spec 建议 `--spec-file spec.json` 或 `--payload '{"tool":"render","args":{...}}'` / `--payload-file`。
   `--format`：`png`（默认）、`html`、`both`。返回 `files`、`lint`/`fixes`（可合并补丁）、`warnings`、`notes`、`embed`（HTML iframe 片段）、`meta`（`dataHash`/`specVersion`/`libVersion`/`dataQuality`）。

4. **仪表盘**：
   ```bash
   $CLI dashboard --path data.csv --charts-file charts.json --out-dir output --name dashboard
   # charts.json: [{"spec":{"chart":"bar","x":"c","y":"v"},"title":"标题"}, ...]（最多 12 张）
   ```
   只支持 HTML；个别坏图会跳过并记入 `warnings`。

5. **细化**：
   ```bash
   $CLI refine --spec-file spec.json --instruction "改成柱状图，top 10，暗色主题，加峰值标注"
   ```

## 可选高级参数

- 注释与趋势：`annotatePeak` / `annotateValley` / `annotateOutliers`（IQR）/ `trendline: "mean"|"linear"` / `referenceLines`（line/area/step_line 单系列）。
- 自动：`autoSubtitle`（数据范围/样本量/口径）、`autoTopN`（累计覆盖约 95%）。
- 轴与格式：`yMin`/`yMax`（截断非零轴会触发 lint）、`yFormat`、`yUnit`、`logY`、`colorMap`。
- 地理 L7：`engine: "l7"` + `l7: { pitch, arcHeight, extrude, pulse }`，`animate` 支持 `true/"dash"/"comet"` 或对象；仅影响 HTML。
- 主题：`theme: "dark"`；色盲色板：`CHART_PALETTE=colorblind`。

## MCP / HTTP 接入

- stdio MCP：已全局安装用 `npx -y @blinkbean/insightify`（或仓库内 `node src/server.js`；setup.sh 已可注册 claude mcp 配置）。
- HTTP MCP：`npm run start:http`（默认 127.0.0.1:3000；HTTP 模式禁用本地 path，数据用 `url` / `data`）。
- 工具：`list_charts` / `profile_data` / `recommend_chart` / `refine_chart` / `render_chart` / `render_dashboard`。
- 路径安全：`CHART_ALLOWED_DIRS` 追加允许目录（默认项目/当前目录/CHART_OUT_DIR），HTTP 模式输出固定到 `CHART_OUT_DIR`，远程 URL 默认拦截内网。

## 质量与交付

- 拿到 `lint` 不为空时优先应用 `fixes[i].fix`（可直接合并进 spec）后重画；无法修复的向用户说明。
- 返回给用户：输出文件路径、聚合口径、关键 warnings/lint、以及 `meta` 摘要；不要把整段 HTML 贴进对话。
- 选图速查、`avoid`、`examples` 用 `$CLI list` 查询。
- 环境变量 `CHART_LANG=en` 切换接口文案为英文。

## 与基础版的关系

- 基础版（`insightify-basic`）：只看 HTML，零原生依赖，适合快速上手。
- 完全版（本 skill）：保留全部能力，适合需要 PNG、L7、仪表盘、HTTP/远程数据、MCP 接入的用户。
