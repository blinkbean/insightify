// 把 prepare() 的结果转成 G2 v5 spec。函数位置用 "__fn:<名字>" 占位，保证 spec 可以 JSON 序列化。
import { geoToG2 } from './geospec.js';
import { applyTheme, THEMES } from './darkmode.js';
import { colorRange, FONT_FAMILY, SEQUENTIAL, PALETTE } from './theme.js';
import { NUMBER_FORMATS as FORMAT_NAMES, TIME_FORMAT, FORMATTERS } from './formatters.js';

const timeFmt = (info) => {
  if (info?.kind !== 'time') return undefined;
  const sub = info.granularity === 'hour' || info.granularity === 'minute';
  if (sub && info.span != null && info.span < 86400e3) return '__fn:thm'; // 一天之内只显示时分
  return `__fn:${TIME_FORMAT[info.granularity] ?? 'tday'}`;
};

// 漏斗用的同色系渐变：深蓝 → 浅蓝
function shades(n) {
  // 起点不用 #1d4fa8：那个颜色在暗色换色表里，会单独变亮，和其余几档对不上
  const a = [0x22, 0x55, 0xb0];
  const b = [0x8f, 0xb8, 0xec];
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : i / (n - 1);
    return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * t).toString(16).padStart(2, '0')).join('');
  });
}

function maxAbs(rows, key) {
  let m = 0;
  for (const r of rows) { const v = Math.abs(r[key] ?? 0); if (v > m) m = v; }
  return m;
}

// 参考线 / 峰值注释：只用于 line / step_line / area（它们的 spec 是 view + children，追加 mark 较安全）。
function xExtent(p) {
  const { enc, domains, rows } = p;
  if (enc.x?.kind === 'band' || enc.x?.kind === 'point') {
    const d = domains.x ?? [...new Set(rows.map((r) => r.x))];
    return d.length ? [d[0], d[d.length - 1]] : null;
  }
  let a = Infinity, b = -Infinity;
  for (const r of rows) if (typeof r.x === 'number') { if (r.x < a) a = r.x; if (r.x > b) b = r.x; }
  return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
}

function refLineMarks(p, ys, { color = '#d64545', dash = [4, 4] } = {}) {
  const ext = xExtent(p);
  if (!ext) return [];
  return ys.map((y) => ({
    type: 'line', data: [{ x: ext[0], y }, { x: ext[1], y }], encode: { x: 'x', y: 'y' },
    style: { stroke: color, lineDash: dash, lineWidth: 1 }, tooltip: false,
  }));
}

function pointMarks(row, label, { color = '#d64545', dy = -12 } = {}) {
  const marks = [
    { type: 'point', data: [{ x: row.x, y: row.y }], encode: { x: 'x', y: 'y' }, style: { fill: color, stroke: '#fff', lineWidth: 1, r: 3 }, tooltip: false },
  ];
  if (label != null) {
    marks.push({
      type: 'text', data: [{ x: row.x, y: row.y, __t: label }], encode: { x: 'x', y: 'y', text: '__t' },
      style: { fill: color, dy, fontSize: 11, textAlign: 'center' }, tooltip: false,
    });
  }
  return marks;
}

const shortNum = (v) => String(Math.round(v * 100) / 100);

function peakMarks(p) {
  let peak = null;
  for (const r of p.rows) if (Number.isFinite(r.y) && (!peak || r.y > peak.y)) peak = r;
  if (!peak) return [];
  return pointMarks(peak, shortNum(peak.y), { color: '#d64545', dy: -12 });
}

function valleyMarks(p) {
  let low = null;
  for (const r of p.rows) if (Number.isFinite(r.y) && (!low || r.y < low.y)) low = r;
  if (!low) return [];
  return pointMarks(low, shortNum(low.y), { color: '#2f6fdf', dy: 16 });
}

function iqrBounds(vals) {
  if (vals.length < 4) return null;
  const s = [...vals].sort((a, b) => a - b);
  const q = (k) => s[Math.min(s.length - 1, Math.floor(k * (s.length - 1)))];
  const q1 = q(0.25), q3 = q(0.75), iqr = q3 - q1;
  if (!(iqr > 0)) return null;
  return [q1 - 1.5 * iqr, q3 + 1.5 * iqr];
}

function outlierMarks(p) {
  const vals = p.rows.map((r) => r.y).filter(Number.isFinite);
  const bounds = iqrBounds(vals);
  if (!bounds) return [];
  const [lo, hi] = bounds;
  const out = p.rows.filter((r) => Number.isFinite(r.y) && (r.y < lo || r.y > hi));
  if (!out.length) return [];
  const marks = out.map((r) => ({
    type: 'point', data: [{ x: r.x, y: r.y }], encode: { x: 'x', y: 'y' },
    style: { fill: '#fff', stroke: '#d64545', lineWidth: 1.5, r: 3.5 }, tooltip: false,
  }));
  if (out.length <= 8) {
    for (const r of out) marks.push({
      type: 'text', data: [{ x: r.x, y: r.y, __t: shortNum(r.y) }], encode: { x: 'x', y: 'y', text: '__t' },
      style: { fill: '#d64545', dy: -12, fontSize: 11, textAlign: 'center' }, tooltip: false,
    });
  }
  return marks;
}

function trendlineMarks(p, kind) {
  const pts = [];
  for (const r of p.rows) {
    if (!Number.isFinite(r.y)) continue;
    const x = typeof r.x === 'number' ? r.x : null;
    pts.push({ x, y: r.y });
  }
  if (!pts.length) return [];
  const meanY = pts.reduce((s, v) => s + v.y, 0) / pts.length;
  if (kind === 'mean') return refLineMarks(p, [meanY], { color: '#7d55c7', dash: [6, 4] });
  const xy = pts.filter((v) => v.x != null);
  if (xy.length < 2) return [];
  const mx = xy.reduce((s, v) => s + v.x, 0) / xy.length;
  const my = xy.reduce((s, v) => s + v.y, 0) / xy.length;
  let num = 0, den = 0;
  for (const v of xy) { num += (v.x - mx) * (v.y - my); den += (v.x - mx) ** 2; }
  if (!(den > 0)) return [];
  const slope = num / den;
  const intercept = my - slope * mx;
  const ext = xExtent(p);
  if (!ext || !Number.isFinite(slope)) return [];
  const line = [{ x: ext[0], y: slope * ext[0] + intercept }, { x: ext[1], y: slope * ext[1] + intercept }];
  return [{
    type: 'line', data: line, encode: { x: 'x', y: 'y' },
    style: { stroke: '#7d55c7', lineDash: [6, 4], lineWidth: 1 }, tooltip: false,
  }];
}

function annotationMarks(p) {
  const { chart, spec } = p;
  if (!['line', 'step_line', 'area'].includes(chart)) return [];
  const marks = [];
  if (Array.isArray(spec.referenceLines)) marks.push(...refLineMarks(p, spec.referenceLines.filter((v) => Number.isFinite(v))));
  if (p.domains.color) return marks;
  if (spec.annotatePeak) marks.push(...peakMarks(p));
  if (spec.annotateValley) marks.push(...valleyMarks(p));
  if (spec.annotateOutliers) marks.push(...outlierMarks(p));
  if (spec.trendline === 'mean' || spec.trendline === 'linear') marks.push(...trendlineMarks(p, spec.trendline));
  return marks;
}

export function pickFormat(p) {
  const f = p.spec.yFormat ?? 'auto';
  if (f !== 'auto') {
    if (!FORMAT_NAMES.includes(f)) throw new Error(`yFormat 只能是 auto | ${FORMAT_NAMES.join(' | ')}`);
    return f;
  }
  if (p.measureProfiles.some((m) => m?.percent)) return 'percent';
  const key = { histogram: 'count', waterfall: 'end' }[p.chart] ?? p.def.measure;
  return maxAbs(p.rows, key) >= 1e5 ? 'compact' : 'number';
}

