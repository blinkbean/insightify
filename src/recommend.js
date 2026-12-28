// 规则推荐：分析意图 × 字段画像（必要时看一眼数据）→ 打分后的候选图表，每个候选带可直接渲染的 spec 草稿。
import { chartLabel } from './catalog.js';
import { parseNumber } from './values.js';
import { detectMap, lookup } from './geo.js';
import { isEn, tr } from './i18n.js';

export const INTENTS = {
  auto: '按字段自动判断',
  trend: '趋势：随时间变化',
  compare: '对比：类别之间比大小',
  rank: '排名：Top-N',
  composition: '构成：占比',
  distribution: '分布：数值的分布形态',
  correlation: '相关：两个数值的关系',
  crosstab: '交叉：两个维度交叉的数值矩阵',
  flow: '流向：来源 → 去向的分配',
  funnel: '转化：流程逐级转化',
  breakdown: '拆解：从期初到期末的增减',
  kpi: '指标：单个 KPI 的完成度',
  schedule: '排期：任务的起止时间',
  geo: '地理：各地区的数值、点位分布、流向和轨迹',
};

// 英文意图标签（CHART_LANG=en 时用于工具参数说明）
export const INTENTS_EN = {
  auto: 'Auto-detect from fields',
  trend: 'Trend over time',
  compare: 'Compare categories',
  rank: 'Rank / Top-N',
  composition: 'Composition (share of total)',
  distribution: 'Distribution shape',
  correlation: 'Correlation between two numeric fields',
  crosstab: 'Crosstab of two dimensions',
  flow: 'Flow (source → target allocation)',
  funnel: 'Funnel (stage-by-stage conversion)',
  breakdown: 'Breakdown (period-over-period change)',
  kpi: 'KPI completion',
  schedule: 'Schedule (task start/end time)',
  geo: 'Geography: values, points, flows, tracks by region',
};

const byName = (profile) => new Map(profile.fields.map((f) => [f.name, f]));
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// 每个系列峰值的最大 / 最小比值，用来判断要不要拆成分面
function seriesRatio(rows, dim, measure) {
  const m = new Map();
  for (const r of rows) {
    const k = r[dim];
    const v = Math.abs(parseNumber(r[measure]) ?? 0);
    if (k != null) m.set(k, Math.max(m.get(k) ?? 0, v));
  }
  const vals = [...m.values()].filter((v) => v > 0);
  return vals.length >= 2 ? Math.max(...vals) / Math.min(...vals) : 1;
}

// 从数据算一句结论：类别图看第一名/占比，趋势图看峰值出现的位置。
// 返回 { mode, x, y, top|peak, share?, suggestedTitle }；算不出时返回 null。
const TREND_CHARTS = new Set(['line', 'area', 'smallmultiples_line', 'sparkline', 'step_line', 'dual_axis', 'confidence_band', 'helix']);

function conclude(rows, profile, spec) {
  const fmap = new Map(profile.fields.map((f) => [f.name, f]));
  const xName = list(spec.x)[0];
  const yName = list(spec.y)[0];
  if (!xName || !yName) return null;
  const xf = fmap.get(xName);
  const yf = fmap.get(yName);
  if (!xf || !yf || yf.role !== 'measure') return null;

  if (TREND_CHARTS.has(spec.chart)) {
    let maxY = -Infinity, maxX = null, minY = Infinity, minX = null;
    const pts = [];
    for (const r of rows) {
      const y = parseNumber(r[yName]);
      if (y == null) continue;
      pts.push({ x: r[xName], y });
      if (y > maxY) { maxY = y; maxX = r[xName]; }
      if (y < minY) { minY = y; minX = r[xName]; }
    }
    if (maxX == null || !Number.isFinite(maxY)) return null;
    const numericX = pts.every((d) => typeof d.x === 'number');
    const ordered = numericX ? [...pts].sort((a, b) => a.x - b.x) : pts;
    const change = ordered.length >= 2
      ? {
        from: ordered[0].y, to: ordered[ordered.length - 1].y,
        delta: ordered[ordered.length - 1].y - ordered[0].y,
        pct: ordered[0].y !== 0 ? Number((((ordered[ordered.length - 1].y - ordered[0].y) / Math.abs(ordered[0].y)) * 100).toFixed(1)) : null,
      }
      : undefined;
    const outliers = countOutliers(pts.map((d) => d.y));
    return {
      mode: 'peak', x: xName, y: yName, peak: { category: maxX, value: maxY },
      valley: { category: minX, value: minY },
      ...(change ? { change } : {}),
      ...(outliers ? { outliers } : {}),
      suggestedTitle: `${yName} 峰值出现在 ${maxX}`,
    };
  }

  const groups = new Map();
  let total = 0;
  for (const r of rows) {
    const y = parseNumber(r[yName]);
    if (y == null) continue;
    const k = r[xName];
    if (k == null || k === '') continue;
    groups.set(k, (groups.get(k) ?? 0) + y);
    total += y;
  }
  if (!groups.size || !Number.isFinite(total) || total === 0) return null;
  let topKey = null, topVal = -Infinity;
  for (const [k, v] of groups) if (v > topVal) { topVal = v; topKey = k; }
  if (topVal <= 0) return null;
  const share = topVal / total;
  const pct = (share * 100).toFixed(share >= 0.995 ? 0 : 1);
  return {
    mode: 'share', x: xName, y: yName,
    top: { category: topKey, value: topVal }, share: Number(share.toFixed(4)),
    suggestedTitle: `${yName}：${topKey} 居首（${pct}%）`,
  };
}

