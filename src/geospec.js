// 地理图表 → G2 spec：底图、投影、南海小框、缩放裁切、标注在这里统一处理。数据整理在 geo.js。
import { chinaMap, worldMap, d3geo, mercY, mercLat, TILES } from './geo.js';
import { colorRange } from './theme.js';
import { FORMATTERS, TIME_FORMAT } from './formatters.js';
import { titleView } from './g2spec.js';
import { animOptions } from './anim.js';

const SEQ = ['#d6e4f7', '#1d4fa8'];
const SEQ5 = ['#d6e4f7', '#a3c2ec', '#6c9bdc', '#3a6fc9', '#1d4fa8'];
const DIV = ['#c2412d', '#f4f4f4', '#2f6fdf'];
const FLOW = ['#f7c58f', '#c43c0e'];
const HEAT = [[0, '#fff1d6'], [0.35, '#fbb45c'], [0.7, '#e5533a'], [1, '#9d0f2b']];
const TRACK = ['#9cc3ee', '#163f8c'];
const BASE = { fill: '#eef1f5', stroke: '#c9cfd8', lineWidth: 0.6 };
const MISSING = { fill: '#eef0f3', stroke: '#ffffff', lineWidth: 0.6 };
const HALO = { fontSize: 10, fill: '#1d2129', stroke: '#ffffff', lineWidth: 2.5, textAlign: 'center', textBaseline: 'middle' };

const clean = (o) => JSON.parse(JSON.stringify(o));

// 浏览器里点图例或拖连续图例时，G2 会给所有共用 color 比例尺的图层加颜色过滤。
// 底图、南海小框、标注没有 color 字段，会被整层滤掉，看起来就是"地图消失"。
// G2 只跳过 color 比例尺 key 和图例不同的图层（independent 不够，key 不设时默认就是 "color"），
// 所以没有 color 编码的图层给一个单独的 key，不参与图例过滤。
const keepOnFilter = (c) => (!c || c.encode?.color ? c : { ...c, scale: { ...c.scale, color: { ...c.scale?.color, key: 'geo-static', independent: true } } });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// spaceFlex 里的多个 view（标题、分面标签、方格图等）：G2 自带的图例过滤会遍历所有子 view，
// 取不到另一个 view 的比例尺时报 getOptions 错误，拖图例没有任何效果。整体关掉 G2 的过滤，
// 标上 __legendFilter，由 legendfilter.js 在 HTML 里接管（PNG 是静态图，用不到）。
const noFilter = (v, kind) => {
  const out = { ...v, interaction: { ...v.interaction, legendFilter: false }, ...(v.children ? { children: v.children.map((c) => (c.type === 'view' || c.type === 'geoView' || c.type === 'spaceFlex' ? noFilter(c, kind) : c)) } : {}) };
  return kind ? { ...out, __legendFilter: kind } : out;
};
const feature = (f, props = {}) => ({ type: 'Feature', geometry: f.geometry, name: f.name, ...props });
const featuresOf = (map) => (map === 'world' ? worldMap() : chinaMap()).features;

// 世界地图以太平洋为中心（150°E），中国到美洲的线不会被日期变更线切断
const WORLD_CENTER = 150;
const rel = (lon, c) => ((((lon - c) % 360) + 540) % 360) - 180;

// 外环顺时针，否则 d3-geo 会当成"整个地球减去这个框"
const boxFeature = ([[x0, y0], [x1, y1]]) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]]] } });

function coordinate(map, extent, center = WORLD_CENTER) {
  if (extent) return { type: map === 'world' ? 'equalEarth' : 'mercator', outline: boxFeature(extent) };
  return map === 'world' ? { type: 'equalEarth', rotate: [-center, 0] } : { type: 'mercator' };
}

// OD 世界地图：从几个候选中心经度里选被地图边缘切断的线最少的一个
function bestCenter(rows, shape) {
  let best = WORLD_CENTER;
  let bestN = Infinity;
  for (const c of [150, 105, 60, 0, -30, -90]) {
    const n = rows.reduce((k, r) => k + routePoints([r.slon, r.slat], [r.tlon, r.tlat], shape, c).length - 1, 0);
    if (n < bestN) { best = c; bestN = n; }
  }
  return best;
}

