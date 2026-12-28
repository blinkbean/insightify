// 图表目录：每种图表需要哪些字段、字段类型、默认的 Top-N 和聚合行为。
// prepare.js 按这里校验 spec，recommend.js 只会推荐这里有的图表。

import { isEn } from './i18n.js';
import { LABEL_EN, WHEN_EN, AVOID_EN, OPTIONS_EN } from './catalog-en.js';

const DIM = ['nominal', 'temporal', 'quantitative'];
const Q = ['quantitative'];
const N = ['nominal'];

const trendRoles = (seriesRole, seriesDesc, required = false) => ({
  x: { types: DIM, required: true, desc: '时间或有序维度' },
  y: { types: Q, required: true, multi: true, desc: '数值字段；传数组可画多个指标' },
  [seriesRole]: { types: N, required, desc: seriesDesc },
});

export const CHARTS = {
  line: {
    label: '折线图', when: '趋势：数值随时间或有序维度变化，系列 ≤ 8',
    measure: 'y', foldInto: 'color', aggregate: true, topNRole: 'color', defaultTopN: 8,
    roles: trendRoles('color', '系列分组'),
  },
  area: {
    label: '面积图', when: '趋势 + 构成：有 color 时默认堆叠（stack: false 可关闭）',
    measure: 'y', foldInto: 'color', aggregate: true, mergeOther: true, topNRole: 'color', defaultTopN: 8,
    roles: trendRoles('color', '系列分组，默认堆叠'),
  },
  smallmultiples_line: {
    label: '分面折线图', when: '系列量级差大或系列较多（≤ 12）：每个系列一行，纵轴独立',
    measure: 'y', foldInto: 'facet', aggregate: true, topNRole: 'facet', defaultTopN: 12,
    roles: trendRoles('facet', '分面字段；y 传多个指标时可省略，按指标分面', true),
  },
  column: {
    label: '柱状图', when: '对比：类别 ≤ 12 且标签短',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 15, categorical: ['x'], sortable: true,
    roles: { x: { types: DIM, required: true, desc: '类别' }, y: { types: Q, required: true, desc: '数值' } },
  },
  bar: {
    label: '条形图', when: '对比 / 排名：类别多或标签长',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 20, categorical: ['x'], sortable: true,
    roles: { x: { types: DIM, required: true, desc: '类别' }, y: { types: Q, required: true, desc: '数值' } },
  },
  grouped_column: {
    label: '分组柱状图', when: '两个维度的对比，分组 ≤ 6',
    measure: 'y', foldInto: 'color', aggregate: true, topNRole: 'color', defaultTopN: 6, categorical: ['x'], sortable: true,
    roles: {
      x: { types: DIM, required: true, desc: '主类别' },
      y: { types: Q, required: true, multi: true, desc: '数值；传数组可按指标分组' },
      color: { types: N, required: true, desc: '分组' },
    },
  },
  stacked_column: {
    label: '堆叠柱状图', when: '对比总量，同时看构成',
    measure: 'y', foldInto: 'color', aggregate: true, mergeOther: true, topNRole: 'color', defaultTopN: 8, categorical: ['x'], sortable: true,
    roles: {
      x: { types: DIM, required: true, desc: '主类别' },
      y: { types: Q, required: true, multi: true, desc: '数值' },
      color: { types: N, required: true, desc: '堆叠分组' },
    },
  },
  pie: {
    label: '饼图', when: '构成：切片 ≤ 6，值非负',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 5, mergeOther: true, categorical: ['x'], sortable: true,
    roles: { x: { types: N, required: true, desc: '类别' }, y: { types: Q, required: true, desc: '非负数值' } },
  },
  donut: {
    label: '环图', when: '构成：切片 ≤ 6，值非负',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 5, mergeOther: true, categorical: ['x'], sortable: true,
    roles: { x: { types: N, required: true, desc: '类别' }, y: { types: Q, required: true, desc: '非负数值' } },
  },
  histogram: {
    label: '直方图', when: '单个数值的分布',
    measure: 'x',
    roles: { x: { types: Q, required: true, desc: '数值字段' } },
  },
  boxplot: {
    label: '箱线图', when: '多组数值的分布对比',
    measure: 'y', topNRole: 'x', defaultTopN: 15, categorical: ['x'],
    roles: { x: { types: DIM, desc: '分组（可选）' }, y: { types: Q, required: true, desc: '数值' } },
  },
  scatter: {
    label: '散点图', when: '两个数值之间的关系',
    measure: 'y', topNRole: 'color', defaultTopN: 9,
    roles: {
      x: { types: Q, required: true, desc: '数值' },
      y: { types: Q, required: true, desc: '数值' },
      color: { types: N, desc: '分组' },
      size: { types: Q, desc: '点大小' },
    },
  },
  heatmap: {
    label: '热力图', when: '两个维度交叉的数值矩阵',
    measure: 'value', aggregate: true, categorical: ['x', 'y'],
    roles: {
      x: { types: DIM, required: true, desc: '横向维度' },
      y: { types: DIM, required: true, desc: '纵向维度' },
      value: { types: Q, required: true, desc: '颜色深浅代表的数值' },
    },
  },
  radar: {
    label: '雷达图', when: '多指标综合画像对比：指标 3~10 个、对象 ≤ 5 个，指标量纲一致',
    measure: 'y', aggregate: true, topNRole: 'color', defaultTopN: 5, categorical: ['x'], defaultSort: 'none',
    roles: {
      x: { types: N, required: true, desc: '指标名（长表格式）' },
      y: { types: Q, required: true, desc: '得分' },
      color: { types: N, desc: '对比对象' },
    },
  },
  rose: {
    label: '玫瑰图', when: '构成，类别 6~16 个且大小差异明显',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 12, mergeOther: true, categorical: ['x'],
    roles: { x: { types: N, required: true, desc: '类别' }, y: { types: Q, required: true, desc: '非负数值' } },
  },
  treemap: {
    label: '矩形树图', when: '层级构成，部分很多（> 8 个）',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 40, mergeOther: true, categorical: ['x'],
    roles: {
      x: { types: N, required: true, desc: '叶子节点' },
      y: { types: Q, required: true, desc: '非负数值' },
      color: { types: N, desc: '上层分组' },
    },
  },
  funnel: {
    label: '漏斗图', when: '流程逐级转化，阶段按流程顺序排列',
    measure: 'y', aggregate: true, categorical: ['x'], defaultSort: 'none',
    roles: { x: { types: N, required: true, desc: '阶段（按数据顺序）' }, y: { types: Q, required: true, desc: '到达该阶段的数量' } },
  },
  waterfall: {
    label: '瀑布图', when: '从期初到期末的增减拆解',
    measure: 'y', aggregate: true, categorical: ['x'], defaultSort: 'none',
    roles: { x: { types: N, required: true, desc: '变化项（按数据顺序）' }, y: { types: Q, required: true, desc: '增减值，可为负' } },
  },
  sankey: {
    label: '桑基图', when: '流向：来源 → 去向的数量分配，可多级',
    measure: 'value', aggregate: true,
    roles: {
      source: { types: N, required: true, desc: '来源' },
      target: { types: N, required: true, desc: '去向' },
      value: { types: Q, required: true, desc: '流量' },
    },
  },
  gauge: {
    label: '仪表盘', when: '单个 KPI 相对满刻度的完成度',
    measure: 'y', aggregate: true,
    roles: { y: { types: Q, required: true, desc: '指标值；多行时按 aggregate 汇总成一个值' } },
  },

  // —— 以下对应 G2 示例页"基础图表"的其余类别 ——
  sparkline: {
    label: '迷你图', when: '很多系列只看走势和最新值，每行一条小折线',
    measure: 'y', foldInto: 'facet', aggregate: true, topNRole: 'facet', defaultTopN: 12,
    roles: trendRoles('facet', '每行一个系列', true),
  },
  dual_axis: {
    label: '双轴图', when: '两个量纲不同的指标（如数量和比率）随同一维度变化；只用于 2 个指标',
    multi: true, measure: 'y', aggregate: true, defaultSort: 'none',
    roles: {
      x: { types: DIM, required: true, desc: '时间或类别' },
      y: { types: Q, required: true, desc: '左轴，柱' },
      y2: { types: Q, required: true, desc: '右轴，折线' },
    },
  },
  candlestick: {
    label: 'K 线图', when: '开盘、收盘、最高、最低四个价格随时间变化',
    multi: true, measure: 'close', aggBy: { open: 'first', close: 'last', high: 'max', low: 'min' },
    roles: {
      x: { types: DIM, required: true, desc: '时间' },
      open: { types: Q, required: true, desc: '开盘' }, close: { types: Q, required: true, desc: '收盘' },
      high: { types: Q, required: true, desc: '最高' }, low: { types: Q, required: true, desc: '最低' },
    },
  },
  helix: {
    label: '螺旋图', when: '很长的时间序列（≥ 100 个点），每圈一个周期，看周期规律',
    measure: 'y', aggregate: true,
    roles: { x: { types: ['temporal', 'quantitative'], required: true, desc: '时间' }, y: { types: Q, required: true, desc: '数值' } },
  },
  radial_bar: {
    label: '径向条形图', when: '类别 ≤ 12 的排名，比条形图紧凑',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 12, categorical: ['x'], defaultSort: 'asc',
    roles: { x: { types: N, required: true, desc: '类别' }, y: { types: Q, required: true, desc: '非负数值' } },
  },
  dumbbell: {
    label: '哑铃图', when: '每个类别两个状态的前后对比（如改造前后）',
    multi: true, measure: 'to', aggregate: true, defaultSort: 'desc',
    roles: {
      x: { types: N, required: true, desc: '类别' },
      from: { types: Q, required: true, desc: '起点（如改造前）' },
      to: { types: Q, required: true, desc: '终点（如改造后）' },
    },
  },
  bullet: {
    label: '子弹图', when: '多个类别的实际值对比目标值',
    multi: true, measure: 'y', aggregate: true, defaultSort: 'none',
    roles: {
      x: { types: N, required: true, desc: '类别' },
      y: { types: Q, required: true, desc: '实际值' },
      target: { types: Q, required: true, desc: '目标值' },
      range: { types: Q, desc: '满刻度（背景条），可选' },
    },
  },
  sunburst: {
    label: '旭日图', when: '两层层级构成：内圈上层分组，外圈明细',
    measure: 'y', aggregate: true, categorical: ['x'],
    roles: {
      x: { types: N, required: true, desc: '明细（外圈）' },
      color: { types: N, required: true, desc: '上层分组（内圈）' },
      y: { types: Q, required: true, desc: '非负数值' },
    },
  },
  violin: {
    label: '小提琴图', when: '多组分布形态对比（多峰、偏斜），每组样本 ≥ 30',
    measure: 'y', topNRole: 'x', defaultTopN: 8, categorical: ['x'],
    roles: { x: { types: DIM, desc: '分组（可选）' }, y: { types: Q, required: true, desc: '数值' } },
  },
  beeswarm: {
    label: '蜂群图', when: '样本不多（≤ 600）时看每个点的分布',
    measure: 'y', topNRole: 'x', defaultTopN: 10, categorical: ['x'],
    roles: { x: { types: DIM, desc: '分组（可选）' }, y: { types: Q, required: true, desc: '数值' }, color: { types: N, desc: '着色分组' } },
  },
  density_heatmap: {
    label: '密度热力图', when: '大量点的二维密度形状',
    measure: 'y',
    roles: { x: { types: Q, required: true, desc: '数值' }, y: { types: Q, required: true, desc: '数值' }, value: { types: Q, desc: '权重（可选）' } },
  },
  parallel: {
    label: '平行坐标', when: '3~8 个数值维度的整体模式和分组差异',
    multi: true, maxRows: 600,
    roles: { dims: { types: Q, required: true, multi: true, min: 3, desc: '数值字段数组' }, color: { types: N, desc: '着色分组' } },
  },
  vector: {
    label: '向量场', when: '二维位置上的方向和大小（风场、流向）',
    multi: true, measure: 'size', maxRows: 3000,
    roles: {
      x: { types: Q, required: true, desc: '横坐标' }, y: { types: Q, required: true, desc: '纵坐标' },
      rotate: { types: Q, required: true, desc: '方向，角度（度）' }, size: { types: Q, required: true, desc: '大小' },
    },
  },
  venn: {
    label: '韦恩图', when: '2~3 个集合的大小和交集',
    measure: 'y', aggregate: true,
    roles: { x: { types: N, required: true, desc: '集合名，交集用 & 连接，如 "点播&直播"' }, y: { types: Q, required: true, desc: '集合大小' } },
  },
  liquid: {
    label: '水波图', when: '单个比例指标（完成率、占用率）',
    measure: 'y', aggregate: true,
    roles: { y: { types: Q, required: true, desc: '比例值；多行时按 aggregate 汇总' } },
  },
  wordcloud: {
    label: '词云', when: '关键词频次，字号表示权重',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 80, categorical: ['x'],
    roles: { x: { types: N, required: true, desc: '词' }, y: { types: Q, required: true, desc: '权重' } },
  },

  // —— 第 1 批扩充：基础图表的常见变体 ——
  percent_stacked_column: {
    label: '百分比堆叠柱状图', when: '只看构成比例、不看总量：每根柱子都是 100%',
    measure: 'y', foldInto: 'color', aggregate: true, mergeOther: true, topNRole: 'color', defaultTopN: 8,
    categorical: ['x'], sortable: true, defaultSort: 'none',
    roles: {
      x: { types: DIM, required: true, desc: '主类别或时间' },
      y: { types: Q, required: true, multi: true, desc: '非负数值' },
      color: { types: N, required: true, desc: '构成分组' },
    },
  },
  percent_area: {
    label: '百分比面积图', when: '构成比例随时间的变化，不看总量',
    measure: 'y', foldInto: 'color', aggregate: true, mergeOther: true, topNRole: 'color', defaultTopN: 8,
    roles: trendRoles('color', '构成分组', true),
  },
  step_line: {
    label: '阶梯线图', when: '数值按档位跳变（配额、价格、状态），两次变化之间保持不变',
    measure: 'y', foldInto: 'color', aggregate: true, topNRole: 'color', defaultTopN: 8,
    roles: trendRoles('color', '系列分组'),
  },
  lollipop: {
    label: '棒棒糖图', when: '类别较多（10~30 个）的排名，比条形图更轻',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 20, categorical: ['x'], sortable: true,
    roles: { x: { types: DIM, required: true, desc: '类别' }, y: { types: Q, required: true, desc: '数值' } },
  },
  bubble: {
    label: '气泡图', when: '三个数值的关系：横轴、纵轴、气泡大小',
    measure: 'y', topNRole: 'color', defaultTopN: 9,
    roles: {
      x: { types: Q, required: true, desc: '数值' },
      y: { types: Q, required: true, desc: '数值' },
      size: { types: Q, required: true, desc: '气泡大小（按面积）' },
      color: { types: N, desc: '分组' },
      label: { types: N, desc: '气泡标签，点数 ≤ 30 时显示' },
    },
  },
  pareto: {
    label: '帕累托图', when: '找出贡献大部分的少数类别（二八分析）',
    measure: 'y', aggregate: true, topNRole: 'x', defaultTopN: 20, mergeOther: true, categorical: ['x'],
    roles: { x: { types: N, required: true, desc: '类别' }, y: { types: Q, required: true, desc: '非负数值' } },
  },
  error_bar: {
    label: '误差线图', when: '各组均值及其不确定性（置信区间、标准差）',
    measure: 'y', topNRole: 'x', defaultTopN: 15, categorical: ['x'], defaultSort: 'none',
    roles: {
      x: { types: DIM, required: true, desc: '分组' },
      y: { types: Q, required: true, desc: '原始样本；传了 low / high 时为中心值' },
      low: { types: Q, desc: '区间下界（已算好时传）' },
      high: { types: Q, desc: '区间上界（已算好时传）' },
    },
  },
  confidence_band: {
    label: '置信带折线图', when: '趋势加上下区间（预测区间、分位数带）',
    measure: 'y', topNRole: 'color', defaultTopN: 6,
    roles: {
      x: { types: DIM, required: true, desc: '时间或有序维度' },
      y: { types: Q, required: true, desc: '原始样本；传了 low / high 时为中心值' },
      low: { types: Q, desc: '区间下界（已算好时传）' },
      high: { types: Q, desc: '区间上界（已算好时传）' },
      color: { types: N, desc: '系列' },
    },
  },
  slope: {
    label: '坡度图', when: '两个时期之间各对象的变化和排位',
    measure: 'y', aggregate: true, topNRole: 'color', defaultTopN: 10, categorical: ['x'], defaultSort: 'none',
    roles: {
      x: { types: DIM, required: true, desc: '时期；多于两个时只取第一个和最后一个' },
      y: { types: Q, required: true, desc: '数值' },
      color: { types: N, required: true, desc: '对象' },
    },
  },
  bump: {
    label: '排名变化图', when: '各对象排名随时间的变化，不关心具体数值',
    measure: 'y', aggregate: true, topNRole: 'color', defaultTopN: 10,
    roles: {
      x: { types: DIM, required: true, desc: '时间或有序维度' },
      y: { types: Q, required: true, desc: '用来排名的数值，越大越靠前' },
      color: { types: N, required: true, desc: '对象' },
    },
  },
  calendar_heatmap: {
    label: '日历热力图', when: '按天的数值，看星期规律和特殊日期（≥ 4 周）',
    measure: 'y', aggregate: true,
    roles: {
      x: { types: ['temporal'], required: true, desc: '日期；小时级数据会按天汇总' },
      y: { types: Q, required: true, desc: '数值' },
    },
  },
  gantt: {
    label: '甘特图', when: '任务或事件的起止时间和重叠',
    multi: true, measure: 'end',
    roles: {
      x: { types: N, required: true, desc: '任务' },
      start: { types: ['temporal'], required: true, desc: '开始时间' },
      end: { types: ['temporal'], required: true, desc: '结束时间' },
      color: { types: N, desc: '分组（负责人、阶段）' },
    },
  },

  // —— 第 2 批扩充：地理图表（离线底图：中国省级、世界国家级）——
  choropleth: {
    label: '分级填色地图', when: '各省 / 各国的数值对比；市名自动汇总到省',
    geo: true, measure: 'y', aggregate: true,
    roles: {
      region: { types: N, required: true, desc: '地名：省、市（汇总到省）或国家，中英文、ISO 代码都可以' },
      y: { types: Q, desc: '数值；不传时按行数' },
    },
  },
  tile_map: {
    label: '方格地图', when: '各省数值对比，每省一样大，京津沪不会因为面积小看不见',
    geo: true, measure: 'y', aggregate: true,
    roles: {
      region: { types: N, required: true, desc: '省名或市名（汇总到省）' },
      y: { types: Q, desc: '数值；不传时按行数' },
    },
  },
  map_facet: {
    label: '分面地图', when: '同一指标在 2~4 个时期或分组下的地区分布对比，共用色标',
    geo: true, measure: 'y', aggregate: true,
    roles: {
      region: { types: N, required: true, desc: '地名' },
      y: { types: Q, desc: '数值；不传时按行数' },
      facet: { types: DIM, required: true, desc: '分面字段（时期、厂商），最多 4 个值' },
    },
  },
  geo_bubble: {
    label: '气泡地图', when: '各地的量，用气泡面积表示；经纬度点多时 cluster 聚合',
    geo: true, measure: 'y', aggregate: true,
    roles: {
      region: { types: N, desc: '地名（与 lon / lat 二选一）' },
      lon: { types: Q, desc: '经度' }, lat: { types: Q, desc: '纬度' },
      y: { types: Q, desc: '气泡大小；地名时不传按行数' },
      color: { types: N, desc: '分组' },
      label: { types: N, desc: '气泡标签' },
    },
  },
  geo_scatter: {
    label: '散点地图', when: '每个点一个位置（设备、门店），看分布范围；超过 2 万点抽样',
    geo: true,
    roles: {
      lon: { types: Q, desc: '经度' }, lat: { types: Q, desc: '纬度' },
      region: { types: N, desc: '地名（没有经纬度时用地名中心点）' },
      color: { types: N, desc: '分组' },
    },
  },
  geo_heatmap: {
    label: '热力地图', when: '大量点的聚集区域，只看相对密度',
    geo: true, measure: 'y', aggregate: true,
    roles: { lon: { types: Q, required: true, desc: '经度' }, lat: { types: Q, required: true, desc: '纬度' }, y: { types: Q, desc: '权重；不传时按点数' } },
  },
  geo_grid: {
    label: '网格热力地图', when: '按经纬度方格统计点数或数值，有刻度；已分好格的栅格数据也可直接画',
    geo: true, measure: 'y', aggregate: true,
    roles: { lon: { types: Q, required: true, desc: '经度' }, lat: { types: Q, required: true, desc: '纬度' }, y: { types: Q, desc: '数值；不传时按点数' } },
  },
  geo_hexbin: {
    label: '蜂窝热力地图', when: '按六边形格子统计点数或数值，比方格更少方向偏差',
    geo: true, measure: 'y', aggregate: true,
    roles: { lon: { types: Q, required: true, desc: '经度' }, lat: { types: Q, required: true, desc: '纬度' }, y: { types: Q, desc: '数值；不传时按点数' } },
  },
  od_map: {
    label: 'OD 流向图', when: '起点 → 终点的流量（请求、调度、迁移），弧线粗细和颜色表示大小',
    geo: true, measure: 'y', aggregate: true,
    roles: {
      source: { types: N, desc: '起点地名' }, target: { types: N, desc: '终点地名' },
      lon: { types: Q, desc: '起点经度' }, lat: { types: Q, desc: '起点纬度' },
      lon2: { types: Q, desc: '终点经度' }, lat2: { types: Q, desc: '终点纬度' },
      y: { types: Q, desc: '流量；不传时按行数' },
    },
  },
  geo_path: {
    label: '轨迹地图', when: '按时间顺序的移动路线；单条轨迹用颜色表示时间先后',
    geo: true,
    roles: {
      series: { types: N, required: true, desc: '轨迹 ID' },
      x: { types: DIM, required: true, desc: '时间或序号，决定连线顺序' },
      lon: { types: Q, required: true, desc: '经度' }, lat: { types: Q, required: true, desc: '纬度' },
    },
  },
};

