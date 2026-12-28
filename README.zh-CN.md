# insightify

[English](README.md) | 简体中文

[![CI](https://github.com/blinkbean/insightify/actions/workflows/ci.yml/badge.svg)](https://github.com/blinkbean/insightify/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)
![MCP](https://img.shields.io/badge/MCP-stdio%20%7C%20HTTP-6f42c1)

本地化图表生成与校验工具：数据画像、推荐、渲染全部在本机完成，不访问网络。

当前渲染层基于 **AntV G2 / L7** 实现（MIT 许可；归属、许可全文与商标声明见 [`NOTICE`](NOTICE)）。渲染通过适配模块接入引擎，后续版本可继续集成其他可视化库；完整说明见下方[开源许可与第三方组件](#开源许可与第三方组件)。

## 两个版本

| 版本 | 适用用户 | 能力范围 | 接入方式 |
|---|---|---|---|
| **基础版** | 普通用户 / 快速出图 | 离线 HTML、核心图表、推荐、lint、基础注释；零原生依赖；不包含 PNG / L7 / dashboard / 远程 URL / HTTP | `bash setup-basic.sh` · Skill `skills/insightify-basic/SKILL.md` · CLI `npm run chart:basic -- ...` |
| **完全版** | 具备本地安装与命令行基础、需要完整能力的用户 | 全部能力：PNG/HTML、L7 WebGL、geo、dashboard、HTTP、url、refine | `bash setup.sh` · Skill `skills/insightify-full/SKILL.md` · CLI `npm run chart:full -- ...` · MCP `src/server.js` |

两版共用同一份核心代码，仅入口与 Skill 文档不同。复杂参数建议使用 `--payload '{"tool":"render","args":{...}}'` 或 `--spec-file`；基础版仅保留浏览器端“下载 PNG / 复制数据”按钮，服务端不生成 PNG。

## 快速开始

### 环境要求

- Node.js 20+（`node -v` 确认）；无需 Python、数据库或外部服务。
- 一份数据文件（`.csv` / `.tsv` / `.json` / `.jsonl`，含表头；示例见 `examples/data/`）。
- 使用 nvm 时，MCP 配置请填写 `node` 绝对路径（`which node`）。

### 1. 获取代码

```bash
git clone https://github.com/blinkbean/insightify.git
cd insightify
```

### 2. 安装依赖

**基础版（开箱即用，零原生依赖）**

```bash
bash setup-basic.sh
# 等价手动安装：npm install --omit=optional
```

**完全版（完整能力，需本地安装环境）**

```bash
bash setup.sh        # 安装依赖并注册本机 Claude Code / Claude Desktop MCP
# 仅安装依赖：npm install
```

Linux 如 PNG 缺少系统库：`sudo apt-get install libcairo2 libpango-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 fonts-noto-cjk`。

### 3. 命令行使用

```bash
# 数据画像（字段名以此为准）
node src/cli-basic.js profile --path /绝对路径/data.csv
# 图表推荐（可选）
node src/cli-basic.js recommend --path /绝对路径/data.csv --intent auto
# 渲染离线 HTML（基础版默认 HTML）
node src/cli-basic.js render --path /绝对路径/data.csv \
  --spec '{"chart":"bar","x":"类别字段","y":"数值字段"}' \
  --out-dir output --name demo
# 完全版可输出 PNG / both，并支持 dashboard
node src/cli-full.js render --path /绝对路径/data.csv \
  --spec '{"chart":"bar","x":"类别字段","y":"数值字段"}' \
  --format both --out-dir output --name demo
```

结果 JSON 中的 `files.html` / `files.png` 即输出路径；读写其他目录时设置 `CHART_ALLOWED_DIRS=/数据目录`。

### 4. 接入 Agent（Skill）

将对应目录复制到宿主 skills 目录（目录内需含 `SKILL.md`）：`skills/insightify-basic` 或 `skills/insightify-full`（常见位置：Claude Code `~/.claude/skills/`、项目 `.agents/skills/`）。

```bash
export CHART_HOME=/绝对路径/insightify
```

新开会话后直接描述需求，例如“分析 `/路径/data.csv` 并推荐图表后画出来”或“改成条形图，只看前 10 个”。

### 5. 接入 MCP（仅完全版，可选）

```bash
bash setup.sh
# 或手动：claude mcp add insightify -- "$(which node)" "$PWD/src/server.js"
```

重启客户端后生效；JSON 配置见“接入 agent”。

### 6. 常用操作与排错

| 场景 | 做法 |
|---|---|
| 修改已有图表 | `node src/cli-basic.js refine --spec-file spec.json --instruction "改成柱状图，top 10"` |
| 处理可读性建议 | 查看 `render` 返回的 `lint` / `fixes`，将 `fixes[i].fix` 合并进 spec 后重画 |
| 过滤 / 派生字段 | 在 spec 中使用 `filter` / `calc` |
| 复杂参数 | `--spec-file spec.json` 或 `--payload '{"tool":"render","args":{...}}'` |
| 安装自检 | `node src/cli-basic.js version` / `node src/cli-full.js version`；`npm test` |
| 路径白名单 | `CHART_ALLOWED_DIRS=/目录1:/目录2` |
| PNG / 字体问题 | 检查 canvas、设置 `CHART_FONT`，或改用 `--format html` |
| 基础版缺失能力 | PNG / L7 / dashboard / URL 请使用完全版 `src/cli-full.js` |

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

## 能力预览

```bash
npm run gallery
open gallery/index.html
```

`gallery/index.html` 是单文件，内联了 G2，不联网也能打开，图表可以悬停查看数值。页面包含：

- **图表目录**：58 种图表，按用途分 6 组，三列小图，每张图统一 360×300。每种图表配一份贴合它的示例数据，附 spec 和处理说明。
- **按意图推荐**：10 个分析问题，每个列出候选图表、打分、理由，以及首选 spec 的渲染结果。
- **数据画像**：两份示例数据的字段识别结果。
- **可读性检查**：lint 报警前后的对比。

示例数据由 `scripts/gen-examples.js` 生成到 `examples/data/`（18 份 CSV，固定随机种子），全部是合成数据，只用于演示。

## 支持的图表

<!-- charts:start -->
所有示例图尺寸相同（480×360），下表固定 3 列、每张图显示为 280×210。共 58 种。

<table>
<tr><th colspan="3" align="left">趋势</th></tr>
<tr>
<td align="center" width="33%"><img src="docs/images/line.png" width="280" height="210" alt="line"><br><code>line</code> 折线图</td>
<td align="center" width="33%"><img src="docs/images/area.png" width="280" height="210" alt="area"><br><code>area</code> 面积图</td>
<td align="center" width="33%"><img src="docs/images/smallmultiples_line.png" width="280" height="210" alt="smallmultiples_line"><br><code>smallmultiples_line</code> 分面折线图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/sparkline.png" width="280" height="210" alt="sparkline"><br><code>sparkline</code> 迷你图</td>
<td align="center" width="33%"><img src="docs/images/dual_axis.png" width="280" height="210" alt="dual_axis"><br><code>dual_axis</code> 双轴图</td>
<td align="center" width="33%"><img src="docs/images/candlestick.png" width="280" height="210" alt="candlestick"><br><code>candlestick</code> K 线图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/helix.png" width="280" height="210" alt="helix"><br><code>helix</code> 螺旋图</td>
<td align="center" width="33%"><img src="docs/images/step_line.png" width="280" height="210" alt="step_line"><br><code>step_line</code> 阶梯线图</td>
<td align="center" width="33%"><img src="docs/images/confidence_band.png" width="280" height="210" alt="confidence_band"><br><code>confidence_band</code> 置信带折线图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/calendar_heatmap.png" width="280" height="210" alt="calendar_heatmap"><br><code>calendar_heatmap</code> 日历热力图</td>
<td></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">对比与排名</th></tr>
<tr>
<td align="center" width="33%"><img src="docs/images/column.png" width="280" height="210" alt="column"><br><code>column</code> 柱状图</td>
<td align="center" width="33%"><img src="docs/images/bar.png" width="280" height="210" alt="bar"><br><code>bar</code> 条形图</td>
<td align="center" width="33%"><img src="docs/images/grouped_column.png" width="280" height="210" alt="grouped_column"><br><code>grouped_column</code> 分组柱状图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/stacked_column.png" width="280" height="210" alt="stacked_column"><br><code>stacked_column</code> 堆叠柱状图</td>
<td align="center" width="33%"><img src="docs/images/radar.png" width="280" height="210" alt="radar"><br><code>radar</code> 雷达图</td>
<td align="center" width="33%"><img src="docs/images/radial_bar.png" width="280" height="210" alt="radial_bar"><br><code>radial_bar</code> 径向条形图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/dumbbell.png" width="280" height="210" alt="dumbbell"><br><code>dumbbell</code> 哑铃图</td>
<td align="center" width="33%"><img src="docs/images/lollipop.png" width="280" height="210" alt="lollipop"><br><code>lollipop</code> 棒棒糖图</td>
<td align="center" width="33%"><img src="docs/images/slope.png" width="280" height="210" alt="slope"><br><code>slope</code> 坡度图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/bump.png" width="280" height="210" alt="bump"><br><code>bump</code> 排名变化图</td>
<td align="center" width="33%"><img src="docs/images/bullet.png" width="280" height="210" alt="bullet"><br><code>bullet</code> 子弹图</td>
<td></td>
</tr>
<tr><th colspan="3" align="left">构成</th></tr>
<tr>
<td align="center" width="33%"><img src="docs/images/pie.png" width="280" height="210" alt="pie"><br><code>pie</code> 饼图</td>
<td align="center" width="33%"><img src="docs/images/donut.png" width="280" height="210" alt="donut"><br><code>donut</code> 环图</td>
<td align="center" width="33%"><img src="docs/images/rose.png" width="280" height="210" alt="rose"><br><code>rose</code> 玫瑰图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/treemap.png" width="280" height="210" alt="treemap"><br><code>treemap</code> 矩形树图</td>
<td align="center" width="33%"><img src="docs/images/waterfall.png" width="280" height="210" alt="waterfall"><br><code>waterfall</code> 瀑布图</td>
<td align="center" width="33%"><img src="docs/images/sunburst.png" width="280" height="210" alt="sunburst"><br><code>sunburst</code> 旭日图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/venn.png" width="280" height="210" alt="venn"><br><code>venn</code> 韦恩图</td>
<td align="center" width="33%"><img src="docs/images/wordcloud.png" width="280" height="210" alt="wordcloud"><br><code>wordcloud</code> 词云</td>
<td align="center" width="33%"><img src="docs/images/percent_stacked_column.png" width="280" height="210" alt="percent_stacked_column"><br><code>percent_stacked_column</code> 百分比堆叠柱状图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/percent_area.png" width="280" height="210" alt="percent_area"><br><code>percent_area</code> 百分比面积图</td>
<td align="center" width="33%"><img src="docs/images/pareto.png" width="280" height="210" alt="pareto"><br><code>pareto</code> 帕累托图</td>
<td></td>
</tr>
<tr><th colspan="3" align="left">分布</th></tr>
<tr>
<td align="center" width="33%"><img src="docs/images/histogram.png" width="280" height="210" alt="histogram"><br><code>histogram</code> 直方图</td>
<td align="center" width="33%"><img src="docs/images/boxplot.png" width="280" height="210" alt="boxplot"><br><code>boxplot</code> 箱线图</td>
<td align="center" width="33%"><img src="docs/images/violin.png" width="280" height="210" alt="violin"><br><code>violin</code> 小提琴图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/beeswarm.png" width="280" height="210" alt="beeswarm"><br><code>beeswarm</code> 蜂群图</td>
<td align="center" width="33%"><img src="docs/images/error_bar.png" width="280" height="210" alt="error_bar"><br><code>error_bar</code> 误差线图</td>
<td align="center" width="33%"><img src="docs/images/density_heatmap.png" width="280" height="210" alt="density_heatmap"><br><code>density_heatmap</code> 密度热力图</td>
</tr>
<tr><th colspan="3" align="left">关系与流向</th></tr>
<tr>
<td align="center" width="33%"><img src="docs/images/scatter.png" width="280" height="210" alt="scatter"><br><code>scatter</code> 散点图</td>
<td align="center" width="33%"><img src="docs/images/heatmap.png" width="280" height="210" alt="heatmap"><br><code>heatmap</code> 热力图</td>
<td align="center" width="33%"><img src="docs/images/sankey.png" width="280" height="210" alt="sankey"><br><code>sankey</code> 桑基图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/parallel.png" width="280" height="210" alt="parallel"><br><code>parallel</code> 平行坐标</td>
<td align="center" width="33%"><img src="docs/images/bubble.png" width="280" height="210" alt="bubble"><br><code>bubble</code> 气泡图</td>
<td align="center" width="33%"><img src="docs/images/vector.png" width="280" height="210" alt="vector"><br><code>vector</code> 向量场</td>
</tr>
<tr><th colspan="3" align="left">转化与指标</th></tr>
<tr>
<td align="center" width="33%"><img src="docs/images/funnel.png" width="280" height="210" alt="funnel"><br><code>funnel</code> 漏斗图</td>
<td align="center" width="33%"><img src="docs/images/gauge.png" width="280" height="210" alt="gauge"><br><code>gauge</code> 仪表盘</td>
<td align="center" width="33%"><img src="docs/images/liquid.png" width="280" height="210" alt="liquid"><br><code>liquid</code> 水波图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/gantt.png" width="280" height="210" alt="gantt"><br><code>gantt</code> 甘特图</td>
<td></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">地理</th></tr>
<tr>
<td align="center" width="33%"><img src="docs/images/choropleth.png" width="280" height="210" alt="choropleth"><br><code>choropleth</code> 分级填色地图</td>
<td align="center" width="33%"><img src="docs/images/tile_map.png" width="280" height="210" alt="tile_map"><br><code>tile_map</code> 方格地图</td>
<td align="center" width="33%"><img src="docs/images/map_facet.png" width="280" height="210" alt="map_facet"><br><code>map_facet</code> 分面地图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/geo_bubble.png" width="280" height="210" alt="geo_bubble"><br><code>geo_bubble</code> 气泡地图</td>
<td align="center" width="33%"><img src="docs/images/geo_scatter.png" width="280" height="210" alt="geo_scatter"><br><code>geo_scatter</code> 散点地图</td>
<td align="center" width="33%"><img src="docs/images/geo_heatmap.png" width="280" height="210" alt="geo_heatmap"><br><code>geo_heatmap</code> 热力地图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/geo_grid.png" width="280" height="210" alt="geo_grid"><br><code>geo_grid</code> 网格热力地图</td>
<td align="center" width="33%"><img src="docs/images/geo_hexbin.png" width="280" height="210" alt="geo_hexbin"><br><code>geo_hexbin</code> 蜂窝热力地图</td>
<td align="center" width="33%"><img src="docs/images/od_map.png" width="280" height="210" alt="od_map"><br><code>od_map</code> OD 流向图</td>
</tr>
<tr>
<td align="center" width="33%"><img src="docs/images/geo_path.png" width="280" height="210" alt="geo_path"><br><code>geo_path</code> 轨迹地图</td>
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
| `line` | 折线图 | 趋势：数值随时间或有序维度变化，系列 ≤ 8 | x，y，color（可选） | `hourly_bandwidth` 三个大区一天 24 小时的带宽，晚高峰在 21 点 |
| `area` | 面积图 | 趋势 + 构成：有 color 时默认堆叠（stack: false 可关闭） | x，y，color（可选） | `monthly_traffic` 四类业务 12 个月的流量 |
| `smallmultiples_line` | 分面折线图 | 系列量级差大或系列较多（≤ 12）：每个系列一行，纵轴独立 | x，y，facet | `products_daily` 五个产品 30 天的 DAU，量级相差两千多倍 |
| `sparkline` | 迷你图 | 很多系列只看走势和最新值，每行一条小折线 | x，y，facet | `products_daily` 五个产品 30 天的 DAU，量级相差两千多倍 |
| `dual_axis` | 双轴图 | 两个量纲不同的指标（如数量和比率）随同一维度变化；只用于 2 个指标 | x，y，y2 | `monthly_revenue` 12 个月的营收（万元）和环比增长率 |
| `candlestick` | K 线图 | 开盘、收盘、最高、最低四个价格随时间变化 | x，open，close，high，low | `stock_daily` 40 个交易日的开盘、收盘、最高、最低价 |
| `helix` | 螺旋图 | 很长的时间序列（≥ 100 个点），每圈一个周期，看周期规律 | x，y | `hourly_requests` 7 天每小时的请求量（万次），每天晚高峰，周末更高 |
| `step_line` | 阶梯线图 | 数值按档位跳变（配额、价格、状态），两次变化之间保持不变 | x，y，color（可选） | `plan_quota` 两档套餐 90 天的带宽配额（TB），按档位调整 |
| `confidence_band` | 置信带折线图 | 趋势加上下区间（预测区间、分位数带） | x，y，low（可选），high（可选），color（可选） | `dau_forecast` 未来 45 天 DAU 预测（万）及 80% 预测区间，越往后越宽 |
| `calendar_heatmap` | 日历热力图 | 按天的数值，看星期规律和特殊日期（≥ 4 周） | x，y | `daily_active` 20 周的每日活跃用户（万），周末高、国庆长假明显更高 |
| `column` | 柱状图 | 对比：类别 ≤ 12 且标签短 | x，y | `quarterly_revenue` 三个大区四个季度的营收（万元） |
| `bar` | 条形图 | 对比 / 排名：类别多或标签长 | x，y | `city_users` 15 个城市的用户数，文件里是乱序 |
| `grouped_column` | 分组柱状图 | 两个维度的对比，分组 ≤ 6 | x，y，color | `quarterly_revenue` 三个大区四个季度的营收（万元） |
| `stacked_column` | 堆叠柱状图 | 对比总量，同时看构成 | x，y，color | `weekday_device` 一周七天各设备的会话数（万次），周末电视明显增加 |
| `radar` | 雷达图 | 多指标综合画像对比：指标 3~10 个、对象 ≤ 5 个，指标量纲一致 | x，y，color（可选） | `vendor_scores` 三家厂商在 6 个维度上的评分（0~100） |
| `radial_bar` | 径向条形图 | 类别 ≤ 12 的排名，比条形图紧凑 | x，y | `city_users` 15 个城市的用户数，文件里是乱序 |
| `dumbbell` | 哑铃图 | 每个类别两个状态的前后对比（如改造前后） | x，from，to | `region_latency` 8 个大区调度优化前后的平均延迟（ms） |
| `lollipop` | 棒棒糖图 | 类别较多（10~30 个）的排名，比条形图更轻 | x，y | `city_users` 15 个城市的用户数，文件里是乱序 |
| `slope` | 坡度图 | 两个时期之间各对象的变化和排位 | x，y，color | `vendor_bandwidth_yoy` 8 家厂商 2025 和 2026 年的日均带宽（Tbps） |
| `bump` | 排名变化图 | 各对象排名随时间的变化，不关心具体数值 | x，y，color | `app_downloads_weekly` 6 个应用 10 周的下载量（万），排名交替变化 |
| `bullet` | 子弹图 | 多个类别的实际值对比目标值 | x，y，target，range（可选） | `region_targets` 6 个大区的营收实际值、目标值和满刻度（万元） |
| `pie` | 饼图 | 构成：切片 ≤ 6，值非负 | x，y | `os_share` 用户操作系统分布（万人） |
| `donut` | 环图 | 构成：切片 ≤ 6，值非负 | x，y | `traffic_source` 8 个访问来源，donut 只保留前 5 个 |
| `rose` | 玫瑰图 | 构成，类别 6~16 个且大小差异明显 | x，y | `province_orders` 12 个省份的订单量 |
| `treemap` | 矩形树图 | 层级构成，部分很多（> 8 个） | x，y，color（可选） | `category_sales` 4 个大类、20 个品类的销售额（万元） |
| `waterfall` | 瀑布图 | 从期初到期末的增减拆解 | x，y | `profit_bridge` 从上月利润到本月利润的增减项（万元） |
| `sunburst` | 旭日图 | 两层层级构成：内圈上层分组，外圈明细 | x，color，y | `category_sales` 4 个大类、20 个品类的销售额（万元） |
| `venn` | 韦恩图 | 2~3 个集合的大小和交集 | x，y | `user_overlap` 点播、直播、会员三类用户的规模和重叠（万人），交集用 & 连接 |
| `wordcloud` | 词云 | 关键词频次，字号表示权重 | x，y | `search_terms` 40 个搜索热词及搜索次数 |
| `percent_stacked_column` | 百分比堆叠柱状图 | 只看构成比例、不看总量：每根柱子都是 100% | x，y，color | `weekday_device` 一周七天各设备的会话数（万次），周末电视明显增加 |
| `percent_area` | 百分比面积图 | 构成比例随时间的变化，不看总量 | x，y，color | `monthly_traffic` 四类业务 12 个月的流量 |
| `pareto` | 帕累托图 | 找出贡献大部分的少数类别（二八分析） | x，y | `error_codes` 15 种错误码的发生次数，少数几种占了大部分 |
| `histogram` | 直方图 | 单个数值的分布 | x | `latency` 5 个大区各 400 次请求的延迟（ms），右偏分布 |
| `boxplot` | 箱线图 | 多组数值的分布对比 | x（可选），y | `latency` 5 个大区各 400 次请求的延迟（ms），右偏分布 |
| `violin` | 小提琴图 | 多组分布形态对比（多峰、偏斜），每组样本 ≥ 30 | x（可选），y | `box_upload` 三家厂商各 80 台盒子的上行带宽（Mbps），其中一家是双峰 |
| `beeswarm` | 蜂群图 | 样本不多（≤ 600）时看每个点的分布 | x（可选），y，color（可选） | `box_upload` 三家厂商各 80 台盒子的上行带宽（Mbps），其中一家是双峰 |
| `error_bar` | 误差线图 | 各组均值及其不确定性（置信区间、标准差） | x，y，low（可选），high（可选） | `latency` 5 个大区各 400 次请求的延迟（ms），右偏分布 |
| `density_heatmap` | 密度热力图 | 大量点的二维密度形状 | x，y，value（可选） | `sessions` 3000 个会话的时长（分钟）和浏览页数，有两类用户 |
| `scatter` | 散点图 | 两个数值之间的关系 | x，y，color（可选），size（可选） | `price_sales` 300 个 SKU 的价格与销量；sku 是标识符，画像会识别为 id |
| `heatmap` | 热力图 | 两个维度交叉的数值矩阵 | x，y，value | `activity` 一周 7 天 × 24 小时的活跃用户 |
| `sankey` | 桑基图 | 流向：来源 → 去向的数量分配，可多级 | source，target，value | `traffic_flow` 来源 → 落地页 → 结果的三级流向（每个节点流入等于流出） |
| `parallel` | 平行坐标 | 3~8 个数值维度的整体模式和分组差异 | dims，color（可选） | `box_metrics` 150 台盒子的带宽、延迟、丢包率、在线时长；box_id 是标识符 |
| `bubble` | 气泡图 | 三个数值的关系：横轴、纵轴、气泡大小 | x，y，size，color（可选），label（可选） | `city_metrics` 12 个城市的用户数（万）、ARPU（元）和同比增长（%） |
| `vector` | 向量场 | 二维位置上的方向和大小（风场、流向） | x，y，rotate，size | `wind_field` 12 × 8 网格上的风向（度）和风速（m/s），绕一个低压中心旋转 |
| `funnel` | 漏斗图 | 流程逐级转化，阶段按流程顺序排列 | x，y | `funnel` 从曝光到支付的六个阶段 |
| `gauge` | 仪表盘 | 单个 KPI 相对满刻度的完成度 | y | `completion` 季度目标完成率，一行一个百分比字符串 |
| `liquid` | 水波图 | 单个比例指标（完成率、占用率） | y | `completion` 季度目标完成率，一行一个百分比字符串 |
| `gantt` | 甘特图 | 任务或事件的起止时间和重叠 | x，start，end，color（可选） | `release_plan` 一个版本的 8 项任务、负责组和起止日期 |
| `choropleth` | 分级填色地图 | 各省 / 各国的数值对比；市名自动汇总到省 | region，y（可选） | `province_users` 各省用户数（万人），沿海高、西部低；台湾、港澳没有数据 |
| `tile_map` | 方格地图 | 各省数值对比，每省一样大，京津沪不会因为面积小看不见 | region，y（可选） | `province_users` 各省用户数（万人），沿海高、西部低；台湾、港澳没有数据 |
| `map_facet` | 分面地图 | 同一指标在 2~4 个时期或分组下的地区分布对比，共用色标 | region，y（可选），facet | `province_quarterly` 各省盒子数，2026 Q1 ~ Q4；西部省份逐季增长更快 |
| `geo_bubble` | 气泡地图 | 各地的量，用气泡面积表示；经纬度点多时 cluster 聚合 | region（可选），lon（可选），lat（可选），y（可选），color（可选），label（可选） | `city_requests` 30 个城市的请求量（万次）与所属大区 |
| `geo_scatter` | 散点地图 | 每个点一个位置（设备、门店），看分布范围；超过 2 万点抽样 | lon（可选），lat（可选），region（可选），color（可选） | `box_locations` 4000 台盒子的经纬度，集中在几个城市群；厂商 4 家 |
| `geo_heatmap` | 热力地图 | 大量点的聚集区域，只看相对密度 | lon，lat，y（可选） | `box_locations` 4000 台盒子的经纬度，集中在几个城市群；厂商 4 家 |
| `geo_grid` | 网格热力地图 | 按经纬度方格统计点数或数值，有刻度；已分好格的栅格数据也可直接画 | lon，lat，y（可选） | `box_locations` 4000 台盒子的经纬度，集中在几个城市群；厂商 4 家 |
| `geo_hexbin` | 蜂窝热力地图 | 按六边形格子统计点数或数值，比方格更少方向偏差 | lon，lat，y（可选） | `box_locations` 4000 台盒子的经纬度，集中在几个城市群；厂商 4 家 |
| `od_map` | OD 流向图 | 起点 → 终点的流量（请求、调度、迁移），弧线粗细和颜色表示大小 | source（可选），target（可选），lon（可选），lat（可选），lon2（可选），lat2（可选），y（可选） | `od_requests` 跨城调度请求：源城市 → 目标城市，按天明细 |
| `geo_path` | 轨迹地图 | 按时间顺序的移动路线；单条轨迹用颜色表示时间先后 | series，x，lon，lat | `vehicle_tracks` 3 辆巡检车一天的 GPS 轨迹（上海，每 5 分钟一个点） |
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
  "filter": { "field": "region", "in": ["华东", "华南"] }
}
```

`filter` 的几种写法：

```json
{ "field": "date", "gte": "2026-12-05", "lte": "2026-12-07" }
[{ "field": "region", "ne": "华南" }, { "field": "requests", "gte": 1000 }]
{ "or": [{ "field": "region", "eq": "华东" }, { "field": "region", "eq": "华北" }] }
"requests >= 1000 && region == '华东'"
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

## 一键接入（完全版 MCP，推荐，不用记命令）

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
npm install                  # 完全版（含可选 canvas）；.npmrc 已把 canvas 预编译包指向 npmmirror
npm install --omit=optional  # 基础版，零原生依赖
npm test                     # 单元测试
npm run gallery              # 可选：生成示例数据、gallery/index.html 和 docs/images/*.png
```

`canvas` 与 `@antv/g2-ssr` 是**可选依赖**：装不上或本机缺原生库时，PNG 不可用但 HTML 仍可生成（`format: both` 会自动降级为仅 HTML）。各平台前置：

- **macOS**：直接 `npm install` 即可（使用预编译 canvas）。
- **Linux**：`apt-get install libcairo2 libpango-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 fonts-noto-cjk`（或其他发行版对应包），否则 PNG 会退回 HTML。
- **Windows**：使用预编译 canvas；中文字体默认走 `C:\Windows\Fonts`，也可用 `CHART_FONT` 指定。

`vendor/` 里存了 G2、g2-ssr、canvas、MCP SDK 的 tarball，作为版本存档。

## 接入 agent（MCP，完全版）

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

本项目以 [MIT License](LICENSE) 发布。当前渲染层基于以下 AntV 开源项目，按其 MIT 许可保留归属声明（完整许可文本见 [`NOTICE`](NOTICE)）：

| 组件 | 许可 | 用途 |
|---|---|---|
| `@antv/g2`（Copyright © 2021 AntV） | MIT | 常规图表的 spec 与渲染（PNG 经 `@antv/g2-ssr`，HTML 内联 G2） |
| `@antv/l7`（Copyright © 2018 AntV AI Visualization Team） | MIT | 可选：地理图表的 HTML WebGL 引擎（`engine: "l7"`） |
| `@antv/g2-ssr` | MIT（可选） | 服务端 PNG 渲染 |

其余运行时依赖（`@modelcontextprotocol/sdk`、`zod`、可选 `canvas`）均为 MIT，许可证文本见各包 `node_modules/`。生成的 HTML 文件会内嵌 AntV 版权与许可声明注释。

`insightify` 为独立项目，与 AntV / 阿里巴巴集团无隶属、赞助或背书关系；“AntV”“G2”“L7”为各自权利人的商标。当前渲染层通过适配模块（`g2spec` / `geospec` / `l7spec` / `render`）接入引擎，后续可扩展其他可视化库，`NOTICE` 会随依赖变更同步更新。

## 已知限制

- 地图支持省级、世界国家级和 L7 WebGL 引擎；关系图（G6）、透视表（S2）还没有接。
- g2-ssr 0.2.0 没有 sunburst / partition / beeswarm 这几个 mark：旭日图用极坐标 rect 拼成，只支持两层、不能下钻；蜂群图的点位由代码排布，点很密时会有少量重叠。
- 密度热力图先分成 30×20 个格子再着色，看的是大致的聚集区域，不是精确的核密度估计。
- 词云的排布带随机性，每次生成的位置会略有不同。
- 韦恩图只标单个集合的大小，交集大小写在返回的 notes 里和 tooltip 中；超过 3 个集合时圆形无法准确表示交集。
- 数据文件上限 200MB，全部读进内存；大数据先聚合。
- 数据层只支持过滤（`filter`）和派生字段（`calc`），不支持时间重采样、窗口函数（同比 / 环比 / 移动平均）和 SQL。
- `path`、`outDir` 受路径白名单限制：默认只允许项目目录、当前目录和 `CHART_OUT_DIR`，其他目录用 `CHART_ALLOWED_DIRS` 追加；符号链接解析到白名单外也会被挡住。
- PNG 渲染在独立子进程里进行：g2-ssr 崩溃或超时只让这一次渲染失败，不会带挂 MCP 服务。
- 不支持 Parquet。
- g2-ssr 渲染完必须 `destroy()`，否则进程不退出（`render.js` 已处理）。
- PNG 渲染跨平台需要原生 canvas：macOS 用预编译包；Linux 需 cairo / pango 等系统库（Dockerfile 已装好）和中文字体；缺失时自动降级为 HTML。