// g2-ssr 里 clip 不生效，放大到局部时底图会盖住标题和图例，所以先在经纬度上把底图裁到显示范围（Sutherland–Hodgman）
function clipRing(ring, [x0, y0, x1, y1]) {
  let pts = ring.slice(0, -1);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const edges = [
    [(p) => p[0] >= x0, (a, b) => lerp(a, b, (x0 - a[0]) / (b[0] - a[0]))],
    [(p) => p[0] <= x1, (a, b) => lerp(a, b, (x1 - a[0]) / (b[0] - a[0]))],
    [(p) => p[1] >= y0, (a, b) => lerp(a, b, (y0 - a[1]) / (b[1] - a[1]))],
    [(p) => p[1] <= y1, (a, b) => lerp(a, b, (y1 - a[1]) / (b[1] - a[1]))],
  ];
  for (const [inside, cut] of edges) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i];
      const prev = pts[(i + pts.length - 1) % pts.length];
      if (inside(cur)) { if (!inside(prev)) out.push(cut(prev, cur)); out.push(cur); } else if (inside(prev)) out.push(cut(prev, cur));
    }
    pts = out;
    if (!pts.length) return null;
  }
  return pts.length >= 3 ? [...pts, pts[0]] : null;
}
function clipFeature(f, box) {
  const polys = [];
  for (const poly of f.geometry.coordinates) {
    const ext = clipRing(poly[0], box);
    if (ext) polys.push([ext, ...poly.slice(1).map((h) => clipRing(h, box)).filter(Boolean)]);
  }
  return polys.length ? { ...f, geometry: { type: 'MultiPolygon', coordinates: polys } } : null;
}
// 只裁到显示范围本身：多留的部分会画到绘图区外，盖住图例
const clipBox = ([[x0, y0], [x1, y1]]) => [x0, y0, x1, y1];

