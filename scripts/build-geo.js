#!/usr/bin/env node
// 把下载的原始 GeoJSON 转成项目内置的离线底图：assets/geo/*.json。只在更新底图时运行一次。
// 用法：node scripts/build-geo.js <DataV 下载目录> <Natural Earth 下载目录>
//   DataV 目录：china.json（100000_full.json，省级）+ prov/<adcode>.json（各省 *_full.json，地级市）
//   Natural Earth 目录：world.geojson（ne_110m_admin_0_countries.geojson）
// 处理：坐标保留 3 位小数并用 Douglas-Peucker 简化；外环统一成顺时针（d3-geo 的要求）；
// 中国底图把南海诸岛和九段线缩小放到右下角小框；世界底图去掉南极洲，台湾并入中国。
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/theme.js';

const [cnDir, worldDir] = process.argv.slice(2);
if (!cnDir || !worldDir) {
  console.error('用法：node scripts/build-geo.js <DataV 下载目录> <Natural Earth 下载目录>');
  process.exit(1);
}
const OUT = join(ROOT, 'assets/geo');
mkdirSync(OUT, { recursive: true });

const r3 = (v) => Math.round(v * 1000) / 1000;
const ringArea = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; };

// 闭合环首尾是同一点，直接做 Douglas-Peucker 时所有点到"首尾连线"的距离都是 0，整个环会被删光。
// 所以先在离起点最远的点处切成两段，分别简化再拼回去。
function simplify(pts, tol) {
  if (pts.length <= 4) return pts;
  const [fx, fy] = pts[0];
  const [lx, ly] = pts[pts.length - 1];
  if (fx === lx && fy === ly) {
    let k = 1, md = -1;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.hypot(pts[i][0] - fx, pts[i][1] - fy);
      if (d > md) { md = d; k = i; }
    }
    const a = simplifyOpen(pts.slice(0, k + 1), tol);
    const b = simplifyOpen(pts.slice(k), tol);
    return [...a, ...b.slice(1)];
  }
  return simplifyOpen(pts, tol);
}