function countOutliers(vals) {
  if (vals.length < 4) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const q = (k) => s[Math.min(s.length - 1, Math.floor(k * (s.length - 1)))];
  const q1 = q(0.25), q3 = q(0.75), iqr = q3 - q1;
  if (!(iqr > 0)) return 0;
  return s.filter((v) => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr).length;
}

// 自动洞察：峰值/谷值/环比变化/离群点/小样本，作为元信息返回，不改变首选标题。
function dataInsights(rows, profile, spec) {
  const out = [];
  const xName = list(spec.x)[0];
  const yNames = list(spec.y);
  const yName = yNames[0];
  if (!xName || !yName) return out;
  const fmap = new Map(profile.fields.map((f) => [f.name, f]));
  const xf = fmap.get(xName), yf = fmap.get(yName);
  if (!yf || yf.role !== 'measure') return out;
  const pts = [];
  for (const r of rows) {
    const y = parseNumber(r[yName]);
    if (y == null) continue;
    pts.push({ x: r[xName], y });
  }
  if (!pts.length) return out;
  if (profCount(profile) < 30) out.push({ code: 'SMALL_SAMPLE', message: tr(`样本只有 ${profCount(profile)} 行，统计结论仅供参考`, `Only ${profCount(profile)} rows; statistical conclusions are tentative`) });
  const outliers = countOutliers(pts.map((d) => d.y));
  if (outliers) out.push({ code: 'OUTLIER', message: tr(`${yName} 有 ${outliers} 个 IQR 离群点`, `${outliers} IQR outlier(s) in ${yName}`) });
  if (TREND_CHARTS.has(spec.chart) && pts.length >= 2) {
    const ordered = pts.every((d) => typeof d.x === 'number') ? [...pts].sort((a, b) => a.x - b.x) : pts;
    const a = ordered[0].y, b = ordered[ordered.length - 1].y;
    const pct = a !== 0 ? Math.round(((b - a) / Math.abs(a)) * 1000) / 10 : null;
    out.push({ code: 'CHANGE', message: pct == null ? tr(`${yName} 从 ${a} 变为 ${b}`, `${yName} moved from ${a} to ${b}`) : tr(`${yName} 从 ${a} 变为 ${b}（${pct > 0 ? '+' : ''}${pct}%）`, `${yName} moved from ${a} to ${b} (${pct > 0 ? '+' : ''}${pct}%)`) });
  } else if (xf) {
    let max = -Infinity, maxX = null, min = Infinity, minX = null;
    for (const d of pts) {
      if (d.y > max) { max = d.y; maxX = d.x; }
      if (d.y < min) { min = d.y; minX = d.x; }
    }
    if (maxX != null) out.push({ code: 'EXTREME', message: tr(`最高 ${yName}：${maxX}（${max}），最低：${minX}（${min}）`, `Highest ${yName}: ${maxX} (${max}); lowest: ${minX} (${min})`) });
  }
  return out;
}

const profCount = (profile) => profile?.rowCount ?? profile?.quality?.rowCount ?? 0;

// 未选择图表的简短否定理由，帮助 LLM / 用户理解为什么没推荐某个常见图。
function whyNotList(profile, rows, chosen) {
  const used = new Set(chosen.map((c) => c.chart));
  const items = [];
  const add = (chart, zh, en) => {
    if (!used.has(chart)) items.push({ chart, reason: tr(zh, en) });
  };
  const times = profile.fields.filter((f) => f.role === 'time');
  const dims = profile.fields.filter((f) => f.role === 'dimension');
  const measures = profile.fields.filter((f) => f.role === 'measure');
  if (!times.length) add('line', '没有时间字段，折线无法表达随时间的变化', 'No time field, so a line cannot show a trend over time');
  if (dims.some((d) => d.distinct > 6)) add('pie', '类别超过 6 个，饼图切片过多难以比较', 'More than 6 categories; a pie has too many slices to compare');
  if (dims.length && dims.every((d) => d.distinct <= 6)) add('heatmap', '维度基数太小，热力图矩阵信息量低', 'Dimension cardinality is too small for a meaningful heatmap');
  if (rows.length > 5000) add('scatter', '点数超过 5000，散点会严重重叠', 'More than 5000 points would overlap heavily in a scatter');
  if (measures.length < 2) add('dual_axis', '只有一个数值字段，双轴图没有意义', 'Only one measure; a dual-axis chart is unnecessary');
  if (measures.length < 2 && dims.length < 2) add('sankey', '缺少来源→去向字段对，不适合桑基图', 'No source→target field pair for a Sankey');
  return items.slice(0, 6);
}

