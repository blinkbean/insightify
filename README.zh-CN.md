# insightify

[English](README.md) | 简体中文

[![CI](https://github.com/blinkbean/insightify/actions/workflows/ci.yml/badge.svg)](https://github.com/blinkbean/insightify/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@blinkbean/insightify.svg)](https://www.npmjs.com/package/@blinkbean/insightify)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)
![MCP](https://img.shields.io/badge/MCP-stdio%20%7C%20HTTP-6f42c1)

本地化图表生成与校验工具：数据画像、推荐、渲染全部在本机完成，不访问网络。

<table>
<tr>
<td align="center" width="25%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-line"><img src="docs/images/line.png" width="180" alt="折线图"></a></td>
<td align="center" width="25%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-column"><img src="docs/images/column.png" width="180" alt="柱状图"></a></td>
<td align="center" width="25%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-pie"><img src="docs/images/pie.png" width="180" alt="饼图"></a></td>
<td align="center" width="25%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-od_map"><img src="docs/images/od_map.png" width="180" alt="OD 流向地图"></a></td>
</tr>
</table>

<p align="center"><sub>单文件离线 HTML · 58 种图表 · <a href="https://blinkbean.github.io/insightify/gallery/">在线预览</a> · <a href="#支持的图表">全部图表</a></sub></p>

## 快速开始

### 环境要求

Node.js 20+（`node -v` 确认；无需 Python、数据库或外部服务）及一份数据文件（`.csv` / `.tsv` / `.json` / `.jsonl`，含表头；示例见 `examples/data/`）。使用 nvm 时，MCP 配置请填写 `node` 绝对路径（`which node`）。

### 1. 安装（推荐 npm，无需克隆仓库）

npm 包名为 [**`@blinkbean/insightify`**](https://www.npmjs.com/package/@blinkbean/insightify)。

```bash
# 全局安装（推荐）：CLI + MCP；包含用于 PNG 的可选 canvas
npm install -g @blinkbean/insightify
# 仅 HTML：跳过原生可选依赖（PNG 不可用；`both` 自动降级为 HTML）
npm install -g @blinkbean/insightify --omit=optional
# 不全局安装，直接运行 stdio MCP 服务
npx -y @blinkbean/insightify mcp
```

更喜欢本地克隆？克隆仓库后运行 setup 脚本：

```bash
git clone https://github.com/blinkbean/insightify.git
cd insightify
bash setup.sh   # 安装依赖并注册本机 Claude Code / Claude Desktop MCP
```

Linux 如 PNG 缺少系统库：`sudo apt-get install libcairo2 libpango-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 fonts-noto-cjk`。

全局安装会在 PATH 上提供 `insightify`（统一 CLI；`insightify mcp` 启动 stdio MCP 服务）、`insightify-http` 与 `insightify-install-skill`。

### 2. 命令行使用

```bash
# 数据画像（字段名以此为准）
insightify profile --path data.csv
# 图表推荐（可选）
insightify recommend --path data.csv --intent auto
# 渲染离线 HTML（默认 --format html）
insightify render --path data.csv \
  --spec '{"chart":"bar","x":"类别字段","y":"数值字段"}' \
  --out-dir output --name demo
# PNG / both、L7 地理图、dashboard
insightify render --path data.csv \
  --spec '{"chart":"bar","x":"类别字段","y":"数值字段"}' \
  --format both --out-dir output --name demo
insightify dashboard --path data.csv --charts-file charts.json --out-dir output
```

- 把数据文件放在项目目录后可直接用 `--path data.csv`（其他位置填实际路径）；读写其他目录时设置 `CHART_ALLOWED_DIRS=/数据目录`。结果 JSON 中的 `files.html` / `files.png` 即输出路径。
- **预览 HTML**：直接用浏览器打开 `files.html`（离线单文件）。在 `render` 后加 `--open` 可自动拉起默认浏览器（macOS `open`、Linux `xdg-open`、Windows `start`）。无桌面/远程环境可用静态服务器：`python3 -m http.server -d output 8000`，然后访问 `http://<主机>:8000/<name>.html`；MCP 客户端也可用返回的 `embed.html`（iframe 片段）嵌入页面。

### 3. 接入 Agent（Skill）

使用内置安装脚本安装 Skill（默认安装到 `~/.agents/skills/insightify`），也可用 `--target` 指定宿主目录：

```bash
# 已 npm 全局安装
insightify-install-skill                                # 安装 ~/.agents/skills/insightify
insightify-install-skill --target ~/.claude/skills      # 自定义目录
# 或本地克隆仓库
npm run install:skill
node scripts/install-skill.mjs --target ~/.claude/skills
```

安装脚本会自动把本机项目路径写入已安装的 Skill，**无需手动设置 CHART_HOME**。如果是手动复制 Skill 目录，在项目目录内执行一次：

```bash
export CHART_HOME="$PWD"
```

也可以直接从 GitHub 用 skills CLI 安装：`npx skills add blinkbean/insightify`。这种方式不会绑定本地路径，需要 PATH 上已有 `insightify`（来自 npm 全局安装）或手动设置 `CHART_HOME`。

新开会话后直接描述需求，例如“分析 `/路径/data.csv` 并推荐图表后画出来”或“改成条形图，只看前 10 个”。

### 4. 接入 MCP（可选）

```bash
# 仅 npm 安装，无需克隆
claude mcp add insightify -- npx -y @blinkbean/insightify mcp
# 或本地克隆仓库
bash setup.sh
# 或手动：claude mcp add insightify -- "$(which node)" "$PWD/src/server.js"
```

重启客户端后生效；JSON 配置见“接入 agent”。

### 5. 常用操作与排错

| 场景 | 做法 |
|---|---|
| 修改已有图表 | `insightify refine --spec-file spec.json --instruction "改成柱状图，top 10"` |
| 处理可读性建议 | 查看 `render` 返回的 `lint` / `fixes`，将 `fixes[i].fix` 合并进 spec 后重画 |
| 过滤 / 派生字段 | 在 spec 中使用 `filter` / `calc` |
| 复杂参数 | `--spec-file spec.json` 或 `--payload '{"tool":"render","args":{...}}'` |
| 安装自检 | `insightify version`；`npm test` |
| 路径白名单 | `CHART_ALLOWED_DIRS=/目录1:/目录2` |
| PNG / 字体问题 | 检查 canvas、设置 `CHART_FONT`，或改用 `--format html` |

```
profile_data      数据画像（代码）：字段类型、角色、基数、分布、时间粒度
      ↓
recommend_chart   规则推荐（代码）：意图 × 字段特征 → 最多 3 个候选 + 理由 + spec
      ↓
LLM               从候选里选一个，改标题、topN 等
      ↓
render_chart      校验 + 整理数据（聚合、Top-N、排序、累计）→ G2 出 PNG / HTML
      ↓
lint              可读性检查：量级差、类别过多、切片过小 → 给出改法
```

## 能力概览

一个包、一个 CLI（`insightify`）、一个 Skill（`insightify`），无需在版本之间选择：

- **离线 HTML 图表（默认）**：单个自包含文件，带隐藏数据表、复制数据按钮与浏览器端“下载 PNG”按钮；零原生依赖即可运行。
- **服务端 PNG / both**：由可选依赖 `canvas` + `@antv/g2-ssr` 提供；不可用时 `--format both` 自动降级为仅 HTML，`--format png` 会说明原因。
- **全部图表类型、推荐、lint、refine、注释与趋势线**，以及 L7 WebGL 地理图（`engine: "l7"`）、多图 dashboard、远程 URL 数据、MCP（stdio / HTTP）。

复杂参数建议使用 `--payload '{"tool":"render","args":{...}}'` 或 `--spec-file`。

## 能力预览

在线预览（GitHub Pages）：<https://blinkbean.github.io/insightify/gallery/> — 点击下方图表表格中的任意图表可直接跳转到对应交互预览。

```bash
npm run gallery
open gallery/index.html
```

`gallery/index.html` 是单文件，内联了 G2，不联网也能打开，图表可以悬停查看数值。页面包含：

- **图表目录**：58 种图表，按用途分 6 组，三列小图，每张图统一 360×300。每种图表配一份贴合它的示例数据，附 spec 和处理说明。
- **按意图推荐**：10 个分析问题，每个列出候选图表、打分、理由，以及首选 spec 的渲染结果。
- **数据画像**：两份示例数据的字段识别结果。
- **可读性检查**：lint 报警前后的对比。

示例数据由 `scripts/gen-examples.js` 生成到 `examples/data/`（44 份 CSV，覆盖图书馆、咖啡店、课程、气象、共享单车、果园等中性场景，固定随机种子），全部是合成数据，只用于演示。

## 支持的图表

<!-- charts:start -->
所有示例图尺寸相同（480×360），下表固定 3 列、每张图显示为 280×210。共 58 种。

<table>
<tr><th colspan="3" align="left">趋势</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-line"><img src="docs/images/line.png" width="280" height="210" alt="line"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-line"><code>line</code> 折线图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-area"><img src="docs/images/area.png" width="280" height="210" alt="area"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-area"><code>area</code> 面积图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-smallmultiples_line"><img src="docs/images/smallmultiples_line.png" width="280" height="210" alt="smallmultiples_line"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-smallmultiples_line"><code>smallmultiples_line</code> 分面折线图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-sparkline"><img src="docs/images/sparkline.png" width="280" height="210" alt="sparkline"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-sparkline"><code>sparkline</code> 迷你图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-dual_axis"><img src="docs/images/dual_axis.png" width="280" height="210" alt="dual_axis"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-dual_axis"><code>dual_axis</code> 双轴图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-candlestick"><img src="docs/images/candlestick.png" width="280" height="210" alt="candlestick"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-candlestick"><code>candlestick</code> K 线图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-helix"><img src="docs/images/helix.png" width="280" height="210" alt="helix"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-helix"><code>helix</code> 螺旋图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-step_line"><img src="docs/images/step_line.png" width="280" height="210" alt="step_line"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-step_line"><code>step_line</code> 阶梯线图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-confidence_band"><img src="docs/images/confidence_band.png" width="280" height="210" alt="confidence_band"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-confidence_band"><code>confidence_band</code> 置信带折线图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-calendar_heatmap"><img src="docs/images/calendar_heatmap.png" width="280" height="210" alt="calendar_heatmap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-calendar_heatmap"><code>calendar_heatmap</code> 日历热力图</a></td>
<td></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">对比与排名</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-column"><img src="docs/images/column.png" width="280" height="210" alt="column"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-column"><code>column</code> 柱状图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-bar"><img src="docs/images/bar.png" width="280" height="210" alt="bar"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-bar"><code>bar</code> 条形图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-grouped_column"><img src="docs/images/grouped_column.png" width="280" height="210" alt="grouped_column"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-grouped_column"><code>grouped_column</code> 分组柱状图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-stacked_column"><img src="docs/images/stacked_column.png" width="280" height="210" alt="stacked_column"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-stacked_column"><code>stacked_column</code> 堆叠柱状图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-radar"><img src="docs/images/radar.png" width="280" height="210" alt="radar"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-radar"><code>radar</code> 雷达图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-radial_bar"><img src="docs/images/radial_bar.png" width="280" height="210" alt="radial_bar"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-radial_bar"><code>radial_bar</code> 径向条形图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-dumbbell"><img src="docs/images/dumbbell.png" width="280" height="210" alt="dumbbell"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-dumbbell"><code>dumbbell</code> 哑铃图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-lollipop"><img src="docs/images/lollipop.png" width="280" height="210" alt="lollipop"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-lollipop"><code>lollipop</code> 棒棒糖图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-slope"><img src="docs/images/slope.png" width="280" height="210" alt="slope"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-slope"><code>slope</code> 坡度图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-bump"><img src="docs/images/bump.png" width="280" height="210" alt="bump"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-bump"><code>bump</code> 排名变化图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-bullet"><img src="docs/images/bullet.png" width="280" height="210" alt="bullet"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-bullet"><code>bullet</code> 子弹图</a></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">构成</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-pie"><img src="docs/images/pie.png" width="280" height="210" alt="pie"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-pie"><code>pie</code> 饼图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-donut"><img src="docs/images/donut.png" width="280" height="210" alt="donut"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-donut"><code>donut</code> 环图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-rose"><img src="docs/images/rose.png" width="280" height="210" alt="rose"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-rose"><code>rose</code> 玫瑰图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-treemap"><img src="docs/images/treemap.png" width="280" height="210" alt="treemap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-treemap"><code>treemap</code> 矩形树图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-waterfall"><img src="docs/images/waterfall.png" width="280" height="210" alt="waterfall"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-waterfall"><code>waterfall</code> 瀑布图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-sunburst"><img src="docs/images/sunburst.png" width="280" height="210" alt="sunburst"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-sunburst"><code>sunburst</code> 旭日图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-venn"><img src="docs/images/venn.png" width="280" height="210" alt="venn"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-venn"><code>venn</code> 韦恩图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-wordcloud"><img src="docs/images/wordcloud.png" width="280" height="210" alt="wordcloud"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-wordcloud"><code>wordcloud</code> 词云</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-percent_stacked_column"><img src="docs/images/percent_stacked_column.png" width="280" height="210" alt="percent_stacked_column"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-percent_stacked_column"><code>percent_stacked_column</code> 百分比堆叠柱状图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-percent_area"><img src="docs/images/percent_area.png" width="280" height="210" alt="percent_area"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-percent_area"><code>percent_area</code> 百分比面积图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-pareto"><img src="docs/images/pareto.png" width="280" height="210" alt="pareto"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-pareto"><code>pareto</code> 帕累托图</a></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">分布</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-histogram"><img src="docs/images/histogram.png" width="280" height="210" alt="histogram"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-histogram"><code>histogram</code> 直方图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-boxplot"><img src="docs/images/boxplot.png" width="280" height="210" alt="boxplot"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-boxplot"><code>boxplot</code> 箱线图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-violin"><img src="docs/images/violin.png" width="280" height="210" alt="violin"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-violin"><code>violin</code> 小提琴图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-beeswarm"><img src="docs/images/beeswarm.png" width="280" height="210" alt="beeswarm"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-beeswarm"><code>beeswarm</code> 蜂群图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-error_bar"><img src="docs/images/error_bar.png" width="280" height="210" alt="error_bar"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-error_bar"><code>error_bar</code> 误差线图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-density_heatmap"><img src="docs/images/density_heatmap.png" width="280" height="210" alt="density_heatmap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-density_heatmap"><code>density_heatmap</code> 密度热力图</a></td>
</tr>
<tr><th colspan="3" align="left">关系与流向</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-scatter"><img src="docs/images/scatter.png" width="280" height="210" alt="scatter"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-scatter"><code>scatter</code> 散点图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-heatmap"><img src="docs/images/heatmap.png" width="280" height="210" alt="heatmap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-heatmap"><code>heatmap</code> 热力图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-sankey"><img src="docs/images/sankey.png" width="280" height="210" alt="sankey"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-sankey"><code>sankey</code> 桑基图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-parallel"><img src="docs/images/parallel.png" width="280" height="210" alt="parallel"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-parallel"><code>parallel</code> 平行坐标</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-bubble"><img src="docs/images/bubble.png" width="280" height="210" alt="bubble"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-bubble"><code>bubble</code> 气泡图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-vector"><img src="docs/images/vector.png" width="280" height="210" alt="vector"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-vector"><code>vector</code> 向量场</a></td>
</tr>
<tr><th colspan="3" align="left">转化与指标</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-funnel"><img src="docs/images/funnel.png" width="280" height="210" alt="funnel"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-funnel"><code>funnel</code> 漏斗图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-gauge"><img src="docs/images/gauge.png" width="280" height="210" alt="gauge"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-gauge"><code>gauge</code> 仪表盘</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-liquid"><img src="docs/images/liquid.png" width="280" height="210" alt="liquid"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-liquid"><code>liquid</code> 水波图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-gantt"><img src="docs/images/gantt.png" width="280" height="210" alt="gantt"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-gantt"><code>gantt</code> 甘特图</a></td>
<td></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">地理</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-choropleth"><img src="docs/images/choropleth.png" width="280" height="210" alt="choropleth"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-choropleth"><code>choropleth</code> 分级填色地图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-tile_map"><img src="docs/images/tile_map.png" width="280" height="210" alt="tile_map"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-tile_map"><code>tile_map</code> 方格地图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-map_facet"><img src="docs/images/map_facet.png" width="280" height="210" alt="map_facet"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-map_facet"><code>map_facet</code> 分面地图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_bubble"><img src="docs/images/geo_bubble.png" width="280" height="210" alt="geo_bubble"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_bubble"><code>geo_bubble</code> 气泡地图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_scatter"><img src="docs/images/geo_scatter.png" width="280" height="210" alt="geo_scatter"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_scatter"><code>geo_scatter</code> 散点地图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_heatmap"><img src="docs/images/geo_heatmap.png" width="280" height="210" alt="geo_heatmap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_heatmap"><code>geo_heatmap</code> 热力地图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_grid"><img src="docs/images/geo_grid.png" width="280" height="210" alt="geo_grid"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_grid"><code>geo_grid</code> 网格热力地图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_hexbin"><img src="docs/images/geo_hexbin.png" width="280" height="210" alt="geo_hexbin"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_hexbin"><code>geo_hexbin</code> 蜂窝热力地图</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-od_map"><img src="docs/images/od_map.png" width="280" height="210" alt="od_map"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-od_map"><code>od_map</code> OD 流向图</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_path"><img src="docs/images/geo_path.png" width="280" height="210" alt="geo_path"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_path"><code>geo_path</code> 轨迹地图</a></td>
<td></td>
<td></td>
</tr>
</table>
<!-- charts:end -->

### 适用场景与字段

由 `npm run gallery` 按代码里的图表目录自动生成，不要手改。

<!-- scenes:start -->
| 图表 | 名称 | 适用场景 | 字段通道 | 示例数据 |
|---|---|---|---|---|
| `line` | 折线图 | 趋势：数值随时间或有序维度变化，系列 ≤ 8 | x，y，color（可选） | `library_hours` 图书馆三个楼层一天 24 小时的入馆人次，下午高峰在 16 点 |
| `area` | 面积图 | 趋势 + 构成：有 color 时默认堆叠（stack: false 可关闭） | x，y，color（可选） | `monthly_sales` 咖啡店四类饮品 12 个月的销量（杯） |
| `smallmultiples_line` | 分面折线图 | 系列量级差大或系列较多（≤ 12）：每个系列一行，纵轴独立 | x，y，facet | `courses_daily` 五门课程 30 天的学习人数，量级相差两千多倍 |
| `sparkline` | 迷你图 | 很多系列只看走势和最新值，每行一条小折线 | x，y，facet | `courses_daily` 五门课程 30 天的学习人数，量级相差两千多倍 |
| `dual_axis` | 双轴图 | 两个量纲不同的指标（如数量和比率）随同一维度变化；只用于 2 个指标 | x，y，y2 | `monthly_revenue` 书店 12 个月的营收（万元）和环比增长率 |
| `candlestick` | K 线图 | 开盘、收盘、最高、最低四个价格随时间变化 | x，open，close，high，low | `stock_daily` 合成价格指数 40 个交易日的开盘、收盘、最高、最低价 |
| `helix` | 螺旋图 | 很长的时间序列（≥ 100 个点），每圈一个周期，看周期规律 | x，y | `museum_hourly` 7 天每小时的入馆人次（千人次），每天下午高峰，周末更高 |
| `step_line` | 阶梯线图 | 数值按档位跳变（配额、价格、状态），两次变化之间保持不变 | x，y，color（可选） | `reading_quota` 图书馆两档借阅卡 90 天的借阅额度（本），按档位调整 |
| `confidence_band` | 置信带折线图 | 趋势加上下区间（预测区间、分位数带） | x，y，low（可选），high（可选），color（可选） | `temp_forecast` 未来 45 天气温预测（℃）及 80% 预测区间，越往后越宽 |
| `calendar_heatmap` | 日历热力图 | 按天的数值，看星期规律和特殊日期（≥ 4 周） | x，y | `museum_daily` 20 周的每日参观人数（千人次），周末高、国庆长假明显更高 |
| `column` | 柱状图 | 对比：类别 ≤ 12 且标签短 | x，y | `quarterly_revenue` 三家书店四个季度的营收（万元） |
| `bar` | 条形图 | 对比 / 排名：类别多或标签长 | x，y | `city_parks` 15 个城市公园年接待游客（万人次），文件里是乱序 |
| `grouped_column` | 分组柱状图 | 两个维度的对比，分组 ≤ 6 | x，y，color | `quarterly_revenue` 三家书店四个季度的营收（万元） |
| `stacked_column` | 堆叠柱状图 | 对比总量，同时看构成 | x，y，color | `library_weekday` 一周七天各区域的入馆人次，周末活动区明显增加 |
| `radar` | 雷达图 | 多指标综合画像对比：指标 3~10 个、对象 ≤ 5 个，指标量纲一致 | x，y，color（可选） | `cafe_scores` 三家咖啡馆在 6 个维度上的评分（0~100） |
| `radial_bar` | 径向条形图 | 类别 ≤ 12 的排名，比条形图紧凑 | x，y | `city_parks` 15 个城市公园年接待游客（万人次），文件里是乱序 |
| `dumbbell` | 哑铃图 | 每个类别两个状态的前后对比（如改造前后） | x，from，to | `class_scores` 8 个班级教学方法调整前后的平均成绩（分） |
| `lollipop` | 棒棒糖图 | 类别较多（10~30 个）的排名，比条形图更轻 | x，y | `city_parks` 15 个城市公园年接待游客（万人次），文件里是乱序 |
| `slope` | 坡度图 | 两个时期之间各对象的变化和排位 | x，y，color | `tea_brands` 8 家茶饮品牌 2025 和 2026 年的门店数（家） |
| `bump` | 排名变化图 | 各对象排名随时间的变化，不关心具体数值 | x，y，color | `library_rank` 6 本书 10 周的借阅量（册），排名交替变化 |
| `bullet` | 子弹图 | 多个类别的实际值对比目标值 | x，y，target，range（可选） | `store_targets` 6 家门店的营收实际值、目标值和满刻度（万元） |
| `pie` | 饼图 | 构成：切片 ≤ 6，值非负 | x，y | `reading_share` 图书馆四类藏书数量（册） |
| `donut` | 环图 | 构成：切片 ≤ 6，值非负 | x，y | `visitor_sources` 8 个预约来源，donut 只保留前 5 个 |
| `rose` | 玫瑰图 | 构成，类别 6~16 个且大小差异明显 | x，y | `province_museums` 各省博物馆数量（家），东部沿海多、西部少；台湾、港澳没有数据 |
| `treemap` | 矩形树图 | 层级构成，部分很多（> 8 个） | x，y，color（可选） | `category_sales` 超市 4 个大类、20 个品类的销售额（万元） |
| `waterfall` | 瀑布图 | 从期初到期末的增减拆解 | x，y | `profit_bridge` 咖啡店从上月结余到本月结余的增减项（万元） |
| `sunburst` | 旭日图 | 两层层级构成：内圈上层分组，外圈明细 | x，color，y | `category_sales` 超市 4 个大类、20 个品类的销售额（万元） |
| `venn` | 韦恩图 | 2~3 个集合的大小和交集 | x，y | `course_overlap` 文学、编程、艺术三类选修课的学生规模和重叠（人），交集用 & 连接 |
| `wordcloud` | 词云 | 关键词频次，字号表示权重 | x，y | `library_keywords` 40 个馆藏检索热词及检索次数 |
| `percent_stacked_column` | 百分比堆叠柱状图 | 只看构成比例、不看总量：每根柱子都是 100% | x，y，color | `library_weekday` 一周七天各区域的入馆人次，周末活动区明显增加 |
| `percent_area` | 百分比面积图 | 构成比例随时间的变化，不看总量 | x，y，color | `monthly_sales` 咖啡店四类饮品 12 个月的销量（杯） |
| `pareto` | 帕累托图 | 找出贡献大部分的少数类别（二八分析） | x，y | `complaints` 15 种场馆服务反馈问题的次数，少数几类占了大部分 |
| `histogram` | 直方图 | 单个数值的分布 | x | `reading_time` 5 个班级各 400 名学生的每日阅读时长（分钟），右偏分布 |
| `boxplot` | 箱线图 | 多组数值的分布对比 | x（可选），y | `reading_time` 5 个班级各 400 名学生的每日阅读时长（分钟），右偏分布 |
| `violin` | 小提琴图 | 多组分布形态对比（多峰、偏斜），每组样本 ≥ 30 | x（可选），y | `orchard_weight` 三个品种各 80 个橙子的单果重量（克），其中一个品种呈双峰 |
| `beeswarm` | 蜂群图 | 样本不多（≤ 600）时看每个点的分布 | x（可选），y，color（可选） | `orchard_weight` 三个品种各 80 个橙子的单果重量（克），其中一个品种呈双峰 |
| `error_bar` | 误差线图 | 各组均值及其不确定性（置信区间、标准差） | x，y，low（可选），high（可选） | `reading_time` 5 个班级各 400 名学生的每日阅读时长（分钟），右偏分布 |
| `density_heatmap` | 密度热力图 | 大量点的二维密度形状 | x，y，value（可选） | `reading_sessions` 3000 次阅读会话的时长（分钟）和阅读页数，有两类读者 |
| `scatter` | 散点图 | 两个数值之间的关系 | x，y，color（可选），size（可选） | `book_sales` 300 本图书的定价与销量；book_id 是标识符，画像会识别为 id |
| `heatmap` | 热力图 | 两个维度交叉的数值矩阵 | x，y，value | `cafe_activity` 一周 7 天 × 24 小时的咖啡馆客流 |
| `sankey` | 桑基图 | 流向：来源 → 去向的数量分配，可多级 | source，target，value | `visitor_flow` 预约来源 → 展厅 → 去向的三级流向（每个节点流入等于流出） |
| `parallel` | 平行坐标 | 3~8 个数值维度的整体模式和分组差异 | dims，color（可选） | `orchard_samples` 150 个果园样点的甜度、酸度、单果重和含水率；sample_id 是标识符 |
| `bubble` | 气泡图 | 三个数值的关系：横轴、纵轴、气泡大小 | x，y，size，color（可选），label（可选） | `city_green` 12 个城市的绿化率（%）、常住人口（万）和公园数量（个） |
| `vector` | 向量场 | 二维位置上的方向和大小（风场、流向） | x，y，rotate，size | `wind_field` 12 × 8 网格上的风向（度）和风速（m/s），绕一个低压中心旋转 |
| `funnel` | 漏斗图 | 流程逐级转化，阶段按流程顺序排列 | x，y | `funnel` 课程从浏览到结课的六个阶段 |
| `gauge` | 仪表盘 | 单个 KPI 相对满刻度的完成度 | y | `completion` 年度阅读目标完成率，一行一个百分比字符串 |
| `liquid` | 水波图 | 单个比例指标（完成率、占用率） | y | `completion` 年度阅读目标完成率，一行一个百分比字符串 |
| `gantt` | 甘特图 | 任务或事件的起止时间和重叠 | x，start，end，color（可选） | `event_plan` 一场户外音乐节的 8 项筹备任务、负责组和起止日期 |
| `choropleth` | 分级填色地图 | 各省 / 各国的数值对比；市名自动汇总到省 | region，y（可选） | `province_museums` 各省博物馆数量（家），东部沿海多、西部少；台湾、港澳没有数据 |
| `tile_map` | 方格地图 | 各省数值对比，每省一样大，京津沪不会因为面积小看不见 | region，y（可选） | `province_museums` 各省博物馆数量（家），东部沿海多、西部少；台湾、港澳没有数据 |
| `map_facet` | 分面地图 | 同一指标在 2~4 个时期或分组下的地区分布对比，共用色标 | region，y（可选），facet | `province_parks` 各省新建口袋公园数量，2026 Q1 ~ Q4；西部省份逐季增长更快 |
| `geo_bubble` | 气泡地图 | 各地的量，用气泡面积表示；经纬度点多时 cluster 聚合 | region（可选），lon（可选），lat（可选），y（可选），color（可选），label（可选） | `city_rides` 30 个城市的共享单车骑行量（万次）与所属区域 |
| `geo_scatter` | 散点地图 | 每个点一个位置（站点、门店、设施），看分布范围；超过 2 万点抽样 | lon（可选），lat（可选），region（可选），color（可选） | `bike_stations` 4000 个共享单车站点的经纬度，集中在几个城市群；4 个品牌 |
| `geo_heatmap` | 热力地图 | 大量点的聚集区域，只看相对密度 | lon，lat，y（可选） | `bike_stations` 4000 个共享单车站点的经纬度，集中在几个城市群；4 个品牌 |
| `geo_grid` | 网格热力地图 | 按经纬度方格统计点数或数值，有刻度；已分好格的栅格数据也可直接画 | lon，lat，y（可选） | `bike_stations` 4000 个共享单车站点的经纬度，集中在几个城市群；4 个品牌 |
| `geo_hexbin` | 蜂窝热力地图 | 按六边形格子统计点数或数值，比方格更少方向偏差 | lon，lat，y（可选） | `bike_stations` 4000 个共享单车站点的经纬度，集中在几个城市群；4 个品牌 |
| `od_map` | OD 流向图 | 起点 → 终点的流量（出行、货运、迁移），弧线粗细和颜色表示大小 | source（可选），target（可选），lon（可选），lat（可选），lon2（可选），lat2（可选），y（可选） | `city_trips` 跨城出行量：源城市 → 目标城市，按天明细 |
| `geo_path` | 轨迹地图 | 按时间顺序的移动路线；单条轨迹用颜色表示时间先后 | series，x，lon，lat | `bike_tracks` 3 辆共享单车一天的骑行轨迹（杭州，每 5 分钟一个点） |
<!-- scenes:end -->

## 工具

| 工具 | 输入 | 输出 |
|---|---|---|
| `list_charts` | 无 | 图表类型、字段通道、spec 选项，以及 `when`（何时用）/ `avoid`（何时别用）/ `examples`（可直接照抄的 spec） |
| `profile_data` | `path` / `url` / `data` | 每个字段的类型、角色、基数、空值率、分布统计，加样例行 |
| `recommend_chart` | `path` / `url` / `data`、`intent`、可选 `fields` / `title` | 最多 3 个候选，带打分、理由和可直接渲染的 spec；首选候选附结论式标题与 `insight`（第一名 / 占比 / 峰值位置） |
| `refine_chart` | `spec`、`instruction` | 按一句自然语言对 spec 做确定性修改（图表类型 / topN / 排序 / 对数 / 平滑 / 堆叠 / 主题 / 聚合 / 格式 / 尺寸 / 标题），返回新 spec 与改动列表；不需要数据 |
| `render_chart` | `path` / `url` / `data`、`spec`、`format`（png / html / both） | 文件路径、聚合方式、警告、`lint` 建议、可执行 `fixes`、`meta`；PNG 同时作为图片返回给模型 |
| `render_dashboard` | 数据源、`charts`（`[{spec, title?}]`，≤ 12）、可选 `title` / `outDir` / `name` | 单个离线 HTML，网格布局多图、各图独立交互；返回成功图表数 `charts` 与 `warnings`（只支持 html） |

数据通过 `path` 传入（.csv / .tsv / .json / .jsonl，绝对路径），不进 LLM 上下文。小数据也可以用 `data` 内联。也可以用 `url`（http/https）让**服务端**拉取远程数据（默认拦截内网 / 回环地址；用 `CHART_ALLOWED_HOSTS` 放行，`CHART_ALLOW_URL=0` 可关闭）。

**字段角色**：`measure`（数值）、`time`（时间）、`dimension`（可分组的类别）、`id`（标识符，不参与推荐）。百分比字符串（如 `2.5%`）识别为数值；10 位或 13 位时间戳只有在字段名像时间时才识别为时间。

### 意图与推荐

| 意图 | 含义 | 首选（视字段特征） |
|---|---|---|
| `trend` | 随时间变化 | line；系列量级差 > 30 倍或系列 > 8 时 smallmultiples_line，系列多时可选 sparkline；数量 + 比率两个指标时 dual_axis；≥ 100 个小时 / 天级时间点可选 helix |
| `compare` / `rank` | 类别比大小 / Top-N | column；类别多、标签长或排名时 bar，可选 radial_bar；两个维度时 grouped / stacked，可选 radar；y 传两个指标时 dumbbell |
| `composition` | 占比 | ≤ 6 部分 donut；更多时 bar、treemap、rose；有上层分组时可选 sunburst；有时间时 area |
| `distribution` | 数值分布 | 不分组 histogram；分组 boxplot，每组 ≥ 30 个样本时可选 violin，总样本 ≤ 600 时可选 beeswarm |
| `correlation` | 两个数值的关系 | scatter；点数 > 2000 时 density_heatmap；≥ 3 个数值字段时可选 parallel |
| `crosstab` | 两个维度交叉 | heatmap |
| `flow` | 来源 → 去向 | sankey（x 是来源，color 是去向） |
| `funnel` | 逐级转化 | funnel |
| `breakdown` | 增减拆解 | waterfall；第一行远大于其余时自动按期初值处理 |
| `kpi` | 单个指标完成度 | gauge；比例指标可选 liquid |
| `auto` | 按字段自动判断 | |

### spec 示例

```json
{
  "chart": "bar",
  "x": "city",
  "y": "users",
  "topN": 10,
  "title": "用户数 Top 10 城市"
}
```

| 选项 | 说明 |
|---|---|
| `aggregate` | `sum` `mean` `median` `max` `min` `count` `none`。不传时有重复组合按 sum 聚合并给警告；百分比字段推荐时默认 mean |
| `topN` | 只保留前 N 个类别；可加和的指标把其余合并为"其他" |
| `sort` | `desc`（默认）、`asc`、`none`（保持数据顺序）。radar / funnel / waterfall / dual_axis / bullet 默认 none，radial_bar 默认 asc |
| `logY` | 数值轴用对数刻度 |
| `stack` | 面积图是否堆叠，默认 true |
| `bins` | 直方图分箱数 |
| `base` | 瀑布图第一行是期初值，默认 false |
| `showTotal` | 瀑布图末尾加"合计"柱，默认 true |
| `max` | 仪表盘 / 水波图满刻度。仪表盘不传时百分比按 100%，其余按数值向上取整；水波图不传时值必须在 0~1 |
| `smooth` | line / area / smallmultiples_line / sparkline / dual_axis 用平滑曲线 |
| `period` | 螺旋图每圈的点数，默认按粒度推断（小时 24、天 7、月 12） |
| `yFormat` | `auto`、`number`、`compact`（万 / 亿）、`percent` |
| `yUnit` / `xTitle` / `yTitle` | 单位与轴标题 |
| `colorMap` | 本图的固定颜色 `{"类别值": "#hex"}` |
| `referenceLines` | 数值轴上的水平参考线数组，如 `[100, 200]`（目标 / 阈值 / 均值）；目前仅 line / area / step_line |
| `annotatePeak` | 标出峰值点（红点 + 数值）；目前仅 line / area / step_line 的单系列 |
| `annotateValley` / `annotateOutliers` | 标出谷值点 / IQR 离群点；仅 line / area / step_line 的单系列 |
| `trendline` | `mean`（均值线）或 `linear`（线性回归线）；仅 line / area / step_line 的单系列 |
| `autoSubtitle` | 自动生成副标题（数据范围、样本量、聚合口径、原始行数）；已填 `subtitle` 时不覆盖 |
| `autoTopN` | 自动选择 TopN 直到覆盖约 95% 合计；显式 `topN` 优先 |
| `yMin` / `yMax` | 数值轴范围；截断非零轴会触发 `TRUNCATED_AXIS` lint |
| `width` / `height` | 尺寸 px，默认宽 640，高度按图表类型计算（多数 320） |
| `filter` | 过滤行，在聚合之前执行（先算 `calc` 再过滤，条件可用派生字段）。写法见下 |
| `calc` | 派生字段 `{ 新字段名: "表达式" }`，如 `{ profit: "revenue - cost", margin: "profit / revenue * 100" }`，用法见下 |

`y` 可以传数组画多个指标，此时按指标自动生成 color（或 facet）。

### 数据过滤与派生字段

只做聚合时，很多分析问题要靠外部脚本先整理数据。现在可以直接在 spec 里写：

```json
{
  "chart": "line",
  "x": "date",
  "y": "margin",
  "calc": { "profit": "revenue - cost", "margin": "round(profit / revenue * 100, 1)" },
  "filter": { "field": "subject", "in": ["数学", "艺术"] }
}
```

`filter` 的几种写法：

```json
{ "field": "date", "gte": "2026-12-05", "lte": "2026-12-07" }
[{ "field": "subject", "ne": "数学" }, { "field": "score", "gte": 80 }]
{ "or": [{ "field": "subject", "eq": "数学" }, { "field": "subject", "eq": "艺术" }] }
"score >= 80 && subject == '数学'"
```

- 运算符：`eq` `ne` `gt` `gte` `lt` `lte` `in` `notIn` `contains` `between`（`between` 值为 `[下界, 上界]`）。条件对象可写多个运算符（且）；数组是且；`{ and: [...] }` / `{ or: [...] }` 可嵌套；字符串是表达式。
- 字面值按字段类型解析：时间字段的 `"2026-12-05"` 按时间比较，数值字段的 `"1000"` 按数字比较。
- `calc` 表达式：`+ - * / %`、一元 `-`、比较 `== != < <= > >=`、逻辑 `&& || !`、括号、字符串、函数 `abs round ceil floor sqrt pow log log10 exp min max if coalesce lower upper len`；字段名带空格或符号写成 `[字段 名]`。按定义顺序计算，后面的可以用前面派生的字段。数值字段按数字参与运算，时间字段是毫秒时间戳，类别字段是字符串；空值参与运算得 `null`，除零得 `null`。
- 派生出来的字段会重新画像（类型、统计量），可以直接当 `x` / `y` / `color` 等用；过滤后没有数据会报错。
- 执行顺序：`calc` → `filter` → 类型转换 / 聚合 / Top-N → 出图。返回的 `rows` 里 `input` 是原始行数，`afterFilter` 是过滤后的行数。

### 返回示例

```json
{
  "files": { "png": "/…/output/bar-20261222.png" },
  "size": { "width": 640, "height": 310 },
  "rows": { "input": 15, "plotted": 10 },
  "aggregate": "none",
  "warnings": [],
  "lint": [],
  "fixes": [],
  "notes": ["只显示 city 前 10 个（共 15 个，按数值合计排序）"],
  "meta": { "chart": "bar", "library": "@antv/g2@5.4.9", "generatedAt": "2026-12-22T08:00:00.000Z", "rows": { "input": 15, "plotted": 10 } }
}
```

- `fixes` 与 `lint` 一一对应：每条是 `{ code, message, fix }`，`fix` 为可直接合并进 spec 的补丁（如 `{ "chart": "bar" }`、`{ "topN": 8 }`），agent 可据此直接重画。
- `meta` 记录图表类型、渲染库版本、生成时间与行数，便于复现与排查。
- 过滤后没有数据时不再抛硬错误，而是返回 `{ "empty": true, "reason": "…", "files": {} }`，便于 agent 友好提示用户。

`lint` 不为空时，agent 应按建议改 spec 后重画；`fixes` 里每条都带可直接合并的 spec 补丁。已包含防误导检查（如堆叠图含负值）。例如：

- 系列峰值相差 30 倍以上：改用 `smallmultiples_line` 或 `logY: true`
- 柱状图横轴类别多或标签长：改用 `bar`
- 饼图有占比 < 2% 的切片：调小 `topN` 或改用 `bar`
- 漏斗某阶段比上一阶段大：检查阶段顺序
- 雷达图对象超过 5 个：调小 `topN` 或改用 `heatmap`
- 散点超过 5000 个：抽样或改用 `heatmap`

数据层面的错误会直接报错，不出图：字段不存在、类型不匹配、饼图 / 漏斗 / 桑基图出现负值、桑基图有环、仪表盘多行却没传 aggregate。

## 一键接入（推荐，不用记命令）

在项目目录运行：

```bash
bash setup.sh
```

脚本会做这些事：

1. 没有 `node_modules` 时自动 `npm install`
2. 自动找本机的 Claude Code（`claude` 命令），执行 `claude mcp add-json -s user insightify …` 注册（用户级配置，重启 Claude Code 生效）
3. 检测到 Claude Desktop 时，把配置合并写进 `claude_desktop_config.json`（保留已有的其他 MCP 服务器，完全退出重启 Claude Desktop 生效）
4. 创建图表输出目录（默认 `~/Desktop/charts`），并把主目录设为允许读写的数据目录（`CHART_ALLOWED_DIRS`）

常用参数：

| 参数 | 作用 |
|---|---|
| `--dry-run` | 只打印将要写入的配置，不改任何东西 |
| `--claude-code` / `--desktop` / `--all` | 指定注册到哪个客户端（不带时自动检测） |
| `--out-dir DIR` | 图表输出目录 |
| `--allowed DIRS` | 允许读写的数据目录，多个用 `:` 分隔；默认主目录 |
| `--skip-install` | `node_modules` 不存在也不自动装依赖 |

完成后重启应用，让它“先看数据画像，再推荐图表并画出来”试试。不想用脚本的话，手动配置见下面。

## 安装（macOS / Linux / Windows）

进入你克隆 / 解压后的 `insightify` 目录：

```bash
npm install                  # 含可选 canvas（用于 PNG）；.npmrc 已把 canvas 预编译包指向 npmmirror
npm install --omit=optional  # 跳过原生可选依赖（仅 HTML；PNG 不可用）
npm test                     # 单元测试
npm run gallery              # 可选：生成示例数据、gallery/index.html 和 docs/images/*.png
```

`canvas` 与 `@antv/g2-ssr` 是**可选依赖**：装不上或本机缺原生库时，PNG 不可用但 HTML 仍可生成（`format: both` 会自动降级为仅 HTML）。各平台前置：

- **macOS**：直接 `npm install` 即可（使用预编译 canvas）。
- **Linux**：`apt-get install libcairo2 libpango-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 fonts-noto-cjk`（或其他发行版对应包），否则 PNG 会退回 HTML。
- **Windows**：使用预编译 canvas；中文字体默认走 `C:\Windows\Fonts`，也可用 `CHART_FONT` 指定。

`vendor/` 里存了 G2、g2-ssr、canvas、MCP SDK 的 tarball，作为版本存档。

## 接入 agent（MCP）

Claude Code：

```bash
claude mcp add insightify -- "$(which node)" "$PWD/src/server.js"
```

其他 MCP 客户端（JSON 配置）：

```json
{
  "mcpServers": {
    "insightify": {
      "command": "/绝对路径/node",
      "args": ["/绝对路径/insightify/src/server.js"],
      "env": { "CHART_OUT_DIR": "/你的输出目录/charts" }
    }
  }
}
```

把 `/绝对路径/node`（用 `which node` 获取）和 `/绝对路径/insightify` 换成你的实际路径；nvm 用户的 `node` 包装函数可能有异常，请直接填写 `which node` 输出的绝对路径。

只用 npm 包（无需克隆）时：

```json
{
  "mcpServers": {
    "insightify": {
      "command": "npx",
      "args": ["-y", "@blinkbean/insightify", "mcp"],
      "env": { "CHART_OUT_DIR": "/你的输出目录/charts" }
    }
  }
}
```

## HTTP 模式与 Docker

除了 stdio，也可以把服务跑成 HTTP（Streamable HTTP transport），供远程 / 多客户端使用：

```bash
PORT=3000 HOST=127.0.0.1 CHART_OUT_DIR=~/Desktop/charts node src/http.js
# 健康检查：GET /healthz
# MCP 端点：POST /mcp（客户端需带 Accept: application/json, text/event-stream）
```

客户端配置示例（远程）：

```json
{
  "mcpServers": {
    "insightify": { "url": "http://127.0.0.1:3000/mcp" }
  }
}
```

Docker（推荐远程部署）：

```bash
docker compose up --build
# 或：docker build -t insightify . && docker run --rm -p 3000:3000 -v "$PWD/output:/data/output" insightify
```

> **HTTP 模式安全约束**：远程模式下**禁用本地 `path` 读取**（防止远程客户端读写本机文件），数据请用 `url` 或内联 `data`；`outDir` 被固定为服务端 `CHART_OUT_DIR`，忽略客户端传值。

## 配置

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `CHART_OUT_DIR` | `./output` | 输出目录，可被 `outDir` 参数覆盖 |
| `CHART_TZ_OFFSET` | `8` | 不带时区的时间字符串按这个时区解释，显示也用它 |
| `CHART_FONT` | 按平台自动探测 | PNG 用的中文字体文件路径（macOS / Linux / Windows 均有候选） |
| `CHART_FONT_FAMILY` | `Hiragino Sans GB` | PNG 注册字体时使用的 family 名 |
| `CHART_PALETTE` | `default` | 设为 `colorblind` 使用色盲友好色板（Okabe–Ito） |
| `CHART_LANG` | `zh` | MCP 接口语言：`zh` / `en`。影响工具标题、描述、参数说明、意图标签，以及 **lint 消息 / refine 改动理由 / 空状态提示**（图表目录与推荐理由仍为中文） |
| `CHART_COLORS` | `config/colors.json` | 固定颜色表 |
| `CHART_ALLOWED_DIRS` | 无（默认只允许项目目录、当前目录、`CHART_OUT_DIR`） | 额外允许读写的数据 / 输出目录，多个用 `:` 分隔；设为 `/` 表示不限制 |
| `CHART_RENDER_TIMEOUT_MS` | `30000` | 单张 PNG 渲染超时（毫秒），超时会终止渲染子进程 |
| `CHART_ALLOW_URL` | 开启 | 设为 `0` 完全关闭远程 URL 输入 |
| `CHART_ALLOWED_HOSTS` | 无 | 允许访问的远程主机名（逗号分隔），用于放行内网数据源 |
| `CHART_URL_TIMEOUT_MS` | `30000` | 拉取远程数据的超时（毫秒） |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | 仅 HTTP 模式：监听端口与地址 |
| `CHART_HTTP_ALLOWED_HOSTS` | 无 | 仅 HTTP 模式：绑定非回环地址时的允许 Host 列表 |

`config/colors.json` 的 `fixed` 写 `类别值 → 颜色`，所有图共用，同一个类别在不同图里颜色不变。单张图可以用 spec 的 `colorMap` 覆盖。

## 代码结构

```
src/
  values.js      数字 / 时间解析与格式
  data.js        读文件、CSV 解析（受路径白名单限制）
  paths.js       路径白名单：数据文件只能读、输出目录只能写允许的目录
  profile.js     数据画像
  catalog.js     图表目录：通道、类型约束、Top-N 默认值
  recommend.js   推荐规则
  expr.js        calc / filter 的表达式求值（手写解析，不用 eval）
  transform.js   数据层：calc 派生字段、filter 过滤行
  prepare.js     spec 校验、类型转换、聚合、Top-N、排序、累计 / 比例计算
  g2spec.js      整理后的数据 → G2 v5 spec
  formatters.js  轴 / 图例 / tooltip 格式函数（PNG 和 HTML 共用一份源码）
  lint.js        出图后的可读性检查
  render.js      spawn 渲染子进程出 PNG；内联 G2 出 HTML；L7 版 HTML
  ssr.js / render-worker.js  g2-ssr 实际渲染，只在子进程里跑（崩溃 / 超时不连带主进程）
  l7spec.js      engine: l7 —— 地理图表的 L7（WebGL）配置，3D 弧线 / 流光 / 挤出 / 热力
  anim.js        HTML 里 OD / 轨迹的线动（虚线流动、彗星流光）
  legendfilter.js 分面地图、方格地图的色标筛选
  darkmode.js    暗色主题换色规则
  core.js        工具实现，带数据缓存
  cli.js         统一 CLI 入口（图表 / dashboard / refine / mcp）；被非 TTY 客户端无参数启动时也会进入 stdio MCP
  server.js      MCP 注册
scripts/
  gen-examples.js  生成示例数据
  gallery.js       生成能力预览页和 README 图片
  setup.mjs        一键接入：写 Claude Code / Claude Desktop 的 MCP 配置（setup.sh 调用）
examples/data/     示例数据（合成）
test/              单元测试
```

新增图表：在 `catalog.js` 加定义，在 `g2spec.js` 加转换，需要的话在 `recommend.js` 和 `lint.js` 加规则；在 `gen-examples.js` 加一份示例数据，在 `scripts/gallery.js` 的 `GROUPS` 里加一项。

## 开源许可与第三方组件

本项目以 [MIT License](LICENSE) 发布。当前渲染层基于 **AntV G2 / L7** 实现（MIT 许可；归属、许可全文与商标声明见 [`NOTICE`](NOTICE)）；渲染通过适配模块接入引擎，后续版本可继续集成其他可视化库。以下是所使用的 AntV 开源项目，按其 MIT 许可保留归属声明（完整许可文本见 [`NOTICE`](NOTICE)）：

| 组件 | 许可 | 用途 |
|---|---|---|
| `@antv/g2`（Copyright © 2021 AntV） | MIT | 常规图表的 spec 与渲染（PNG 经 `@antv/g2-ssr`，HTML 内联 G2） |
| `@antv/l7`（Copyright © 2018 AntV AI Visualization Team） | MIT | 可选：地理图表的 HTML WebGL 引擎（`engine: "l7"`） |
| `@antv/g2-ssr` | MIT（可选） | 服务端 PNG 渲染 |

其余运行时依赖（`@modelcontextprotocol/sdk`、`zod`、可选 `canvas`）均为 MIT，许可证文本见各包 `node_modules/`。生成的 HTML 文件会内嵌 AntV 版权与许可声明注释。

`insightify` 为独立项目，与 AntV / 阿里巴巴集团无隶属、赞助或背书关系；“AntV”“G2”“L7”为各自权利人的商标。当前渲染层通过适配模块（`g2spec` / `geospec` / `l7spec` / `render`）接入引擎，后续可扩展其他可视化库，`NOTICE` 会随依赖变更同步更新。