// 近似复现 G2 的投影，只用来估算标注位置、去掉互相压住的标注
function projector(map, extent, W, H, center = WORLD_CENTER) {
  const proj = map === 'world' ? d3geo.geoEqualEarth() : d3geo.geoMercator();
  if (map === 'world' && !extent) proj.rotate([-center, 0]);
  proj.fitExtent([[0, 0], [W, H]], extent ? boxFeature(extent) : { type: 'FeatureCollection', features: featuresOf(map).map((f) => feature(f)) });
  return proj;
}
const textW = (s, fs) => [...s].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? fs : fs * 0.6), 0);
// 按优先级（数组顺序）放标注，和已放的标注重叠就丢掉
function declutter(items, proj, fontSize, dy) {
  const kept = [];
  const boxes = [];
  for (const it of items) {
    const p = proj([it.lon, it.lat]);
    if (!p) continue;
    const lines = String(it.text).split('\n');
    const w = Math.max(...lines.map((l) => textW(l, fontSize))) + 4;
    const h = lines.length * (fontSize + 3) + 2;
    const b = [p[0] - w / 2, p[1] + dy - h / 2, p[0] + w / 2, p[1] + dy + h / 2];
    if (boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
    boxes.push(b);
    kept.push(it);
  }
  return kept;
}

function insetLayers() {
  const cn = chinaMap();
  return [
    { type: 'geoPath', data: [feature(cn.inset)], style: { fill: '#c9d3e0', stroke: '#8a96a8', lineWidth: 0.4 }, tooltip: false },
    { type: 'geoPath', data: [feature(cn.insetFrame)], style: { fill: 'none', stroke: '#9aa4b2', lineWidth: 0.8 }, tooltip: false },
  ];
}

function baseLayers(map, extent, style = BASE) {
  const box = extent && clipBox(extent);
  const data = featuresOf(map).map((f) => (box ? clipFeature(feature(f), box) : feature(f))).filter(Boolean);
  const layers = [{ type: 'geoPath', data, style, tooltip: false }];
  if (map === 'china' && !extent) layers.push(...insetLayers());
  return layers;
}

const quantileOf = (s, p) => { const i = (s.length - 1) * p; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };

// 颜色比例尺：有正有负用发散色；classify = quantile（分位数 5 档）| quantize（等距 5 档）| linear（默认，连续）
function colorScale(vals, classify) {
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  if (lo < 0 && hi > 0) { const m = Math.max(-lo, hi); return { type: 'linear', domain: [-m, 0, m], range: DIV }; }
  if (classify === 'quantile' && vals.length >= 5) {
    const s = [...vals].sort((a, b) => a - b);
    return { type: 'threshold', domain: [0.2, 0.4, 0.6, 0.8].map((p) => quantileOf(s, p)), range: SEQ5 };
  }
  if (classify === 'quantize') return { type: 'quantize', domain: [lo, hi], range: SEQ5 };
  return { type: 'linear', domain: [lo === hi ? 0 : lo, hi], range: SEQ };
}

export function geoHeight(p, W) {
  const t = p.spec.title ? 44 : 0;
  const { chart, extra, domains } = p;
  if (chart === 'tile_map') return Math.round(W * 0.72 + t);
  if (chart === 'map_facet') {
    const n = domains.facet.length;
    const cols = n === 4 ? 2 : n;
    const r = extra.map === 'world' ? 0.55 : 0.8;
    return Math.round((W / cols) * r * Math.ceil(n / cols) + 60 + t);
  }
  if (extra.extent) {
    const [[x0, y0], [x1, y1]] = extra.extent;
    const r = (mercY(y1) - mercY(y0)) / Math.max(1e-6, x1 - x0);
    return Math.round(clamp((W - 40) * r, 260, 900) + 70 + t);
  }
  return Math.round((extra.map === 'world' ? W * 0.52 : W * 0.78) + 50 + t);
}

// 圆弧 / 大圆 / 直线的采样点。返回若干段（大圆跨过 ±180° 经线时断开）
export function routePoints(a, b, shape, c = 0) {
  if (shape === 'line') return [[a, b]];
  if (shape === 'great_circle') {
    const f = d3geo.geoInterpolate(a, b);
    const segs = [[]];
    let prev;
    for (let i = 0; i <= 48; i++) {
      const q = f(i / 48);
      if (prev && Math.abs(rel(q[0], c) - rel(prev[0], c)) > 180) segs.push([]);
      segs.at(-1).push(q);
      prev = q;
    }
    return segs.filter((s) => s.length >= 2);
  }
  // 弧线：在墨卡托平面上取二次贝塞尔，控制点在起点 → 终点方向的左侧，往返两条线不重合
  const A = [rel(a[0], c), mercY(a[1])];
  const B = [rel(b[0], c), mercY(b[1])];
  const dx = B[0] - A[0];
  const dy = B[1] - A[1];
  const C = [(A[0] + B[0]) / 2 - dy * 0.25, (A[1] + B[1]) / 2 + dx * 0.25];
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const u = 1 - t;
    pts.push([c + u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], mercLat(u * u * A[1] + 2 * u * t * C[1] + t * t * B[1])]);
  }
  return [pts];
}