export function defaultHeight(p) {
  const n = (role) => p.domains[role]?.length ?? 1;
  switch (p.chart) {
    case 'smallmultiples_line': return Math.max(240, n('facet') * 80 + 60);
    case 'sparkline': return Math.max(200, n('facet') * 44 + 60);
    case 'lollipop': return Math.max(220, n('x') * 22 + 90);
    case 'gantt': return Math.max(220, n('x') * 28 + 100);
    case 'calendar_heatmap': return 260;
    case 'bar': return Math.max(220, n('x') * (p.domains.color ? 12 * n('color') + 8 : 22) + 90);
    case 'heatmap': return Math.max(240, Math.min(1200, n('y') * 22 + 120));
    case 'treemap':
    case 'sankey': return 360;
    case 'gauge': return 260;
    default: return 320;
  }
}

function scaleFor(info, domain) {
  if (!info) return undefined;
  if (info.kind === 'time') return { type: 'time' };
  if (info.kind === 'band') return { type: 'band', domain, padding: 0.3 };
  if (info.kind === 'point') return { type: 'point', domain };
  return { type: 'linear', nice: true };
}

const clean = (o) => JSON.parse(JSON.stringify(o));
const sum = (a) => a.reduce((s, x) => s + x, 0);
const constFn = (v) => `__const:${JSON.stringify(v)}`;
const DENSITY_GRADIENT = [[0, '#eef4fc'], [0.35, '#9cc3ee'], [0.7, '#3f7fd6'], [1, '#163f8c']];

// 与白色混合，t 越大越浅
function lighten(hex, t) {
  const n = hex.replace('#', '');
  return '#' + [0, 2, 4].map((i) => {
    const v = parseInt(n.slice(i, i + 2), 16);
    return Math.round(v + (255 - v) * t).toString(16).padStart(2, '0');
  }).join('');
}

// spaceFlex 的子 view 不画 title：用一个只含 text mark 的 view 代替标题（常量 style，clean() 会丢掉函数）
export function titleView(spec) {
  const titleH = spec.title ? (spec.subtitle ? 64 : 44) : 0;
  if (!titleH) return { titleH: 0 };
  const line = (text, y, fontSize, fontWeight, fill) => ({
    type: 'text', style: { text, x: 16, y, textAlign: 'left', textBaseline: 'middle', fontSize, fontWeight, fill },
    tooltip: false,
  });
  const marks = [line(spec.title, 20, 16, 'bold', '#1d2129')];
  if (spec.subtitle) marks.push(line(spec.subtitle, 44, 12, 'normal', '#86909c'));
  return { titleH, view: { type: 'view', padding: 0, axis: false, legend: false, children: marks } };
}

