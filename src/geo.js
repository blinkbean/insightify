// 地理图表的数据层：内置离线底图（assets/geo，由 scripts/build-geo.js 生成）、地名 → 经纬度、分箱聚合。
// prepare() 遇到 catalog 里 geo: true 的图表时转到 prepareGeo()；出图在 geospec.js。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from './theme.js';
import { SpecError, convert, OTHER } from './prepare.js';
import { parseNumber, fmtTimeLabel } from './values.js';

const require = createRequire(import.meta.url);
export const d3geo = require('@antv/vendor/d3-geo');

const load = (f) => JSON.parse(readFileSync(join(ROOT, 'assets/geo', f), 'utf8'));
let CN;
let WORLD;
let CITIES;
export const chinaMap = () => (CN ??= load('china-province.json'));
export const worldMap = () => (WORLD ??= load('world-country.json'));
const cityList = () => (CITIES ??= load('china-city-centers.json').cities);

export const MAPS = ['auto', 'china', 'world'];

// 方格地图布局：[省, 行, 列]，按大致地理位置排布，10 列 × 8 行
export const TILES = [
  ['黑龙江', 0, 8],
  ['内蒙古', 1, 5], ['北京', 1, 6], ['辽宁', 1, 7], ['吉林', 1, 8],
  ['新疆', 2, 2], ['甘肃', 2, 3], ['宁夏', 2, 4], ['山西', 2, 5], ['河北', 2, 6], ['天津', 2, 7],
  ['西藏', 3, 2], ['青海', 3, 3], ['陕西', 3, 4], ['河南', 3, 5], ['山东', 3, 6],
  ['四川', 4, 3], ['重庆', 4, 4], ['湖北', 4, 5], ['安徽', 4, 6], ['江苏', 4, 7],
  ['云南', 5, 3], ['贵州', 5, 4], ['湖南', 5, 5], ['江西', 5, 6], ['浙江', 5, 7], ['上海', 5, 8],
  ['广西', 6, 4], ['广东', 6, 5], ['福建', 6, 6], ['台湾', 6, 7],
  ['海南', 7, 4], ['澳门', 7, 5], ['香港', 7, 6],
];

// —— 地名索引 ——
const PROV_SUFFIX = /(维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市)$/;
const CITY_SUFFIX = /(市|地区|盟|自治州|林区)$/;
const norm = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
// 世界底图里没有面（太小）的国家和地区，只有中心点，可画点不能填色
const SMALL = [
  ['新加坡', ['singapore', 'sg', 'sgp'], [103.82, 1.35]],
  ['巴林', ['bahrain', 'bh', 'bhr'], [50.55, 26.07]],
  ['马尔代夫', ['maldives', 'mv', 'mdv'], [73.5, 4.2]],
  ['毛里求斯', ['mauritius', 'mu', 'mus'], [57.55, -20.25]],
  ['马耳他', ['malta', 'mt', 'mlt'], [14.4, 35.9]],
];
// 并入"中国"的名称（世界底图里台湾已并入中国，香港、澳门在 1:110m 里没有单独的面）
const TO_CHINA = ['中华人民共和国', '中国大陆', '台湾', '中国台湾', '台湾省', '香港', '中国香港', '澳门', '中国澳门',
  'china', "people's republic of china", 'prc', 'taiwan', 'hong kong', 'macau', 'macao', 'cn', 'chn', 'tw', 'twn', 'hk', 'hkg', 'mo', 'mac'];
const COUNTRY_ALIAS = [
  ['美利坚合众国', '美国'], ['us', '美国'], ['usa', '美国'], ['united states', '美国'], ['america', '美国'],
  ['俄罗斯联邦', '俄罗斯'], ['russia', '俄罗斯'], ['南韩', '韩国'], ['korea', '韩国'], ['south korea', '韩国'],
  ['北韩', '朝鲜'], ['north korea', '朝鲜'], ['阿联酋', '阿拉伯联合酋长国'], ['uae', '阿拉伯联合酋长国'],
  ['沙特', '沙特阿拉伯'], ['uk', '英国'], ['britain', '英国'], ['great britain', '英国'], ['英格兰', '英国'],
  ['刚果（金）', '刚果民主共和国'], ['刚果(金)', '刚果民主共和国'], ['刚果（布）', '刚果共和国'], ['刚果(布)', '刚果共和国'],
  ['捷克共和国', '捷克'], ['vietnam', '越南'], ['iran', '伊朗'], ['laos', '老挝'], ['syria', '叙利亚'],
];

