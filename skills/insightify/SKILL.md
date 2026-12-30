---
name: insightify
description: 本地图表生成与校验（HTML/PNG、L7 WebGL 地图、仪表盘、MCP、远程 URL、全部图表与注释）。当用户需要数据画像、选图推荐、画图表、修改已有图表 spec、检查图表可读性/误导性，或要接入 MCP 客户端时使用。渲染层基于本地 AntV G2 / L7（MIT 许可，归属见 NOTICE；后续可扩展其他引擎），数据不出本机、无需联网。
---

# insightify

用统一 CLI `insightify` 完成「数据画像 → 图表推荐 → 渲染离线 HTML / PNG → lint/refine → dashboard」全流程。渲染层基于 AntV G2 / L7（MIT 许可，归属与许可全文见 NOTICE）；后续版本可继续接入其他可视化库。

支持：全部图表类型、PNG/HTML/both 输出、L7 WebGL 地理图（3D 弧线/挤出/涟漪/流光）、仪表盘、远程 URL 数据、MCP（stdio / HTTP）、对话式 refine，以及自动副标题、TopN 95% 覆盖、峰值/谷值/离群点标注与趋势线。

PNG 依赖可选依赖 `canvas`（`@antv/g2-ssr`）：缺失时 `--format both` 会自动降级为仅 HTML，`--format png` 报错并说明原因；HTML 始终可用。需要 Node 20+，PNG 还需本机中文字体（`CHART_FONT` 可指定）。

## 首次准备

npm 包名 `@blinkbean/insightify`，任选一种方式：

```bash
# 方式 A：全局安装 npm 包（推荐，无需克隆仓库；含可选 canvas 用于 PNG）
npm install -g @blinkbean/insightify
# 只需 HTML 时跳过原生可选依赖（体积更小，PNG 不可用）
npm install -g @blinkbean/insightify --omit=optional
# 方式 B：仓库根目录（安装依赖 + 注册 Claude Code / Claude Desktop MCP）
bash setup.sh
```

安装后无需联网。

## 定位 CLI

已全局安装时直接用 PATH 上的命令：

```bash
CLI="insightify"
```

或使用仓库自带安装脚本安装本 Skill（会自动把本机项目路径写入 Skill，无需手动配置环境变量；默认安装到 `~/.agents/skills/insightify`）：

```bash
insightify-install-skill
insightify-install-skill --target ~/.claude/skills
```

在仓库内也可以用 `npm run install:skill`。如果是手动复制本 Skill 目录，把下面代码中的 `/path/to/insightify` 改成项目文件夹路径：

```bash
export CHART_HOME="/path/to/insightify"
CLI="node $CHART_HOME/src/cli.js"
```

如果当前就在仓库根目录，可直接用 `node src/cli.js`。数据与输出目录默认允许仓库目录和当前目录；其他目录用 `CHART_ALLOWED_DIRS=/path/a:/path/b` 追加，输出目录可用 `--out-dir` 或 `CHART_OUT_DIR`。

## 标准工作流

1. **画像**（画图前先做，字段名以这里为准）：
   ```bash
   $CLI profile --path data.csv        # 也可 --url https://... 或 --data '[...]'
   ```
   返回 `fields`（type / role / distinct / stats / percent）、`sample` 和 `quality`（重复行、空值率、小样本、IQR 离群、时间缺口）。

2. **推荐**（可选但推荐）：
   ```bash
   $CLI recommend --path data.csv --intent auto
   $CLI recommend --path data.csv --intent trend --fields '{"x":"date","y":"value"}'
   ```
   `intent` 可选：`auto` `trend` `compare` `rank` `composition` `distribution` `correlation` `crosstab` `flow` `funnel` `breakdown` `kpi` `schedule` `geo`。返回最多 3 个候选（含可直接渲染的 `spec`、理由）、首选候选的 `insight`/`insights`，以及 `whyNot`（为什么没推荐某些常见图）和 `clarify`（自动判断有歧义时）。没有用户标题时会自动给结论式标题。

3. **渲染**：
   ```bash
   $CLI render --path data.csv \
     --spec '{"chart":"line","x":"date","y":"value","title":"趋势"}' \
     --out-dir output --name trend
   # 需要 PNG / 同时输出时
   $CLI render --path data.csv \
     --spec '{"chart":"line","x":"date","y":"value"}' \
     --format both --out-dir output --name trend
   # L7 WebGL 地理图（仅 HTML 用 L7，PNG 仍是 G2 静态版）
   $CLI render --path data.csv \
     --spec '{"chart":"od_map","lon":"lon","lat":"lat","lon2":"lon2","lat2":"lat2","engine":"l7","l7":{"arcHeight":0.3},"animate":"comet"}' \
     --format html
   ```
   复杂 spec 用 `--spec-file spec.json`，或一次性传 payload：
   ```bash
   $CLI --payload '{"tool":"render","args":{"path":"/abs/data.csv","spec":{"chart":"bar","x":"c","y":"v"},"out-dir":"output","name":"bar"}}'
   ```
   `--format`：`html`（默认）、`png`、`both`。基础版曾固定 HTML；现在同一入口都支持。