function toG2Base(p, { width = 640, height, fontFamily = FONT_FAMILY } = {}) {
  const { chart, rows, enc, domains, spec } = p;
  if (p.def.geo) return geoToG2(p, { width: spec.width ?? width, height: spec.height ?? height, fontFamily, fmtName: pickFormat(p) });
  const fmt = `__fn:${pickFormat(p)}`;
  const W = spec.width ?? width;
  const H = spec.height ?? height ?? defaultHeight(p);
  const color = domains.color
    ? { domain: domains.color, range: colorRange(domains.color, spec.colorMap) }
    : undefined;
  const yScale = {
    nice: true,
    ...(spec.logY ? { type: 'log' } : {}),
    ...(spec.yMin != null ? { min: spec.yMin } : {}),
    ...(spec.yMax != null ? { max: spec.yMax } : {}),
  };
  const tooltip = {
    title: enc.x?.kind === 'time' ? '__xl' : 'x',
    items: [{ channel: 'y', valueFormatter: fmt }],
  };
  const top = {
    width: W,
    height: H,
    theme: { type: 'light', fontFamily },
    title: spec.title ? { title: spec.title, subtitle: spec.subtitle } : undefined,
  };
  const legend = color ? { color: { title: false, position: 'top' } } : false;
  const axis = {
    x: { title: enc.x?.title, labelAutoHide: true, labelAutoRotate: false, labelFormatter: timeFmt(enc.x) },
    y: { title: enc.y?.title, labelFormatter: fmt },
  };
  const encXY = { x: 'x', y: 'y', ...(color ? { color: 'color' } : {}) };

  switch (chart) {
    case 'line':
    case 'step_line':
    case 'area': {
      const perSeries = rows.length / (domains.color?.length ?? 1);
      const stacked = chart === 'area' && color && spec.stack !== false;
      const children = [];
      if (chart === 'area') {
        children.push({
          type: 'area',
          ...(spec.smooth ? { encode: { shape: 'smooth' } } : {}),
          ...(stacked ? { transform: [{ type: 'stackY' }] } : {}),
          style: { fillOpacity: stacked ? 0.85 : 0.18 },
          tooltip: stacked ? tooltip : false,
        });
      }
      if (!stacked) {
        const lineShape = chart === 'step_line' ? 'hv' : spec.smooth ? 'smooth' : undefined;
        children.push({ type: 'line', ...(lineShape ? { encode: { shape: lineShape } } : {}), style: { lineWidth: 2 }, tooltip });
        if (perSeries <= 24) children.push({ type: 'point', encode: { shape: 'point', size: 2.5 }, tooltip: false });
        children.push(...annotationMarks(p));
      }
      return clean({
        ...top, type: 'view', data: rows, encode: encXY,
        scale: { x: scaleFor(enc.x, domains.x), y: yScale, color }, axis, legend, children,
      });
    }

    case 'smallmultiples_line': {
      // 每个系列一个独立 view，纵轴各自缩放；横轴共用同一值域，只在最后一行显示刻度。
      const facets = domains.facet;
      const colors = colorRange(facets, spec.colorMap);
      const last = facets.length - 1;
      const xScale = scaleFor(enc.x, domains.x);
      if (enc.x?.kind === 'time' || enc.x?.kind === 'linear') {
        const xs = rows.map((r) => r.x);
        xScale.domain = [Math.min(...xs), Math.max(...xs)];
        xScale.nice = false;
      }
      const children = facets.map((f, i) => {
        const data = rows.filter((r) => r.facet === f);
        const marks = [{ type: 'line', ...(spec.smooth ? { encode: { shape: 'smooth' } } : {}), style: { lineWidth: 1.8, stroke: colors[i] }, tooltip }];
        if (data.length <= 24) {
          marks.push({ type: 'point', encode: { shape: 'point', size: 2 }, style: { fill: colors[i], stroke: colors[i] }, tooltip: false });
        }
        return {
          type: 'view', data, encode: { x: 'x', y: 'y' },
          scale: { x: xScale, y: { ...yScale } },
          paddingLeft: 96, paddingRight: 24, paddingTop: 12, paddingBottom: i === last ? 36 : 6,
          axis: {
            x: i === last
              ? { title: false, labelAutoHide: true, labelAutoRotate: false, labelFormatter: timeFmt(enc.x) }
              : { label: false, tick: false, title: false },
            y: { title: f, titleFill: colors[i], titleFontWeight: 'bold', labelFormatter: fmt, tickCount: 2, labelAutoHide: true },
          },
          children: marks,
        };
      });
      // spaceFlex 的子 view 不画 title，用一行 text mark 代替标题
      const H0 = top.height;
      const { titleH, view } = titleView(spec);
      if (view) children.unshift(view);
      const unit = (H0 - titleH) / (facets.length + 0.3);
      return clean({
        ...top, title: undefined, type: 'spaceFlex', direction: 'col',
        ratio: [...(titleH ? [titleH] : []), ...facets.map((_, i) => unit * (i === last ? 1.3 : 1))],
        children,
      });
    }

    case 'column':
    case 'bar':
    case 'grouped_column':
    case 'stacked_column': {
      const transform =
        chart === 'grouped_column' ? [{ type: 'dodgeX' }] : chart === 'stacked_column' ? [{ type: 'stackY' }] : [];
      const single = !color;
      const labels =
        single && (domains.x?.length ?? 0) <= 20
          ? [chart === 'bar'
            ? { text: 'y', formatter: fmt, position: 'right', dx: 6, style: { fontSize: 11, fill: '#5a6270', textAlign: 'start' } }
            : { text: 'y', formatter: fmt, position: 'top', dy: -4, style: { fontSize: 11, fill: '#5a6270' } }]
          : undefined;
      return clean({
        ...top, type: 'interval', data: rows, encode: encXY, transform,
        scale: { x: scaleFor(enc.x, domains.x), y: yScale, color: color ?? undefined },
        ...(chart === 'bar' ? { coordinate: { transform: [{ type: 'transpose' }] } } : {}),
        style: single ? { fill: '#2f6fdf', maxWidth: 48 } : { maxWidth: 48 },
        ...(chart === 'bar' && labels ? { paddingRight: 64 } : {}),
        axis: chart === 'bar' ? { x: { title: false }, y: axis.y } : axis,
        legend, labels, tooltip,
      });
    }

    case 'pie':
    case 'donut': {
      const pcolor = { domain: domains.x, range: colorRange(domains.x, spec.colorMap) };
      return clean({
        ...top, type: 'interval', data: rows,
        encode: { y: 'y', color: 'x' },
        transform: [{ type: 'stackY' }],
        coordinate: { type: 'theta', outerRadius: 0.78, ...(chart === 'donut' ? { innerRadius: 0.55 } : {}) },
        scale: { color: pcolor },
        style: { stroke: '#fff', lineWidth: 1 },
        labels: [{ text: '__label', position: 'outside', connector: true, style: { fontSize: 12 } }],
        legend: false,
        tooltip: { title: 'x', items: [{ channel: 'y', valueFormatter: fmt }] },
      });
    }

    case 'histogram':
      return clean({
        ...top, type: 'rect', data: rows.map((r) => ({ ...r, y0: 0 })),
        encode: { x: 'x0', x1: 'x1', y: 'count', y1: 'y0' },
        scale: { x: { type: 'linear', nice: false }, y: { nice: true } },
        style: { fill: '#2f6fdf', stroke: '#fff', lineWidth: 0.5 },
        axis: { x: { title: enc.x.title, labelFormatter: fmt }, y: { title: enc.y.title } },
        tooltip: { title: false, items: [{ field: 'x0', name: '起', valueFormatter: fmt }, { field: 'x1', name: '止', valueFormatter: fmt }, { field: 'count', name: '行数' }] },
      });

    case 'boxplot':
      return clean({
        ...top, type: 'boxplot', data: rows,
        encode: { ...(enc.x ? { x: 'x', color: 'x' } : {}), y: 'y' },
        scale: { ...(enc.x ? { x: { domain: domains.x, paddingInner: 0.5 } } : {}), y: yScale, color: enc.x ? { range: ['#2f6fdf'] } : undefined },
        style: { boxFill: '#2f6fdf', boxFillOpacity: 0.25, stroke: '#2f6fdf', pointStroke: '#2f6fdf' },
        axis: { x: { title: enc.x?.title ?? false, labelAutoHide: true }, y: axis.y },
        legend: false,
      });

    case 'scatter':
      return clean({
        ...top, type: 'point', data: rows,
        encode: { x: 'x', y: 'y', shape: 'point', ...(color ? { color: 'color' } : {}), ...(enc.size ? { size: 'size' } : {}) },
        scale: { x: { nice: true }, y: yScale, color, ...(enc.size ? { size: { range: [2, 16] } } : { }) },
        style: { fillOpacity: rows.length > 2000 ? 0.35 : 0.65, ...(color ? {} : { fill: '#2f6fdf' }), lineWidth: 0 },
        axis: { x: { title: enc.x.title }, y: axis.y },
        legend, tooltip: { title: false, items: [{ channel: 'x', name: enc.x.title }, { channel: 'y', name: enc.y.title, valueFormatter: fmt }] },
      });

    case 'heatmap':
      return clean({
        ...top, type: 'cell', data: rows,
        encode: { x: 'x', y: 'y', color: 'value' },
        scale: {
          x: { type: 'band', domain: domains.x }, y: { type: 'band', domain: domains.y },
          color: { type: 'linear', range: SEQUENTIAL, nice: false },
        },
        style: { inset: 0.5 },
        axis: { x: { title: enc.x.title, labelAutoHide: true }, y: { title: enc.y.title } },
        legend: { color: { title: enc.value.title, labelFormatter: fmt, position: 'top', length: 240 } },
        labels: rows.length <= 150
          ? [{ text: 'value', formatter: fmt, style: { fontSize: 10 }, transform: [{ type: 'contrastReverse' }] }]
          : undefined,
        tooltip: { title: 'x', items: [{ channel: 'y', name: enc.y.title }, { channel: 'color', name: enc.value.title, valueFormatter: fmt }] },
      });

    case 'radar':
      return clean({
        ...top, type: 'view', data: rows, encode: encXY,
        coordinate: { type: 'polar', outerRadius: 0.8 },
        scale: { x: { domain: domains.x, padding: 0.5, align: 0 }, y: { domainMin: 0, nice: true, tickCount: 4 }, color },
        axis: {
          x: { grid: true, gridLineWidth: 1, gridLineDash: [0, 0], tick: false, title: false },
          y: { zIndex: 1, title: false, gridConnect: 'line', gridLineWidth: 1, gridLineDash: [0, 0], labelFormatter: fmt },
        },
        legend,
        children: [
          { type: 'area', style: { fillOpacity: 0.12 }, tooltip: false },
          { type: 'line', style: { lineWidth: 2 }, tooltip: { title: 'x', items: [{ channel: 'y', valueFormatter: fmt }] } },
          { type: 'point', encode: { shape: 'point', size: 2.5 }, tooltip: false },
        ],
      });

    case 'rose': {
      const rcolor = { domain: domains.x, range: colorRange(domains.x, spec.colorMap) };
      return clean({
        ...top, type: 'interval', data: rows,
        encode: { x: 'x', y: 'y', color: 'x' },
        coordinate: { type: 'polar', outerRadius: 0.85 },
        scale: { x: { domain: domains.x, padding: 0.04 }, y: { type: 'sqrt', nice: true }, color: rcolor },
        style: { stroke: '#fff', lineWidth: 1 },
        axis: false,
        legend: false,
        labels: [{ text: 'x', position: 'outside', style: { fontSize: 11, fill: '#4e5969' } }],
        tooltip: { title: 'x', items: [{ channel: 'y', valueFormatter: fmt }] },
      });
    }

    case 'treemap': {
      const leaf = (r) => ({ name: r.x, value: r.y });
      const children = domains.color
        ? domains.color.map((g) => ({ name: g, children: rows.filter((r) => r.color === g).map(leaf) }))
        : rows.map(leaf);
      return clean({
        ...top, type: 'treemap',
        data: { value: { name: 'root', children } },
        layout: { tile: 'treemapSquarify', paddingInner: 2 },
        encode: { value: 'value' },
        scale: { color: domains.color ? { domain: domains.color, range: colorRange(domains.color, spec.colorMap) } : { range: [PALETTE[0]] } },
        style: { labelFill: '#fff', labelFontSize: 11, fillOpacity: 0.9 },
        legend: domains.color ? { color: { position: 'top', title: false } } : false,
      });
    }

    case 'funnel': {
      const max = Math.max(...rows.map((r) => r.y));
      // 宽度 < 18% 的阶段放不下标签，改放在条形右侧
      const data = rows.map((r) => {
        const wide = r.y / max >= 0.18;
        return { ...r, __in: wide ? r.__label : '', __out: wide ? '' : r.__label };
      });
      return clean({
        ...top, type: 'interval', data,
        encode: { x: 'x', y: 'y', color: 'x', shape: 'funnel' },
        transform: [{ type: 'symmetryY' }],
        coordinate: { transform: [{ type: 'transpose' }] },
        scale: { x: { type: 'band', domain: domains.x, padding: 0.04 }, y: { nice: false }, color: { domain: domains.x, range: shades(domains.x.length) } },
        axis: { x: { title: false, tick: false, line: false }, y: false },
        legend: false,
        labels: [
          { text: '__in', position: 'inside', style: { fill: '#fff', fontSize: 11, fontWeight: 'bold' } },
          { text: '__out', position: 'right', dx: 6, style: { fill: '#4e5969', fontSize: 11, fontWeight: 'bold', textAlign: 'start' } },
        ],
        tooltip: { title: 'x', items: [{ field: 'y', name: enc.y.title, valueFormatter: fmt }, { field: '__label', name: '相对首阶段' }] },
      });
    }

    case 'waterfall': {
      const fixed = { 期初: '#5b8db8', 增加: '#f08a24', 减少: '#14a3a3', 合计: '#2f6fdf', ...(spec.colorMap ?? {}) };
      return clean({
        ...top, type: 'interval', data: rows,
        encode: { x: 'x', y: 'end', y1: 'start', color: 'kind' },
        scale: {
          x: { type: 'band', domain: domains.x, padding: 0.35 },
          y: { nice: true },
          color: { domain: domains.color, range: domains.color.map((k) => fixed[k]) },
        },
        axis: { x: { title: false, labelAutoHide: true, labelAutoRotate: false }, y: { title: enc.y.title, labelFormatter: fmt } },
        legend: { color: { position: 'top', title: false } },
        labels: [{ text: 'delta', formatter: fmt, position: 'top', dy: -2, style: { fontSize: 10, fill: '#5a6270', textBaseline: 'bottom' } }],
        tooltip: { title: 'x', items: [{ field: 'delta', name: '变化', valueFormatter: fmt }, { field: 'end', name: '累计', valueFormatter: fmt }] },
      });
    }

    case 'sankey':
      return clean({
        ...top, type: 'sankey',
        data: { value: { links: rows.map((r) => ({ source: r.source, target: r.target, value: r.value })) } },
        layout: { nodeAlign: 'justify', nodePadding: 0.04, nodeWidth: 0.015 },
        scale: { color: { range: PALETTE } },
        style: { labelSpacing: 4, labelFontSize: 11, nodeLineWidth: 0, linkFillOpacity: 0.3 },
        legend: false,
      });

    case 'gauge':
      return clean({
        ...top, type: 'gauge',
        data: { value: { target: p.gauge.value, total: p.gauge.max, name: enc.y.field } },
        scale: { color: { range: [PALETTE[0], '#e5e6eb'] } },
        style: { textContent: fmt, textFontSize: 28, textFill: '#1d2129', pointerStroke: '#4e5969', pinStroke: '#4e5969' },
        axis: { y: { labelFormatter: fmt } },
        legend: false,
      });

    case 'sparkline': {
      // 每行一条无坐标轴的小折线：左边是系列名，右边是最新值
      const facets = domains.facet;
      const colors = colorRange(facets, spec.colorMap);
      let xScale = scaleFor(enc.x, domains.x);
      if (enc.x?.kind === 'time' || enc.x?.kind === 'linear') {
        const xs = rows.map((r) => r.x);
        xScale = { type: enc.x.kind, domain: [Math.min(...xs), Math.max(...xs)], nice: false };
      }
      const smooth = spec.smooth ? { encode: { shape: 'smooth' } } : {};
      const children = facets.map((f, i) => ({
        type: 'view', data: rows.filter((r) => r.facet === f), encode: { x: 'x', y: 'y' },
        scale: { x: xScale, y: { nice: false, ...(spec.logY ? { type: 'log' } : {}) } },
        axis: false, paddingLeft: 96, paddingRight: 72, paddingTop: 4, paddingBottom: 4,
        children: [
          {
            type: 'line', ...smooth, style: { stroke: colors[i], lineWidth: 1.6 }, tooltip,
            labels: [{ text: 'y', selector: 'last', position: 'right', dx: 6, formatter: fmt, style: { textAlign: 'start', fontSize: 11, fill: '#4e5969' } }],
          },
          {
            type: 'text', data: [{ t: f }], encode: { text: 't' },
            style: { x: 0, y: '50%', dx: -88, textAlign: 'left', textBaseline: 'middle', fontSize: 12, fontWeight: 'bold', fill: colors[i] },
            tooltip: false,
          },
        ],
      }));
      const { titleH, view } = titleView(spec);
      if (view) children.unshift(view);
      const unit = (top.height - titleH) / facets.length;
      return clean({
        ...top, title: undefined, type: 'spaceFlex', direction: 'col',
        ratio: [...(titleH ? [titleH] : []), ...facets.map(() => unit)],
        children,
      });
    }

    case 'dual_axis': {
      const n1 = enc.y.field;
      const n2 = enc.y2.field;
      const fmt2 = `__fn:${enc.y2.percent ? 'percent' : maxAbs(rows, 'y2') >= 1e5 ? 'compact' : 'number'}`;
      return clean({
        ...top, type: 'view', data: rows,
        scale: { x: { type: 'band', domain: domains.x, padding: 0.35 }, color: { domain: [n1, n2], range: [PALETTE[0], PALETTE[1]] } },
        legend: { color: { position: 'top', title: false } },
        children: [
          {
            type: 'interval', encode: { x: 'x', y: 'y', color: constFn(n1) }, style: { maxWidth: 40 },
            axis: { x: { title: false, labelAutoHide: true, labelAutoRotate: false }, y: { title: enc.y.title, labelFormatter: fmt } },
            tooltip: { title: 'x', items: [{ field: 'y', name: n1, valueFormatter: fmt }] },
          },
          {
            type: 'line', encode: { x: 'x', y: 'y2', color: constFn(n2), ...(spec.smooth ? { shape: 'smooth' } : {}) },
            scale: { y: { independent: true, nice: true } },
            axis: { y: { position: 'right', title: enc.y2.title, grid: false, labelFormatter: fmt2 } },
            style: { lineWidth: 2 },
            tooltip: { items: [{ field: 'y2', name: n2, valueFormatter: fmt2 }] },
          },
        ],
      });
    }

    case 'candlestick':
      return clean({
        ...top, type: 'view', data: rows, encode: { x: 'x', color: 'trend' },
        scale: { x: { type: 'band', domain: domains.x, padding: 0.3 }, y: { nice: true }, color: { domain: ['涨', '跌'], range: ['#d64545', '#3c9a3c'] } },
        axis: { x: { title: false, labelAutoHide: true, labelAutoRotate: false }, y: { title: spec.yTitle ?? '价格', labelFormatter: fmt } },
        legend: { color: { position: 'top', title: false } },
        children: [
          { type: 'link', encode: { y: 'low', y1: 'high' }, tooltip: false },
          {
            type: 'interval', encode: { y: 'open', y1: 'close' }, style: { fillOpacity: 1 },
            tooltip: {
              title: 'x',
              items: [
                { field: 'open', name: '开盘', valueFormatter: fmt }, { field: 'close', name: '收盘', valueFormatter: fmt },
                { field: 'high', name: '最高', valueFormatter: fmt }, { field: 'low', name: '最低', valueFormatter: fmt },
              ],
            },
          },
        ],
      });

    case 'helix': {
      const turns = p.extra.helix.turns;
      return clean({
        ...top, type: 'interval', data: rows.map((r, i) => ({ ...r, i })),
        encode: { x: 'i', y: 'y', color: 'y' },
        scale: { color: { type: 'linear', range: SEQUENTIAL, nice: false } },
        coordinate: { type: 'helix', startAngle: 0.5 * Math.PI, endAngle: 0.5 * Math.PI + 2 * Math.PI * turns },
        axis: false,
        legend: { color: { title: enc.y.title, labelFormatter: fmt, position: 'top', length: 200 } },
        tooltip: { title: enc.x.kind === 'time' ? '__xl' : 'x', items: [{ field: 'y', name: enc.y.title, valueFormatter: fmt }] },
      });
    }

    case 'radial_bar': {
      // 数值直接写进类别标签（极坐标下的数据标签会跟着弧旋转，倒过来不好读）
      const f = FORMATTERS[pickFormat(p)];
      const lab = new Map(rows.map((r) => [r.x, `${r.x}  ${f(r.y)}`]));
      const dom = domains.x.map((x) => lab.get(x));
      return clean({
        ...top, type: 'interval', data: rows.map((r) => ({ ...r, name: r.x, x: lab.get(r.x) })),
        encode: { x: 'x', y: 'y', color: 'x' },
        coordinate: { type: 'radial', innerRadius: 0.15, outerRadius: 0.92, endAngle: Math.PI },
        scale: { x: { type: 'band', domain: dom, padding: 0.25 }, y: { nice: false }, color: { domain: dom, range: shades(dom.length).reverse() } },
        axis: { x: { title: false, tick: false, line: false, labelFontSize: 10 }, y: false },
        legend: false,
        tooltip: { title: 'name', items: [{ field: 'y', name: enc.y.title, valueFormatter: fmt }] },
      });
    }

    case 'dumbbell': {
      const a = enc.from.field;
      const b = enc.to.field;
      const unit = spec.yUnit ? `（${spec.yUnit}）` : '';
      const tip = { title: 'x', items: [{ field: 'from', name: a, valueFormatter: fmt }, { field: 'to', name: b, valueFormatter: fmt }] };
      return clean({
        ...top, type: 'view', data: rows,
        coordinate: { transform: [{ type: 'transpose' }] },
        scale: { x: { type: 'band', domain: domains.x, padding: 0.3 }, y: { nice: true }, color: { domain: [a, b], range: ['#a3a9b3', PALETTE[0]] } },
        axis: { x: { title: false }, y: { title: spec.yTitle ?? `${a} → ${b}${unit}`, labelFormatter: fmt } },
        legend: { color: { position: 'top', title: false } },
        children: [
          { type: 'link', encode: { x: 'x', y: 'from', y1: 'to' }, style: { stroke: '#c9cdd4', lineWidth: 2 }, tooltip: false },
          { type: 'point', encode: { x: 'x', y: 'from', color: constFn(a), shape: 'point', size: 5 }, tooltip: tip },
          { type: 'point', encode: { x: 'x', y: 'to', color: constFn(b), shape: 'point', size: 5 }, tooltip: tip },
        ],
      });
    }

    case 'bullet': {
      const hit = { 达标: '#3c9a3c', 未达标: '#f08a24' };
      const children = [];
      if (enc.range) children.push({ type: 'interval', encode: { x: 'x', y: 'range' }, style: { fill: '#eef0f3', maxWidth: 26 }, tooltip: false });
      children.push(
        {
          type: 'interval', encode: { x: 'x', y: 'y', color: 'hit' }, style: { maxWidth: 12 },
          tooltip: { title: 'x', items: [{ field: 'y', name: enc.y.field, valueFormatter: fmt }, { field: 'target', name: enc.target.field, valueFormatter: fmt }] },
        },
        { type: 'point', encode: { x: 'x', y: 'target', shape: 'line', size: 10 }, style: { stroke: '#1d2129', lineWidth: 2 }, tooltip: false },
      );
      return clean({
        ...top, type: 'view', data: rows,
        coordinate: { transform: [{ type: 'transpose' }] },
        scale: { x: { type: 'band', domain: domains.x, padding: 0.3 }, y: { nice: true }, color: { domain: domains.color, range: domains.color.map((k) => hit[k]) } },
        axis: { x: { title: false }, y: { title: enc.y.title, labelFormatter: fmt } },
        legend: { color: { position: 'top', title: false } },
        children,
      });
    }

    case 'sunburst': {
      // 内圈上层分组、外圈明细，用极坐标下的 rect 拼成（g2-ssr 0.2.0 没有 sunburst / partition mark）
      const groups = domains.color;
      const cs = colorRange(groups, spec.colorMap);
      const total = sum(rows.map((r) => r.y)) || 1;
      const pct = (v) => `${((v / total) * 100).toFixed(1)}%`;
      const data = [];
      let acc = 0;
      for (const g of groups) {
        const start = acc;
        for (const k of rows.filter((r) => r.color === g).sort((a, b) => b.y - a.y)) {
          const x0 = acc / total;
          acc += k.y;
          const x1 = acc / total;
          data.push({ x0, x1, y0: 1.03, y1: 2, key: `${g}·`, name: `${g} / ${k.x}`, v: k.y, pct: pct(k.y), lin: '', lout: x1 - x0 >= 0.035 ? k.x : '' });
        }
        const share = (acc - start) / total;
        data.push({ x0: start / total, x1: acc / total, y0: 0.35, y1: 1, key: g, name: g, v: acc - start, pct: pct(acc - start), lin: share >= 0.05 ? g : '', lout: '' });
      }
      return clean({
        ...top, type: 'rect', data,
        encode: { x: 'x0', x1: 'x1', y: 'y0', y1: 'y1', color: 'key' },
        coordinate: { type: 'polar', outerRadius: 0.92 },
        scale: {
          x: { domain: [0, 1], nice: false }, y: { domain: [0, 2], nice: false },
          color: { domain: [...groups, ...groups.map((g) => `${g}·`)], range: [...cs, ...cs.map((c) => lighten(c, 0.5))] },
        },
        style: { stroke: '#fff', lineWidth: 1 },
        axis: false, legend: false,
        labels: [
          { text: 'lin', position: 'inside', style: { fill: '#fff', fontSize: 11, fontWeight: 'bold' } },
          { text: 'lout', position: 'inside', style: { fill: '#1d2129', fontSize: 10 } },
        ],
        tooltip: { title: 'name', items: [{ field: 'v', name: enc.y.title, valueFormatter: fmt }, { field: 'pct', name: '占比' }] },
      });
    }

    case 'violin': {
      const data = enc.x ? rows : rows.map((r) => ({ ...r, x: '全部' }));
      const dom = domains.x ?? ['全部'];
      return clean({
        ...top, type: 'view', data,
        scale: { x: { type: 'band', domain: dom, padding: 0.15 }, y: yScale, color: { domain: dom, range: colorRange(dom, spec.colorMap) } },
        axis: { x: { title: enc.x?.title ?? false }, y: { title: enc.y.title, labelFormatter: fmt } },
        legend: false,
        children: [
          {
            type: 'density', data: { transform: [{ type: 'kde', field: 'y', groupBy: ['x'], size: 30 }] },
            encode: { x: 'x', y: 'y', size: 'size', series: 'x', color: 'x' }, style: { fillOpacity: 0.35 }, tooltip: false,
          },
          { type: 'boxplot', encode: { x: 'x', y: 'y', series: 'x', color: 'x', shape: 'violin' }, style: { opacity: 0.6, strokeOpacity: 0.6, point: false } },
        ],
      });
    }

    case 'beeswarm': {
      // 在数值横轴上自己排布：每组占 1 个单位，按纵向分箱，同箱的点左右交替错开；刻度再映射回类别名
      const dom = domains.x ?? ['全部'];
      const n = dom.length;
      const plotW = Math.max(120, W - 90);
      const plotH = Math.max(80, H - 110);
      const ys = rows.map((r) => r.y);
      const lo = Math.min(...ys);
      const range = Math.max(...ys) - lo || 1;
      const binH = (range * 7) / plotH;
      const step = (7 * n) / plotW;
      const idx = new Map(dom.map((d, i) => [d, i]));
      const bins = new Map();
      const data = [...rows].sort((a, b) => a.y - b.y).map((r) => {
        const g = r.x ?? '全部';
        const key = `${idx.get(g)}:${Math.floor((r.y - lo) / binH)}`;
        const k = bins.get(key) ?? 0;
        bins.set(key, k + 1);
        const off = (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2)) * step;
        return { ...r, g, xx: idx.get(g) + Math.max(-0.45, Math.min(0.45, off)) };
      });
      const colorKey = enc.color ? 'color' : 'g';
      const cdom = enc.color ? domains.color : dom;
      return clean({
        ...top, type: 'point', data,
        encode: { x: 'xx', y: 'y', color: colorKey, shape: 'point', size: 3 },
        scale: {
          x: { type: 'linear', domain: [-0.5, n - 0.5], nice: false, tickMethod: constFn(dom.map((_, i) => i)) },
          y: yScale, color: { domain: cdom, range: colorRange(cdom, spec.colorMap) },
        },
        axis: { x: { title: enc.x?.title ?? false, grid: false, labelFormatter: `__cat:${JSON.stringify(dom)}` }, y: { title: enc.y.title, labelFormatter: fmt } },
        style: { fillOpacity: 0.8, lineWidth: 0 },
        legend: enc.color ? { color: { position: 'top', title: false } } : false,
        tooltip: { title: 'g', items: [{ field: 'y', name: enc.y.title, valueFormatter: fmt }] },
      });
    }

    case 'density_heatmap': {
      // 先分箱成 30×20 的格子再交给 heatmap mark，点数多时也不卡
      const nx = 30;
      const ny = 20;
      const xs = rows.map((r) => r.x);
      const ys = rows.map((r) => r.y);
      let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      if (x0 === x1) { x0 -= 0.5; x1 += 0.5; }
      if (y0 === y1) { y0 -= 0.5; y1 += 0.5; }
      const grid = new Map();
      for (const r of rows) {
        const i = Math.min(nx - 1, Math.floor(((r.x - x0) / (x1 - x0)) * nx));
        const j = Math.min(ny - 1, Math.floor(((r.y - y0) / (y1 - y0)) * ny));
        grid.set(`${i},${j}`, (grid.get(`${i},${j}`) ?? 0) + (enc.value ? r.value : 1));
      }
      const data = [...grid].map(([k, v]) => {
        const [i, j] = k.split(',').map(Number);
        // 取平方根：点数少的簇不至于淡到看不见
        return { x: x0 + ((i + 0.5) * (x1 - x0)) / nx, y: y0 + ((j + 0.5) * (y1 - y0)) / ny, v: Math.sqrt(v) };
      });
      const radius = Math.round(1.6 * Math.max((W - 90) / nx, (H - 110) / ny));
      const fmtX = `__fn:${maxAbs(rows, 'x') >= 1e5 ? 'compact' : 'number'}`;
      return clean({
        ...top, type: 'heatmap', data,
        encode: { x: 'x', y: 'y', color: 'v', size: radius },
        scale: { x: { domain: [x0, x1], nice: false }, y: { domain: [y0, y1], nice: false } },
        style: { opacity: 0, gradient: DENSITY_GRADIENT },
        axis: { x: { title: enc.x.title, labelFormatter: fmtX }, y: { title: enc.y.title, labelFormatter: fmt } },
        legend: false, tooltip: false,
      });
    }

    case 'parallel': {
      const dims = enc.dims;
      const keys = dims.map((_, i) => `d${i}`);
      const axisCfg = {};
      keys.forEach((k, i) => {
        axisCfg[i === 0 ? 'position' : `position${i}`] = {
          title: dims[i].title, grid: false, line: true, lineStroke: '#c9cdd4', labelFontSize: 10,
          labelFormatter: `__fn:${maxAbs(rows, k) >= 1e5 ? 'compact' : 'number'}`,
        };
      });
      return clean({
        ...top, type: 'line', data: rows,
        coordinate: { type: 'parallel' },
        // 两端轴的刻度和轴名需要留边；标题和轴名之间也要空开
        paddingLeft: 56, paddingRight: 56, paddingTop: spec.title ? 72 : 40, paddingBottom: color ? 56 : 24,
        encode: { position: keys, ...(color ? { color: 'color' } : {}) },
        scale: { color },
        style: { lineWidth: 1, strokeOpacity: rows.length > 200 ? 0.3 : 0.5, ...(color ? {} : { stroke: PALETTE[0] }) },
        axis: axisCfg,
        legend: color ? { color: { position: 'bottom', title: false } } : false,
        tooltip: false,
      });
    }

    case 'vector':
      return clean({
        ...top, type: 'vector', data: rows,
        encode: { x: 'x', y: 'y', rotate: 'rotate', size: 'size', color: 'size' },
        scale: { x: { nice: true }, y: { nice: true }, size: { range: [6, 18] }, color: { type: 'linear', range: ['#9cc3ee', '#163f8c'], nice: false } },
        style: { lineWidth: 1.5 },
        axis: { x: { title: enc.x.title }, y: { title: enc.y.title } },
        legend: { color: { title: enc.size.title, position: 'top', length: 200, labelFormatter: fmt } },
        tooltip: { title: false, items: [{ field: 'rotate', name: enc.rotate.title }, { field: 'size', name: enc.size.title, valueFormatter: fmt }] },
      });

    case 'venn': {
      const f = FORMATTERS[pickFormat(p)];
      // 只给单个集合打标签：三个集合时交集区域很小，数字会叠在一起；交集大小见 tooltip 和 notes
      const data = p.extra.venn.map((d) => ({ sets: d.sets, size: d.size, label: d.sets.length === 1 ? `${d.sets[0]} ${f(d.size)}` : '' }));
      const singles = data.filter((d) => d.sets.length === 1).map((d) => d.sets[0]);
      const inter = data.filter((d) => d.sets.length > 1).map((d) => d.sets.join('&'));
      return clean({
        ...top, type: 'path',
        data: { type: 'inline', value: data, transform: [{ type: 'venn' }] },
        encode: { d: 'path', color: 'key' },
        // 交集透明，颜色由两个圆的半透明叠加自然形成
        scale: { color: { domain: [...singles, ...inter], range: [...colorRange(singles, spec.colorMap), ...inter.map(() => 'rgba(0,0,0,0)')] } },
        style: { fillOpacity: 0.4, lineWidth: 1 },
        labels: [{ text: 'label', position: 'inside', style: { fontSize: 11, fill: '#1d2129' } }],
        legend: false,
        tooltip: { title: 'key', items: [{ field: 'size', name: enc.y.title, valueFormatter: fmt }] },
      });
    }

    case 'liquid': {
      const L = p.extra.liquid;
      const ratio = Math.max(0, Math.min(1, L.ratio));
      return clean({
        ...top, type: 'liquid', data: ratio,
        style: {
          outlineBorder: 3, outlineDistance: 4, waveLength: 128, fill: PALETTE[0], outlineStroke: PALETTE[0],
          contentText: FORMATTERS[pickFormat(p)](L.value), contentFontSize: 28, contentFontWeight: 'bold',
          contentFill: ratio >= 0.5 ? '#fff' : '#1d2129',
        },
      });
    }

    case 'wordcloud':
      return clean({
        ...top, type: 'wordCloud', data: rows.map((r) => ({ text: r.x, value: r.y })),
        layout: { spiral: 'rectangular', rotate: 0, padding: 2, fontSize: [11, Math.round(Math.min(44, W / 9))], fontFamily },
        encode: { color: 'text' },
        scale: { color: { range: PALETTE } },
        legend: false,
        tooltip: { title: 'text', items: [{ field: 'value', name: enc.y.title, valueFormatter: fmt }] },
      });

    // —— 第 1 批扩充 ——
    case 'percent_stacked_column':
    case 'percent_area': {
      const pctTip = {
        title: enc.x?.kind === 'time' ? '__xl' : 'x',
        items: [{ field: '__pct', name: '占比', valueFormatter: '__fn:percent' }, { field: 'y', name: enc.y.title, valueFormatter: fmt }],
      };
      const yAxis = { title: spec.yTitle ?? '占比', labelFormatter: '__fn:percent' };
      const pscale = { x: scaleFor(enc.x, domains.x), y: { domain: [0, 1], nice: false }, color };
      if (chart === 'percent_stacked_column') {
        return clean({
          ...top, type: 'interval', data: rows, encode: { x: 'x', y: '__pct', color: 'color' },
          transform: [{ type: 'stackY' }], scale: pscale, style: { maxWidth: 48 },
          axis: { x: axis.x, y: yAxis }, legend, tooltip: pctTip,
        });
      }
      return clean({
        ...top, type: 'area', data: rows,
        encode: { x: 'x', y: '__pct', color: 'color', ...(spec.smooth ? { shape: 'smooth' } : {}) },
        transform: [{ type: 'stackY' }], scale: pscale, style: { fillOpacity: 0.85 },
        axis: { x: axis.x, y: yAxis }, legend, tooltip: pctTip,
      });
    }

    case 'lollipop': {
      const base0 = spec.logY ? Math.min(...rows.map((r) => r.y)) : 0;
      const data = rows.map((r) => ({ ...r, y0: base0 }));
      return clean({
        ...top, type: 'view', data,
        coordinate: { transform: [{ type: 'transpose' }] },
        scale: { x: { type: 'band', domain: domains.x, padding: 0.5 }, y: { ...yScale } },
        axis: { x: { title: false }, y: axis.y },
        paddingRight: 56,
        children: [
          { type: 'link', encode: { x: 'x', y: 'y0', y1: 'y' }, style: { stroke: '#9cb6e8', lineWidth: 2 }, tooltip: false },
          {
            type: 'point', encode: { x: 'x', y: 'y', shape: 'point', size: 5 }, style: { fill: PALETTE[0], lineWidth: 0 },
            labels: domains.x.length <= 20
              ? [{ text: 'y', formatter: fmt, position: 'right', dx: 8, style: { fontSize: 10, fill: '#5a6270', textAlign: 'start' } }]
              : undefined,
            tooltip: { title: 'x', items: [{ field: 'y', name: enc.y.title, valueFormatter: fmt }] },
          },
        ],
      });
    }

    case 'bubble': {
      // 大气泡先画，小气泡压在上面不被挡住
      const data = [...rows].sort((a, b) => b.size - a.size);
      // 坐标轴两端各留 8% 余量，边缘的大气泡不被裁掉
      const pad = (key) => {
        const vs = rows.map((r) => r[key]);
        const [lo, hi] = [Math.min(...vs), Math.max(...vs)];
        const d = (hi - lo || Math.abs(hi) || 1) * 0.08;
        return [lo - d, hi + d];
      };
      const bx = { domain: pad('x'), nice: true };
      const by = spec.logY ? yScale : { domain: pad('y'), nice: true };
      return clean({
        ...top, type: 'point', data,
        encode: { x: 'x', y: 'y', size: 'size', shape: 'point', ...(color ? { color: 'color' } : {}) },
        scale: { x: bx, y: by, size: { type: 'sqrt', range: [3, 26] }, color },
        style: { fillOpacity: 0.55, lineWidth: 1, ...(color ? {} : { fill: PALETTE[0], stroke: PALETTE[0] }) },
        axis: { x: { title: enc.x.title }, y: axis.y },
        legend: color ? { color: { position: 'top', title: false }, size: false } : { size: false },
        labels: enc.label && rows.length <= 30
          ? [{ text: 'label', position: 'inside', style: { fontSize: 10, fill: '#1d2129' } }]
          : undefined,
        tooltip: {
          title: enc.label ? 'label' : false,
          items: [{ field: 'x', name: enc.x.title }, { field: 'y', name: enc.y.title, valueFormatter: fmt }, { field: 'size', name: enc.size.title }],
        },
      });
    }

    case 'pareto': {
      const { threshold: th, label } = p.extra.pareto;
      const gcolor = { domain: domains.color, range: domains.color.map((g) => (g === label ? PALETTE[0] : '#b8c4d6')) };
      const right = { independent: true, domain: [0, 1], nice: false };
      return clean({
        ...top, type: 'view', data: rows,
        scale: { x: { type: 'band', domain: domains.x, padding: 0.25 }, color: gcolor },
        legend: { color: { position: 'top', title: false } },
        children: [
          {
            type: 'interval', encode: { x: 'x', y: 'y', color: '__grp' }, style: { maxWidth: 40 },
            axis: { x: { title: false, labelAutoHide: true, labelAutoRotate: false }, y: { title: enc.y.title, labelFormatter: fmt } },
            tooltip: {
              title: 'x',
              items: [
                { field: 'y', name: enc.y.title, valueFormatter: fmt },
                { field: '__share', name: '占比', valueFormatter: '__fn:percent' },
                { field: '__cum', name: '累计占比', valueFormatter: '__fn:percent' },
              ],
            },
          },
          {
            type: 'line', encode: { x: 'x', y: '__cum' }, scale: { y: right },
            axis: { y: { position: 'right', title: '累计占比', grid: false, labelFormatter: '__fn:percent' } },
            style: { stroke: '#f08a24', lineWidth: 2 }, tooltip: false,
          },
          {
            type: 'point', encode: { x: 'x', y: '__cum', shape: 'point', size: 2.5 }, scale: { y: right },
            axis: { y: false }, style: { fill: '#f08a24', lineWidth: 0 }, tooltip: false,
          },
          {
            type: 'lineY', data: [{ t: th }], encode: { y: 't' }, scale: { y: right }, axis: { y: false },
            style: { stroke: '#d64545', lineDash: [4, 4], lineWidth: 1 },
            labels: [{ text: constFn(`${Math.round(th * 100)}%`), position: 'right', dx: -4, dy: -6, style: { fill: '#d64545', fontSize: 10, textAlign: 'end' } }],
            tooltip: false,
          },
        ],
      });
    }

    case 'error_bar': {
      const center = p.extra.interval.center;
      const whisker = { stroke: '#4e5969', lineWidth: 1.5 };
      return clean({
        ...top, type: 'view', data: rows,
        scale: { x: { type: 'band', domain: domains.x, padding: 0.4 }, y: { ...yScale } },
        axis: { x: { title: enc.x.title, labelAutoHide: true, labelAutoRotate: false }, y: axis.y },
        children: [
          { type: 'link', encode: { x: 'x', y: 'low', y1: 'high' }, style: whisker, tooltip: false },
          { type: 'point', encode: { x: 'x', y: 'low', shape: 'hyphen', size: 7 }, style: whisker, tooltip: false },
          { type: 'point', encode: { x: 'x', y: 'high', shape: 'hyphen', size: 7 }, style: whisker, tooltip: false },
          {
            type: 'point', encode: { x: 'x', y: 'y', shape: 'point', size: 4.5 }, style: { fill: PALETTE[0], lineWidth: 0 },
            tooltip: {
              title: 'x',
              items: [
                { field: 'y', name: center, valueFormatter: fmt }, { field: 'low', name: '下界', valueFormatter: fmt },
                { field: 'high', name: '上界', valueFormatter: fmt }, { field: 'n', name: '样本数' },
              ],
            },
          },
        ],
      });
    }

    case 'confidence_band': {
      const center = p.extra.interval.center;
      const sm = spec.smooth ? { shape: 'smooth' } : {};
      return clean({
        ...top, type: 'view', data: rows, encode: { x: 'x', ...(color ? { color: 'color' } : {}) },
        scale: { x: scaleFor(enc.x, domains.x), y: yScale, color },
        axis, legend,
        children: [
          { type: 'area', encode: { y: 'high', y1: 'low', ...sm }, style: { fillOpacity: 0.18, ...(color ? {} : { fill: PALETTE[0] }) }, tooltip: false },
          {
            type: 'line', encode: { y: 'y', ...sm }, style: { lineWidth: 2, ...(color ? {} : { stroke: PALETTE[0] }) },
            tooltip: {
              title: tooltip.title,
              items: [
                { field: 'y', name: center, valueFormatter: fmt }, { field: 'low', name: '下界', valueFormatter: fmt },
                { field: 'high', name: '上界', valueFormatter: fmt },
              ],
            },
          },
        ],
      });
    }

    case 'slope': {
      const [a, b] = domains.x;
      const f = FORMATTERS[pickFormat(p)];
      const data = rows.map((r) => ({ ...r, l: r.x === a ? `${r.color} ${f(r.y)}` : '', r: r.x === b ? `${f(r.y)} ${r.color}` : '' }));
      const dodge = [{ type: 'overlapDodgeY' }];
      return clean({
        ...top, type: 'view', data, encode: { x: 'x', y: 'y', color: 'color', series: 'color' },
        scale: { x: { type: 'point', domain: [a, b], padding: 0.05 }, y: yScale, color },
        paddingLeft: 116, paddingRight: 116,
        axis: { x: { title: false, tick: false }, y: false },
        legend: false,
        children: [
          { type: 'line', style: { lineWidth: 2 }, tooltip: false },
          {
            type: 'point', encode: { shape: 'point', size: 3.5 },
            labels: [
              { text: 'l', position: 'left', dx: -8, transform: dodge, style: { textAlign: 'end', fontSize: 11 } },
              { text: 'r', position: 'right', dx: 8, transform: dodge, style: { textAlign: 'start', fontSize: 11 } },
            ],
            tooltip: { title: 'color', items: [{ field: 'x', name: enc.x.title }, { field: 'y', name: enc.y.title, valueFormatter: fmt }] },
          },
        ],
      });
    }

    case 'bump': {
      const n = p.extra.bump.n;
      const lastIdx = new Map();
      rows.forEach((r, i) => lastIdx.set(r.color, i));
      const data = rows.map((r, i) => ({ ...r, __end: lastIdx.get(r.color) === i ? r.color : '' }));
      return clean({
        ...top, type: 'view', data, encode: { x: 'x', y: 'rank', color: 'color', series: 'color' },
        scale: {
          x: scaleFor(enc.x, domains.x),
          y: { type: 'linear', domain: [1, n], range: [0, 1], nice: false, tickMethod: constFn(Array.from({ length: n }, (_, i) => i + 1)) },
          color,
        },
        paddingRight: 84,
        axis: { x: axis.x, y: { title: '排名', grid: false } },
        legend: false,
        children: [
          { type: 'line', style: { lineWidth: 2.5 }, tooltip: false },
          {
            type: 'point', encode: { shape: 'point', size: 5 },
            labels: [{ text: '__end', position: 'right', dx: 8, style: { textAlign: 'start', fontSize: 11 } }],
            tooltip: { title: tooltip.title, items: [{ field: 'color', name: enc.color.title }, { field: 'rank', name: '排名' }, { field: 'y', name: enc.y.title, valueFormatter: fmt }] },
          },
        ],
      });
    }

    case 'calendar_heatmap':
      return clean({
        ...top, type: 'cell', data: rows, encode: { x: 'week', y: 'weekday', color: 'y' },
        scale: {
          x: { type: 'band', domain: domains.week, padding: 0 }, y: { type: 'band', domain: domains.weekday, padding: 0 },
          color: { type: 'linear', range: SEQUENTIAL, nice: false },
        },
        style: { inset: 1.5, radius: 2 },
        axis: {
          x: { title: false, tick: false, line: false, labelAutoHide: true, labelAutoRotate: false, labelFontSize: 10 },
          y: { title: false, tick: false, line: false },
        },
        legend: { color: { title: enc.y.title, labelFormatter: fmt, position: 'top', length: 200 } },
        tooltip: { title: 'date', items: [{ field: 'weekday', name: '星期' }, { field: 'y', name: enc.y.title, valueFormatter: fmt }] },
      });

    case 'gantt': {
      const span = Math.max(...rows.map((r) => r.end)) - Math.min(...rows.map((r) => r.start));
      const tf = span > 300 * 86400e3 ? '__fn:tmonth' : span > 2 * 86400e3 ? '__fn:tday' : '__fn:thm';
      const gcolor = domains.color ? color : undefined;
      return clean({
        ...top, type: 'interval', data: rows,
        encode: { x: 'x', y: 'start', y1: 'end', ...(gcolor ? { color: 'color' } : {}) },
        coordinate: { transform: [{ type: 'transpose' }] },
        scale: { x: { type: 'band', domain: domains.x, padding: 0.3 }, y: { type: 'time', nice: true }, color: gcolor },
        style: { maxWidth: 22, radius: 2, ...(gcolor ? {} : { fill: PALETTE[0] }) },
        axis: { x: { title: false }, y: { title: false, labelFormatter: tf, labelAutoRotate: false, labelAutoHide: true } },
        legend: gcolor ? { color: { position: 'top', title: false } } : false,
        labels: rows.length <= 30
          ? [{ text: '__dur', position: 'inside', transform: [{ type: 'overflowHide' }], style: { fill: '#fff', fontSize: 10 } }]
          : undefined,
        tooltip: { title: 'x', items: [{ field: '__s', name: '开始' }, { field: '__e', name: '结束' }, { field: '__dur', name: '时长' }] },
      });
    }

    default:
      throw new Error(`未实现的图表类型 ${chart}`);
  }
}

// 主题：spec.theme 优先，其次环境变量 CHART_THEME，默认 light。暗色在生成好的 spec 上统一换色（darkmode.js）
export function toG2(p, opts = {}) {
  const theme = p.spec.theme ?? process.env.CHART_THEME ?? 'light';
  if (!THEMES.includes(theme)) throw new Error(`theme 只能是 ${THEMES.join(' | ')}`);
  return applyTheme(toG2Base(p, opts), theme);
}