// 选图指引：什么场景别用（avoid）+ 可直接照抄的 spec 示例（examples）。供 list_charts 返回给 LLM。
export const GUIDANCE = {
  line: { avoid: '类别无序或类别很少（≤3）时不要用折线，改用 column；系列超过 8 条改用 smallmultiples_line。', examples: [{ chart: 'line', x: 'date', y: 'value', smooth: true, title: 'value 随时间的变化' }] },
  area: { avoid: '只关心总量趋势、不关心构成时用 line 更干净；系列多于 8 个不要堆叠。', examples: [{ chart: 'area', x: 'date', y: 'value', color: 'series', title: '各系列的累计趋势' }] },
  column: { avoid: '类别超过 12 个或标签很长时改用 bar；需要看构成改用 stacked_column。', examples: [{ chart: 'column', x: 'category', y: 'value', topN: 10, title: '各类别对比' }] },
  bar: { avoid: '类别很少（≤4）时 column 更常见；跨类别比较量级时注意从 0 起。', examples: [{ chart: 'bar', x: 'category', y: 'value', topN: 15, title: 'Top 类别排名' }] },
  grouped_column: { avoid: '分组超过 6 个时改用 stacked_column 或 heatmap。', examples: [{ chart: 'grouped_column', x: 'category', y: 'value', color: 'group', title: '两个维度的对比' }] },
  stacked_column: { avoid: '含负值时不要堆叠（正负抵消会误导）；只看比例改用 percent_stacked_column。', examples: [{ chart: 'stacked_column', x: 'category', y: 'value', color: 'group', title: '总量与构成' }] },
  pie: { avoid: '切片超过 6 个、或需要比较相近大小时改用 bar；有负值不要用饼图。', examples: [{ chart: 'pie', x: 'category', y: 'value', topN: 5, title: '构成占比' }] },
  donut: { avoid: '同饼图；切片过多或需要精确比较时改用 bar。', examples: [{ chart: 'donut', x: 'category', y: 'value', topN: 5, title: '构成占比' }] },
  histogram: { avoid: '想看分组差异时改用 boxplot / violin；类别型数据不要用直方图。', examples: [{ chart: 'histogram', x: 'value', bins: 20, title: 'value 的分布' }] },
  boxplot: { avoid: '每组样本少于 5 个时不稳定，改用 scatter；想展示整体形态用 violin。', examples: [{ chart: 'boxplot', x: 'group', y: 'value', title: '各组分布对比' }] },
  scatter: { avoid: '点超过 5000 个时严重重叠，改用 density_heatmap / heatmap；只有一个数值字段时用 histogram。', examples: [{ chart: 'scatter', x: 'x', y: 'y', title: '两个数值的关系' }] },
  heatmap: { avoid: '格子过密（>3000）时改用降低粒度或密度图；连续型自由坐标更适合 scatter。', examples: [{ chart: 'heatmap', x: 'row', y: 'col', value: 'value', title: '两个维度的数值矩阵' }] },
  radar: { avoid: '指标少于 3 个或多于 10 个、对象超过 5 个时不要用雷达图；量纲不一致时改用 heatmap。', examples: [{ chart: 'radar', x: 'metric', y: 'score', color: 'object', title: '多指标画像对比' }] },
  treemap: { avoid: '部分很少（≤8）时用 pie / bar 更清楚；需要精确比较面积时慎用。', examples: [{ chart: 'treemap', x: 'category', y: 'value', color: 'group', title: '层级构成' }] },
  funnel: { avoid: '阶段不是逐级递减时不要用漏斗；没有转化顺序的类别比较改用 bar。', examples: [{ chart: 'funnel', x: 'stage', y: 'value', title: '逐级转化' }] },
  waterfall: { avoid: '没有"期初→增减→期末"结构的数据不要用瀑布图；纯占比用 stacked_column。', examples: [{ chart: 'waterfall', x: 'item', y: 'delta', base: true, title: '增减拆解' }] },
  sankey: { avoid: '不是"来源→去向"的分配关系不要用桑基图；有环或负值时改用流向表。', examples: [{ chart: 'sankey', source: 'from', target: 'to', value: 'value', title: '流向分配' }] },
  gauge: { avoid: '不是单个 KPI 的完成度时不要用仪表盘；多个指标比较改用 bar。', examples: [{ chart: 'gauge', y: 'completion', max: 1, title: '目标完成率' }] },
  pareto: { avoid: '类别少于 5 个时累计线没意义，改用 column；想找长尾极值时慎用。', examples: [{ chart: 'pareto', x: 'category', y: 'count', title: '二八分析' }] },
};

