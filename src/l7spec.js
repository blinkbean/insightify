// L7 引擎（spec.engine = "l7"）：地理图表的 HTML 用 AntV L7（WebGL）渲染，PNG 仍走 G2 静态图。
// 数据整理沿用 geo.js（prepare 的结果），这里只把整理好的 rows 转成 L7 的图层配置。
// 支持的样式：
//   od_map     —— 平面弧线 / 直线 / 大圆航线；l7.arcHeight > 0 时是离地拱起的 3D 弧线；animate 时光带沿线流动
//   geo_path   —— 轨迹；animate 时用 L7 trips 图层按时间回放，带渐隐拖尾
//   choropleth / geo_grid / geo_hexbin —— 填色；l7.extrude 时按数值挤出成立体块
//   geo_heatmap —— 连续热力；geo_bubble / geo_scatter —— 点，l7.pulse 时点有涟漪动画
// 底图不用瓦片，画 assets/geo 里的省界 / 国界，离线可用。
import { chinaMap, worldMap } from './geo.js';
import { routePoints, geoHeight } from './geospec.js';
import { pickFormat } from './g2spec.js';
import { colorRange, PALETTE, PALETTE_DARK } from './theme.js';
import { FORMATTERS } from './formatters.js';
import { animOptions } from './anim.js';
import { THEMES } from './darkmode.js';

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const ramp = ([a, b], n) => Array.from({ length: n }, (_, i) => mix(a, b, i / (n - 1)));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PAL_DARK = Object.fromEntries(PALETTE.map((c, i) => [c, PALETTE_DARK[i]]));

const THEME = {
  light: {
    bg: '#ffffff', land: '#eef1f5', border: '#c9cfd8', text: '#1d2129', sub: '#4e5969', halo: '#ffffff',
    flow: ['#f7c58f', '#c43c0e'], seq: ['#d6e4f7', '#1d4fa8'], div: ['#c2412d', '#f4f4f4', '#2f6fdf'], node: '#ffffff', track: '#2f6fdf',
    heat: [[0, '#fff1d600'], [0.15, '#fff1d6'], [0.45, '#fbb45c'], [0.75, '#e5533a'], [1, '#9d0f2b']],
  },
  dark: {
    bg: '#16181d', land: '#232831', border: '#3d4450', text: '#e5e6eb', sub: '#a9aeb8', halo: '#16181d',
    flow: ['#8a4a22', '#ff8a50'], seq: ['#263d66', '#7fb2ff'], div: ['#f06a3a', '#3a3f48', '#5b9bff'], node: '#ffffff', track: '#5b9bff',
    heat: [[0, '#2b1a1200'], [0.15, '#9c3b1f'], [0.45, '#f06a3a'], [0.75, '#ff9b5c'], [1, '#ffd36b']],
  },
};

const fc = (features) => ({ type: 'FeatureCollection', features });
const feat = (geometry, properties) => ({ type: 'Feature', properties, geometry });

// 底图（所有 L7 图共用一份，HTML 里只内联一次，图层里用 "@china" / "@world" 引用）
let BASE;
export function l7Basemaps() {
  if (BASE) return BASE;
  const cn = chinaMap();
  BASE = {
    china: fc(cn.features.map((f) => feat(f.geometry, { name: f.name }))),
    chinaInset: fc([feat(cn.inset.geometry, {})]),
    chinaFrame: fc([feat(cn.insetFrame.geometry, {})]),
    world: fc(worldMap().features.map((f) => feat(f.geometry, { name: f.name }))),
  };
  return BASE;
}

function bboxOf(collections) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = (c) => { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(walk); };
  for (const f of collections.flatMap((x) => x.features)) walk(f.geometry.coordinates);
  return [[x0, y0], [x1, y1]];
}

// 颜色比例尺（和 geospec 的 colorScale 规则一致）：有正有负用发散色；quantile / quantize 分 5 档；默认连续
function colorScale(vals, classify, th) {
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  if (lo < 0 && hi > 0) { const m = Math.max(-lo, hi); return { type: 'linear', domain: [-m, m], range: th.div }; }
  if (classify === 'quantile' && vals.length >= 5) {
    const s = [...vals].sort((a, b) => a - b);
    const q = (p) => { const i = (s.length - 1) * p; const k = Math.floor(i); return s[k] + (s[Math.ceil(i)] - s[k]) * (i - k); };
    return { type: 'threshold', domain: [0.2, 0.4, 0.6, 0.8].map(q), range: ramp(th.seq, 5) };
  }
  if (classify === 'quantize') return { type: 'quantize', domain: [lo, hi], range: ramp(th.seq, 5) };
  return { type: 'linear', domain: [lo === hi ? 0 : lo, hi], range: th.seq };
}

