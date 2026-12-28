#!/usr/bin/env node
// 生成能力预览：gallery/index.html（内联 G2，离线可开、可交互）+ docs/images/*.png（README 用）。
// 每种图表用 examples/data 下专门的示例数据（合成数据）。用法：npm run gallery
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { dataset } from '../src/core.js';
import { prepare } from '../src/prepare.js';
import { toG2 } from '../src/g2spec.js';
import { lint } from '../src/lint.js';
import { recommend, INTENTS } from '../src/recommend.js';
import { CHARTS } from '../src/catalog.js';
import { LABEL_EN, WHEN_EN } from '../src/catalog-en.js';
import { g2Bundle, renderPng, splitAnim, basemapsFor } from '../src/render.js';
import { copyFileSync } from 'node:fs';
import { toL7, L7_SRC } from '../src/l7spec.js';
import { FLOW_SRC } from '../src/anim.js';
import { LEGEND_FILTER_SRC } from '../src/legendfilter.js';
import { THEME_SRC } from '../src/darkmode.js';
import { FORMATTERS_SRC, RESOLVE_SRC } from '../src/formatters.js';
import { ROOT, FONT_STACK } from '../src/theme.js';
import { generate, DATASETS } from './gen-examples.js';

const FILES = generate();
// 预览页所有图统一尺寸：图表目录 360×300，推荐区和 lint 对比 560×300
const CHART_W = 360;
const CHART_H = 300;
const WIDE_W = 560;
const galleryDir = join(ROOT, 'gallery');
const PREVIEW_URL = 'https://blinkbean.github.io/insightify/gallery/';

function build(name, spec, width, height) {
  const { rows, profile } = dataset({ path: FILES[name] });
  const p = prepare(rows, profile, spec);
  const g2 = toG2(p, { width, height });
  g2.theme = { ...g2.theme, fontFamily: FONT_STACK };
  return { p, g2, inputRows: rows.length, notes: p.notes, warnings: p.warnings, lint: lint(p, { height: g2.height }) };
}

// —— HTML 片段 ——
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const charts = [];
const slot = (g2spec, cls = '') => {
  const id = `c${charts.length}`;
  const { g2, anim, legendFilter } = splitAnim(g2spec);
  charts.push({ id, g2, anim, legendFilter });
  return `<div class="chart${cls ? ` ${cls}` : ''}" id="${id}"></div>`;
};
const msgs = (it) => {
  const li = [
    ...it.warnings.map((w) => `<li class="warn">${esc(w)}</li>`),
    ...it.lint.map((w) => `<li class="lint">${esc(w)}</li>`),
    ...it.notes.map((w) => `<li>${esc(w)}</li>`),
  ];
  return li.length ? `<ul class="msgs">${li.join('')}</ul>` : '';
};
const specBlock = (spec) => `<details><summary>spec</summary><pre>${esc(JSON.stringify(spec, null, 2))}</pre></details>`;
const dataLink = (name, n) =>
  `<div class="src">数据 <a href="${relative(galleryDir, FILES[name])}">${name}.csv</a> · ${n.toLocaleString()} 行 · ${esc(DATASETS[name].desc)}</div>`;