export const SPEC_OPTIONS = {
  title: '标题',
  subtitle: '副标题',
  aggregate: '同一组合多行时的聚合：sum | mean | median | max | min | count | none。不传时有重复按 sum 并给警告',
  topN: '只保留前 N 个类别；可加和的数值把其余合并成"其他"',
  sort: '类别排序：desc（默认）| asc | none（保持数据顺序）',
  stack: '面积图是否堆叠，默认 true',
  smooth: '折线 / 面积 / 分面折线 / 迷你图用平滑曲线',
  period: '螺旋图每圈的点数（如小时数据 24）；默认按时间粒度推断',
  interval: '误差线 / 置信带由原始样本计算区间的方式：ci95 | std | p25-p75 | p10-p90 | minmax；误差线默认 ci95，置信带默认 p10-p90',
  threshold: '帕累托图的累计占比参考线，默认 0.8',
  referenceLines: '数值轴上的水平参考线数组（如 [100, 200] 表示目标/阈值线）；目前只对 line / area / step_line 生效',
  annotatePeak: '标出峰值点（红点 + 数值）；目前只对 line / area / step_line 的单系列生效',
  annotateValley: '标出谷值点（蓝点 + 数值）；仅 line / area / step_line 的单系列',
  annotateOutliers: '用 IQR（1.5 倍四分位距）标出离群点；仅 line / area / step_line 的单系列',
  trendline: '趋势线：mean（均值线）| linear（线性回归线）；仅 line / area / step_line 的单系列',
  autoSubtitle: '自动生成副标题（数据范围、样本量、聚合口径、原始行数）；手填 subtitle 时不覆盖',
  autoTopN: '自动选择 TopN，直到覆盖约 95% 的合计（仍不超过类别总数）；显式 topN 优先',
  yMin: '数值轴最小值（截断非零轴会触发 TRUNCATED_AXIS lint）',
  yMax: '数值轴最大值',
  logY: '数值轴用对数刻度（值必须 > 0）',
  bins: '直方图分箱数，默认按样本数推断',
  yFormat: '数值格式：auto（默认）| number | compact（万/亿）| percent（0.12 → 12%）',
  yUnit: '单位，显示在数值轴标题后',
  xTitle: '横轴标题', yTitle: '数值轴标题',
  colorMap: '固定颜色 {"类别值": "#hex"}，会覆盖 config/colors.json',
  max: '仪表盘 / 水波图满刻度；仪表盘不传时百分比按 1，其余按数值向上取整；水波图不传时值须在 0~1',
  base: '瀑布图：第一行是期初值（不算增减），默认 false',
  showTotal: '瀑布图：末尾加"合计"柱，默认 true',
  width: '宽度 px，默认 640', height: '高度 px，默认按图表类型计算',
  map: '地理图表底图：auto（默认，按地名或经纬度判断）| china（中国省级，含南海诸岛小框）| world（世界国家级）',
  classify: '填色分档：linear（默认，连续）| quantile（分位数 5 档，长尾数据用）| quantize（等距 5 档）',
  cluster: '气泡地图：按网格聚合经纬度点，气泡标点数',
  cell: '网格 / 蜂窝 / 热力 / 聚合的格子边长（度），默认按数据范围自动选',
  shape: 'OD 流向图线形：arc（弧线，中国默认）| line（直线）| great_circle（大圆，世界默认）',
  zoom: '经纬度数据集中在小范围时是否放大：auto（默认）| data（总按数据范围）| none（总显示整张底图）',
  labels: '地图上标注数值最大的前 N 个地名，默认 6，0 不标注',
  animate: 'OD 流向图 / 轨迹地图在 HTML 里线动，PNG 不受影响：true 或 "dash"（虚线流动）、"comet"（亮点带拖尾）、或 { mode, color: "#rrggbb" 统一颜色（默认跟随流量着色）, width: 粗细倍数（默认 1）, speed: px/s, base: false 隐藏静态底线和箭头 }',
  engine: '地理图表的 HTML 渲染引擎：g2（默认）| l7（AntV L7，WebGL）。l7 支持 od_map / geo_path / choropleth / geo_grid / geo_hexbin / geo_heatmap / geo_bubble / geo_scatter；只影响 HTML，PNG 总是 G2 静态图',
  l7: 'engine 为 l7 时：{ pitch: 倾斜角 0~60, arcHeight: OD 弧顶高度比例 0~1（>0 为离地 3D 弧线，默认倾斜 45°）, extrude: 填色 / 网格按数值挤出成立体块, pulse: 点涟漪动画 }；animate 在 l7 下：OD 为光带流动（dash 带虚线，comet 带光晕），轨迹为按时间回放',
  theme: '主题：light（默认）| dark；PNG 和 HTML 都生效，也可用环境变量 CHART_THEME 设默认值',
  filter: '过滤行，在聚合之前执行（先算 calc 再过滤，条件可以用派生字段）。写法：条件对象 { field: "date", gte: "2026-12-05" }（一个条件可写多个运算符，之间是且；运算符 eq ne gt gte lt lte in notIn contains between，between 值为 [下界, 上界]）、条件数组（且）、{ and: [...] } / { or: [...] } 嵌套，或表达式字符串 "requests >= 1000 && region == \'华东\'"',
  calc: '派生字段：{ 新字段名: "表达式" }，如 { profit: "revenue - cost", margin: "profit / revenue * 100" }。支持 + - * / %、一元负号、比较 == != < <= > >=、&& || !、括号、字符串、字段名（名字带空格或符号时写 [字段 名]）、函数 abs round ceil floor sqrt pow log log10 exp min max if coalesce lower upper len。按定义顺序计算，后面的表达式可以用前面派生的字段；数值字段按数字参与运算，时间字段是毫秒时间戳',
};