export const L7_OPTIONS = ['pitch', 'arcHeight', 'extrude', 'pulse'];
function l7Options(o = {}) {
  for (const k of Object.keys(o)) if (!L7_OPTIONS.includes(k)) throw new Error(`l7 选项只有 ${L7_OPTIONS.join(' | ')}，没有 ${k}`);
  if (o.pitch != null && !(o.pitch >= 0 && o.pitch <= 60)) throw new Error('l7.pitch 是倾斜角度，范围 0~60');
  if (o.arcHeight != null && !(o.arcHeight >= 0 && o.arcHeight <= 1)) throw new Error('l7.arcHeight 是弧顶高度占距离的比例，范围 0~1，常用 0.2~0.4');
  return o;
}

export function toL7(p, { width } = {}) {
  const { chart, rows, enc, domains, spec, extra } = p;
  const theme = spec.theme ?? process.env.CHART_THEME ?? 'light';
  if (!THEMES.includes(theme)) throw new Error(`theme 只能是 ${THEMES.join(' | ')}`);
  const th = THEME[theme];
  const o = l7Options(spec.l7);
  const W = spec.width ?? width ?? 640;
  const H = spec.height ?? geoHeight(p, W);
  const F = FORMATTERS[pickFormat(p)];
  const yTitle = enc.y?.title ?? '数值';
  const map = extra.map;
  const cat = (domain) => colorRange(domain, spec.colorMap).map((c) => (theme === 'dark' ? PAL_DARK[c] ?? c : c));
  const anim = chart === 'od_map' || chart === 'geo_path' ? animOptions(spec.animate) : null;
  const B = l7Basemaps();
  const baseRefs = map === 'world' ? ['world'] : ['china', 'chinaInset', 'chinaFrame'];
  const layers = [
    { id: 'base', type: 'polygon', data: `@${baseRefs[0]}`, fill: th.land, stroke: th.border, strokeWidth: 0.6 },
    ...(map === 'china' ? [
      { id: 'inset', type: 'polygon', data: '@chinaInset', fill: th.land, stroke: th.border, strokeWidth: 0.4 },
      { id: 'frame', type: 'polygon', data: '@chinaFrame', fill: '#00000000', stroke: th.border, strokeWidth: 0.8 },
    ] : []),
  ];
  let legend = null;
  let pitch = o.pitch ?? 0;
  const seqLegend = (scale, vals) => ({ type: 'ramp', title: yTitle, colors: scale.range, labels: [F(Math.min(...vals)), F(Math.max(...vals))] });
  const elevation = (vals) => ({ field: 'y', scale: { type: 'linear', domain: [0, Math.max(...vals)], range: [0, map === 'world' ? 1.6e6 : 6e5] } });

  switch (chart) {
    case 'od_map': {
      const vals = rows.map((r) => r.y);
      const dom = [Math.min(...vals), Math.max(...vals)];
      const wMul = anim?.width ?? 1;
      const lift = o.arcHeight ?? 0;
      const shape = spec.shape ?? (map === 'world' ? 'great_circle' : 'arc');
      // 3D 弧线和大圆用 L7 的 arc 图层（大圆插值，可拱起）；平面弧线、直线沿用 G2 版的采样点
      const kind = lift > 0 || shape === 'great_circle' ? 'arc' : 'line';
      if (lift > 0 && o.pitch == null) pitch = 45;
      const data = fc([...rows].reverse().map((r) => feat(
        { type: 'LineString', coordinates: kind === 'arc' ? [[r.slon, r.slat], [r.tlon, r.tlat]] : routePoints([r.slon, r.slat], [r.tlon, r.tlat], shape)[0] },
        { v: r.y, __tip: `${r.s} → ${r.t} · ${yTitle} ${F(r.y)}` },
      )));
      const line = {
        type: kind, data, ...(kind === 'arc' ? { arcHeight: lift } : {}),
        stroke: anim?.color ?? { field: 'v', scale: { type: 'linear', domain: dom, range: th.flow } },
        strokeWidth: { field: 'v', scale: { type: 'linear', domain: dom, range: [0.8 * wMul, 4 * wMul] } },
        strokeLinecap: 'round',
      };
      if (!anim) layers.push({ id: 'od', ...line, pickable: true });
      else {
        // 底线调淡，上面一层同样的线带 strokeAnimation：一段光带沿起点 → 终点移动
        if (anim.base !== false) layers.push({ id: 'od-base', ...line, opacity: 0.3, pickable: true });
        const duration = Math.round(anim.speed ? 240000 / anim.speed : anim.mode === 'comet' ? 2200 : 3000);
        layers.push({
          id: 'od-flow', ...line, pickable: anim.base === false, strokeAnimation: { duration },
          ...(anim.mode === 'comet' ? { glow: { radius: 4, opacity: 0.6 } } : { strokeDasharray: [8, 6] }),
        });
      }
      const nodes = extra.nodes;
      layers.push({
        id: 'nodes', type: 'point', pickable: true,
        data: fc(nodes.map((n) => feat({ type: 'Point', coordinates: [n.lon, n.lat] }, { y: n.y, name: n.name, __tip: `${n.name} · 进出合计 ${F(n.y)}` }))),
        radius: { field: 'y', scale: { type: 'sqrt', range: [2.5, 7] } }, fill: th.node, stroke: th.flow[1], strokeWidth: 1.2,
        ...(anim ? { pulse: { duration: 1800, radiusScale: 2.6 } } : {}),
      });
      layers.push(textLayer(nodes.slice(0, Math.max(spec.labels ?? 6, 8)).map((n) => [n.lon, n.lat, n.name]), th));
      legend = anim?.color ? null : { type: 'ramp', title: yTitle, colors: th.flow, labels: [F(dom[0]), F(dom[1])] };
      break;
    }

    case 'geo_path': {
      const tracks = domains.series;
      const colors = tracks.length === 1 ? [th.track] : cat(tracks);
      const by = new Map(tracks.map((t) => [t, []]));
      for (const r of rows) by.get(r.series).push(r);
      const t0 = Math.min(...rows.map((r) => r.x));
      const t1 = Math.max(...rows.map((r) => r.x));
      const sec = (x) => (x - t0) / 1000;
      const data = fc(tracks.map((t) => {
        const pts = by.get(t);
        return feat({ type: 'LineString', coordinates: pts.map((q) => [q.lon, q.lat]) }, {
          series: t, timestamps: pts.map((q) => sec(q.x)), __tip: `${t} · ${pts[0].__xl} → ${pts.at(-1).__xl}`,
        });
      }));
      const stroke = anim?.color ?? (tracks.length === 1 ? th.track : { field: 'series', scale: { type: 'ordinal', domain: tracks, range: colors } });
      const w = 2 * (anim?.width ?? 1);
      if (!anim || anim.base !== false) layers.push({ id: 'track', type: 'line', data, stroke, strokeWidth: w, opacity: anim ? 0.3 : 1, pickable: true, strokeLinejoin: 'round' });
      if (anim) {
        // trips：按每个点的时间回放，拖尾覆盖 15% 的时间跨度，一圈约 10 秒（speed 是 px/s 时按比例加快）
        const span = Math.max(1, sec(t1));
        layers.push({ id: 'trips', type: 'trips', data, stroke, strokeWidth: w * 1.6, trailDuration: span * 0.15, speed: (span / 10) * (anim.speed ? anim.speed / 110 : 1), pickable: anim.base === false });
      }
      layers.push({
        id: 'starts', type: 'point', radius: 3.5, fill: th.node, strokeWidth: 1.5, stroke,
        data: fc(tracks.map((t) => feat({ type: 'Point', coordinates: [by.get(t)[0].lon, by.get(t)[0].lat] }, { series: t, __tip: `${t} 起点 ${by.get(t)[0].__xl}` }))),
        pickable: true,
      });
      legend = tracks.length > 1 ? { type: 'items', items: tracks.map((t, i) => [t, colors[i]]) } : null;
      break;
    }

    case 'choropleth': {
      const byName = new Map(rows.map((r) => [r.name, r]));
      const vals = rows.map((r) => r.y);
      const scale = colorScale(vals, spec.classify, th);
      const feats = (map === 'world' ? worldMap() : chinaMap()).features.filter((f) => byName.has(f.name));
      layers.push({
        id: 'fill', type: 'polygon', pickable: true, stroke: o.extrude ? th.border : th.halo, strokeWidth: 0.6,
        data: fc(feats.map((f) => feat(f.geometry, { name: f.name, y: byName.get(f.name).y, __tip: `${f.name} · ${yTitle} ${F(byName.get(f.name).y)}` }))),
        fill: { field: 'y', scale },
        ...(o.extrude ? { elevation: elevation(vals), extruded: true } : {}),
      });
      const top = [...rows].sort((a, b) => b.y - a.y).slice(0, spec.labels ?? 6);
      const centers = new Map(feats.map((f) => [f.name, f.center]));
      if (!o.extrude) layers.push(textLayer(top.map((r) => [...centers.get(r.name), `${r.name} ${F(r.y)}`]), th));
      legend = seqLegend(scale, vals);
      if (o.extrude && o.pitch == null) pitch = 45;
      break;
    }

    case 'geo_grid':
    case 'geo_hexbin': {
      const vals = rows.map((r) => r.y);
      const s = [...vals].sort((a, b) => a - b);
      const skew = s.at(-1) / Math.max(1e-9, s[Math.floor(s.length / 2)]) > 10;
      const scale = spec.classify ? colorScale(vals, spec.classify, th) : { type: skew ? 'sqrt' : 'linear', domain: [0, s.at(-1)], range: th.seq };
      const ring = (r) => (chart === 'geo_grid'
        ? [[r.lon0, r.lat0], [r.lon1, r.lat0], [r.lon1, r.lat1], [r.lon0, r.lat1], [r.lon0, r.lat0]]
        : [...r.ring, r.ring[0]]);
      layers.push({
        id: 'cells', type: 'polygon', pickable: true, opacity: 0.92, stroke: th.halo, strokeWidth: chart === 'geo_hexbin' ? 0.4 : 0,
        data: fc(rows.map((r) => feat({ type: 'Polygon', coordinates: [ring(r)] }, { y: r.y, __tip: `${yTitle} ${F(r.y)} · ${r.n} 个点` }))),
        fill: { field: 'y', scale },
        ...(o.extrude ? { elevation: elevation(vals), extruded: true } : {}),
      });
      legend = seqLegend(scale, vals);
      if (o.extrude && o.pitch == null) pitch = 45;
      break;
    }

    case 'geo_heatmap': {
      // 权重归一到 0~1，半径和强度调小，避免大片饱和成一块
      const wMax = Math.sqrt(Math.max(...rows.map((r) => Math.max(0, r.y)), 1e-9));
      layers.push({
        id: 'heat', type: 'heatmap', radius: clamp(Math.round(W / 45), 8, 24), intensity: 0.6,
        data: fc(rows.map((r) => feat({ type: 'Point', coordinates: [r.lon, r.lat] }, { w: Math.sqrt(Math.max(0, r.y)) / wMax }))),
        weight: { field: 'w' }, colorRamp: th.heat.map(([position, color]) => ({ position, color })),
      });
      legend = { type: 'ramp', title: '相对密度', colors: th.heat.slice(1).map((x) => x[1]), labels: ['低', '高'] };
      break;
    }

    case 'geo_bubble':
    case 'geo_scatter': {
      const colorDom = domains.color;
      const colors = colorDom ? cat(colorDom) : null;
      const bubble = chart === 'geo_bubble';
      const n = rows.length;
      layers.push({
        id: 'points', type: 'point', pickable: n <= 5000, opacity: bubble ? 0.65 : n > 5000 ? 0.45 : 0.8,
        data: fc(rows.map((r) => feat({ type: 'Point', coordinates: [r.lon, r.lat] }, {
          y: r.y ?? 1, c: r.color ?? '', __tip: bubble ? `${r.label} · ${yTitle} ${F(r.y)}` : `${r.lon.toFixed(3)}, ${r.lat.toFixed(3)}${r.color ? ` · ${r.color}` : ''}`,
        }))),
        radius: bubble ? { field: 'y', scale: { type: 'sqrt', range: [3, clamp(Math.round(W / 24), 10, 26)] } } : n > 5000 ? 1.2 : n > 1000 ? 1.8 : 3,
        fill: colors ? { field: 'c', scale: { type: 'ordinal', domain: colorDom, range: colors } } : theme === 'dark' ? PALETTE_DARK[0] : PALETTE[0],
        strokeWidth: 0,
        ...(o.pulse ? { pulse: { duration: 2000, radiusScale: bubble ? 1.8 : 3 } } : {}),
      });
      if (bubble) {
        const top = [...rows].sort((a, b) => b.y - a.y).slice(0, spec.labels ?? 6);
        layers.push(textLayer(top.map((r) => [r.lon, r.lat, r.label]), th));
      }
      legend = colors ? { type: 'items', items: colorDom.map((d, i) => [d, colors[i]]) } : null;
      break;
    }

    default:
      throw new Error(`${chart} 还没有 L7 版本`);
  }

  // 世界地图以太平洋为中心（经度 -30 ~ 330，中心 150°E），中国到美洲的线不会被地图边缘切断（和 G2 版一致）
  const bounds = extra.extent ?? (map === 'world' ? [[-30, -50], [330, 72]] : bboxOf(baseRefs.map((k) => B[k])));
  const center = null;
  return {
    width: W, height: H, center, bg: th.bg, text: th.text, sub: th.sub, pitch, bounds,
    title: spec.title ?? null, subtitle: spec.subtitle ?? null, legend,
    layers: layers.filter(Boolean).map((l, i) => ({ zIndex: i, ...l })),
  };
}