let IDX;
function index() {
  if (IDX) return IDX;
  const prov = new Map();
  for (const f of chinaMap().features) { prov.set(f.name, f); prov.set(f.full, f); }
  for (const [a, b] of [['内蒙', '内蒙古'], ['中国台湾', '台湾'], ['中国香港', '香港'], ['中国澳门', '澳门']]) prov.set(a, prov.get(b));
  const cityFull = new Map();
  const cityShort = new Map();
  for (const c of cityList()) {
    if (!cityFull.has(c.name)) cityFull.set(c.name, c);
    if (!cityShort.has(c.short)) cityShort.set(c.short, c);
  }
  const country = new Map();
  const put = (k, v) => { const key = norm(k).toLowerCase(); if (key && key !== '-99' && !country.has(key)) country.set(key, v); };
  for (const f of worldMap().features) {
    const v = { name: f.name, center: f.center, feature: f };
    for (const k of [f.name, f.en, f.long, f.admin, f.iso2, f.iso3]) put(k, v);
  }
  const byName = (n) => country.get(n.toLowerCase());
  for (const [a, b] of COUNTRY_ALIAS) put(a, byName(b));
  for (const a of TO_CHINA) put(a, { ...byName('中国'), merged: true });
  for (const [name, keys, center] of SMALL) for (const k of [name, ...keys]) put(k, { name, center, feature: null });
  IDX = { prov, cityFull, cityShort, country };
  return IDX;
}

// 地名 → { name, center:[lon,lat], level, province?, feature? }，找不到返回 null
export function lookup(value, map) {
  const s = norm(value);
  if (!s) return null;
  const { prov, cityFull, cityShort, country } = index();
  if (map === 'world') {
    const hit = country.get(s.toLowerCase());
    return hit?.name ? { ...hit, level: 'country' } : null;
  }
  const fromProv = (p) => ({ name: p.name, center: p.center, level: 'province', province: p.name });
  const fromCity = (c) => ({ name: c.short, center: c.center, level: 'city', province: c.province });
  if (prov.has(s)) return fromProv(prov.get(s));
  if (cityFull.has(s)) return fromCity(cityFull.get(s));
  const p = prov.get(s.replace(PROV_SUFFIX, ''));
  if (p) return fromProv(p);
  const c = cityShort.get(s.replace(CITY_SUFFIX, ''));
  return c ? fromCity(c) : null;
}

// 一组地名更像中国省市还是国家：返回 { map, rate }，rate 是能匹配上的比例
export function detectMap(values) {
  const vs = [...new Set(values.map(norm).filter(Boolean))];
  if (!vs.length) return { map: 'china', rate: 0 };
  let cn = 0;
  let w = 0;
  for (const v of vs) {
    if (lookup(v, 'china')) cn++;
    if (lookup(v, 'world')) w++;
  }
  return w > cn ? { map: 'world', rate: w / vs.length } : { map: 'china', rate: cn / vs.length };
}

// 中国范围（含南海诸岛）：判断经纬度点用中国底图还是世界底图
const inChina = ([lon, lat]) => lon >= 73 && lon <= 136 && lat >= 3 && lat <= 54;

// 墨卡托纵坐标（度），蜂窝分箱和弧线在这个平面上算，投影到地图上才是正六边形、对称弧线
export const mercY = (lat) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
export const mercLat = (y) => (360 / Math.PI) * Math.atan(Math.exp((y * Math.PI) / 180)) - 90;

const AGG = {
  sum: (a) => a.reduce((s, x) => s + x, 0),
  mean: (a) => a.reduce((s, x) => s + x, 0) / a.length,
  median: (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
  max: (a) => Math.max(...a),
  min: (a) => Math.min(...a),
  count: (a) => a.length,
};
const NICE_CELLS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10];
const autoCell = (span, n) => NICE_CELLS.find((c) => c >= span / n) ?? 10;

