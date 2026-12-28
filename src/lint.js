// 出图前的规则检查：发现"能画但不好读"或"可能误导"的情况，给出改法。
// lintDetailed 返回 [{ code, message, fix }]，fix 是可直接合并进 spec 的补丁（无补丁时为 null）。
// message 跟随 CHART_LANG（zh / en）。lint 保持向后兼容，返回字符串数组。
import { tr } from './i18n.js';

function seriesMax(rows, role, key) {
  const m = new Map();
  for (const r of rows) m.set(r[role], Math.max(m.get(r[role]) ?? 0, Math.abs(r[key])));
  return m;
}

const enc = (p, role) => p.enc[role];

function hexRgb(hex) {
  const h = String(hex).trim();
  if (/^#[0-9a-f]{6}$/i.test(h)) return [0, 2, 4].map((i) => parseInt(h.slice(i + 1, i + 3), 16) / 255);
  if (/^#[0-9a-f]{3}$/i.test(h)) return [1, 2, 3].map((i) => parseInt(h[i] + h[i], 16) / 255);
  return null;
}
function luminance(hex) {
  const rgb = hexRgb(hex);
  if (!rgb) return null;
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
function contrastRatio(a, b) {
  const la = luminance(a), lb = luminance(b);
  if (la == null || lb == null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export function lintDetailed(p, { height } = {}) {
  const out = [];
  const add = (code, zh, en, fix) => out.push({ code, message: tr(zh, en), fix: fix ?? null });
  const { chart, rows, domains, spec } = p;

  if (!rows.length) {
    add('EMPTY', '没有可绘制的数据：检查字段名、过滤条件和空值', 'No data to plot: check field names, filters, and null values', null);
    return out;
  }

  if (chart === 'smallmultiples_line' && height) {
    const n = domains.facet?.length ?? 1;
    const per = (height - (spec.title ? 44 : 0)) / (n + 0.3);
    if (per < 65) {
      const need = Math.ceil(65 * (n + 0.3) + 44);
      add('SMALL_MULTIPLES_HEIGHT',
        `${n} 个分面每个只有约 ${Math.round(per)}px 高，刻度会重叠；调大 height（≥ ${need}）或调小 topN`,
        `${n} facets are only ~${Math.round(per)}px tall each; ticks will overlap. Increase height (≥ ${need}) or lower topN`,
        { height: need });
    }
  }

  if (spec.animate && chart !== 'od_map' && chart !== 'geo_path') add('ANIMATE_MISUSE', 'animate 只对 od_map / geo_path 生效，已忽略', 'animate only applies to od_map / geo_path; ignored', null);
  const nColor = domains.color?.length ?? 0;
  if ((chart === 'line' || chart === 'area') && enc(p, 'x')?.kind !== 'band') {
    const per = rows.length / Math.max(1, nColor);
    if (per < 2) add('LINE_SINGLE_POINT', '每个系列只有 1 个点，折线没有意义，改用 column / grouped_column', 'Each series has only 1 point; a line is meaningless. Use column / grouped_column', { chart: 'column' });
  }
  if ((chart === 'line' || (chart === 'area' && spec.stack === false) || chart === 'grouped_column') && nColor >= 2 && !spec.logY) {
    const m = [...seriesMax(rows, 'color', 'y').values()].filter((v) => v > 0);
    if (m.length >= 2) {
      const ratio = Math.max(...m) / Math.min(...m);
      if (ratio > 30) add('SERIES_SCALE', `系列峰值相差 ${Math.round(ratio)} 倍，小系列会贴在底部；改用 smallmultiples_line（纵轴独立）或 logY: true`, `Series peaks differ by ~${Math.round(ratio)}×; small series hug the baseline. Use smallmultiples_line (independent axes) or logY: true`, { chart: 'smallmultiples_line' });
    }
  }
  if (chart === 'line' && nColor > 8) add('LINE_TOO_MANY', `${nColor} 条线难以分辨，建议 topN ≤ 8 或 smallmultiples_line`, `${nColor} lines are hard to tell apart; use topN ≤ 8 or smallmultiples_line`, { topN: 8 });

  // 防误导：堆叠图含负值，正负抵消后高度/面积会误导
  if (chart === 'stacked_column' || (chart === 'area' && spec.stack !== false)) {
    if (rows.some((r) => Number.isFinite(r.y) && r.y < 0)) {
      add('NEGATIVE_STACK', '堆叠图里有负值，正负相加后高度会误导；改用 grouped_column，或对 area 设 stack: false', 'Stacked chart has negative values; positives and negatives cancel out and mislead. Use grouped_column, or set stack: false for area', chart === 'area' ? { stack: false } : { chart: 'grouped_column' });
    }
  }

  if (chart === 'column' || chart === 'grouped_column' || chart === 'stacked_column') {
    const xs = domains.x ?? [];
    const maxLen = Math.max(0, ...xs.map((v) => String(v).length));
    if (xs.length > 12 || (xs.length > 6 && maxLen > 6)) {
      if (chart === 'column') add('COLUMN_TOO_MANY', `横轴 ${xs.length} 个类别、最长 ${maxLen} 字，标签会挤在一起，改用 bar`, `X axis has ${xs.length} categories (longest ${maxLen} chars); labels will crowd. Use bar`, { chart: 'bar' });
      else add('COLUMN_TOO_MANY', `横轴 ${xs.length} 个类别、最长 ${maxLen} 字，标签会挤在一起；交换 x 与 color、调小 topN，或改用 heatmap`, `X axis has ${xs.length} categories (longest ${maxLen} chars); labels will crowd. Swap x and color, lower topN, or use heatmap`, { topN: 8 });
    }
  }
  if (chart === 'pie' || chart === 'donut') {
    const total = rows.reduce((s, r) => s + r.y, 0);
    const small = rows.filter((r) => total && r.y / total < 0.02).length;
    if (small) add('PIE_SMALL_SLICE', `${small} 个切片占比 < 2%，标签会重叠；可调小 topN 或改用 bar`, `${small} slices are < 2%; labels will overlap. Lower topN or use bar`, { topN: 5 });
  }
  if (chart === 'scatter' && rows.length > 5000) add('SCATTER_DENSE', `${rows.length} 个点会严重重叠，可以抽样，或者把两个数值分箱后用 heatmap`, `${rows.length} points will overlap heavily; sample, or bin both values and use heatmap`, null);
  if (chart === 'heatmap' && rows.length > 3000) add('HEATMAP_DENSE', `${rows.length} 个格子太密，建议降低横轴粒度或 topN`, `${rows.length} cells are too dense; reduce x granularity or topN`, { topN: 20 });
  if (chart === 'funnel') {
    const i = rows.findIndex((r, k) => k > 0 && r.y > rows[k - 1].y);
    if (i > 0) add('FUNNEL_ORDER', `"${rows[i].x}" 比上一阶段大，漏斗应逐级递减；检查阶段顺序，或改用 column`, `"${rows[i].x}" is larger than the previous stage; funnels should decrease. Check stage order or use column`, null);
  }
  if (chart === 'radar') {
    if ((domains.x?.length ?? 0) < 3) add('RADAR_MIN', '雷达图至少需要 3 个指标，改用 grouped_column', 'A radar chart needs at least 3 metrics; use grouped_column', { chart: 'grouped_column' });
    if ((domains.color?.length ?? 0) > 5) add('RADAR_MAX', '对比对象超过 5 个，多边形互相遮挡；调小 topN 或改用 heatmap', 'More than 5 objects overlap; lower topN or use heatmap', { topN: 5 });
  }
  if (chart === 'rose' && (domains.x?.length ?? 0) < 4) add('ROSE_MIN', '类别少于 4 个，玫瑰图不如 pie / donut 直观', 'Fewer than 4 categories; pie / donut is clearer than rose', { chart: 'pie' });
  if (chart === 'gauge' && p.gauge.value > p.gauge.max) add('GAUGE_OVER', `指标值 ${p.gauge.value} 超过满刻度 ${p.gauge.max}，调大 max`, `Value ${p.gauge.value} exceeds the full scale ${p.gauge.max}; increase max`, { max: p.gauge.value });
  if (chart === 'boxplot') {
    const per = rows.length / Math.max(1, domains.x?.length ?? 1);
    if (per < 5) add('BOXPLOT_SMALL', '每组样本少于 5 个，箱线图不稳定，改用 scatter 或直接列出数值', 'Fewer than 5 samples per group; boxplot is unstable. Use scatter or list values', null);
  }
  if (chart === 'pareto' && (domains.x?.length ?? 0) < 5) add('PARETO_MIN', '类别少于 5 个，帕累托图的累计线没有信息量，改用 column 或 donut', 'Fewer than 5 categories; the cumulative line adds little. Use column or donut', { chart: 'column' });
  if (chart === 'lollipop' && (domains.x?.length ?? 0) < 6) add('LOLLIPOP_MIN', '类别少于 6 个，柱状图更直观', 'Fewer than 6 categories; a bar chart is clearer', { chart: 'column' });
  if (chart === 'bump' && (domains.color?.length ?? 0) > 10) add('BUMP_MAX', `${domains.color.length} 个对象的排名线会互相缠绕，调小 topN（≤ 10）`, `${domains.color.length} objects make ranking lines tangled; lower topN (≤ 10)`, { topN: 10 });
  if (chart === 'calendar_heatmap') {
    const days = new Set(rows.map((r) => r.date)).size;
    if (days < 28) add('CALENDAR_SHORT', `只有 ${days} 天，日历热力图看不出星期规律，改用 line 或 column`, `Only ${days} days; weekly patterns won't show. Use line or column`, { chart: 'line' });
  }
  if (chart === 'bubble' && rows.length > 60) add('BUBBLE_DENSE', `${rows.length} 个气泡会互相遮挡，调小 topN 或改用 scatter`, `${rows.length} bubbles overlap; lower topN or use scatter`, { topN: 30 });
  if ((chart === 'percent_stacked_column' || chart === 'percent_area') && (domains.color?.length ?? 0) > 8) add('PERCENT_MAX', '构成分组超过 8 个，小块难以分辨，调小 topN', 'More than 8 groups; small segments are hard to read. Lower topN', { topN: 8 });
  if (chart === 'choropleth' || chart === 'map_facet' || chart === 'tile_map') {
    const v = rows.map((r) => r.y).sort((a, b) => a - b);
    const med = v[v.length >> 1];
    if (!spec.classify && v.length >= 8 && med > 0 && v.at(-1) / med > 8) add('CHOROPLETH_SKEW', `最大值是中位数的 ${Math.round(v.at(-1) / med)} 倍，多数地区颜色会很浅；可传 classify: "quantile" 按分位数分档`, `Max is ${Math.round(v.at(-1) / med)}× the median, so most regions look pale; pass classify: "quantile"`, { classify: 'quantile' });
  }
  if (chart === 'map_facet' && (domains.facet?.length ?? 0) < 2) add('MAP_FACET_ONE', '只有 1 个分面，改用 choropleth', 'Only 1 facet; use choropleth', { chart: 'choropleth' });
  if (chart === 'map_facet' && height) {
    const n = domains.facet?.length ?? 1;
    const rowsN = n === 4 ? 2 : 1;
    const per = (height - (spec.title ? 44 : 0) - rowsN * 22 - 64) / rowsN;
    if (per < 140) {
      const need = Math.ceil(140 * rowsN + rowsN * 22 + 64 + 44);
      add('MAP_FACET_HEIGHT', `${n} 张地图每张只有约 ${Math.round(per)}px 高，看不清各省颜色；调大 height（≥ ${need}）或用 topN 减少分面`, `${n} maps are ~${Math.round(per)}px tall each; region colors are unclear. Increase height (≥ ${need}) or reduce facets with topN`, { height: need });
    }
  }
  if (chart === 'geo_scatter' && rows.length > 5000) add('GEO_SCATTER_DENSE', `${rows.length} 个点会互相压住，改用 geo_hexbin 或 geo_heatmap`, `${rows.length} points overlap; use geo_hexbin or geo_heatmap`, { chart: 'geo_hexbin' });
  if (chart === 'geo_bubble' && rows.length > 150 && !spec.cluster) add('GEO_BUBBLE_DENSE', `${rows.length} 个气泡会互相遮挡，传 cluster: true 按网格聚合`, `${rows.length} bubbles overlap; pass cluster: true to aggregate`, { cluster: true });

  const supportsAnnotate = ['line', 'step_line', 'area'].includes(chart);
  if (Array.isArray(spec.referenceLines) && !supportsAnnotate && spec.referenceLines.length) add('ANNOTATE_UNSUPPORTED', 'referenceLines 目前只支持 line / area / step_line，已忽略', 'referenceLines currently supports only line / area / step_line; ignored', null);
  const annotationOpts = ['annotatePeak', 'annotateValley', 'annotateOutliers', 'trendline'].filter((k) => spec[k]);
  for (const k of annotationOpts) {
    if (!supportsAnnotate) add('ANNOTATE_UNSUPPORTED', `${k} 目前只支持 line / area / step_line，已忽略`, `${k} currently supports only line / area / step_line; ignored`, null);
    else if ((domains.color?.length ?? 0) > 0) add('ANNOTATE_MULTI', `${k} 只支持单系列，多系列时已忽略`, `${k} only works on a single series; ignored for multiple series`, null);
  }
  if (spec.trendline != null && !['mean', 'linear'].includes(spec.trendline)) add('TRENDLINE_INVALID', 'trendline 只能是 mean | linear，已忽略', 'trendline must be mean | linear; ignored', null);

  // 防误导：截断的非零数值轴（柱状 / 面积图）
  if (spec.yMin != null && spec.yMin > 0 && ['column', 'bar', 'grouped_column', 'stacked_column', 'percent_stacked_column', 'area', 'percent_area'].includes(chart)) {
    add('TRUNCATED_AXIS', `数值轴从 ${spec.yMin} 开始（不是 0），柱高/面积的比例会被夸大；改用 yMin: 0 或改用 line`, `Value axis starts at ${spec.yMin} instead of 0; bar/area proportions are exaggerated. Use yMin: 0 or a line chart`, { yMin: 0 });
  }

  // 防误导：百分比字段做堆叠，正负或百分比相加后高度不再有意义
  if ((chart === 'stacked_column' || (chart === 'area' && spec.stack !== false)) && p.measureProfiles?.some((m) => m?.percent)) {
    add('PERCENT_STACK', '百分比字段做了堆叠，多段相加会超过 100%；改用 grouped_column，或 area 设 stack: false', 'Stacking percentage fields adds up past 100%; use grouped_column, or set stack: false for area', chart === 'area' ? { stack: false } : { chart: 'grouped_column' });
  }

  // 防误导：双轴量纲相同或量级接近时，双轴只会制造虚假差异
  if (chart === 'dual_axis' && p.enc?.y && p.enc?.y2) {
    const py = p.enc.y.percent, py2 = p.enc.y2.percent;
    let misuse = py === py2;
    if (!misuse && p.rows?.length) {
      const a = Math.max(...p.rows.map((r) => Math.abs(r.y ?? 0)));
      const b = Math.max(...p.rows.map((r) => Math.abs(r.y2 ?? 0)));
      if (a > 0 && b > 0 && Math.max(a / b, b / a) <= 3) misuse = true;
    }
    if (misuse) add('DUAL_AXIS_MISUSE', '两根纵轴量纲相同或量级接近，容易把无关的起伏看成相关；改用单轴 line 或分开画两张图', 'Both axes share the same unit or similar magnitude, which can imply a false correlation; use a single-axis line or split into two charts', null);
  }

  // 可访问性：自定义颜色与背景对比度过低
  if (spec.colorMap && typeof spec.colorMap === 'object') {
    const bg = spec.theme === 'dark' ? '#16181d' : '#ffffff';
    const low = Object.entries(spec.colorMap).filter(([, c]) => {
      const r = contrastRatio(c, bg);
      return r != null && r < 3;
    });
    if (low.length) add('COLOR_CONTRAST', `colorMap 里 ${low.length} 个颜色与背景对比度低于 3:1（如 ${low[0][0]} → ${low[0][1]}），文字/小色块可能看不清`, `${low.length} colorMap color(s) have < 3:1 contrast against the background (e.g. ${low[0][0]} → ${low[0][1]}); labels or small marks may be hard to read`, null);
  }

  return out;
}

export function lint(p, opts) {
  return lintDetailed(p, opts).map((i) => i.message);
}