function textLayer(items, th) {
  if (!items.length) return null;
  return {
    id: 'labels', type: 'text', collision: true, fontSize: 11, fill: th.text, haloColor: th.halo, offset: [0, -12],
    data: fc(items.map(([lon, lat, text]) => feat({ type: 'Point', coordinates: [lon, lat] }, { text: String(text) }))),
    text: { field: 'text' },
  };
}

// 浏览器端：建 L7 地图、按顺序加图层、加标题和图例。cfg 由 toL7 生成，BASE 是 l7Basemaps()。返回 stop()。
// 预览页 cooperative: true：滚轮不缩放地图（按住 Ctrl / ⌘ 才缩放），避免页面滚动被地图吃掉。
export const L7_SRC = `function mountL7(el, cfg, BASE, opt) {
  opt = opt || {};
  el.textContent = '';
  el.style.position = 'relative';
  el.style.height = cfg.height + 'px';
  el.style.background = cfg.bg;
  var box = document.createElement('div');
  box.style.cssText = 'position:absolute;inset:0';
  el.appendChild(box);
  var top = 12;
  var over = document.createElement('div');
  over.style.cssText = 'position:absolute;left:14px;top:10px;z-index:2;pointer-events:none;font-size:12px;color:' + cfg.sub;
  if (cfg.title) {
    var t = document.createElement('div');
    t.textContent = cfg.title;
    t.style.cssText = 'font-size:15px;font-weight:600;color:' + cfg.text;
    over.appendChild(t); top += 26;
  }
  var lg = cfg.legend;
  if (lg && lg.type === 'ramp') {
    var w = document.createElement('div');
    w.style.marginTop = '6px';
    var tt = document.createElement('div'); tt.textContent = lg.title; w.appendChild(tt);
    var bar = document.createElement('div');
    bar.style.cssText = 'width:160px;height:8px;border-radius:4px;margin:3px 0;background:linear-gradient(to right,' + lg.colors.join(',') + ')';
    w.appendChild(bar);
    var lab = document.createElement('div');
    lab.style.cssText = 'width:160px;display:flex;justify-content:space-between';
    lg.labels.forEach(function (s) { var x = document.createElement('span'); x.textContent = s; lab.appendChild(x); });
    w.appendChild(lab); over.appendChild(w); top += 52;
  } else if (lg && lg.type === 'items') {
    var row = document.createElement('div');
    row.style.cssText = 'margin-top:6px;display:flex;flex-wrap:wrap;gap:4px 12px;max-width:' + (cfg.width - 40) + 'px';
    lg.items.forEach(function (it) {
      var s = document.createElement('span');
      var dot = document.createElement('i');
      dot.style.cssText = 'display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;background:' + it[1];
      s.appendChild(dot); s.appendChild(document.createTextNode(it[0])); row.appendChild(s);
    });
    over.appendChild(row); top += 24;
  }
  el.appendChild(over);
  var stopped = false;
  var map = new L7.Map({
    container: box,
    map: { type: 'none', backgroundColor: cfg.bg, cooperativeGestures: !!opt.cooperative },
    tooltip: function (i) { return (i && i.properties && i.properties.__tip) || null; },
  });
  map.ready.then(function () {
    if (stopped) return;
    map.fitBounds(cfg.bounds, { padding: [top + 8, 16, 16, 16] });
    if (cfg.center) map.setCenter(cfg.center);
    if (cfg.pitch) map.setPitch(cfg.pitch);
    return cfg.layers.reduce(function (pr, l) {
      return pr.then(function () {
        if (stopped) return;
        var c = Object.assign({}, l);
        if (typeof c.data === 'string' && c.data.charAt(0) === '@') c.data = BASE[c.data.slice(1)];
        return map.addLayer(c);
      });
    }, Promise.resolve());
  }).then(function () { el.dataset.l7 = 'ok'; }).catch(function (e) { el.dataset.l7 = 'error: ' + e.message; console.error(e); });
  return function stop() { stopped = true; try { map.destroy(); } catch (e) {} };
}`;