export const chartLabel = (chart) => (isEn ? LABEL_EN[chart] ?? CHARTS[chart]?.label : CHARTS[chart]?.label) ?? chart;

const fieldTextZh = (r) => `${r.required ? '必填' : '可选'}，${r.types.join('/')}${r.multi ? '，可为数组' : ''}${r.desc ? `：${r.desc}` : ''}`;
const fieldTextEn = (r) => `${r.required ? 'required' : 'optional'}, ${r.types.join('/')}${r.multi ? ', array allowed' : ''}`;
const stripTitle = ({ title: _title, ...rest }) => rest;

export function catalog() {
  const en = isEn;
  return {
    charts: Object.entries(CHARTS).map(([chart, d]) => {
      const avoid = en ? AVOID_EN[chart] : GUIDANCE[chart]?.avoid;
      const raw = GUIDANCE[chart]?.examples;
      const examples = raw && (en ? raw.map(stripTitle) : raw);
      return {
        chart,
        label: en ? LABEL_EN[chart] ?? d.label : d.label,
        when: en ? WHEN_EN[chart] ?? d.when : d.when,
        ...(avoid ? { avoid } : {}),
        ...(examples ? { examples } : {}),
        fields: Object.fromEntries(
          Object.entries(d.roles).map(([role, r]) => [role, en ? fieldTextEn(r) : fieldTextZh(r)]),
        ),
      };
    }),
    options: en ? OPTIONS_EN : SPEC_OPTIONS,
  };
}