function groupBy(rows, key, fn) {
  const g = new Map();
  for (const o of rows) {
    const k = key(o);
    let e = g.get(k);
    if (!e) g.set(k, (e = { first: o, items: [] }));
    e.items.push(o);
  }
  return [...g.values()].map(({ first, items }) => fn(first, items));
}

const list = (m, n = 8) => { const a = [...m.keys()]; return a.slice(0, n).join('、') + (a.length > n ? ` 等 ${a.length} 个` : ''); };

// 类别字段只保留前 n 个，其余归为"其他"
function capColor(rows, n, field, notes) {
  const cnt = new Map();
  for (const o of rows) cnt.set(o.color, (cnt.get(o.color) ?? 0) + 1);
  let dom = [...cnt].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  if (dom.length > n) {
    const keep = new Set(dom.slice(0, n));
    for (const o of rows) if (!keep.has(o.color)) o.color = OTHER;
    notes.push(`${field} 只区分前 ${n} 个，其余 ${dom.length - n} 个归为"${OTHER}"`);
    dom = [...dom.slice(0, n), OTHER];
  }
  return dom;
}

// 数据集中在小范围时放大到数据范围；mode: auto（默认）| none（总显示整张底图）| data（总是按数据范围）
function extentOf(pts, map, mode = 'auto') {
  if (mode === 'none' || !pts.length) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [fw, fh] = map === 'world' ? [360, 150] : [62, 36];
  if (mode !== 'data' && (x1 - x0 > fw * 0.3 || y1 - y0 > fh * 0.3)) return null;
  const px = Math.max(0.05, (x1 - x0) * 0.12);
  const py = Math.max(0.05, (y1 - y0) * 0.12);
  [x0, x1, y0, y1] = [x0 - px, x1 + px, y0 - py, y1 + py];
  return [[x0, y0], [x1, y1]];
}

function checkCoords(out, lonKey, latKey, names, notes) {
  if (!out.length) return out;
  const badLat = out.filter((o) => Math.abs(o[latKey]) > 90).length;
  if (badLat > out.length / 2 && out.every((o) => Math.abs(o[lonKey]) <= 90)) {
    throw new SpecError(`${names[1]} 有 ${badLat} 行超出 ±90，${names[0]} / ${names[1]} 可能写反了`);
  }
  const ok = out.filter((o) => Math.abs(o[lonKey]) <= 180 && Math.abs(o[latKey]) <= 90);
  if (ok.length < out.length) notes.push(`${out.length - ok.length} 行经纬度超出范围，已跳过`);
  return ok;
}

const STR_ROLES = new Set(['region', 'source', 'target', 'color', 'label', 'series']);
const AREA = new Set(['choropleth', 'tile_map', 'map_facet']);
const DENSITY = new Set(['geo_heatmap', 'geo_grid', 'geo_hexbin']);

