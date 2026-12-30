---
name: insightify-basic
description: 本地零原生依赖的图表生成（HTML 离线文件）。当用户需要看数据画像、选图推荐、画图表、修改已有图表 spec、检查图表可读性/误导性时使用。当前渲染层基于本地 AntV G2（MIT 许可，归属见 NOTICE；后续可扩展其他引擎），数据不出本机、无需联网。基础版只输出离线 HTML，不包含 PNG、L7、仪表盘和远程 URL。
---

# insightify 基础版（HTML-only）

用本仓库的 CLI 完成「数据画像 → 图表推荐 → 渲染离线 HTML → lint/refine」全流程。只需要 Node 20+，不安装 canvas 等原生依赖；图表是单个离线 HTML 文件（内联 G2，带隐藏数据表、下载 PNG 按钮位于浏览器端、复制数据按钮）。

## 首次准备

npm 包名 `@blinkbean/insightify`，任选一种方式：

```bash
# 方式 A：全局安装 npm 包（推荐，无需克隆仓库；HTML-only 可省略可选依赖）
npm install -g @blinkbean/insightify --omit=optional
# 方式 B：仓库根目录执行一次
bash setup-basic.sh
```

安装后无需联网。

## 定位 CLI

已全局安装时直接用 PATH 上的命令：

```bash
CLI="insightify-basic"
```

或者使用仓库自带安装脚本（会自动把本机项目路径写入本 Skill，无需手动配置环境变量）：

```bash
npm run install:skill:basic
```

如果是手动复制本目录到 Agent Skills 目录，把下面代码中的 `/path/to/insightify` 改成你的项目文件夹路径：

```bash
export CHART_HOME="/path/to/insightify"
CLI="node $CHART_HOME/src/cli-basic.js"
```

如果当前就在仓库根目录，可直接用 `node src/cli-basic.js`。数据与输出目录默认允许仓库目录和当前目录；其他目录用 `CHART_ALLOWED_DIRS=/path/a:/path/b` 追加，输出目录可用 `--out-dir` 或 `CHART_OUT_DIR`。

## 标准工作流

1. **画像**（画图前先做，字段名以这里为准）：
   ```bash
   $CLI profile --path data.csv
   ```
   返回 `fields`（type / role / distinct / stats / percent）、`sample` 和 `quality`（重复行、空值率、小样本、IQR 离群、时间缺口）。也支持 `--data '[{"c":"A","v":3}]'`。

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
   ```
   复杂 spec 用 `--spec-file spec.json`，或一次性传 payload：
   ```bash
   $CLI --payload '{"tool":"render","args":{"path":"/abs/data.csv","spec":{"chart":"bar","x":"c","y":"v"},"out-dir":"output","name":"bar"}}'
   ```
   基础版固定输出 HTML：默认 `format: html`；传 `--format png/both` 会报错。

4. **处理结果**：解析 CLI 输出的 JSON，重点看：
   - `files.html`：交付给用户的文件绝对路径（离线可开，交互、可复制数据、可浏览器端下载 PNG）
   - `lint` / `fixes`：`fix` 是可直接合并进 spec 的补丁；若采纳，合并后重新 `render`，直到 `lint` 为空或已说明原因
   - `warnings` / `notes`：聚合口径、跳过行数、TopN 合并等
   - `rows` / `aggregate` / `meta.dataQuality` / `meta.dataHash` / `meta.specVersion`
   - `empty: true`：过滤后无数据，提示用户放宽条件，不要当成崩溃

5. **对话式修改**（不需要数据）：
   ```bash
   $CLI refine --spec-file spec.json --instruction "改成条形图，只看前 5 个，加线性趋势线"
   ```
   返回 `spec` 和 `changes`；再拿新 spec 去 render。

## 选图速查

- 趋势：`line` / `area` / `step_line` / `smallmultiples_line`
- 类别对比：`column`（类别少）、`bar`（TopN 排名）、`grouped_column` / `stacked_column`
- 构成：`pie` / `donut`（≤6 类）、`percent_stacked_column` / `treemap`
- 分布：`histogram`、`boxplot` / `violin`、`scatter` / `density_heatmap`
- 相关：`scatter` / `bubble` / `heatmap`
- 流向/拆解：`sankey` / `funnel` / `waterfall`
- 地理：`choropleth` / `tile_map` / `geo_scatter` / `geo_bubble` / `od_map` / `geo_path`（G2 版，无需 L7）
- 单指标：`gauge` / `liquid`，时间排期：`gantt`

完整目录用 `$CLI list`（含每种图的 `when`、`avoid`、`examples`、字段说明和 spec 选项）。

## 已验证有效的小技巧

- 先 `profile` 再写 spec，避免字段名/类型猜错。
- 过滤后空数据优先返回 `empty` 状态并解释原因。
- 防误导 lint 会主动提示：负值堆叠、百分比堆叠、双轴误用、截断非零轴（`yMin`）、自定义颜色对比度过低、注释不适用等；有 `fix` 就应用后重画。
- 可选增强（不传不影响默认出图）：`annotatePeak` / `annotateValley` / `annotateOutliers` / `trendline: "mean"|"linear"` / `referenceLines` / `autoSubtitle` / `autoTopN`。
- 需要 PNG、L7 WebGL、dashboard、远程 URL 时，提示用户使用**完全版**（`skills/insightify-full`）。

## 限制

- 不包含：PNG 服务端渲染、L7、dashboard、HTTP MCP 服务、远程 URL 数据。
- 输出是本地文件路径，不会把图表数据发送到网络；交付前确认路径在白名单目录内。
- 环境变量 `CHART_LANG=en` 会把结果文本切换为英文。
