// MCP Server 工厂：注册工具但不连接传输层，stdio（server.js）和 http（http.js）共用。
// 工具标题 / 描述 / 参数说明通过 CHART_LANG 切换中英文。
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { catalog } from './catalog.js';
import { INTENTS, INTENTS_EN } from './recommend.js';
import { AGGS } from './prepare.js';
import { profileTool, recommendTool, renderTool, dashboardTool } from './core.js';
import { refine } from './refine.js';
import { tr, isEn } from './i18n.js';

const source = {
  path: z.string().optional().describe(tr('本地数据文件绝对路径：.csv / .tsv / .json / .jsonl', 'Absolute path to a local data file: .csv / .tsv / .json / .jsonl')),
  url: z.string().url().optional().describe(tr('远程数据 URL（http/https）：.csv / .tsv / .json / .jsonl，服务端拉取，不进 LLM 上下文', 'Remote data URL (http/https): .csv / .tsv / .json / .jsonl, fetched server-side, never sent to the LLM context')),
  data: z.array(z.record(z.string(), z.any())).optional().describe(tr('内联的对象数组；数据量大时用 path 或 url', 'Inline array of objects; use path or url for large data')),
};
const fieldRef = z.union([z.string(), z.array(z.string())]);
const specSchema = z
  .object({
    chart: z.enum(Object.keys(catalog().charts.reduce((m, c) => ({ ...m, [c.chart]: 1 }), {}))),
    x: fieldRef.optional(), y: fieldRef.optional(),
    color: z.string().optional().describe(tr('系列分组字段', 'Series grouping field')),
    facet: z.string().optional().describe(tr('分面字段', 'Facet field')),
    size: z.string().optional().describe(tr('气泡 / 点的大小字段', 'Size field (bubble / point)')),
    value: z.string().optional().describe(tr('数值字段（热力图 / 密度图）', 'Value field (heatmap / density)')),
    source: z.string().optional().describe(tr('桑基图来源字段', 'Sankey source field')),
    target: z.string().optional().describe(tr('桑基图去向字段 / 子弹图目标值字段', 'Sankey target field / bullet target value field')),
    max: z.number().optional().describe(tr('仪表盘 / 水波图满刻度', 'Full-scale value for gauge / liquid')),
    y2: z.string().optional().describe(tr('双轴图右轴字段', 'Dual-axis right axis field')),
    open: z.string().optional().describe(tr('K 线开盘价字段', 'Candlestick open field')),
    close: z.string().optional().describe(tr('K 线收盘价字段', 'Candlestick close field')),
    high: z.string().optional().describe(tr('K 线上界 / 区间上界字段', 'Candlestick high / interval upper bound field')),
    low: z.string().optional().describe(tr('K 线下界 / 区间下界字段', 'Candlestick low / interval lower bound field')),
    from: z.string().optional().describe(tr('哑铃图起点字段', 'Dumbbell start field')),
    to: z.string().optional().describe(tr('哑铃图终点字段', 'Dumbbell end field')),
    range: z.string().optional().describe(tr('子弹图满刻度字段', 'Bullet full-scale field')),
    rotate: z.string().optional().describe(tr('向量场方向字段（度）', 'Vector field direction field (degrees)')),
    dims: z.array(z.string()).optional().describe(tr('平行坐标的数值字段数组', 'Parallel-coordinates numeric field list')),
    period: z.number().int().min(2).optional().describe(tr('螺旋图每圈点数', 'Helix points per loop')),
    smooth: z.boolean().optional().describe(tr('平滑曲线', 'Smooth curve')),
    label: z.string().optional().describe(tr('气泡图的标签字段', 'Bubble label field')),
    start: z.string().optional().describe(tr('甘特图开始时间字段', 'Gantt start time field')),
    end: z.string().optional().describe(tr('甘特图结束时间字段', 'Gantt end time field')),
    interval: z.enum(['ci95', 'std', 'p25-p75', 'p10-p90', 'minmax']).optional().describe(tr('没有 low/high 时由原始样本计算区间的方式', 'How to compute the interval from raw samples when low/high are absent')),
    threshold: z.number().gt(0).lt(1).optional().describe(tr('帕累托图累计占比参考线，默认 0.8', 'Pareto cumulative threshold, default 0.8')),
    referenceLines: z.array(z.number()).optional().describe(tr('数值轴上的水平参考线（如目标值、均值），仅 line / area / step_line 生效', 'Horizontal reference lines on the value axis (e.g. target/mean); line / area / step_line only')),
    annotatePeak: z.boolean().optional().describe(tr('标注峰值点，仅 line / area / step_line 且单系列生效', 'Annotate the peak point; single-series line / area / step_line only')),
    annotateValley: z.boolean().optional().describe(tr('标注谷值点，仅 line / area / step_line 且单系列生效', 'Annotate the valley point; single-series line / area / step_line only')),
    annotateOutliers: z.boolean().optional().describe(tr('用 IQR 标出离群点，仅 line / area / step_line 且单系列生效', 'Mark IQR outliers; single-series line / area / step_line only')),
    trendline: z.enum(['mean', 'linear']).optional().describe(tr('趋势线：mean 均值线 | linear 线性回归，仅 line / area / step_line 且单系列生效', 'Trendline: mean or linear regression; single-series line / area / step_line only')),
    autoSubtitle: z.boolean().optional().describe(tr('自动生成副标题（数据范围、样本量、聚合口径）；已填 subtitle 时不覆盖', 'Generate a subtitle automatically (data range, row count, aggregation); ignored when subtitle is set')),
    autoTopN: z.boolean().optional().describe(tr('自动选 TopN 直到覆盖约 95% 的合计；显式传 topN 时不生效', 'Pick TopN automatically to cover ~95% of the total; ignored when topN is set')),
    yMin: z.number().optional().describe(tr('数值轴最小值（一般不传，截断非零轴会有 lint 提醒）', 'Value axis minimum (usually omit; non-zero truncation triggers a lint warning)')),
    yMax: z.number().optional().describe(tr('数值轴最大值', 'Value axis maximum')),
    base: z.boolean().optional().describe(tr('瀑布图第一行是否为期初值', 'Whether the first waterfall row is the starting value')),
    showTotal: z.boolean().optional().describe(tr('瀑布图是否加合计柱', 'Whether to add a total bar to the waterfall')),
    title: z.string().optional().describe(tr('图表标题', 'Chart title')),
    subtitle: z.string().optional().describe(tr('副标题', 'Subtitle')),
    aggregate: z.enum(AGGS).optional().describe(tr('聚合方式；不传时有重复组合按 sum 聚合并给警告', 'Aggregation; defaults to sum (with a warning) when duplicate groups exist')),
    topN: z.number().int().min(1).max(200).optional().describe(tr('只保留前 N 个类别', 'Keep only the top N categories')),
    sort: z.enum(['desc', 'asc', 'none']).optional().describe(tr('排序方式，默认 desc', 'Sort order, default desc')),
    stack: z.boolean().optional().describe(tr('面积图是否堆叠，默认 true', 'Whether the area chart stacks, default true')),
    logY: z.boolean().optional().describe(tr('数值轴用对数刻度', 'Use a log scale for the value axis')),
    bins: z.number().int().min(2).max(200).optional().describe(tr('直方图分箱数', 'Number of histogram bins')),
    yFormat: z.enum(['auto', 'number', 'compact', 'percent']).optional().describe(tr('数值轴格式', 'Value axis format')),
    yUnit: z.string().optional().describe(tr('数值单位', 'Value unit')),
    xTitle: z.string().optional().describe(tr('X 轴标题', 'X axis title')),
    yTitle: z.string().optional().describe(tr('Y 轴标题', 'Y axis title')),
    colorMap: z.record(z.string(), z.string()).optional().describe(tr('本图固定颜色 { "类别值": "#hex" }', 'Fixed colors for this chart { "categoryValue": "#hex" }')),
    region: z.string().optional().describe(tr('地理图表的地名字段（省、市、国家）', 'Geo name field (province / city / country)')),
    lon: z.string().optional().describe(tr('经度字段', 'Longitude field')),
    lat: z.string().optional().describe(tr('纬度字段', 'Latitude field')),
    lon2: z.string().optional().describe(tr('OD 终点经度字段', 'OD destination longitude field')),
    lat2: z.string().optional().describe(tr('OD 终点纬度字段', 'OD destination latitude field')),
    series: z.string().optional().describe(tr('轨迹 ID 字段', 'Trajectory ID field')),
    map: z.enum(['auto', 'china', 'world']).optional().describe(tr('地理底图', 'Geo basemap')),
    classify: z.enum(['linear', 'quantile', 'quantize']).optional().describe(tr('分级填色的分级方式', 'Classification method for choropleth')),
    cluster: z.boolean().optional().describe(tr('经纬度点是否聚合', 'Whether to cluster geo points')),
    cell: z.number().positive().optional().describe(tr('网格 / 蜂窝格子大小', 'Grid / hexbin cell size')),
    shape: z.enum(['arc', 'line', 'great_circle']).optional().describe(tr('OD 连线形状', 'OD line shape')),
    zoom: z.enum(['auto', 'data', 'none']).optional().describe(tr('地图缩放方式', 'Map zoom mode')),
    labels: z.number().int().min(0).max(50).optional().describe(tr('地图标签数量上限', 'Max number of map labels')),
    animate: z.union([
      z.boolean(), z.enum(['dash', 'comet']),
      z.object({ mode: z.enum(['dash', 'comet']).optional(), color: z.string().optional(), width: z.number().optional(), speed: z.number().optional(), base: z.boolean().optional() }),
    ]).optional().describe(tr(
      'OD 流向图 / 轨迹地图在 HTML 里线动：true / "dash" 虚线流动，"comet" 彗星流光，或 { mode, color, width, speed, base }，base: false 隐藏静态底线；需要 format 为 html 或 both',
      'OD / trajectory line animation in HTML: true / "dash" flowing dashes, "comet" comet trail, or { mode, color, width, speed, base } (base: false hides the static baseline); requires format html or both',
    )),
    filter: z.union([
      z.string(),
      z.record(z.string(), z.any()),
      z.array(z.any()),
    ]).optional().describe(tr(
      '过滤行（聚合之前）：{ field, gte/gt/lt/lte/eq/ne/in/notIn/contains/between }、条件数组、{ and: [...] } / { or: [...] }，或表达式字符串 "requests >= 1000 && region == \'华东\'"；先算 calc 再过滤，可用派生字段',
      'Row filter (before aggregation): { field, gte/gt/lt/lte/eq/ne/in/notIn/contains/between }, an array of conditions, { and: [...] } / { or: [...] }, or an expression string "requests >= 1000 && region == \'East\'"; calc runs before filter, so derived fields are available',
    )),
    calc: z.record(z.string(), z.string()).optional().describe(tr(
      '派生字段 { 新字段名: "表达式" }，如 { profit: "revenue - cost", margin: "profit / revenue * 100" }；支持 + - * / %、比较、&& || !、括号、abs round sqrt if coalesce 等函数；按定义顺序计算',
      'Derived fields { newField: "expression" }, e.g. { profit: "revenue - cost", margin: "profit / revenue * 100" }; supports + - * / %, comparisons, && || !, parentheses, and functions abs round sqrt if coalesce; evaluated in definition order',
    )),
    theme: z.enum(['light', 'dark']).optional().describe(tr('主题，默认 light', 'Theme, default light')),
    engine: z.enum(['g2', 'l7']).optional().describe(tr('地理图表的 HTML 渲染引擎：g2（默认）| l7（WebGL：3D 弧线、流光、挤出、涟漪）；PNG 总是 G2', 'HTML engine for geo charts: g2 (default) | l7 (WebGL: 3D arcs, flow lines, extrusion, ripples); PNG always uses G2')),
    l7: z.object({ pitch: z.number().optional(), arcHeight: z.number().optional(), extrude: z.boolean().optional(), pulse: z.boolean().optional() }).optional()
      .describe(tr(
        'engine 为 l7 时的选项：pitch 倾斜角 0~60；arcHeight OD 弧顶高度比例 0~1（>0 为 3D 弧线）；extrude 填色 / 网格按数值挤出；pulse 点涟漪动画',
        'Options when engine is l7: pitch tilt 0~60; arcHeight OD arc height ratio 0~1 (>0 enables 3D arcs); extrude extrudes fill/grid by value; pulse point ripple animation',
      )),
    width: z.number().int().min(200).max(4000).optional().describe(tr('宽度 px', 'Width in px')),
    height: z.number().int().min(150).max(4000).optional().describe(tr('高度 px', 'Height in px')),
  })
  .describe(tr('图表 spec：字段名必须来自 profile_data；可用通道和选项见 list_charts', 'Chart spec: field names must come from profile_data; see list_charts for channels and options'));