// 英文推荐理由：按图表类型 + 字段名生成一句简洁说明（中文保留详细理由）。
const firstStr = (v) => (Array.isArray(v) ? v[0] : v);
function reasonEn(chart, s) {
  const x = firstStr(s.x), y = firstStr(s.y);
  const of = (a) => (a ? ` of ${a}` : '');
  switch (chart) {
    case 'line': return `Trend${of(y)}${x ? ` over ${x}` : ''}`;
    case 'area': return `Area${of(y)}${x ? ` over ${x}` : ''}${s.color ? ` by ${s.color}` : ''}`;
    case 'percent_area': return `Share${of(y)} over time${s.color ? ` by ${s.color}` : ''}`;
    case 'step_line': return `Step line${of(y)} for level-like values`;
    case 'smallmultiples_line': return `Small multiples${of(y)}${s.facet ? `, one row per ${s.facet}` : ''}`;
    case 'sparkline': return `Sparkline${of(y)}${s.facet ? ` per ${s.facet}` : ''}`;
    case 'column': return `Compare${of(y)}${x ? ` by ${x}` : ''}`;
    case 'bar': return `Ranking${of(y)}${x ? ` by ${x}` : ''}`;
    case 'grouped_column': return `Compare${of(y)}${x ? ` by ${x}` : ''}${s.color ? ` across ${s.color}` : ''}`;
    case 'stacked_column': return `Totals and composition${of(y)}${x ? ` by ${x}` : ''}${s.color ? ` across ${s.color}` : ''}`;
    case 'percent_stacked_column': return `Share${of(y)}${x ? ` within ${x}` : ''}${s.color ? ` by ${s.color}` : ''}`;
    case 'pie': case 'donut': case 'rose': case 'treemap': return `Composition${of(y)}${x ? ` by ${x}` : ''}`;
    case 'sunburst': return `Two-level composition${of(y)}`;
    case 'heatmap': return `Matrix${x ? ` of ${x}` : ''}${y ? ` × ${y}` : ''}`;
    case 'radar': return 'Multi-metric profile comparison';
    case 'parallel': return 'Parallel coordinates across numeric fields';
    case 'histogram': return `Distribution${of(y)}`;
    case 'boxplot': case 'violin': case 'beeswarm': case 'error_bar': return `Distribution${of(y)}${x ? ` by ${x}` : ''}`;
    case 'scatter': return `Relationship${x && y ? ` between ${x} and ${y}` : ''}`;
    case 'density_heatmap': return '2D density of many points';
    case 'bubble': return 'Bubble chart with x, y, and size';
    case 'funnel': return 'Stage-by-stage conversion';
    case 'waterfall': return 'Breakdown of change from start to end';
    case 'sankey': return 'Flow from source to target';
    case 'gauge': return `KPI completion${of(y)}`;
    case 'liquid': return `Single ratio${of(y)}`;
    case 'calendar_heatmap': return 'Calendar heatmap for weekday patterns';
    case 'helix': return 'Helix chart for periodic patterns';
    case 'bump': return 'Rank changes over time';
    case 'slope': return 'Two-period change and rank shift';
    case 'dumbbell': return 'Before/after comparison per category';
    case 'bullet': return 'Actual vs target by category';
    case 'lollipop': return `Ranking${of(y)} by ${x ?? 'category'}`;
    case 'pareto': return '80/20 analysis with cumulative share';
    case 'dual_axis': return `${y ?? 'count'} and ${s.y2 ?? 'rate'} on two axes`;
    case 'candlestick': return 'Open/close/high/low over time';
    case 'confidence_band': return `Trend${of(y)} with a confidence band`;
    case 'gantt': return 'Task schedule and overlaps';
    case 'choropleth': case 'tile_map': return `Regional comparison${of(y)}`;
    case 'map_facet': return 'Regional comparison across facets';
    case 'geo_bubble': return 'Bubble map by place';
    case 'geo_scatter': return 'Scatter map of point locations';
    case 'geo_heatmap': case 'geo_grid': case 'geo_hexbin': return 'Density / grid map of points';
    case 'od_map': return 'Origin → destination flow map';
    case 'geo_path': return 'Trajectory map';
    default: return 'Recommended chart';
  }
}