export function prepareGeo(rows, profile, spec, def, tz) {
  const warnings = [];
  const notes = [];
  const chart = spec.chart;
  const fmap = new Map(profile.fields.map((f) => [f.name, f]));

  // —— 字段校验 ——
  const enc = {};
  for (const [role, r] of Object.entries(def.roles)) {
    const n = spec[role];
    if (n == null) {
      if (r.required) throw new SpecError(`${chart} 需要 ${role}（${r.desc}）`);
      continue;
    }
    if (Array.isArray(n)) throw new SpecError(`${role} 只能是一个字段`);
    const f = fmap.get(n);
    if (!f) throw new SpecError(`字段 "${n}" 不存在。可用字段：${[...fmap.keys()].join(', ')}`);
    if (f.role === 'empty') throw new SpecError(`字段 "${n}" 全部为空`);
    if (!r.types.includes(f.type)) throw new SpecError(`字段 "${n}" 的类型是 ${f.type}，${chart} 的 ${role} 需要 ${r.types.join('/')}`);
    enc[role] = f;
  }
  const has = (k) => !!enc[k];
  if (has('lon') !== has('lat')) throw new SpecError('lon 和 lat 要一起传');
  if (has('lon2') !== has('lat2')) throw new SpecError('lon2 和 lat2 要一起传');
  if ((chart === 'geo_bubble' || chart === 'geo_scatter') && !has('lon') && !has('region')) {
    throw new SpecError(`${chart} 需要 lon + lat（经纬度），或 region（地名）`);
  }
  if (chart === 'od_map' && !(has('source') && has('target')) && !(has('lon') && has('lon2'))) {
    throw new SpecError('od_map 需要 source + target（起止地名），或 lon + lat + lon2 + lat2（起止经纬度）');
  }
  if (chart === 'geo_bubble' && !has('y') && !has('region') && !spec.cluster) {
    throw new SpecError('geo_bubble 用经纬度时需要 y（气泡大小），或传 cluster: true 按网格聚合计数');
  }
  const map0 = spec.map ?? 'auto';
  if (!MAPS.includes(map0)) throw new SpecError(`map 只能是 ${MAPS.join(' | ')}`);
  if (spec.cell != null && !(spec.cell > 0)) throw new SpecError('cell 是格子边长（度），必须大于 0');
  const how = spec.aggregate ?? (enc.y ? (enc.y.percent ? 'mean' : 'sum') : 'count');
  const agg = AGG[how] ?? AGG.sum;

  // —— 类型转换 ——
  let out = [];
  let dropped = 0;
  for (const r of rows) {
    const o = {};
    let ok = true;
    for (const [role, f] of Object.entries(enc)) {
      const raw = r[f.name];
      let v;
      if (role === 'x' || role === 'facet') v = convert(f, raw, tz);
      else if (STR_ROLES.has(role)) v = raw == null || String(raw).trim() === '' ? null : String(raw).trim();
      else v = parseNumber(raw);
      if (v == null || (typeof v === 'number' && !Number.isFinite(v))) { ok = false; break; }
      o[role] = v;
    }
    if (ok) out.push(o);
    else dropped++;
  }
  if (dropped) notes.push(`${dropped} 行因字段为空或无法解析被跳过`);
  if (has('lon')) out = checkCoords(out, 'lon', 'lat', [enc.lon.name, enc.lat.name], notes);
  if (has('lon2')) out = checkCoords(out, 'lon2', 'lat2', [enc.lon2.name, enc.lat2.name], notes);

  // —— 选底图 ——
  let map = map0;
  if (map === 'auto') {
    if (has('lon')) {
      const pts = out.flatMap((o) => (has('lon2') ? [[o.lon, o.lat], [o.lon2, o.lat2]] : [[o.lon, o.lat]]));
      map = pts.filter(inChina).length >= pts.length * 0.95 ? 'china' : 'world';
    } else {
      const vals = out.flatMap((o) => [o.region, o.source, o.target].filter((v) => v != null));
      map = detectMap(vals).map;
    }
  }
  if (chart === 'tile_map' && map === 'world') throw new SpecError('方格地图只支持中国省级，世界数据请用 choropleth');

  const domains = {};
  const extra = { map, extent: null };
  let rowsOut = out;
  const unmatched = new Map();
  const resolve = (v) => {
    const hit = lookup(v, map);
    if (!hit) unmatched.set(v, (unmatched.get(v) ?? 0) + 1);
    return hit;
  };
  const yAgg = (items) => (enc.y ? agg(items.map((o) => o.y)) : items.length);

  if (AREA.has(chart)) {
    // —— 区域：地名归一到省 / 国家，按区域（和分面）聚合 ——
    let rolled = 0;
    const merged = new Set();
    const noArea = new Set();
    const keep = [];
    for (const o of out) {
      const hit = resolve(o.region);
      if (!hit) continue;
      if (map === 'world' && !hit.feature) { noArea.add(hit.name); continue; }
      if (map === 'china') { if (hit.level === 'city') rolled++; o.name = hit.province; }
      else { if (hit.merged) merged.add(o.region); o.name = hit.name; }
      keep.push(o);
    }
    if (rolled) notes.push(`${rolled} 行是地级市名，已按 ${how} 汇总到所在省`);
    if (merged.size) notes.push(`${[...merged].join('、')} 并入"中国"`);
    if (noArea.size) warnings.push(`${[...noArea].join('、')} 在 1:110m 世界底图里太小、没有轮廓，不能填色；要显示可改用 geo_bubble`);
    if (chart === 'map_facet') {
      const f = enc.facet;
      for (const o of keep) o.facet = f.type === 'temporal' ? fmtTimeLabel(o.facet, f.granularity, tz) : String(o.facet);
    }
    rowsOut = groupBy(keep, (o) => `${o.name}\u0001${o.facet ?? ''}`, (first, items) => ({
      name: first.name, y: yAgg(items), ...(chart === 'map_facet' ? { facet: first.facet } : {}),
    }));
    if (enc.y && spec.aggregate == null && !rolled && rowsOut.length < keep.length) {
      warnings.push(`同一地区有多行（${keep.length} 行 → ${rowsOut.length} 组），已按 ${how} 聚合；需要别的口径请传 aggregate`);
    }
    if (chart === 'map_facet') {
      const f = enc.facet;
      // 时间、数值按大小排；类别按数据里出现的顺序
      let order = [...new Set(keep.map((o) => o.facet))];
      if (f.type !== 'nominal') {
        const raw = new Map();
        for (const o of out) raw.set(f.type === 'temporal' ? fmtTimeLabel(o.facet, f.granularity, tz) : String(o.facet), o.facet);
        order.sort((a, b) => (raw.get(a) ?? 0) - (raw.get(b) ?? 0));
      }
      const n = Math.min(spec.topN ?? 4, 4);
      if (order.length > n) {
        notes.push(`${f.name} 有 ${order.length} 个值，只画${f.type === 'nominal' ? '前' : '最后'} ${n} 个`);
        order = f.type === 'nominal' ? order.slice(0, n) : order.slice(-n);
      }
      const keepF = new Set(order);
      rowsOut = rowsOut.filter((o) => keepF.has(o.facet));
      domains.facet = order;
    }
    if (chart === 'tile_map') {
      const pos = new Map(TILES.map(([n, r, c]) => [n, [r, c]]));
      for (const o of rowsOut) [o.r, o.c] = pos.get(o.name);
    }
  } else if (chart === 'geo_bubble' || chart === 'geo_scatter') {
    // —— 点 ——
    if (has('region')) {
      const keep = [];
      for (const o of out) {
        const hit = resolve(o.region);
        if (!hit) continue;
        [o.lon, o.lat] = hit.center;
        o.name = hit.name;
        keep.push(o);
      }
      rowsOut = groupBy(keep, (o) => `${o.name}\u0001${o.color ?? ''}`, (first, items) => ({
        lon: first.lon, lat: first.lat, y: yAgg(items), label: first.label ?? first.name,
        ...(has('color') ? { color: first.color } : {}),
      }));
      if (rowsOut.length < keep.length) notes.push(`按地名汇总：${keep.length} 行 → ${rowsOut.length} 个点（${enc.y ? how : '行数'}）`);
    } else if (chart === 'geo_bubble' && spec.cluster) {
      const span = Math.max(...out.map((o) => o.lon)) - Math.min(...out.map((o) => o.lon));
      const cell = spec.cell ?? autoCell(span, 40);
      rowsOut = groupBy(out, (o) => `${Math.floor(o.lon / cell)},${Math.floor(o.lat / cell)}`, (first, items) => ({
        lon: AGG.mean(items.map((o) => o.lon)), lat: AGG.mean(items.map((o) => o.lat)), y: yAgg(items), n: items.length,
        label: String(items.length),
      }));
      notes.push(`按 ${cell}° 网格聚合：${out.length} 个点 → ${rowsOut.length} 个气泡，位置取格内平均`);
      extra.cell = cell;
    } else if (chart === 'geo_scatter' && out.length > 20000) {
      const step = out.length / 20000;
      rowsOut = Array.from({ length: 20000 }, (_, i) => out[Math.floor(i * step)]);
      notes.push(`${out.length} 个点等间隔抽样到 20000 个；点更多时建议用 geo_heatmap / geo_hexbin`);
    }
    if (has('color')) domains.color = capColor(rowsOut, spec.topN ?? 8, enc.color.name, notes);
    if (!has('region')) extra.extent = extentOf(rowsOut.map((o) => [o.lon, o.lat]), map, spec.zoom);
  } else if (DENSITY.has(chart)) {
    // —— 密度：按方格或六边形分箱 ——
    const lons = out.map((o) => o.lon);
    const lats = out.map((o) => o.lat);
    const span = Math.max(Math.max(...lons) - Math.min(...lons), Math.max(...lats) - Math.min(...lats), 0.01);
    const cell = spec.cell ?? autoCell(span, chart === 'geo_heatmap' ? 90 : chart === 'geo_grid' ? 45 : 35);
    extra.cell = cell;
    if (chart === 'geo_hexbin') {
      const r = cell / Math.sqrt(3); // cell 是相邻六边形中心的水平距离
      const dx = r * Math.sqrt(3);
      const dy = r * 1.5;
      rowsOut = groupBy(out, (o) => hexKey(o.lon, mercY(o.lat), dx, dy), (first, items) => {
        const [i, j] = hexKey(first.lon, mercY(first.lat), dx, dy).split(',').map(Number);
        const cx = (i + (j & 1) / 2) * dx;
        const cy = j * dy;
        const ring = Array.from({ length: 6 }, (_, k) => {
          const a = Math.PI / 6 + (k * Math.PI) / 3;
          return [cx + r * Math.cos(a), mercLat(cy + r * Math.sin(a))];
        });
        return { lon: cx, lat: mercLat(cy), ring, y: yAgg(items), n: items.length };
      });
    } else {
      rowsOut = groupBy(out, (o) => `${Math.floor(o.lon / cell)},${Math.floor(o.lat / cell)}`, (first, items) => {
        const i = Math.floor(first.lon / cell);
        const j = Math.floor(first.lat / cell);
        return { lon: (i + 0.5) * cell, lat: (j + 0.5) * cell, lon0: i * cell, lat0: j * cell, lon1: (i + 1) * cell, lat1: (j + 1) * cell, y: yAgg(items), n: items.length };
      });
    }
    notes.push(`${chart === 'geo_hexbin' ? '六边形' : '方格'}边长约 ${cell}°（${Math.round(cell * 111)} km），${out.length} 个点 → ${rowsOut.length} 格，格内按 ${enc.y ? how : '点数'} 统计${spec.cell == null ? '；可用 cell 调整' : ''}`);
    if (chart === 'geo_heatmap') notes.push('颜色深浅只表示相对密度，没有刻度');
    extra.extent = extentOf(out.map((o) => [o.lon, o.lat]), map, spec.zoom);
  } else if (chart === 'od_map') {
    // —— OD：起止点 → 汇总相同的起止对 ——
    const ends = [];
    for (const o of out) {
      if (has('source')) {
        const a = resolve(o.source);
        const b = resolve(o.target);
        if (!a || !b) continue;
        ends.push({ s: a.name, t: b.name, a: a.center, b: b.center, y: o.y });
      } else {
        const k = (x, y) => `${+x.toFixed(2)},${+y.toFixed(2)}`;
        ends.push({ s: k(o.lon, o.lat), t: k(o.lon2, o.lat2), a: [o.lon, o.lat], b: [o.lon2, o.lat2], y: o.y });
      }
    }
    let routes = groupBy(ends, (e) => `${e.s}\u0001${e.t}`, (first, items) => ({
      s: first.s, t: first.t, slon: first.a[0], slat: first.a[1], tlon: first.b[0], tlat: first.b[1],
      y: enc.y ? agg(items.map((e) => e.y)) : items.length,
    }));
    const self = routes.filter((r) => r.s === r.t).length;
    if (self) { routes = routes.filter((r) => r.s !== r.t); notes.push(`${self} 组起点和终点相同，不画线`); }
    routes.sort((p, q) => q.y - p.y);
    const total = AGG.sum(routes.map((r) => r.y));
    const n = spec.topN ?? 30;
    if (routes.length > n) {
      const kept = AGG.sum(routes.slice(0, n).map((r) => r.y));
      notes.push(`共 ${routes.length} 条线，只画最大的 ${n} 条（占 ${total ? Math.round((kept / total) * 100) : 0}%）；可用 topN 调整`);
      routes = routes.slice(0, n);
    }
    const nodes = new Map();
    for (const r of routes) {
      for (const [name, lon, lat] of [[r.s, r.slon, r.slat], [r.t, r.tlon, r.tlat]]) {
        const e = nodes.get(name) ?? { name, lon, lat, y: 0 };
        e.y += r.y;
        nodes.set(name, e);
      }
    }
    extra.nodes = [...nodes.values()].sort((p, q) => q.y - p.y);
    rowsOut = routes;
    if (has('lon')) extra.extent = extentOf(extra.nodes.map((o) => [o.lon, o.lat]), map, spec.zoom);
  } else if (chart === 'geo_path') {
    // —— 轨迹：按 series 分组、按 x 排序 ——
    let tracks = groupBy(out, (o) => o.series, (first, items) => ({ series: first.series, pts: items.sort((a, b) => a.x - b.x) }));
    const short = tracks.filter((t) => t.pts.length < 2).length;
    if (short) notes.push(`${short} 条轨迹只有 1 个点，不画`);
    tracks = tracks.filter((t) => t.pts.length >= 2).sort((a, b) => b.pts.length - a.pts.length);
    const n = spec.topN ?? 10;
    if (tracks.length > n) { notes.push(`共 ${tracks.length} 条轨迹，只画点数最多的 ${n} 条`); tracks = tracks.slice(0, n); }
    rowsOut = [];
    for (const t of tracks) {
      let pts = t.pts;
      if (pts.length > 600) { const step = pts.length / 600; pts = Array.from({ length: 600 }, (_, i) => t.pts[Math.floor(i * step)]); pts.push(t.pts.at(-1)); }
      for (const o of pts) rowsOut.push({ series: t.series, x: o.x, lon: o.lon, lat: o.lat, __xl: enc.x.type === 'temporal' ? fmtTimeLabel(o.x, enc.x.granularity, tz) : String(o.x) });
    }
    domains.series = tracks.map((t) => t.series);
    extra.extent = extentOf(rowsOut.map((o) => [o.lon, o.lat]), map, spec.zoom);
  }

  if (spec.animate) notes.push(`animate：HTML 里${(spec.animate.mode ?? spec.animate) === 'comet' ? '亮点带拖尾' : '虚线'}沿起点 → 终点方向移动${spec.animate.base === false ? '，静态底线和箭头隐藏' : ''}；PNG 是静态图`);
  if (unmatched.size) warnings.push(`${unmatched.size} 个地名在${map === 'world' ? '世界' : '中国'}底图里找不到，已跳过：${list(unmatched)}`);
  if (!rowsOut.length) throw new SpecError(`没有可绘制的数据${unmatched.size ? '：地名都对不上底图，检查 region / source / target 字段或 map 参数' : ''}`);

  // —— 标题 ——
  const unit = spec.yUnit ? `（${spec.yUnit}）` : '';
  const info = {};
  for (const [role, f] of Object.entries(enc)) info[role] = { field: f.name, title: f.name, type: f.type, granularity: f.granularity };
  const yName = enc.y?.name ?? (chart === 'od_map' ? '次数' : DENSITY.has(chart) || spec.cluster ? '点数' : '行数');
  info.y = { field: yName, title: `${spec.yTitle ?? yName}${unit}`, kind: 'linear' };

  return {
    chart, def, spec, rows: rowsOut, enc: info, domains, agg: how, warnings, notes, extra,
    measureProfiles: enc.y ? [enc.y] : [], counts: { input: rows.length, plotted: rowsOut.length },
  };
}

// 尖顶六边形分箱（与 d3-hexbin 相同的算法），返回格子坐标 "i,j"
function hexKey(x, y, dx, dy) {
  const py = y / dy;
  let pj = Math.round(py);
  const px = x / dx - (pj & 1) / 2;
  let pi = Math.round(px);
  const py1 = py - pj;
  if (Math.abs(py1) * 3 > 1) {
    const px1 = px - pi;
    const pi2 = pi + (px < pi ? -1 : 1) / 2;
    const pj2 = pj + (py < pj ? -1 : 1);
    const px2 = px - pi2;
    const py2 = py - pj2;
    if (px1 * px1 + py1 * py1 > px2 * px2 + py2 * py2) { pi = pi2 + (pj & 1 ? 1 : -1) / 2; pj = pj2; }
  }
  return `${pi},${pj}`;
}