const text = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o, null, 2) }] });
const fail = (e) => ({ isError: true, content: [{ type: 'text', text: `${tr('错误', 'Error')}: ${e.message}` }] });
const wrap = (fn) => async (args) => { try { return await fn(args); } catch (e) { return fail(e); } };

export function createServer() {
  const server = new McpServer({ name: 'insightify', version: '0.1.0' });
  const intents = isEn ? INTENTS_EN : INTENTS;

  server.registerTool('list_charts', {
    title: tr('图表目录', 'Chart catalog'),
    description: tr('列出支持的图表类型、每种图表需要的字段通道，以及 spec 可用选项。', 'List supported chart types, the field channels each needs, and available spec options.'),
    inputSchema: {},
  }, wrap(async () => text(catalog())));

  server.registerTool('profile_data', {
    title: tr('数据画像', 'Data profile'),
    description: tr(
      '读取本地或远程数据，返回每个字段的类型（quantitative/temporal/nominal）、角色（measure/time/dimension/id）、基数、空值率、分布统计和样例行。画图前先调用它，后续 spec 里的字段名以这里为准。',
      'Read local or remote data and return each field\'s type (quantitative/temporal/nominal), role (measure/time/dimension/id), cardinality, null ratio, distribution stats, and sample rows. Call this before charting; use the field names it reports in later specs.',
    ),
    inputSchema: source,
  }, wrap(async (a) => text(await profileTool(a))));

  server.registerTool('recommend_chart', {
    title: tr('图表推荐', 'Recommend chart'),
    description: tr(
      '按分析意图和字段特征，用规则给出最多 3 个候选图表，每个带理由和可直接传给 render_chart 的 spec。',
      'Use rules to return up to 3 candidate charts based on analysis intent and field features, each with a rationale and a render-ready spec for render_chart.',
    ),
    inputSchema: {
      ...source,
      intent: z.enum(Object.keys(intents)).optional().describe(Object.entries(intents).map(([k, v]) => `${k}=${v}`).join('; ')),
      fields: z.object({ x: z.string().optional(), y: fieldRef.optional(), color: z.string().optional() }).optional()
        .describe(tr('想用的字段，不传则自动挑选。flow 意图下 x 是来源、color 是去向', 'Fields to use; auto-selected if omitted. For flow intent, x is the source and color is the target')),
      title: z.string().optional().describe(tr('图表标题', 'Chart title')),
    },
  }, wrap(async (a) => text(await recommendTool(a))));

  server.registerTool('refine_chart', {
    title: tr('细化图表', 'Refine chart'),
    description: tr(
      '根据一句自然语言指令，对现有 spec 做确定性修改（图表类型、topN、排序、对数、平滑、堆叠、主题、聚合、格式、尺寸、标题），返回新 spec 和改动列表。不需要数据。',
      'Apply a natural-language instruction to an existing spec deterministically (chart type, topN, sort, log, smooth, stack, theme, aggregate, format, size, title). Returns the new spec and a change list. No data needed.',
    ),
    inputSchema: {
      spec: specSchema,
      instruction: z.string().describe(tr('指令，例如"改成条形图，只看前 5 个"', 'Instruction, e.g. "make it a bar chart, top 5 only"')),
    },
  }, wrap(async ({ spec, instruction }) => text(refine(spec, instruction))));

  server.registerTool('render_chart', {
    title: tr('渲染图表', 'Render chart'),
    description: tr(
      '按 spec 本地渲染图表。png 用于在对话里查看和自检；html 是内联 G2 的单文件，可交互、可离线打开。返回文件路径、聚合方式、警告和可读性检查（lint）。lint 不为空时应按建议调整 spec 后重画。',
      'Render a chart locally from a spec. png is for in-chat preview and self-check; html is a single self-contained file with inline G2, interactive and offline-openable. Returns file paths, aggregation, warnings, and readability lint. If lint is non-empty, adjust the spec as suggested and re-render.',
    ),
    inputSchema: {
      ...source,
      spec: specSchema,
      format: z.enum(['png', 'html', 'both']).optional().describe(tr('默认 png', 'Default png')),
      outDir: z.string().optional().describe(tr('输出目录，默认项目下 output/', 'Output directory, defaults to output/ under the project')),
      name: z.string().optional().describe(tr('文件名（不含扩展名）', 'File name (without extension)')),
      returnImage: z.boolean().optional().describe(tr('是否把 PNG 一并返回给模型查看，默认 true', 'Whether to return the PNG to the model, default true')),
    },
  }, wrap(async ({ returnImage = true, ...a }) => {
    const { result, png } = await renderTool(a);
    const out = text(result);
    if (png && returnImage) out.content.push({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' });
    return out;
  }));

  server.registerTool('render_dashboard', {
    title: tr('渲染仪表盘', 'Render dashboard'),
    description: tr(
      '把多个图表用同一份数据渲染成一个离线 HTML 仪表盘（网格布局，每张图独立交互）。只支持 html。个别图表失败会跳过并记入 warnings。',
      'Render multiple charts from one dataset into an offline HTML dashboard (grid layout, each chart interactive). HTML only. A failing chart is skipped and reported in warnings.',
    ),
    inputSchema: {
      ...source,
      charts: z.array(z.object({ spec: specSchema, title: z.string().optional() })).min(1).max(12)
        .describe(tr('图表列表，每个带 spec 和可选 title（最多 12 个）', 'List of charts, each with a spec and optional title (max 12)')),
      title: z.string().optional().describe(tr('仪表盘标题', 'Dashboard title')),
      format: z.enum(['html']).optional().describe(tr('只支持 html', 'html only')),
      outDir: z.string().optional().describe(tr('输出目录', 'Output directory')),
      name: z.string().optional().describe(tr('文件名（不含扩展名）', 'File name (without extension)')),
    },
  }, wrap(async (a) => text(await dashboardTool(a))));

  return server;
}