4. **处理结果**：解析 CLI 输出的 JSON，重点看：
   - `files.html` / `files.png`：交付给用户的文件绝对路径（HTML 离线可开，交互、可复制数据、可浏览器端下载 PNG）
   - `lint` / `fixes`：`fix` 是可直接合并进 spec 的补丁；若采纳，合并后重新 `render`，直到 `lint` 为空或已说明原因
   - `warnings` / `notes`：聚合口径、跳过行数、TopN 合并等
   - `rows` / `aggregate` / `meta.dataQuality` / `meta.dataHash` / `meta.specVersion` / `meta.libVersion`
   - `embed.html`：MCP 客户端可用的 iframe 片段
   - `empty: true`：过滤后无数据，提示用户放宽条件，不要当成崩溃

5. **对话式修改**（不需要数据）：
   ```bash
   $CLI refine --spec-file spec.json --instruction "改成条形图，只看前 5 个，加线性趋势线"
   ```
   返回 `spec` 和 `changes`；再拿新 spec 去 render。

6. **仪表盘**（仅 HTML）：
   ```bash
   $CLI dashboard --path data.csv --charts-file charts.json --out-dir output --name dashboard
   # charts.json: [{"spec":{"chart":"bar","x":"c","y":"v"},"title":"标题"}, ...]（最多 12 张）
   ```
   只支持 HTML；个别坏图会跳过并记入 `warnings`。

## 可选高级参数

- 注释与趋势：`annotatePeak` / `annotateValley` / `annotateOutliers`（IQR）/ `trendline: "mean"|"linear"` / `referenceLines`（line/area/step_line 单系列）。
- 自动：`autoSubtitle`（数据范围/样本量/口径）、`autoTopN`（累计覆盖约 95%）。
- 轴与格式：`yMin`/`yMax`（截断非零轴会触发 lint）、`yFormat`、`yUnit`、`logY`、`colorMap`。
- 地理 L7：`engine: "l7"` + `l7: { pitch, arcHeight, extrude, pulse }`，`animate` 支持 `true/"dash"/"comet"` 或对象；仅影响 HTML。
- 主题：`theme: "dark"`；色盲色板：`CHART_PALETTE=colorblind`。

## 选图速查

- 趋势：`line` / `area` / `step_line` / `smallmultiples_line`
- 类别对比：`column`（类别少）、`bar`（TopN 排名）、`grouped_column` / `stacked_column`
- 构成：`pie` / `donut`（≤6 类）、`percent_stacked_column` / `treemap`
- 分布：`histogram`、`boxplot` / `violin`、`scatter` / `density_heatmap`
- 相关：`scatter` / `bubble` / `heatmap`
- 流向/拆解：`sankey` / `funnel` / `waterfall`
- 地理：`choropleth` / `tile_map` / `geo_scatter` / `geo_bubble` / `od_map` / `geo_path`（G2 版无需 L7；`engine: "l7"` 可启用 WebGL 版）
- 单指标：`gauge` / `liquid`，时间排期：`gantt`

完整目录用 `$CLI list`（含每种图的 `when`、`avoid`、`examples`、字段说明和 spec 选项）。

## MCP / HTTP 接入

- stdio MCP：`npx -y @blinkbean/insightify mcp`（或 `$CLI mcp`、`node src/server.js`；`setup.sh` 可注册 Claude Code / Claude Desktop 配置）。兼容旧的无参数启动：由 MCP 客户端以非 TTY stdin 启动时也会进入 stdio 服务。
- HTTP MCP：`insightify-http` 或 `npm run start:http`（默认 127.0.0.1:3000；HTTP 模式禁用本地 path，数据用 `url` / `data`）。
- 工具：`list_charts` / `profile_data` / `recommend_chart` / `refine_chart` / `render_chart` / `render_dashboard`。
- 路径安全：`CHART_ALLOWED_DIRS` 追加允许目录（默认项目/当前目录/CHART_OUT_DIR），HTTP 模式输出固定到 `CHART_OUT_DIR`，远程 URL 默认拦截内网。

## 已验证有效的小技巧

- 先 `profile` 再写 spec，避免字段名/类型猜错。
- 过滤后空数据优先返回 `empty` 状态并解释原因。
- 防误导 lint 会主动提示：负值堆叠、百分比堆叠、双轴误用、截断非零轴（`yMin`）、自定义颜色对比度过低、注释不适用等；有 `fix` 就应用后重画。
- 可选增强（不传不影响默认出图）：`annotatePeak` / `annotateValley` / `annotateOutliers` / `trendline: "mean"|"linear"` / `referenceLines` / `autoSubtitle` / `autoTopN`。

## 质量与交付

- 拿到 `lint` 不为空时优先应用 `fixes[i].fix`（可直接合并进 spec）后重画；无法修复的向用户说明。
- 返回给用户：输出文件路径、聚合口径、关键 warnings/lint、以及 `meta` 摘要；不要把整段 HTML 贴进对话。
- 输出是本地文件路径，不会把图表数据发送到网络；交付前确认路径在白名单目录内。
- 重新渲染相同 spec/data 产出相同 `dataHash` / `specVersion`，便于复现。
- 环境变量 `CHART_LANG=en` 切换接口文案为英文。