// —— 1. 数据画像 ——
function describe(f) {
  if (f.role === 'id') return f.note ?? `${f.distinct} 个不同值，像标识符`;
  if (f.type === 'quantitative') {
    const s = f.stats;
    return `${s.min} ~ ${s.max}，中位数 ${s.median}，偏度 ${s.skew}${f.percent ? '，百分比字符串' : ''}`;
  }
  if (f.type === 'temporal') return `${f.stats.min} ~ ${f.stats.max}，粒度 ${f.granularity}，${f.stats.points} 个时间点`;
  return f.topValues.slice(0, 5).map((t) => `${t.value}(${t.count})`).join('、') + (f.distinct > 5 ? ' …' : '');
}
const profileSection = ['courses_daily', 'book_sales'].map((name) => {
  const prof = dataset({ path: FILES[name] }).profile;
  const rows = prof.fields.map((f) => `<tr>
      <td><code>${esc(f.name)}</code></td><td>${f.type}</td><td><span class="role ${f.role}">${f.role}</span></td>
      <td class="num">${f.distinct}</td><td class="num">${(f.missingRate * 100).toFixed(1)}%</td><td>${esc(describe(f))}</td></tr>`).join('');
  return `<div class="card"><h3>${name}.csv <span class="muted">${prof.rowCount.toLocaleString()} 行 · ${prof.fieldCount} 个字段 · ${esc(DATASETS[name].desc)}</span></h3>
    <table><thead><tr><th>字段</th><th>类型</th><th>角色</th><th class="num">基数</th><th class="num">空值率</th><th>特征</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}).join('');

// —— 2. 按意图推荐 ——
const SCENARIOS = [
  { q: '各门课程的学习人数最近一个月怎么变化？', data: 'courses_daily', intent: 'trend', fields: { y: 'learners' }, title: '头部 3 门课程学习人数', override: { topN: 3 } },
  { q: '哪些城市的公园游客最多？', data: 'city_parks', intent: 'compare', fields: { x: 'city', y: 'visitors' }, title: '各城市公园游客' },
  { q: '销售额由哪些品类构成？', data: 'category_sales', intent: 'composition', fields: { x: 'category', y: 'sales' }, title: '品类销售额' },
  { q: '各班的阅读时长分布有什么差别？', data: 'reading_time', intent: 'distribution', fields: { x: 'group', y: 'minutes' }, title: '各班阅读时长分布' },
  { q: '定价越高，图书销量越低吗？', data: 'book_sales', intent: 'correlation', fields: { y: ['price', 'copies'] }, title: '图书定价与销量' },
  { q: '咖啡馆一周里什么时候最热闹？', data: 'cafe_activity', intent: 'crosstab', fields: { x: 'hour', color: 'weekday', y: 'visitors' }, title: '一周各时段咖啡馆客流' },
  { q: '访客从哪里来，最后去了哪里？', data: 'visitor_flow', intent: 'flow', title: '访客流向' },
  { q: '课程报名在哪一步流失最多？', data: 'funnel', intent: 'funnel', title: '课程报名转化' },
  { q: '本月结余为什么变了？', data: 'profit_bridge', intent: 'breakdown', title: '结余变化拆解' },
  { q: '年度阅读目标完成得怎么样？', data: 'completion', intent: 'kpi', title: '年度阅读目标完成率' },
];
const recommendSection = SCENARIOS.map((s) => {
  const { rows, profile } = dataset({ path: FILES[s.data] });
  const r = recommend(profile, rows, { intent: s.intent, fields: s.fields, title: s.title });
  const top = r.candidates[0];
  // override：预览页固定高度下的微调（相当于 LLM 在候选 spec 上改 topN）
  const spec = { ...top.spec, ...(s.override ?? {}) };
  const it = build(s.data, spec, WIDE_W, CHART_H);
  const cands = r.candidates.map((c, i) => `<li class="${i === 0 ? 'picked' : ''}">
      <span class="score">${c.score}</span><b>${c.label}</b> <code>${c.chart}</code>
      <span class="reason">${esc(c.reason)}</span></li>`).join('');
  const ignored = r.ignoredFields ? `<span class="tag gray">忽略 id 字段：${r.ignoredFields.join(', ')}</span>` : '';
  return `<div class="card">
    <div class="q">${esc(s.q)}</div>
    <div class="meta"><span class="tag">intent: ${r.intent}</span><span class="tag">${s.data}.csv</span>${ignored}</div>
    ${slot(it.g2)}
    <ol class="cands">${cands}</ol>
    ${specBlock(spec)}
    ${msgs(it)}
  </div>`;
}).join('');

// —— 3. 图表目录：每种图表一份专用数据 ——
const GROUPS = [
  ['趋势', [
    ['library_hours', { chart: 'line', x: 'time', y: 'visitors', color: 'floor', yUnit: '人次', title: '图书馆各楼层 24 小时入馆人次' }],
    ['monthly_sales', { chart: 'area', x: 'month', y: 'cups', color: 'drink', yUnit: '杯', title: '咖啡店各品类月销量' }],
    ['courses_daily', { chart: 'smallmultiples_line', x: 'date', y: 'learners', facet: 'course', topN: 3, title: '头部 3 门课程学习人数（纵轴独立）' }],
    ['courses_daily', { chart: 'sparkline', x: 'date', y: 'learners', facet: 'course', title: '各课程学习人数迷你图' }],
    ['monthly_revenue', { chart: 'dual_axis', x: 'month', y: 'revenue', y2: 'growth_rate', yUnit: '万元', title: '书店月营收与环比增长' }],
    ['stock_daily', { chart: 'candlestick', x: 'date', open: 'open', close: 'close', high: 'high', low: 'low', title: '合成价格指数 40 个交易日' }],
    ['museum_hourly', { chart: 'helix', x: 'time', y: 'visitors', yUnit: '千人次', title: '7 天每小时入馆人次' }],
    ['reading_quota', { chart: 'step_line', x: 'date', y: 'quota_books', color: 'plan', yUnit: '本', title: '借阅卡额度档位' }],
    ['temp_forecast', { chart: 'confidence_band', x: 'date', y: 'forecast', low: 'low', high: 'high', yUnit: '℃', title: '气温预测（80% 区间）' }],
    ['museum_daily', { chart: 'calendar_heatmap', x: 'date', y: 'visitors', yUnit: '千人次', title: '每日参观人数' }],
  ]],
  ['对比与排名', [
    ['quarterly_revenue', { chart: 'column', x: 'quarter', y: 'revenue', sort: 'none', yUnit: '万元', title: '各季度营收' }],
    ['city_parks', { chart: 'bar', x: 'city', y: 'visitors', topN: 10, title: '公园游客 Top 10 城市' }],
    ['quarterly_revenue', { chart: 'grouped_column', x: 'quarter', y: 'revenue', color: 'store', sort: 'none', yUnit: '万元', title: '各季度分门店营收' }],
    ['library_weekday', { chart: 'stacked_column', x: 'weekday', y: 'visits', color: 'area', sort: 'none', yUnit: '人次', title: '一周各区域入馆人次' }],
    ['cafe_scores', { chart: 'radar', x: 'metric', y: 'score', color: 'cafe', title: '三家咖啡馆评分' }],
    ['city_parks', { chart: 'radial_bar', x: 'city', y: 'visitors', topN: 8, title: '公园游客 Top 8 城市' }],
    ['class_scores', { chart: 'dumbbell', x: 'class', from: 'before_score', to: 'after_score', yUnit: '分', title: '教学调整前后平均成绩' }],
    ['city_parks', { chart: 'lollipop', x: 'city', y: 'visitors', title: '各城市公园游客' }],
    ['tea_brands', { chart: 'slope', x: 'year', y: 'stores', color: 'brand', title: '茶饮品牌门店数 2025 → 2026' }],
    ['library_rank', { chart: 'bump', x: 'week', y: 'borrows', color: 'book', title: '图书借阅周排名' }],
    ['store_targets', { chart: 'bullet', x: 'store', y: 'actual', target: 'target', range: 'full', yUnit: '万元', title: '各门店营收达成' }],
  ]],
  ['构成', [
    ['reading_share', { chart: 'pie', x: 'category', y: 'books', title: '馆藏类别占比' }],
    ['visitor_sources', { chart: 'donut', x: 'source', y: 'visitors', title: '访客来源（Top 5 + 其他）' }],
    ['province_museums', { chart: 'rose', x: 'province', y: 'museums', topN: 12, title: '各省博物馆数量' }],
    ['category_sales', { chart: 'treemap', x: 'category', y: 'sales', color: 'group', title: '超市品类销售额' }],
    ['profit_bridge', { chart: 'waterfall', x: 'item', y: 'amount', base: true, yUnit: '万元', title: '本月结余变化拆解' }],
    ['category_sales', { chart: 'sunburst', x: 'category', color: 'group', y: 'sales', title: '超市品类销售额（两层）' }],
    ['course_overlap', { chart: 'venn', x: 'set', y: 'students', title: '三类选修课学生重叠' }],
    ['library_keywords', { chart: 'wordcloud', x: 'term', y: 'count', title: '馆藏检索热词' }],
    ['library_weekday', { chart: 'percent_stacked_column', x: 'weekday', y: 'visits', color: 'area', title: '一周各区域入馆占比' }],
    ['monthly_sales', { chart: 'percent_area', x: 'month', y: 'cups', color: 'drink', title: '各饮品销量占比' }],
    ['complaints', { chart: 'pareto', x: 'issue', y: 'count', title: '反馈问题帕累托分析' }],
  ]],
  ['分布', [
    ['reading_time', { chart: 'histogram', x: 'minutes', xTitle: '阅读时长（分钟）', title: '阅读时长分布' }],
    ['reading_time', { chart: 'boxplot', x: 'group', y: 'minutes', yUnit: '分钟', title: '各班阅读时长分布' }],
    ['orchard_weight', { chart: 'violin', x: 'variety', y: 'weight_g', yUnit: '克', title: '各品种单果重量分布' }],
    ['orchard_weight', { chart: 'beeswarm', x: 'variety', y: 'weight_g', yUnit: '克', title: '各品种单果重量（每点一个）' }],
    ['reading_time', { chart: 'error_bar', x: 'group', y: 'minutes', yUnit: '分钟', title: '各班平均阅读时长（95% 置信区间）' }],
    ['reading_sessions', { chart: 'density_heatmap', x: 'duration_min', y: 'pages', xTitle: '阅读时长（分钟）', title: '阅读时长与阅读页数' }],
  ]],
  ['关系与流向', [
    ['book_sales', { chart: 'scatter', x: 'price', y: 'copies', color: 'category', title: '图书定价与销量' }],
    ['cafe_activity', { chart: 'heatmap', x: 'hour', y: 'weekday', value: 'visitors', sort: 'none', xTitle: '小时', title: '一周各时段咖啡馆客流' }],
    ['visitor_flow', { chart: 'sankey', source: 'source', target: 'target', value: 'visitors', title: '来源 → 展厅 → 去向' }],
    ['orchard_samples', { chart: 'parallel', dims: ['sugar_pct', 'acidity', 'weight_g', 'moisture_pct'], color: 'variety', title: '果园样点多维指标' }],
    ['city_green', { chart: 'bubble', x: 'green_rate', y: 'population_w', size: 'parks', color: 'region', label: 'city', xTitle: '绿化率（%）', yTitle: '常住人口（万）', yUnit: '万', title: '城市绿化、人口与公园数量' }],
    ['wind_field', { chart: 'vector', x: 'east_km', y: 'north_km', rotate: 'direction', size: 'speed', title: '风场' }],
  ]],
  ['转化与指标', [
    ['funnel', { chart: 'funnel', x: 'stage', y: 'learners', title: '课程报名漏斗' }],
    ['completion', { chart: 'gauge', y: 'completion', aggregate: 'mean', title: '年度阅读目标完成率' }],
    ['completion', { chart: 'liquid', y: 'completion', aggregate: 'mean', title: '年度阅读目标完成率' }],
    ['event_plan', { chart: 'gantt', x: 'task', start: 'start', end: 'end', color: 'team', title: '音乐节筹备计划' }],
  ]],
  ['地理', [
    ['province_museums', { chart: 'choropleth', region: 'province', y: 'museums', yUnit: '家', title: '各省博物馆数量' }],
    ['province_museums', { chart: 'tile_map', region: 'province', y: 'museums', yUnit: '家', title: '各省博物馆数量（方格）' }],
    ['province_parks', { chart: 'map_facet', region: 'province', y: 'parks', facet: 'quarter', topN: 2, title: '各省新建公园 Q1 / Q2' }],
    ['city_rides', { chart: 'geo_bubble', region: 'city', y: 'rides', color: 'region', yUnit: '万次', title: '各城市骑行量' }],
    ['bike_stations', { chart: 'geo_scatter', lon: 'lon', lat: 'lat', color: 'brand', title: '单车站点位置' }],
    ['bike_stations', { chart: 'geo_heatmap', lon: 'lon', lat: 'lat', title: '单车站点密度' }],
    ['bike_stations', { chart: 'geo_grid', lon: 'lon', lat: 'lat', title: '站点数（1° 网格）' }],
    ['bike_stations', { chart: 'geo_hexbin', lon: 'lon', lat: 'lat', y: 'bikes', aggregate: 'mean', yUnit: '辆', title: '平均车辆数（蜂窝）' }],
    ['city_trips', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'trips', topN: 25, title: '跨城出行 Top 25' }],
    ['bike_tracks', { chart: 'geo_path', series: 'bike', x: 'time', lon: 'lon', lat: 'lat', title: '单车轨迹' }],
  ]],
];
const pngJobs = [];
let total = 0;
const catalogSection = GROUPS.map(([group, items]) => {
  const cards = items.map(([name, spec]) => {
    total++;
    const it = build(name, spec, CHART_W, CHART_H);
    pngJobs.push({ chart: spec.chart, p: it.p });
    const d = CHARTS[spec.chart];
    return `<div class="card" id="chart-${spec.chart}">
      <h3>${d.label} <code>${spec.chart}</code></h3>
      <div class="muted when" title="${esc(d.when)}">${esc(d.when)}</div>
      ${slot(it.g2)}
      ${dataLink(name, it.inputRows)}
      ${specBlock(spec)}
      ${msgs(it)}
    </div>`;
  }).join('');
  return `<h3 class="group">${group} <span class="muted">${items.length} 种</span></h3><div class="grid3">${cards}</div>`;
}).join('');

// —— 线动（只在 HTML 里有，放大展示，不生成 PNG）——
const ANIM_W = 580;
const ANIM_H = 460;
const ANIM = [
  ['city_trips', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'trips', topN: 25, animate: true, title: '跨城出行：虚线流动' }],
  ['city_trips', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'trips', topN: 25, animate: 'comet', title: '跨城出行：彗星流光' }],
  ['world_flights', { chart: 'od_map', source: 'from', target: 'to', y: 'flights', yUnit: '班', animate: { mode: 'comet', width: 1.4 }, title: '国际航线：彗星流光（width 1.4）' }],
  ['world_flights', { chart: 'od_map', source: 'from', target: 'to', y: 'flights', yUnit: '班', animate: { mode: 'dash', color: '#2f6fdf', width: 1.5 }, title: '国际航线：虚线统一蓝色、加粗' }],
  ['bike_tracks', { chart: 'geo_path', series: 'bike', x: 'time', lon: 'lon', lat: 'lat', animate: 'comet', title: '单车轨迹：彗星流光' }],
  ['bike_tracks', { chart: 'geo_path', series: 'bike', x: 'time', lon: 'lon', lat: 'lat', animate: true, topN: 1, title: '单车轨迹：虚线按时间变色' }],
  ['city_trips', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'trips', topN: 25, animate: { mode: 'comet', base: false }, title: '跨城出行：彗星，隐藏底线（base: false）' }],
  ['world_flights', { chart: 'od_map', source: 'from', target: 'to', y: 'flights', yUnit: '班', animate: { mode: 'dash', base: false }, title: '国际航线：虚线，隐藏底线（base: false）' }],
];
const animSection = `<h3 class="group">线动 <span class="muted">animate: true / "comet" / { mode, color, width, speed, base } · 只在 HTML 里动，PNG 仍是静态图 · 颜色和粗细默认跟随每条线的流量编码</span></h3><div class="grid2">${ANIM.map(([name, spec]) => {
  const it = build(name, spec, ANIM_W, ANIM_H);
  const d = CHARTS[spec.chart];
  return `<div class="card">
      <h3>${d.label} <code>${spec.chart}</code> <code>animate</code></h3>
      <label class="opt"><input type="checkbox" data-base="c${charts.length}"${spec.animate?.base === false ? '' : ' checked'}> 显示静态底线 <span class="muted">（对应 spec 里的 animate.base）</span></label>
      ${slot(it.g2, 'big')}
      ${dataLink(name, it.inputRows)}
      ${specBlock(spec)}
      ${msgs(it)}
    </div>`;
}).join('')}</div>`;

// —— L7（WebGL）：engine: "l7"，只在 HTML 里有；亮色 / 暗色各生成一份配置，切换主题时换着用 ——
const L7_JOBS = [
  ['city_trips', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'trips', topN: 25, engine: 'l7', animate: 'comet', title: '弧线流光' }],
  ['city_trips', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'trips', topN: 25, engine: 'l7', animate: true, l7: { arcHeight: 0.3 }, title: '3D 弧线 + 虚线流动' }],
  ['world_flights', { chart: 'od_map', source: 'from', target: 'to', y: 'flights', yUnit: '班', engine: 'l7', animate: 'comet', title: '大圆航线流光' }],
  ['bike_tracks', { chart: 'geo_path', series: 'bike', x: 'time', lon: 'lon', lat: 'lat', engine: 'l7', animate: true, title: '轨迹按时间回放' }],
  ['province_museums', { chart: 'choropleth', region: 'province', y: 'museums', yUnit: '家', engine: 'l7', l7: { extrude: true }, title: '填色按数值挤出' }],
  ['bike_stations', { chart: 'geo_hexbin', lon: 'lon', lat: 'lat', engine: 'l7', l7: { extrude: true }, title: '蜂窝柱' }],
  ['bike_stations', { chart: 'geo_heatmap', lon: 'lon', lat: 'lat', engine: 'l7', title: '连续热力' }],
  ['city_rides', { chart: 'geo_bubble', region: 'city', y: 'rides', color: 'region', yUnit: '万次', engine: 'l7', l7: { pulse: true }, title: '气泡涟漪' }],
];
const l7Charts = [];
// 默认不加载：L7 包（约 830KB）和这组示例的配置放在 gallery/l7/ 下两个单独的 js 文件里，点按钮才加载（file:// 下也能用 <script src>）
const l7Section = `<h3 class="group">L7（WebGL） <span class="muted">engine: "l7" · 只影响 HTML，PNG 仍是 G2 静态图 · 按住 Ctrl / ⌘ 滚轮缩放，拖动平移</span>
  <button id="l7-btn" type="button" class="l7btn">加载 L7 示例（约 1.6MB）</button></h3><div class="grid2">${L7_JOBS.map(([name, spec]) => {
  const it = build(name, spec, ANIM_W, ANIM_H);
  const cfg = (theme) => toL7({ ...it.p, spec: { ...it.p.spec, theme } }, { width: ANIM_W });
  const id = `l${l7Charts.length}`;
  l7Charts.push({ id, light: cfg('light'), dark: cfg('dark') });
  return `<div class="card">
      <h3>${CHARTS[spec.chart].label} <code>${spec.chart}</code> <code>engine: l7</code></h3>
      <div class="chart big l7slot" id="${id}"><span class="muted">L7 默认关闭，点上面的按钮加载</span></div>
      ${dataLink(name, it.inputRows)}
      ${specBlock(spec)}
    </div>`;
}).join('')}</div>`;

// —— 4. 可读性检查 ——
const bad = build('courses_daily', { chart: 'line', x: 'date', y: 'learners', color: 'course', topN: 3, title: '直接叠线：小课程贴底' }, WIDE_W, CHART_H);
const good = build('courses_daily', { chart: 'smallmultiples_line', x: 'date', y: 'learners', facet: 'course', topN: 3, title: '按 lint 建议改为分面' }, WIDE_W, CHART_H);
const lintSection = `<div class="grid2">
  <div class="card"><h3><span class="badge bad">lint 报警</span> <code>line</code></h3>${slot(bad.g2)}${msgs(bad)}</div>
  <div class="card"><h3><span class="badge good">修正后</span> <code>smallmultiples_line</code></h3>${slot(good.g2)}${msgs(good)}</div>
</div>`;

// —— 页面 ——
const FLOW = [
  ['profile_data', '数据画像', '字段类型、角色、基数、分布、时间粒度'],
  ['recommend_chart', '规则推荐', '意图 × 字段特征 → 最多 3 个候选 + 理由'],
  ['LLM', '选择与微调', '从候选里选一个，改标题、topN 等'],
  ['render_chart', '校验与渲染', '字段校验、聚合、Top-N，G2 出 PNG / HTML'],
  ['lint', '可读性检查', '量级差、类别过多、切片过小 → 给出改法'],
];
const flow = FLOW.map(([k, t, d]) => `<div class="step"><code>${k}</code><b>${t}</b><span>${d}</span></div>`).join('<div class="arrow">→</div>');
const intents = Object.entries(INTENTS).map(([k, v]) => `<span class="tag"><code>${k}</code> ${esc(v)}</span>`).join('');
const chartIndex = GROUPS.map(([g, items]) =>
  `<div class="idx"><b>${g}</b>${items.map(([, s]) => `<span>${CHARTS[s.chart].label} <code>${s.chart}</code></span>`).join('')}</div>`).join('');

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>insightify 能力预览</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f4f5f7;color:#1d2129;font:14px/1.6 ${FONT_STACK}}
.wrap{width:1240px;margin:0 auto;padding:32px 0 64px}
header h1{margin:0;font-size:24px}
header p{margin:6px 0 0;color:#4e5969}
nav{position:sticky;top:0;z-index:5;background:#f4f5f7;padding:12px 0;margin-bottom:8px;border-bottom:1px solid #e5e6eb}
nav button{float:right;font:inherit;font-size:13px;padding:2px 12px;border-radius:6px;border:1px solid #c9cdd4;background:#fff;color:#1d2129;cursor:pointer}
body.dark{background:#0f1115;color:#e5e6eb}
body.dark nav{background:#0f1115;border-bottom-color:#2f343d}
body.dark nav button{background:#16181d;color:#e5e6eb;border-color:#3d4450}
body.dark header p,body.dark .lead,body.dark .step span{color:#a9aeb8}
body.dark .card,body.dark .step{background:#16181d;box-shadow:0 1px 3px rgba(0,0,0,.5)}
body.dark code{background:#262a31;color:#c5cad3}
body.dark .muted{color:#8a919f}
body.dark .tag{background:#1e2b45;color:#9cc3ff}
body.dark .tag.gray{background:#262a31;color:#8a919f}
body.dark a{color:#7fb2ff}
body.dark .index{background:#16181d;box-shadow:0 1px 3px rgba(0,0,0,.5)}
body.dark .idx{border-bottom-color:#2a2e36;color:#c5cad3}
body.dark .idx b{color:#e5e6eb}
body.dark .idx code{background:#262a31;color:#9aa3b0}
body.dark th,body.dark td{border-bottom-color:#2a2e36}
body.dark th{color:#8a919f}
body.dark .role{background:#262a31;color:#a9aeb8}
body.dark .role.measure{background:#1e2b45;color:#9cc3ff}body.dark .role.time{background:#17342a;color:#7dd8a8}
body.dark .role.dimension{background:#3a2716;color:#ffb877}body.dark .role.id{background:#262a31;color:#8a919f}
body.dark .cands li{border-color:#2f343d}
body.dark .cands li.picked{border-color:#5b9bff;background:#1a2436}
body.dark .score,body.dark summary,body.dark .src a{color:#7fb2ff}
body.dark .reason,body.dark .msgs{color:#a9aeb8}
body.dark .msgs .warn{color:#f0a35e}body.dark .msgs .lint{color:#ff7b7b}
body.dark .src,body.dark footer{color:#8a919f}
body.dark pre{background:#1f232a;color:#c5cad3}
body.dark .arrow{color:#4a515c}
body.dark .opt{color:#c5cad3}
nav a{margin-right:20px;color:#2f6fdf;text-decoration:none;font-weight:600}
h2{font-size:19px;margin:32px 0 6px}
h3.group{font-size:15px;margin:22px 0 10px}
.lead{color:#4e5969;margin:0 0 14px}
.card{background:#fff;border-radius:8px;padding:14px 16px;box-shadow:0 1px 2px rgba(0,0,0,.06);margin-bottom:16px;min-width:0}
.card h3{margin:0 0 2px;font-size:14px}
.muted{color:#86909c;font-weight:normal;font-size:12.5px}
.when{margin-bottom:6px}
code{font:12px Menlo,monospace;background:#f2f3f5;padding:1px 5px;border-radius:4px;color:#4e5969}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:stretch}
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch}
.grid2 .card,.grid3 .card{display:flex;flex-direction:column}
.card h3,.when,.q{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chart{height:${CHART_H}px;flex:none;overflow:hidden}
.chart.big{height:${ANIM_H}px}
.grid2 .card,.grid3 .card{margin-bottom:0}
.flow{display:flex;align-items:stretch;gap:8px}
.step{flex:1;background:#fff;border-radius:8px;padding:12px 14px;box-shadow:0 1px 2px rgba(0,0,0,.06);display:flex;flex-direction:column;gap:4px}
.step span{color:#4e5969;font-size:12.5px}
.arrow{align-self:center;color:#c9cdd4;font-size:20px}
.tags{margin-top:12px;display:flex;flex-wrap:wrap;gap:8px}
.tag{display:inline-block;background:#eef3fd;color:#1d4fa8;border-radius:4px;padding:1px 8px;font-size:12px}
.tag.gray{background:#f2f3f5;color:#86909c}
.tag code{background:none;padding:0;color:inherit;font-weight:600}
.index{background:#fff;border-radius:8px;padding:12px 16px;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.idx{display:flex;flex-wrap:wrap;gap:6px 16px;padding:5px 0;border-bottom:1px solid #f0f1f3;font-size:13px}
.idx:last-child{border-bottom:0}
.idx b{width:84px}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:6px 10px;border-bottom:1px solid #f0f1f3;vertical-align:top}
th{color:#86909c;font-weight:600}
.num{text-align:right;font-variant-numeric:tabular-nums}
.role{font-size:12px;padding:1px 6px;border-radius:4px;background:#f2f3f5}
.role.measure{background:#e8f3ff;color:#1d4fa8}.role.time{background:#e8f7f0;color:#18794e}
.role.dimension{background:#fff3e8;color:#a35200}.role.id{background:#f2f3f5;color:#86909c}
.q{font-size:15px;font-weight:600;margin-bottom:6px}
.meta{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.cands{margin:0 0 8px;padding:0;list-style:none}
.cands li{border:1px solid #e5e6eb;border-radius:6px;padding:5px 10px;margin-bottom:4px;font-size:12.5px}
.cands li.picked{border-color:#2f6fdf;background:#f5f8ff}
.score{display:inline-block;width:26px;font-weight:700;color:#2f6fdf;font-variant-numeric:tabular-nums}
.reason{color:#4e5969;margin-left:6px}
.src{font-size:12px;color:#86909c;margin-top:4px}
.src a{color:#2f6fdf}
details{margin-top:4px}
summary{cursor:pointer;color:#2f6fdf;font-size:12px}
pre{background:#f7f8fa;border-radius:6px;padding:8px 10px;font:11.5px/1.5 Menlo,monospace;margin:4px 0 0;overflow:auto}
.msgs{margin:6px 0 0;padding-left:18px;font-size:12px;color:#4e5969}
.msgs .warn{color:#a35200}.msgs .lint{color:#c22a2a}
.badge{font-size:12px;padding:2px 8px;border-radius:4px;color:#fff}
.badge.bad{background:#d64545}.badge.good{background:#3c9a3c}

.l7btn{margin-left:10px;font:inherit;font-size:12.5px;padding:1px 10px;border-radius:6px;border:1px solid #c9cdd4;background:#fff;color:#1d2129;cursor:pointer}
body.dark .l7btn{background:#16181d;color:#e5e6eb;border-color:#3d4450}
.l7slot{display:flex;align-items:center;justify-content:center}
.opt{display:block;font-size:12.5px;color:#4e5969;margin:2px 0 4px;cursor:pointer}
footer{color:#86909c;font-size:12.5px;margin-top:32px}
</style>
<script>${g2Bundle()}</script></head>
<body><div class="wrap">
<header>
  <h1>insightify 能力预览</h1>
  <p>本地图表工具：根据数据特征匹配图表，当前渲染层基于 AntV G2 / L7（MIT 许可，归属见 NOTICE）在本机渲染。本页离线可开，悬停可看数值。所有示例数据都是合成的，只用于演示。</p>
</header>
<nav><button id="theme-btn" type="button">暗色</button><a href="#flow">工作流</a><a href="#catalog">图表目录</a><a href="#recommend">按意图推荐</a><a href="#profile">数据画像</a><a href="#lint">可读性检查</a></nav>

<h2 id="flow">工作流</h2>
<p class="lead">数据画像、推荐、校验和渲染都由代码完成。LLM 只负责判断分析意图，并在候选图表里做选择。</p>
<div class="flow">${flow}</div>
<div class="tags">${intents}</div>

<h2 id="catalog">图表目录 <code>render_chart</code> <span class="muted">${total} 种</span></h2>
<p class="lead">每种图表配一份贴合它的示例数据。聚合、Top-N 合并为"其他"、排序、累计（瀑布）、比例（漏斗）都由 render_chart 计算，spec 只写字段名。</p>
<div class="index">${chartIndex}</div>
${catalogSection}
${animSection}
${l7Section}

<h2 id="recommend">按意图推荐 <code>recommend_chart</code></h2>
<p class="lead">每张卡片是一个分析问题：列出候选图表、打分和理由，下面是首选候选的 spec 直接渲染的结果。</p>
<div class="grid2">${recommendSection}</div>

<h2 id="profile">数据画像 <code>profile_data</code></h2>
<p class="lead">自动识别字段类型和角色。ID 类字段不参与推荐，百分比字符串识别为数值，时间字段推断粒度。</p>
${profileSection}

<h2 id="lint">可读性检查 <code>lint</code></h2>
<p class="lead">图画出来了但不好读时，返回结果会带上改法，agent 按建议改 spec 后重画。</p>
${lintSection}

<footer>生成命令：<code>npm run gallery</code> · AntV G2 5.4.9 · 生成时间 ${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}</footer>
</div>
<script>
var F = ${FORMATTERS_SRC};
${RESOLVE_SRC}
${FLOW_SRC}
${THEME_SRC}
${LEGEND_FILTER_SRC}
${L7_SRC}
// L7 懒加载：默认关闭；点按钮时依次插入 l7/l7.min.js、l7/l7-data.js，加载完再挂载；关闭时销毁地图，释放 WebGL 上下文
var L7ON = false, L7LIVE = [], L7LOADING = null;
function loadScript(src) {
  return new Promise(function (ok, fail) {
    var s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = function () { fail(new Error('加载失败：' + src)); };
    document.head.appendChild(s);
  });
}
function loadL7() {
  if (window.L7 && window.L7DATA) return Promise.resolve();
  L7LOADING = L7LOADING || loadScript('l7/l7.min.js').then(function () { return loadScript('l7/l7-data.js'); });
  return L7LOADING;
}
function unmountL7() {
  L7LIVE.forEach(function (f) { f(); });
  L7LIVE = [];
  document.querySelectorAll('.l7slot').forEach(function (el) { el.innerHTML = '<span class="muted">L7 默认关闭，点上面的按钮加载</span>'; el.removeAttribute('data-l7'); });
}
function mountL7All(theme) {
  L7LIVE.forEach(function (f) { f(); });
  L7LIVE = window.L7DATA.charts.map(function (c) { return mountL7(document.getElementById(c.id), c[theme], window.L7DATA.base, { cooperative: true }); });
}
document.getElementById('l7-btn').addEventListener('click', function () {
  var btn = this;
  if (L7ON) { L7ON = false; unmountL7(); btn.textContent = '加载 L7 示例（约 1.6MB）'; return; }
  btn.disabled = true; btn.textContent = '加载中…';
  loadL7().then(function () { L7ON = true; mountL7All(THEME); btn.textContent = '关闭 L7'; })
    .catch(function (e) { btn.textContent = e.message; console.error(e); })
    .then(function () { btn.disabled = false; });
});
var CH = ${JSON.stringify(charts).replace(/</g, '\\u003c')};
// 切换主题：销毁所有图表，用 applyTheme 换色后重新渲染（和 PNG / 单张 HTML 用同一份换色规则）
var LIVE = {};
function mountOne(c, theme) {
  var old = LIVE[c.id];
  if (old) { old.stops.forEach(function (f) { f(); }); try { old.chart.destroy(); } catch (e) {} }
  var el = document.getElementById(c.id);
  try {
    el.textContent = '';
    var chart = new G2.Chart({ container: c.id });
    chart.options(resolveFns(applyTheme(c.g2, theme), F));
    var item = { chart: chart, stops: [] };
    LIVE[c.id] = item;
    Promise.resolve(chart.render()).then(function () {
      if (c.anim) item.stops.push(startFlow(chart, el, c.anim));
      if (c.legendFilter) item.stops.push(bindFacetFilter(chart));
    });
  } catch (e) { el.textContent = '渲染失败：' + e.message; console.error(c.id, e); }
}
function mountAll(theme) {
  document.body.classList.toggle('dark', theme === 'dark');
  document.getElementById('theme-btn').textContent = theme === 'dark' ? '亮色' : '暗色';
  CH.forEach(function (c) { mountOne(c, theme); });
  if (L7ON) mountL7All(theme);
}
// 线动卡片上的"显示静态底线"开关：改 animate.base 后只重画这一张图
document.querySelectorAll('input[data-base]').forEach(function (box) {
  box.addEventListener('change', function () {
    var c = CH.find(function (x) { return x.id === box.dataset.base; });
    if (!c || !c.anim) return;
    c.anim = Object.assign({}, c.anim);
    if (box.checked) delete c.anim.base; else c.anim.base = false;
    mountOne(c, THEME);
  });
});
var THEME = localStorage.getItem('chart-theme') || 'light';
document.getElementById('theme-btn').addEventListener('click', function () {
  THEME = THEME === 'dark' ? 'light' : 'dark';
  localStorage.setItem('chart-theme', THEME);
  mountAll(THEME);
});
mountAll(THEME);
</script>
</body></html>
`;

mkdirSync(galleryDir, { recursive: true });
writeFileSync(join(galleryDir, 'index.html'), html);
// L7 懒加载用的两个文件
mkdirSync(join(galleryDir, 'l7'), { recursive: true });
copyFileSync(join(ROOT, 'node_modules/@antv/l7/dist/l7.min.js'), join(galleryDir, 'l7/l7.min.js'));
writeFileSync(join(galleryDir, 'l7/l7-data.js'), `window.L7DATA = ${JSON.stringify({ charts: l7Charts, base: basemapsFor(l7Charts.map((c) => c.light)) })};\n`);

const imgDir = join(ROOT, 'docs/images');
mkdirSync(imgDir, { recursive: true });
// README 用的 PNG 统一 480×360，保证表格里每张图大小一致
for (const { chart, p } of pngJobs) {
  await renderPng(toG2(p, { width: 480, height: 360 }), join(imgDir, `${chart}.png`));
}
// README 的"支持的图表"与"适用场景"表格按 GROUPS 生成，中英文两份 README 同步更新
const EN_GROUP = { '趋势': 'Trend', '对比与排名': 'Comparison & ranking', '构成': 'Composition', '分布': 'Distribution', '关系与流向': 'Relations & flow', '转化与指标': 'Conversion & KPI', '地理': 'Geography' };
const EN_DESC = {
  library_hours: '24 hours of visitor entries across three library floors; afternoon peak at 16:00',
  monthly_sales: '12 months of cup sales for four drink categories at a cafe',
  courses_daily: '30 days of learners for five courses spanning three orders of magnitude',
  quarterly_revenue: 'Quarterly revenue for three bookstores (10k CNY)',
  city_parks: 'Annual park visitors in 15 cities (10k visits), intentionally unsorted',
  library_weekday: 'Library visits by area for seven weekdays; activity room rises on weekends',
  reading_share: 'Library collection by category (books)',
  visitor_sources: 'Eight booking sources; donut keeps the top 5',
  category_sales: 'Supermarket sales for 4 categories and 20 subcategories (10k CNY)',
  profit_bridge: 'Cafe surplus change items from last month to this month (10k CNY)',
  reading_time: '400 students per class across 5 classes; right-skewed daily reading minutes',
  book_sales: 'Price and copies sold for 300 books; book_id looks like an identifier and is profiled as id',
  cafe_activity: 'Cafe visitors for 7 weekdays × 24 hours',
  cafe_scores: 'Scores (0–100) of three cafes across six dimensions',
  funnel: 'Six stages from browsing a course to completion',
  visitor_flow: 'Three-level flow booking source → exhibition hall → outcome (inflow equals outflow at each node)',
  completion: 'Annual reading goal completion as one percentage string per row',
  monthly_revenue: '12 months of bookstore revenue (10k CNY) and month-over-month growth',
  stock_daily: '40 trading days of open, close, high, and low prices for a synthetic index',
  museum_hourly: 'Hourly museum visitors for 7 days (thousand visits); afternoon peaks, higher on weekends',
  class_scores: 'Average scores before/after a teaching method change across 8 classes',
  store_targets: 'Actual, target, and full-scale revenue across 6 stores (10k CNY)',
  orchard_weight: 'Weight of 80 oranges per variety (grams); one variety is bimodal',
  reading_sessions: 'Duration (minutes) and pages read for 3000 reading sessions; two reader types',
  orchard_samples: 'Sugar, acidity, weight, moisture for 150 orchard samples; sample_id is an identifier',
  wind_field: 'Wind direction (degrees) and speed (m/s) on a 12 × 8 grid around a low-pressure center',
  course_overlap: 'Size and overlap of literature, coding, and art elective students; intersections joined with &',
  library_keywords: '40 library search keywords and their counts',
  reading_quota: 'Reading quotas (books) for two library card tiers over 90 days with tier changes',
  city_green: 'Green coverage (%), population (10k), and park count across 12 cities',
  complaints: 'Occurrences of 15 venue service complaints; a few dominate',
  temp_forecast: '45-day temperature forecast (°C) with an 80% prediction interval that widens over time',
  tea_brands: 'Store counts of 8 tea brands in 2025 and 2026',
  library_rank: 'Weekly borrows for 6 books over 10 weeks; ranks keep swapping',
  museum_daily: 'Daily museum visitors (thousand visits) over 20 weeks; higher on weekends and during the National Day holiday',
  event_plan: '8 tasks of an outdoor music festival with owning team and start/end dates',
  province_museums: 'Museums by province; more on the east coast, fewer in the west; no data for Taiwan/HK/Macao',
  province_parks: 'New pocket parks by province for 2026 Q1–Q4; western provinces grow faster each quarter',
  country_tourism: 'Inbound visitors by country (10k); mixes Chinese names, English names, and ISO codes',
  bike_stations: 'Lat/lng of 4000 bike-share stations clustered around several city groups; 4 brands',
  city_rides: 'Bike-share rides (10k) and region for 30 cities',
  city_trips: 'Intercity trips: source city → destination city with daily detail',
  world_flights: 'International routes: weekly flights from China to other countries',
  bike_tracks: 'One day of GPS tracks for 3 shared bikes (Hangzhou, every 5 minutes)',
};
const tableRowsFor = (lang) => GROUPS.map(([g, items]) => {
  const title = lang === 'en' ? EN_GROUP[g] ?? g : g;
  const rs = [`<tr><th colspan="3" align="left">${title}</th></tr>`];
  for (let i = 0; i < items.length; i += 3) {
    const part = items.slice(i, i + 3).map(([, s]) => {
      const label = lang === 'en' ? (LABEL_EN[s.chart] ?? CHARTS[s.chart].label) : CHARTS[s.chart].label;
      return `<td align="center" width="33%"><a href="${PREVIEW_URL}#chart-${s.chart}"><img src="docs/images/${s.chart}.png" width="280" height="210" alt="${s.chart}"></a><br><a href="${PREVIEW_URL}#chart-${s.chart}"><code>${s.chart}</code> ${label}</a></td>`;
    });
    while (part.length < 3) part.push('<td></td>');
    rs.push(`<tr>\n${part.join('\n')}\n</tr>`);
  }
  return rs.join('\n');
}).join('\n');
const roleText = (d, lang) => Object.entries(d.roles).map(([k, r]) => `${k}${r.required ? '' : lang === 'en' ? ' (optional)' : '（可选）'}`).join(lang === 'en' ? ', ' : '，');
const sceneRowsFor = (lang) => GROUPS.flatMap(([, items]) => items.map(([name, s]) => {
  const d = CHARTS[s.chart];
  const label = lang === 'en' ? (LABEL_EN[s.chart] ?? d.label) : d.label;
  const when = lang === 'en' ? (WHEN_EN[s.chart] ?? d.when) : d.when;
  const desc = lang === 'en' ? (EN_DESC[name] ?? '') : DATASETS[name].desc;
  return `| \`${s.chart}\` | ${label} | ${when} | ${roleText(d, lang)} | \`${name}\` ${desc} |`;
}));
const block = (tag, body) => `<!-- ${tag}:start -->\n${body}\n<!-- ${tag}:end -->`;
const swap = (text, tag, body) => {
  const re = new RegExp(`<!-- ${tag}:start -->[\\s\\S]*?<!-- ${tag}:end -->`);
  if (!re.test(text)) throw new Error(`README 缺少 <!-- ${tag}:start --> 标记`);
  return text.replace(re, block(tag, body));
};
const updateReadme = (file, lang) => {
  const path = join(ROOT, file);
  const readme = readFileSync(path, 'utf8');
  const chartsIntro = lang === 'en'
    ? `All example charts share the same size (480×360); the table below uses 3 columns with each image shown at 280×210. ${total} chart types.`
    : `所有示例图尺寸相同（480×360），下表固定 3 列、每张图显示为 280×210。共 ${total} 种。`;
  const scenesHeader = lang === 'en'
    ? ['| Chart | Name | When to use | Channels | Example data |', '|---|---|---|---|---|']
    : ['| 图表 | 名称 | 适用场景 | 字段通道 | 示例数据 |', '|---|---|---|---|---|'];
  let next = swap(readme, 'charts', `${chartsIntro}\n\n<table>\n${tableRowsFor(lang)}\n</table>`);
  next = swap(next, 'scenes', [...scenesHeader, ...sceneRowsFor(lang)].join('\n'));
  if (next !== readme) writeFileSync(path, next);
};
updateReadme('README.md', 'en');
updateReadme('README.zh-CN.md', 'zh');

console.error(`gallery/index.html：${charts.length} 张图；docs/images：${pngJobs.length} 张 PNG；README 图表表格 ${total} 种`);