function simplifyOpen(pts, tol) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x1, y1] = pts[a], [x2, y2] = pts[b];
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1e-12;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / len;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// 简化一个环；太小的环（简化后少于 4 个点）丢掉。clockwise=true 时外环转成顺时针
function cleanRing(ring, tol, exterior, flip) {
  let r = ring.map(([x, y]) => [r3(x), r3(y)]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  r = simplify(r, tol);
  if (r.length < 4) return null;
  // 小岛四舍五入后可能塌成面积为 0 的环，方向无法判断，直接丢掉
  if (Math.abs(ringArea(r)) < 1e-6) return null;
  if (flip) r.reverse();
  // 保证外环顺时针（经纬度平面上面积为负）、内环逆时针
  const a = ringArea(r);
  if ((exterior && a > 0) || (!exterior && a < 0)) r.reverse();
  return r;
}

function polygonsOf(g) {
  if (!g) return [];
  return g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [];
}
function toGeometry(polys, tol) {
  const out = [];
  for (const p of polys) {
    const ext = cleanRing(p[0], tol, true);
    if (!ext) continue;
    out.push([ext, ...p.slice(1).map((h) => cleanRing(h, tol, false)).filter(Boolean)]);
  }
  return out.length ? { type: 'MultiPolygon', coordinates: out } : null;
}

const SUFFIX = /(维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市)$/;
const shortName = (n) => n.replace(SUFFIX, '');

// —— 中国省级 ——
const cn = JSON.parse(readFileSync(join(cnDir, 'china.json'), 'utf8'));
// 南海小框：源范围 → 右下角目标范围（经纬度线性变换）
const SRC = { x0: 106, x1: 123, y0: 3, y1: 24.8 };
const DST = { x0: 127.6, y1: 25.6 };
const S = 0.34;
const inset = ([x, y]) => [r3(DST.x0 + (x - SRC.x0) * S), r3(DST.y1 - (SRC.y1 - y) * S)];
const insetBox = [[SRC.x0, SRC.y0], [SRC.x1, SRC.y0], [SRC.x1, SRC.y1], [SRC.x0, SRC.y1], [SRC.x0, SRC.y0]].map(inset);

const provinces = [];
const insetPolys = [];
for (const f of cn.features) {
  const p = f.properties;
  const polys = polygonsOf(f.geometry);
  if (!p.name) { // 九段线
    insetPolys.push(...polys.map((poly) => poly.map((ring) => ring.map(inset))));
    continue;
  }
  const main = [];
  for (const poly of polys) {
    const maxLat = Math.max(...poly[0].map((c) => c[1]));
    if (p.adcode === 460000 && maxLat < 17.5) insetPolys.push(poly.map((ring) => ring.map(inset)));
    else main.push(poly);
  }
  provinces.push({
    type: 'Feature', name: shortName(p.name), full: p.name, adcode: p.adcode,
    center: (p.centroid ?? p.center).map(r3), capital: p.center.map(r3),
    geometry: toGeometry(main, 0.02),
  });
}
const insetGeom = toGeometry(insetPolys, 0.01);
writeFileSync(join(OUT, 'china-province.json'), JSON.stringify({
  source: 'DataV GeoAtlas areas_v3（省级）。南海诸岛与九段线已缩放到右下角小框，仅供内部分析，非标准地图。',
  features: provinces,
  inset: { type: 'Feature', name: '南海诸岛', geometry: insetGeom },
  insetFrame: { type: 'Feature', name: '南海诸岛', geometry: { type: 'MultiPolygon', coordinates: [[[...insetBox].reverse()]] } },
}));

// —— 地级市中心点（区域名映射到经纬度用）——
const cities = [];
const provDir = join(cnDir, 'prov');
if (existsSync(provDir)) {
  for (const file of readdirSync(provDir).filter((f) => f.endsWith('.json'))) {
    let d;
    try { d = JSON.parse(readFileSync(join(provDir, file), 'utf8')); } catch { continue; }
    const prov = provinces.find((x) => String(x.adcode) === file.replace('.json', ''));
    for (const f of d.features ?? []) {
      const p = f.properties;
      if (p.level !== 'city' || !p.center) continue;
      cities.push({ name: p.name, short: p.name.replace(/(市|地区|盟|自治州|林区)$/, ''), province: prov?.name, center: (p.centroid ?? p.center).map(r3) });
    }
  }
}
writeFileSync(join(OUT, 'china-city-centers.json'), JSON.stringify({ source: 'DataV GeoAtlas areas_v3（地级市中心点）', cities }));

// —— 世界国家级 ——
const w = JSON.parse(readFileSync(join(worldDir, 'world.geojson'), 'utf8'));
const RENAME = { 中华人民共和国: '中国', 大韩民国: '韩国', 朝鲜民主主义人民共和国: '朝鲜', 中华民国: '台湾' };
const countries = [];
let twn;
for (const f of w.features) {
  const p = f.properties;
  if (p.ADM0_A3 === 'ATA') continue;
  const item = {
    type: 'Feature', name: RENAME[p.NAME_ZH] ?? p.NAME_ZH, en: p.NAME, long: p.NAME_LONG, admin: p.ADMIN,
    iso2: p.ISO_A2_EH, iso3: p.ISO_A3_EH, continent: p.CONTINENT,
    center: [r3(p.LABEL_X), r3(p.LABEL_Y)], polys: polygonsOf(f.geometry),
  };
  if (p.ADM0_A3 === 'TWN') { twn = item; continue; }
  countries.push(item);
}
const chn = countries.find((c) => c.iso3 === 'CHN');
if (chn && twn) chn.polys.push(...twn.polys);
for (const c of countries) { c.geometry = toGeometry(c.polys, 0.05); delete c.polys; }
writeFileSync(join(OUT, 'world-country.json'), JSON.stringify({
  source: 'Natural Earth 1:110m admin 0 countries（公有领域）。已去掉南极洲，台湾并入中国。边界按 Natural Earth 默认视角，仅供内部分析。',
  features: countries.filter((c) => c.geometry),
}));

const size = (f) => (readFileSync(join(OUT, f)).length / 1024).toFixed(0) + 'KB';
console.error(`assets/geo：china-province ${provinces.length} 个省 ${size('china-province.json')}；城市 ${cities.length} 个 ${size('china-city-centers.json')}；world ${countries.length} 个国家 ${size('world-country.json')}`);