export function recommend(profile, rows, { intent = 'auto', fields = {}, title } = {}) {
  if (!INTENTS[intent]) throw new Error(`intent 只能是 ${Object.keys(INTENTS).join(' | ')}`);
  const fmap = byName(profile);
  for (const n of [...list(fields.x), ...list(fields.y), ...list(fields.color)]) {
    if (!fmap.has(n)) throw new Error(`字段 "${n}" 不存在。可用字段：${[...fmap.keys()].join(', ')}`);
  }
  const usable = profile.fields.filter((f) => f.role !== 'id' && f.role !== 'empty');
  const measuresAll = usable.filter((f) => f.role === 'measure');
  const times = usable.filter((f) => f.role === 'time');
  const dimsInOrder = usable.filter((f) => f.role === 'dimension' && f.distinct > 1);
  const dims = [...dimsInOrder].sort((a, b) => a.distinct - b.distinct);

  const ys = list(fields.y).length ? list(fields.y).map((n) => fmap.get(n)) : measuresAll.slice(0, 1);
  const y = ys[0];
  const time = fields.x && fmap.get(fields.x).type === 'temporal' ? fmap.get(fields.x) : times[0];
  const dimX = fields.x && fmap.get(fields.x).type !== 'temporal' ? fmap.get(fields.x) : dims[0];
  const dimColor = fields.color ? fmap.get(fields.color) : dims.find((d) => d !== dimX && d.name !== fields.x);
  const yName = ys.length > 1 ? ys.map((f) => f.name) : y?.name;
  const agg = ys.some((f) => f?.percent) ? { aggregate: 'mean' } : {};
  const base = { ...(title ? { title } : {}), ...agg };

  // 地理字段：经纬度按字段名认；地名字段看取值能否对上底图（≥ 80%）
  const LON = /^(lon|lng|long|longitude|经度)(_?\w*)?$/i;
  const LAT = /^(lat|latitude|纬度)(_?\w*)?$/i;
  const lons = measuresAll.filter((f) => LON.test(f.name));
  const lats = measuresAll.filter((f) => LAT.test(f.name));
  const places = dimsInOrder.filter((d) => d.type === 'nominal').map((d) => {
    const vals = [...new Set(rows.slice(0, 2000).map((r) => r[d.name]).filter((v) => v != null && v !== ''))].slice(0, 200);
    const { map, rate } = detectMap(vals);
    const city = vals.filter((v) => lookup(v, 'china')?.level === 'city').length / Math.max(1, vals.length);
    return { f: d, map, rate, city: map === 'china' && city > 0.5 };
  }).filter((x) => x.rate >= 0.8);
  const hasGeo = (lons.length && lats.length) || places.length;
  const geoMeasures = measuresAll.filter((f) => !LON.test(f.name) && !LAT.test(f.name));

  let kind = intent;
  if (kind === 'auto' && hasGeo && (!time || (lons.length && lats.length))) kind = 'geo';
  if (kind === 'auto') {
    if (times.length >= 2 && dimX && !list(fields.y).length && !measuresAll.length) kind = 'schedule';
    else if (time && y) kind = 'trend';
    else if (measuresAll.length >= 2 && !dimX) kind = 'correlation';
    else if (dimX && dimColor && y && dimX.distinct > 6 && dimColor.distinct > 6) kind = 'crosstab';
    else if (dimX) kind = 'compare';
    else if (y) kind = 'distribution';
  }

  const c = [];
  const add = (chart, score, spec, reason) => {
    const full = { chart, ...base, ...spec };
    c.push({ chart, label: chartLabel(chart), score, spec: full, reason: isEn ? reasonEn(chart, full) : reason });
  };
  const need = (cond, msg) => { if (!cond) throw new Error(msg); };

  switch (kind) {
    case 'trend': {
      need(time || dimX, '趋势需要时间字段或有序维度');
      need(y, '趋势需要至少一个数值字段');
      const x = (time ?? dimX).name;
      const series = fields.color ? fmap.get(fields.color) : time ? dimX : dimColor;
      const bound = (re) => measuresAll.find((f) => f !== y && re.test(f.name));
      const lo = bound(/(^|_)(low|lower|lo|min|p[0-4]?\d)$|下限|下界/i);
      const hi = bound(/(^|_)(high|upper|hi|max|p9\d)$|上限|上界/i);
      const ohlc = measuresAll.some((f) => /^(open|close)$/i.test(f.name));
      if (lo && hi && lo !== hi && !fields.color && !ohlc) {
        add('confidence_band', 94, { x, y: y.name, low: lo.name, high: hi.name }, `${lo.name} / ${hi.name} 像区间上下界，画成 ${y.name} 外的置信带`);
      }
      const points = time ? time.stats.points : (dimX?.distinct ?? 0);
      if (series && points === 2 && ys.length === 1) {
        add('slope', 93, { x, y: y.name, color: series.name, ...(series.distinct > 10 ? { topN: 10 } : {}) }, `只有 2 个时期，坡度图直接看每个 ${series.name} 的升降和排位`);
      }
      if (ys.length === 1 && y.distinct <= Math.max(3, Math.round(profile.rowCount * 0.15))) {
        add('step_line', 86, { x, y: y.name, ...(series ? { color: series.name } : {}) }, `${y.name} 只有 ${y.distinct} 个不同值，像按档位跳变，阶梯线更准确`);
      }
      if (ys.length === 2 && ys[0].percent !== ys[1].percent) {
        const [cnt, pct] = ys[0].percent ? [ys[1], ys[0]] : ys;
        add('dual_axis', 90, { x, y: cnt.name, y2: pct.name }, `${cnt.name} 是数量、${pct.name} 是比率，量纲不同，左右各用一条纵轴`);
        add('smallmultiples_line', 72, { x, y: yName }, '不想用双轴时，分成两行各自看');
      } else if (ys.length > 1) {
        const ratio = Math.max(...ys.map((f) => f.stats.max)) / Math.max(1e-9, Math.min(...ys.map((f) => f.stats.max)));
        if (ratio > 30) {
          add('smallmultiples_line', 92, { x, y: yName }, `${ys.length} 个指标量级相差约 ${Math.round(ratio)} 倍，分面后各自用独立纵轴`);
          add('line', 60, { x, y: yName }, '同一坐标里对比多个指标，小指标会贴底');
        } else {
          add('line', 90, { x, y: yName }, `${ys.length} 个指标量级相近，放在同一坐标对比`);
          add('smallmultiples_line', 70, { x, y: yName }, '每个指标单独一行');
        }
      } else if (!series) {
        add('line', 92, { x, y: y.name }, `${x} → ${y.name} 的单序列趋势`);
        if (time && time.granularity === 'day' && time.stats.points >= 28) {
          add('calendar_heatmap', 74, { x, y: y.name }, `${time.stats.points} 天的日数据，日历热力图看星期规律和特殊日期`);
        }
        if (time && time.stats.points >= 100 && ['hour', 'day', 'minute'].includes(time.granularity)) {
          add('helix', 70, { x, y: y.name }, `${time.stats.points} 个时间点，螺旋图每圈一个周期，看周期规律`);
        }
        add('area', 65, { x, y: y.name }, '强调总量时用面积图');
        add('column', 55, { x, y: y.name, sort: 'none' }, '时间点少（≤ 15）时也可以用柱状图');
      } else {
        const ratio = seriesRatio(rows, series.name, y.name);
        const n = series.distinct;
        const nonNeg = y.stats.min >= 0;
        if (ratio > 30 || n > 8) {
          add('smallmultiples_line', 90, { x, y: y.name, facet: series.name, ...(n > 12 ? { topN: 12 } : {}) },
            ratio > 30 ? `${series.name} 各系列峰值相差约 ${Math.round(ratio)} 倍，分面后纵轴独立，小系列也看得清` : `${series.name} 有 ${n} 个值，叠在一张图里分不清`);
          if (n > 5) add('sparkline', 74, { x, y: y.name, facet: series.name, ...(n > 12 ? { topN: 12 } : {}) }, `${n} 个系列只看走势和最新值，迷你图最紧凑`);
          add('line', 65, { x, y: y.name, color: series.name, ...(n > 8 ? { topN: 8 } : {}), ...(ratio > 30 ? { logY: true } : {}) },
            ratio > 30 ? '放在一张图里需要对数轴' : '只看前 8 个系列');
        } else {
          add('line', 90, { x, y: y.name, color: series.name }, `按 ${series.name} 分 ${n} 条线对比趋势`);
          add('smallmultiples_line', 70, { x, y: y.name, facet: series.name }, '每个系列单独一行，看各自形态');
        }
        if (nonNeg && !agg.aggregate) {
          add('area', 72, { x, y: y.name, color: series.name }, '堆叠面积：同时看总量和构成随时间的变化');
          add('percent_area', 62, { x, y: y.name, color: series.name, ...(n > 8 ? { topN: 8 } : {}) }, '只关心各系列占比的变化时用百分比面积图');
        }
        if (n >= 3 && n <= 12 && points >= 3) add('bump', 60, { x, y: y.name, color: series.name }, `关心 ${n} 个 ${series.name} 的名次变化而不是数值时，用排名变化图`);
      }
      break;
    }
    case 'compare':
    case 'rank': {
      const x = dimX ?? time;
      need(x, '对比需要一个类别字段');
      const n = x.distinct;
      const long = (x.maxLength ?? 0) > 6;
      const yy = y ? { y: y.name } : { aggregate: 'count' };
      const what = y ? y.name : '行数';
      if (ys.length === 2 && !fields.color) {
        add('dumbbell', 90, { x: x.name, from: ys[0].name, to: ys[1].name }, `每个 ${x.name} 的 ${ys[0].name} → ${ys[1].name} 前后对比`);
        add('grouped_column', 66, { x: x.name, y: yName }, '按指标分组的柱状图');
        break;
      }
      if (dimColor && fields.color) {
        const m = dimColor.distinct;
        if (y && y.stats.min >= 0 && !agg.aggregate) add('percent_stacked_column', 64, { x: x.name, y: y.name, color: dimColor.name, ...(m > 8 ? { topN: 8 } : {}) }, `只比较每个 ${x.name} 内的 ${dimColor.name} 占比`);
        add(m <= 6 ? 'grouped_column' : 'stacked_column', 88, { x: x.name, ...yy, color: dimColor.name, ...(m > 6 ? { topN: 8 } : {}) },
          `${x.name} × ${dimColor.name} 两个维度的 ${what} 对比`);
        add('heatmap', 70, { x: x.name, y: dimColor.name, value: y?.name ?? undefined, ...(y ? {} : { aggregate: 'count' }) }, '类别都多时看矩阵');
        if (y && x.distinct >= 3 && x.distinct <= 10 && dimColor.distinct <= 5) {
          add('radar', 72, { x: x.name, y: y.name, color: dimColor.name },
            `${dimColor.distinct} 个对象在 ${x.distinct} 个指标上的综合对比；要求各指标量纲一致`);
        }
        break;
      }
      if (kind === 'rank' || n > 12 || long) {
        add('bar', 92, { x: x.name, ...yy, ...(n > 20 ? { topN: 20 } : {}) },
          n > 20 ? `${x.name} 有 ${n} 个，按 ${what} 取前 20 排名` : `${n} 个类别${long ? '、标签较长' : ''}，横向条形图更易读`);
        if (n >= 10) add('lollipop', 80, { x: x.name, ...yy, ...(n > 30 ? { topN: 30 } : {}) }, `${Math.min(n, 30)} 个类别的排名，棒棒糖图比条形图墨水少`);
        if (y && y.stats.min >= 0) add('radial_bar', 58, { x: x.name, y: y.name, topN: 12 }, '前 12 个的径向条形图，比条形图紧凑');
        if (y && y.stats.min >= 0 && !agg.aggregate && x.type === 'nominal' && n >= 8) add('pareto', 64, { x: x.name, y: y.name }, '想知道少数几个类别贡献了多少时，用帕累托图');
        add('column', 60, { x: x.name, ...yy, topN: 12 }, '只看前 12 个时可用柱状图');
      } else {
        add('column', 90, { x: x.name, ...yy }, `${n} 个类别的 ${what} 对比`);
        add('bar', 80, { x: x.name, ...yy }, '按大小排序的横向条形图');
      }
      if (y && y.stats.min >= 0 && n <= 6 && !agg.aggregate) add('donut', 55, { x: x.name, y: y.name }, '如果关心占比，可以用环图');
      break;
    }
    case 'composition': {
      need(y && y.stats.min >= 0, '构成需要非负的数值字段');
      const part = fields.color ? fmap.get(fields.color) : dimX;
      need(part, '构成需要一个类别字段');
      if (time) {
        add('area', 90, { x: time.name, y: y.name, color: part.name }, `${part.name} 的构成随时间变化`);
        add('stacked_column', 75, { x: time.name, y: y.name, color: part.name, sort: 'none' }, '时间点少时用堆叠柱状图');
        add('percent_area', 82, { x: time.name, y: y.name, color: part.name, ...(part.distinct > 8 ? { topN: 8 } : {}) }, '只看占比、不看总量时，每个时间点都归一到 100%');
        break;
      }
      const other = fields.color && dimX && dimX !== part ? dimX : null;
      if (other) {
        add('percent_stacked_column', 90, { x: other.name, y: y.name, color: part.name, ...(part.distinct > 8 ? { topN: 8 } : {}) }, `每个 ${other.name} 内 ${part.name} 的占比，柱子都是 100%`);
        add('stacked_column', 72, { x: other.name, y: y.name, color: part.name }, '同时看总量时用普通堆叠柱');
        break;
      }
      if (part.distinct <= 6) {
        add('donut', 88, { x: part.name, y: y.name }, `${part.distinct} 个部分，环图看占比`);
        add('bar', 75, { x: part.name, y: y.name }, '需要精确比较大小时用条形图');
      } else {
        add('bar', 88, { x: part.name, y: y.name, topN: 20 }, `${part.distinct} 个部分，切片太多不适合饼图`);
        const parent = dims.find((d) => d !== part && d.distinct < part.distinct && d.distinct <= 8);
        add('treemap', part.distinct > 12 ? 90 : 72, { x: part.name, y: y.name, ...(parent ? { color: parent.name } : {}) },
          parent ? `${part.distinct} 个部分按 ${parent.name} 分组，面积表示占比` : `${part.distinct} 个部分，面积表示占比`);
        if (parent) add('sunburst', 76, { x: part.name, color: parent.name, y: y.name }, `内圈 ${parent.name}、外圈 ${part.name} 的两层占比`);
        if (!agg.aggregate && part.type === 'nominal') add('pareto', 78, { x: part.name, y: y.name }, `${part.distinct} 个部分按大小排序加累计占比线，看头部贡献`);
        if (part.distinct <= 16) add('rose', 70, { x: part.name, y: y.name }, '类别 6~16 个且大小差异明显时，玫瑰图同时看占比和排序');
        add('donut', 60, { x: part.name, y: y.name, topN: 5 }, '保留前 5 个，其余合并为"其他"');
      }
      break;
    }
    case 'distribution': {
      need(y, '分布需要一个数值字段');
      const g = fields.x ? fmap.get(fields.x) : dimX;
      const skew = y.stats.skew;
      if (g && g.type === 'nominal') {
        const per = profile.rowCount / g.distinct;
        add('boxplot', 90, { x: g.name, y: y.name, ...(g.distinct > 15 ? { topN: 15 } : {}) }, `按 ${g.name} 分组比较 ${y.name} 的分布`);
        if (per >= 30 && g.distinct <= 8) add('violin', 80, { x: g.name, y: y.name }, '每组样本够多，小提琴图能看出多峰和偏斜');
        if (profile.rowCount <= 600) add('beeswarm', 76, { x: g.name, y: y.name }, `共 ${profile.rowCount} 个样本，蜂群图每个点一个样本`);
        if (per >= 10) add('error_bar', 62, { x: g.name, y: y.name, sort: 'none' }, '只比较各组均值和 95% 置信区间');
        add('histogram', 65, { x: y.name }, '不分组，看整体分布');
      } else {
        add('histogram', 90, { x: y.name }, `${y.name} 的分布形态${skew > 2 ? `；偏度 ${skew}，长尾明显` : ''}`);
        add('boxplot', 68, { y: y.name, ...(skew > 2 ? { logY: true } : {}) }, '箱线图看中位数、四分位和离群值');
      }
      break;
    }
    case 'correlation': {
      const [a, b] = ys.length >= 2 ? ys : measuresAll;
      need(a && b, '相关需要两个数值字段');
      const col = fields.color ? fmap.get(fields.color) : dims.find((d) => d.distinct <= 9);
      if (profile.rowCount > 2000) add('density_heatmap', 88, { x: a.name, y: b.name }, `${profile.rowCount} 个点会重叠，用密度热力图看聚集区域`);
      const nums = ys.length >= 3 ? ys : measuresAll;
      const third = nums.find((f) => f !== a && f !== b);
      if (third && third.stats.min >= 0 && profile.rowCount <= 300) {
        const lab = dims.find((d) => d.distinct === profile.rowCount);
        add('bubble', 84, { x: a.name, y: b.name, size: third.name, ...(col && col !== lab ? { color: col.name } : {}), ...(lab ? { label: lab.name } : {}) },
          `第三个数值 ${third.name} 用气泡面积表示`);
      }
      if (nums.length >= 3) add('parallel', 70, { dims: nums.slice(0, 8).map((f) => f.name), ...(col ? { color: col.name } : {}) }, `${Math.min(8, nums.length)} 个数值字段一起看，平行坐标`);
      add('scatter', profile.rowCount > 2000 ? 80 : 92, { x: a.name, y: b.name, ...(col ? { color: col.name } : {}) },
        `${a.name} 与 ${b.name} 的关系${profile.rowCount > 5000 ? '；点数多，注意重叠' : ''}`);
      break;
    }
    case 'crosstab': {
      need(dimX && dimColor, '交叉需要两个类别字段');
      add('heatmap', 90, { x: dimX.name, y: dimColor.name, sort: 'none', ...(y ? { value: y.name } : { aggregate: 'count' }) }, `${dimX.name} × ${dimColor.name} 的矩阵，保持数据中的类别顺序`);
      if (dimColor.distinct <= 6) add('grouped_column', 70, { x: dimX.name, y: y?.name, color: dimColor.name }, '分组少时也可以用分组柱状图');
      break;
    }
    case 'flow': {
      const s = fields.x ? fmap.get(fields.x) : dimsInOrder[0];
      const t = fields.color ? fmap.get(fields.color) : dimsInOrder.find((d) => d !== s);
      need(s && t && y, '流向需要来源、去向两个类别字段和一个数值字段');
      need(y.stats.min >= 0, '流向的数值不能为负');
      add('sankey', 92, { source: s.name, target: t.name, value: y.name }, `${s.name} → ${t.name} 的 ${y.name} 分配；同一列节点出现在两侧时会形成多级流向`);
      add('heatmap', 62, { x: t.name, y: s.name, value: y.name, sort: 'none' }, '只看来源 × 去向的数量矩阵');
      break;
    }
    case 'funnel': {
      const x = fields.x ? fmap.get(fields.x) : dimsInOrder[0];
      need(x && y, '转化需要一个阶段字段和一个数值字段');
      add('funnel', 92, { x: x.name, y: y.name }, `${x.distinct} 个阶段按数据顺序逐级转化，标签是相对首阶段的比例`);
      add('column', 62, { x: x.name, y: y.name, sort: 'none' }, '阶段之间不是包含关系时用柱状图');
      break;
    }
    case 'breakdown': {
      const x = fields.x ? fmap.get(fields.x) : dimsInOrder[0];
      need(x && y, '拆解需要一个变化项字段和一个数值字段');
      const vals = [];
      const seenX = new Set();
      for (const r of rows) {
        const k = r[x.name];
        if (k == null || seenX.has(k)) continue;
        seenX.add(k);
        vals.push(Math.abs(parseNumber(r[y.name]) ?? 0));
      }
      const base = vals.length > 2 && vals[0] >= 2 * Math.max(...vals.slice(1));
      add('waterfall', 92, { x: x.name, y: y.name, ...(base ? { base: true } : {}) },
        base ? '第一行明显大于其余变化项，按期初值处理；末尾自动加合计' : '逐项累加的增减，末尾自动加合计');
      add('bar', 60, { x: x.name, y: y.name }, '只比较各项大小、不关心累计时用条形图');
      break;
    }
    case 'kpi': {
      need(y, 'KPI 需要一个数值字段');
      const aggregate = agg.aggregate ?? (profile.rowCount > 1 ? 'sum' : undefined);
      add('gauge', 92, { y: y.name, ...(aggregate ? { aggregate } : {}) },
        `${y.name}${profile.rowCount > 1 ? ` 按 ${aggregate} 汇总成一个值` : ''}，与满刻度对比${y.percent ? '（百分比满刻度为 100%）' : '；可用 max 指定目标值'}`);
      if (y.percent) add('liquid', 80, { y: y.name, ...(aggregate ? { aggregate } : {}) }, '比例指标也可以用水波图');
      if (time) add('line', 70, { x: time.name, y: y.name }, '看这个指标的走势');
      break;
    }
    case 'schedule': {
      const task = fields.x ? fmap.get(fields.x) : dimsInOrder[0];
      const [st, en] = times;
      need(task && st && en, '排期需要一个任务字段和两个时间字段（开始、结束）');
      const grp = fields.color ? fmap.get(fields.color) : dimsInOrder.find((d) => d !== task && d.distinct <= 10);
      add('gantt', 92, { x: task.name, start: st.name, end: en.name, ...(grp ? { color: grp.name } : {}) },
        `${task.name} 的起止时间${grp ? `，按 ${grp.name} 着色` : ''}；开始、结束字段按出现顺序猜测，反了请对调`);
      break;
    }
    case 'geo': {
      need(hasGeo, '地理需要经纬度字段（lon / lat）或能对上省市、国家名的地名字段');
      const yv = list(fields.y).length ? y : geoMeasures[0];
      const yy = yv ? { y: yv.name } : {};
      const what = yv ? yv.name : '行数';
      if (lons.length >= 2 && lats.length >= 2) {
        add('od_map', 92, { lon: lons[0].name, lat: lats[0].name, lon2: lons[1].name, lat2: lats[1].name, ...yy }, `两组经纬度当作起点、终点，画 ${what} 的流向`);
        break;
      }
      if (lons.length && lats.length) {
        const ll = { lon: lons[0].name, lat: lats[0].name };
        const track = dimsInOrder.find((d) => d.distinct >= 1 && d.distinct <= 50 && d.distinct < profile.rowCount / 5);
        if (time && track) add('geo_path', 92, { ...ll, series: track.name, x: time.name }, `按 ${track.name} 分组、按 ${time.name} 连线的轨迹`);
        const n = profile.rowCount;
        const col = fields.color ? fmap.get(fields.color) : dims.find((d) => d.distinct <= 8);
        if (n > 3000) {
          add('geo_hexbin', 88, { ...ll, ...yy, ...(yv ? { aggregate: 'mean' } : {}) }, `${n} 个点会互相压住，按六边形统计${yv ? ` ${yv.name} 均值` : '点数'}`);
          add('geo_heatmap', 82, { ...ll }, '只看哪里最密，用热力图');
          add('geo_grid', 76, { ...ll, ...yy }, '方格统计，可以和其他栅格数据对齐');
          add('geo_scatter', 66, { ...ll, ...(col ? { color: col.name } : {}) }, '每个点都画出来，看分布范围');
        } else {
          add('geo_scatter', 88, { ...ll, ...(col ? { color: col.name } : {}) }, `${n} 个点直接画在地图上${col ? `，按 ${col.name} 着色` : ''}`);
          if (yv) add('geo_bubble', 80, { ...ll, ...yy }, `气泡面积表示 ${yv.name}`);
          if (n > 300) add('geo_bubble', 74, { ...ll, cluster: true }, '按网格聚合成带计数的气泡');
        }
        break;
      }
      const [a, b] = places;
      if (a && b && a.map === b.map) {
        add('od_map', 92, { source: a.f.name, target: b.f.name, ...yy }, `${a.f.name} → ${b.f.name} 的 ${what} 流向，相同起止对会汇总`);
        add('choropleth', 60, { region: b.f.name, ...yy }, `只看各 ${b.f.name} 的总量`);
        break;
      }
      const reg = a.f.name;
      const fc = dimsInOrder.find((d) => d !== a.f && d.distinct >= 2 && d.distinct <= 4) ?? (time && time.stats.points <= 4 ? time : null);
      if (a.city) {
        add('geo_bubble', 90, { region: reg, ...yy }, `${reg} 是城市名，用城市中心点画气泡`);
        add('choropleth', 74, { region: reg, ...yy }, '汇总到省后填色');
      } else {
        add('choropleth', 90, { region: reg, ...yy }, `各 ${reg} 的 ${what}，颜色深浅表示大小`);
        if (a.map === 'china') add('tile_map', 78, { region: reg, ...yy }, '每省一样大的方格，京津沪不会看不见');
        add('geo_bubble', 68, { region: reg, ...yy }, '用气泡面积比较大小，比颜色深浅更好比较');
      }
      if (fc) add('map_facet', 86, { region: reg, ...yy, facet: fc.name }, `${fc.name} 有 ${fc.distinct ?? fc.stats.points} 个值，并排对比各期的地区分布`);
      break;
    }
    default:
      throw new Error('字段不足以推荐图表：至少需要一个数值字段或类别字段');
  }

  const ignored = profile.fields.filter((f) => f.role === 'id').map((f) => f.name);
  const candidates = c.sort((p, q) => q.score - p.score).slice(0, 3).map((x) => ({ ...x, spec: JSON.parse(JSON.stringify(x.spec)) }));
  // 没有用户标题时，给首选候选补一句结论式标题 + 洞察
  if (candidates[0] && !title) {
    const ins = conclude(rows, profile, candidates[0].spec);
    if (ins) { candidates[0].insight = ins; candidates[0].spec.title = ins.suggestedTitle; }
  }
  if (candidates[0]) {
    const insights = dataInsights(rows, profile, candidates[0].spec);
    if (insights.length) candidates[0].insights = insights;
  }
  const whyNot = whyNotList(profile, rows, candidates);
  const clarify = kind === 'auto' && candidates.length > 1 && Math.abs(candidates[0].score - candidates[1].score) <= 3
    ? {
      question: tr('自动判断有多个接近的推荐，请确认更想看哪一种？', 'Auto-detection found several close matches; which do you want?'),
      options: candidates.map((c) => ({ chart: c.chart, label: c.label, score: c.score })),
    }
    : undefined;
  return {
    intent: kind,
    candidates,
    ...(ignored.length ? { ignoredFields: ignored } : {}),
    ...(whyNot.length ? { whyNot } : {}),
    ...(clarify ? { clarify } : {}),
  };
}