export function geoToG2(p, { width: W, height, fontFamily, fmtName }) {
  const { chart, rows, enc, domains, spec, extra } = p;
  const { map, extent } = extra;
  const H = height ?? geoHeight(p, W);
  const fmt = `__fn:${fmtName}`;
  const F = FORMATTERS[fmtName];
  const yTitle = enc.y.title;
  const nLabels = spec.labels ?? 6;
  const top = {
    width: W, height: H, theme: { type: 'light', fontFamily },
    title: spec.title ? { title: spec.title, subtitle: spec.subtitle } : undefined,
  };
  const legendC = { color: { position: 'top', title: yTitle, length: clamp(W * 0.4, 120, 260), labelFormatter: fmt } };
  const tip = (title) => ({ title, items: [{ field: 'y', name: yTitle, valueFormatter: fmt }] });
  const shapeOD = spec.shape ?? (map === 'world' ? 'great_circle' : 'arc');
  const center = chart === 'od_map' && map === 'world' && !extent ? bestCenter(rows, shapeOD) : WORLD_CENTER;
  // animate：OD / 轨迹在 HTML 里线动。__anim 不是 G2 的选项，渲染前由 render.js / 预览页取走
  const anim = chart === 'od_map' || chart === 'geo_path' ? animOptions(spec.animate) : null;
  const geo = (children) => clean({
    ...top, type: 'geoView', coordinate: coordinate(map, extent, center), children: children.filter(Boolean).map(keepOnFilter),
    ...(anim ? { __anim: anim } : {}),
  });
  // 线动时：原线条调淡作为路线底，上面叠一层同样的线（style.flow，保留各自的颜色和粗细编码），由 anim.js 驱动
  const baseOp = anim?.mode === 'comet' ? 0.4 : 0.28;
  // 流动层和底线共用 color 比例尺：不能写 legend: false（会把共用的图例关掉），也不重复写图例配置
  const omitLegend = ({ legend, ...rest }) => rest;
  // 箭头等静态图层：开了线动才打底线标记（base: false 时隐藏）
  const baseMark = anim ? { flowBase: 1 } : {};
  const flowPair = (layer, op = baseOp) => (anim
    ? [{ ...layer, style: { ...layer.style, strokeOpacity: op, flowBase: 1 } }, { ...omitLegend(layer), style: { ...layer.style, strokeOpacity: 1, flow: 1 }, tooltip: false }]
    : [layer]);
  let proj;
  // colorField：标注跟数据图层用同一个 color 比例尺，图例过滤掉的地区，标注一起隐藏（文字颜色由 style 固定）
  const textLayer = (items, style = {}, colorField) => {
    proj ??= projector(map, extent, W - 20, H - (spec.title ? 44 : 0) - 70, center);
    const kept = declutter(items, proj, style.fontSize ?? HALO.fontSize, style.dy ?? 0);
    if (!kept.length) return null;
    // 和数据图层共用 color 比例尺时不能写 legend: false，否则共用的图例也被关掉
    return { type: 'text', data: kept, encode: { x: 'lon', y: 'lat', text: 'text', ...(colorField ? { color: colorField } : {}) }, style: { ...HALO, ...style }, ...(colorField ? {} : { legend: false }), tooltip: false };
  };
  const topBy = (items, n) => [...items].sort((a, b) => b.y - a.y).slice(0, n);

  switch (chart) {
    case 'choropleth': {
      const byName = new Map(rows.map((r) => [r.name, r]));
      const feats = featuresOf(map);
      const data = feats.filter((f) => byName.has(f.name)).map((f) => feature(f, { y: byName.get(f.name).y }));
      const centers = new Map(feats.map((f) => [f.name, f.center]));
      const lab = topBy(rows, nLabels).map((r) => ({ lon: centers.get(r.name)[0], lat: centers.get(r.name)[1], y: r.y, text: `${r.name}\n${F(r.y)}` }));
      return geo([
        { type: 'geoPath', data: feats.map((f) => feature(f)), style: MISSING, tooltip: false },
        { type: 'geoPath', data, encode: { color: 'y' }, scale: { color: colorScale(rows.map((r) => r.y), spec.classify) }, style: { stroke: '#ffffff', lineWidth: 0.6 }, legend: legendC, tooltip: tip('name') },
        ...(map === 'china' ? insetLayers() : []),
        textLayer(lab, {}, 'y'),
      ]);
    }

    case 'tile_map': {
      const byName = new Map(rows.map((r) => [r.name, r]));
      const vals = rows.map((r) => r.y);
      const [lo, hi] = [Math.min(...vals), Math.max(...vals)];
      const darkAt = lo < 0 && hi > 0 ? 0.6 * Math.max(-lo, hi) : lo + 0.6 * (hi - lo);
      const all = TILES.map(([name, r, c]) => {
        const d = byName.get(name);
        if (!d) return { name, r: String(r), c: String(c), text: name };
        return { name, r: String(r), c: String(c), y: d.y, lum: lo < 0 && hi > 0 ? Math.abs(d.y) : d.y, text: `${name}\n${F(d.y)}` };
      });
      // 顶层 view 设了 padding 时 G2 的标题会被挤出画布，所以标题单独放一个 view，和地图上下排列
      const { titleH, view } = titleView(spec);
      const H2 = H - titleH;
      const legendH = 60;
      const s = Math.floor(Math.min((W - 24) / 10, (H2 - legendH - 12) / 8));
      const padX = Math.floor((W - 10 * s) / 2);
      const band = (n) => ({ type: 'band', domain: Array.from({ length: n }, (_, i) => String(i)), padding: 0.06 });
      // 方格小于 44px 时放不下两行字：只写省名（数值在 tooltip 和色标里）
      const compact = s < 44;
      if (compact) for (const d of all) d.text = d.name;
      const fs = compact ? clamp(Math.floor(s / 3.3), 6, 11) : clamp(Math.round(s * 0.22), 8, 12);
      const inner = {
        type: 'view', paddingLeft: padX, paddingRight: padX, paddingTop: legendH, paddingBottom: Math.max(8, H2 - legendH - 8 * s),
        scale: { x: band(10), y: band(8) }, axis: false,
        children: [
          keepOnFilter({ type: 'cell', data: all, encode: { x: 'c', y: 'r' }, style: { fill: '#eef0f3', radius: 3 }, tooltip: false }),
          { type: 'cell', data: all.filter((d) => d.y != null), encode: { x: 'c', y: 'r', color: 'y' }, scale: { color: colorScale(vals, spec.classify) }, style: { radius: 3 }, legend: legendC, tooltip: tip('name') },
          // 文字色按方格深浅选（阈值比例尺）：浅格用深字、深格用近白字。颜色写在比例尺里而不是数据里，暗色主题才能换掉
          { type: 'text', data: all.filter((d) => d.y == null), encode: { x: 'c', y: 'r', text: 'text' }, style: { textAlign: 'center', textBaseline: 'middle', fontSize: fs, fill: '#a3a9b3' }, legend: false, tooltip: false },
          { type: 'text', data: all.filter((d) => d.y != null), encode: { x: 'c', y: 'r', text: 'text', color: 'lum' }, scale: { color: { type: 'threshold', domain: [darkAt], range: ['#1d2129', '#fffffe'], independent: true, key: 'tile-text' } }, style: { textAlign: 'center', textBaseline: 'middle', fontSize: fs }, legend: false, tooltip: false },
        ],
      };
      return clean(noFilter({ ...top, title: undefined, type: 'spaceFlex', direction: 'col', ratio: view ? [titleH, H2] : [H2], children: view ? [view, inner] : [inner] }, 'tile'));
    }

    case 'map_facet': {
      const facets = domains.facet;
      const feats = featuresOf(map);
      const vals = rows.map((r) => r.y);
      const cs = colorScale(vals, spec.classify);
      const n = facets.length;
      const cols = n === 4 ? 2 : n;
      const LEG = 64;
      const views = facets.map((f) => {
        const byName = new Map(rows.filter((r) => r.facet === f).map((r) => [r.name, r]));
        const data = feats.filter((x) => byName.has(x.name)).map((x) => feature(x, { y: byName.get(x.name).y }));
        return {
          // 分面之间联动过滤在 G2 里会报错（getScaleByMarkKey 取不到另一个分面的比例尺），只保留色标、不做过滤
          interaction: { legendFilter: false },
          type: 'geoView', coordinate: coordinate(map, null), paddingTop: 4, paddingBottom: 4, paddingLeft: 4, paddingRight: 4,
          children: [
            { type: 'geoPath', data: feats.map((x) => feature(x)), style: MISSING, tooltip: false },
            { type: 'geoPath', data, encode: { color: 'y' }, scale: { color: cs }, style: { stroke: '#ffffff', lineWidth: 0.5 }, legend: false, tooltip: tip('name') },
            ...(map === 'china' ? insetLayers() : []),
          ].map(keepOnFilter),
        };
      });
      const label = (t) => ({ type: 'view', padding: 0, children: [{ type: 'text', style: { text: t, x: '50%', y: '50%', textAlign: 'center', textBaseline: 'middle', fontSize: 13, fontWeight: 'bold', fill: '#1d2129' }, tooltip: false }] });
      // 所有分面共用一个色标：单独一行、居中放在全部地图上方。
      // 以前只挂在第一张地图上，第二张旁边空着，看起来像"Q2 没有图例"。
      // G2 把图例画在 view 的 padding 里，所以这一行用 paddingTop 留出位置，里面只有一个透明的点图层。
      const legendView = {
        type: 'view', paddingTop: LEG - 6, paddingBottom: 0, paddingLeft: 0, paddingRight: 0,
        children: [{
          type: 'point', data: [{ k: 'a', y: Math.min(...vals) }, { k: 'a', y: Math.max(...vals) }],
          encode: { x: 'k', y: 'k', color: 'y' }, scale: { color: cs }, style: { opacity: 0 }, axis: false,
          legend: { color: { ...legendC.color, layout: { justifyContent: 'center' } } }, tooltip: false,
        }],
      };
      const { titleH, view } = titleView(spec);
      const rowsN = Math.ceil(n / cols);
      const children = [...(view ? [view] : []), legendView];
      const ratio = [...(view ? [titleH] : []), LEG];
      const mapH = (H - titleH - LEG - rowsN * 22) / rowsN;
      for (let r = 0; r < rowsN; r++) {
        const fs = facets.slice(r * cols, (r + 1) * cols);
        children.push({ type: 'spaceFlex', direction: 'row', children: fs.map(label) });
        children.push({ type: 'spaceFlex', direction: 'row', children: views.slice(r * cols, (r + 1) * cols) });
        ratio.push(22, mapH);
      }
      // __legendFilter：HTML 里由 legendfilter.js 接管色标筛选（G2 自带的过滤在 spaceFlex 多视图下会报错，已关掉）
      return clean(noFilter({ ...top, title: undefined, type: 'spaceFlex', direction: 'col', ratio, children }, 'facet'));
    }

    case 'geo_bubble': {
      const data = [...rows].sort((a, b) => b.y - a.y);
      const color = domains.color ? { domain: domains.color, range: colorRange(domains.color, spec.colorMap) } : null;
      const maxR = clamp(Math.round(W / 22), 12, 30);
      const lab = spec.cluster
        ? topBy(rows, Math.max(nLabels, 8)).map((r) => ({ lon: r.lon, lat: r.lat, text: F(r.y) }))
        : topBy(rows.filter((r) => r.label != null), nLabels).map((r) => ({ lon: r.lon, lat: r.lat, text: r.label, ...(color ? { color: r.color } : {}) }));
      return geo([
        ...baseLayers(map, extent),
        {
          type: 'point', data, encode: { x: 'lon', y: 'lat', size: 'y', shape: 'point', ...(color ? { color: 'color' } : {}) },
          scale: { size: { type: 'sqrt', range: [2.5, maxR] }, ...(color ? { color } : {}) },
          style: { fillOpacity: 0.55, lineWidth: 1, ...(color ? {} : { fill: '#2f6fdf', stroke: '#2f6fdf' }) },
          legend: color ? { color: { position: 'top', title: false }, size: false } : false,
          tooltip: { title: 'label', items: [{ field: 'y', name: yTitle, valueFormatter: fmt }] },
        },
        textLayer(lab, {}, color && !spec.cluster ? 'color' : undefined),
      ]);
    }

    case 'geo_scatter': {
      const n = rows.length;
      const color = domains.color ? { domain: domains.color, range: colorRange(domains.color, spec.colorMap) } : null;
      const [size, op] = n > 5000 ? [1.4, 0.35] : n > 1000 ? [2, 0.5] : [3.2, 0.75];
      return geo([
        ...baseLayers(map, extent),
        {
          type: 'point', data: rows, encode: { x: 'lon', y: 'lat', shape: 'point', size, ...(color ? { color: 'color' } : {}) },
          scale: color ? { color } : {},
          style: { fillOpacity: op, lineWidth: 0, ...(color ? {} : { fill: '#2f6fdf' }) },
          legend: color ? { color: { position: 'top', title: false } } : false,
          tooltip: n > 3000 ? false : { title: false, items: [{ field: 'lon', name: '经度' }, { field: 'lat', name: '纬度' }, ...(color ? [{ field: 'color', name: enc.color.title }] : [])] },
        },
      ]);
    }

    case 'geo_heatmap': {
      const span = extent ? extent[1][0] - extent[0][0] : map === 'world' ? 340 : 62;
      const cellPx = ((W - 40) * extra.cell) / span;
      const radius = Math.round(clamp(cellPx * 2.4, 6, 40));
      return geo([
        ...baseLayers(map, extent),
        {
          type: 'heatmap', data: rows.map((r) => ({ lon: r.lon, lat: r.lat, v: Math.sqrt(Math.max(0, r.y)) })),
          encode: { x: 'lon', y: 'lat', color: 'v', size: radius }, style: { opacity: 0, gradient: HEAT }, legend: false, tooltip: false,
        },
      ]);
    }

    case 'geo_grid':
    case 'geo_hexbin': {
      const vals = rows.map((r) => r.y);
      const s = [...vals].sort((a, b) => a - b);
      const skew = s.at(-1) / Math.max(1e-9, quantileOf(s, 0.5)) > 10;
      const data = rows.map((r) => (chart === 'geo_grid'
        ? { px: [r.lon0, r.lon1, r.lon1, r.lon0], py: [r.lat0, r.lat0, r.lat1, r.lat1], y: r.y, n: r.n }
        : { px: r.ring.map((q) => q[0]), py: r.ring.map((q) => q[1]), y: r.y, n: r.n }));
      const cs = spec.classify ? colorScale(vals, spec.classify) : { type: skew ? 'sqrt' : 'linear', domain: [0, s.at(-1)], range: ['#c6dbf5', '#163f8c'] };
      return geo([
        ...baseLayers(map, extent),
        {
          type: 'polygon', data, encode: { x: 'px', y: 'py', color: 'y' }, scale: { color: cs },
          style: { lineWidth: chart === 'geo_hexbin' ? 0.4 : 0, stroke: '#ffffff', fillOpacity: 0.9 },
          legend: legendC, tooltip: { title: false, items: [{ field: 'y', name: yTitle, valueFormatter: fmt }, { field: 'n', name: '点数' }] },
        },
      ]);
    }

    case 'od_map': {
      const shape = shapeOD;
      const lines = [];
      const arrows = [];
      // 小流量先画，大流量压在上面
      [...rows].reverse().forEach((r, i) => {
        const segs = routePoints([r.slon, r.slat], [r.tlon, r.tlat], shape, map === 'world' && !extent ? center : 0);
        segs.forEach((seg, k) => { for (const [lon, lat] of seg) lines.push({ id: `${i}-${k}`, lon, lat, v: r.y, route: `${r.s} → ${r.t}` }); });
        const last = segs.at(-1);
        const [a, b] = [last.at(-2), last.at(-1)];
        // 箭头段取最后 15% 的方向，直线时从终点往回截一小段
        const from = shape === 'line' ? [b[0] - (b[0] - a[0]) * 0.06, b[1] - (b[1] - a[1]) * 0.06] : a;
        arrows.push({ lx: [from[0], b[0]], ly: [from[1], b[1]], v: r.y });
      });
      const nodes = extra.nodes;
      const flowColor = { type: 'linear', range: FLOW, domain: [Math.min(...rows.map((r) => r.y)), Math.max(...rows.map((r) => r.y))] };
      const width = { type: 'linear', range: [0.8, 5], domain: flowColor.domain };
      return geo([
        ...baseLayers(map, extent),
        ...flowPair({
          type: 'line', data: lines, encode: { x: 'lon', y: 'lat', series: 'id', color: 'v', size: 'v' },
          scale: { color: flowColor, size: width }, style: { strokeOpacity: 0.85 },
          legend: { ...legendC, size: false }, tooltip: { title: 'route', items: [{ field: 'v', name: yTitle, valueFormatter: fmt }] },
        }),
        { type: 'link', data: arrows, encode: { x: 'lx', y: 'ly', color: 'v', size: 'v' }, scale: { color: flowColor, size: width }, style: { arrow: true, arrowSize: 7, ...baseMark }, tooltip: false },
        {
          type: 'point', data: nodes, encode: { x: 'lon', y: 'lat', size: 'y', shape: 'point' },
          scale: { size: { type: 'sqrt', range: [2.5, 8], independent: true } }, style: { fill: '#ffffff', stroke: FLOW[1], lineWidth: 1.2 },
          legend: { size: false }, tooltip: { title: 'name', items: [{ field: 'y', name: `${yTitle}（进出合计）`, valueFormatter: fmt }] },
        },
        textLayer(nodes.slice(0, Math.max(nLabels, 8)).map((o) => ({ lon: o.lon, lat: o.lat, text: o.name })), { dy: -11 }),
      ]);
    }

    case 'geo_path': {
      const tracks = domains.series;
      const ends = [];
      const starts = [];
      const by = new Map(tracks.map((t) => [t, []]));
      for (const r of rows) by.get(r.series).push(r);
      for (const [t, pts] of by) {
        const [a, b] = [pts.at(-2), pts.at(-1)];
        ends.push({ lx: [a.lon + (b.lon - a.lon) * 0.2, b.lon], ly: [a.lat + (b.lat - a.lat) * 0.2, b.lat], series: t });
        starts.push({ lon: pts[0].lon, lat: pts[0].lat, series: t, __xl: pts[0].__xl });
      }
      const tf = enc.x.type === 'temporal' ? `__fn:${TIME_FORMAT[enc.x.granularity] ?? 'tminute'}` : '__fn:number';
      if (tracks.length === 1) {
        // 单条轨迹：切成约 24 段，颜色从浅到深表示时间先后
        const pts = rows;
        const step = Math.max(1, Math.ceil(pts.length / 24));
        const segs = [];
        for (let i = 0, k = 0; i < pts.length - 1; i += step, k++) {
          const part = pts.slice(i, Math.min(pts.length, i + step + 1));
          const tv = part[Math.floor(part.length / 2)].x;
          for (const q of part) segs.push({ id: String(k), lon: q.lon, lat: q.lat, t: tv, __xl: q.__xl });
        }
        const ts = { type: 'linear', range: TRACK, domain: [pts[0].x, pts.at(-1).x] };
        return geo([
          ...baseLayers(map, extent),
          // 线动时流动层也按时间分段着色（flowChain：各段首尾相接，anim.js 当成一条连续的线走）
          ...(anim
            ? [
              { type: 'line', data: segs, encode: { x: 'lon', y: 'lat', series: 'id', color: 't' }, scale: { color: ts }, style: { lineWidth: 2.4, strokeOpacity: baseOp, flowBase: 1 },
                legend: { color: { position: 'top', title: enc.x.title, length: clamp(W * 0.4, 120, 260), labelFormatter: tf } },
                tooltip: { title: '__xl', items: [{ field: 'lon', name: '经度' }, { field: 'lat', name: '纬度' }] } },
              { type: 'line', data: segs, encode: { x: 'lon', y: 'lat', series: 'id', color: 't' }, scale: { color: ts }, style: { lineWidth: 2.4, flow: 1, flowChain: 1 }, tooltip: false },
            ]
            : [{
              type: 'line', data: segs, encode: { x: 'lon', y: 'lat', series: 'id', color: 't' }, scale: { color: ts }, style: { lineWidth: 2.4 },
              legend: { color: { position: 'top', title: enc.x.title, length: clamp(W * 0.4, 120, 260), labelFormatter: tf } },
              tooltip: { title: '__xl', items: [{ field: 'lon', name: '经度' }, { field: 'lat', name: '纬度' }] },
            }]),
          { type: 'link', data: ends.map((e) => ({ ...e, t: pts.at(-1).x })), encode: { x: 'lx', y: 'ly', color: 't' }, scale: { color: ts }, style: { arrow: true, arrowSize: 8, lineWidth: 2.4, ...baseMark }, tooltip: false },
          { type: 'point', data: starts, encode: { x: 'lon', y: 'lat', shape: 'point', size: 4 }, style: { fill: '#ffffff', stroke: TRACK[0], lineWidth: 1.5 }, tooltip: false },
          textLayer([{ lon: pts[0].lon, lat: pts[0].lat, text: `起 ${pts[0].__xl}` }, { lon: pts.at(-1).lon, lat: pts.at(-1).lat, text: `止 ${pts.at(-1).__xl}` }], { dy: -12 }),
        ]);
      }
      const color = { domain: tracks, range: colorRange(tracks, spec.colorMap) };
      return geo([
        ...baseLayers(map, extent),
        ...flowPair({
          type: 'line', data: rows, encode: { x: 'lon', y: 'lat', series: 'series', color: 'series' }, scale: { color }, style: { lineWidth: 2 },
          legend: { color: { position: 'top', title: false } }, tooltip: { title: '__xl', items: [{ field: 'series', name: enc.series.title }] },
        }, 0.3),
        { type: 'link', data: ends, encode: { x: 'lx', y: 'ly', color: 'series' }, scale: { color }, style: { arrow: true, arrowSize: 8, lineWidth: 2, ...baseMark }, tooltip: false },
        { type: 'point', data: starts, encode: { x: 'lon', y: 'lat', shape: 'point', size: 3.5, color: 'series' }, scale: { color }, style: { fill: '#ffffff', lineWidth: 1.5 }, legend: { size: false }, tooltip: false },
      ]);
    }

    default:
      throw new Error(`未实现的地理图表 ${chart}`);
  }
}
