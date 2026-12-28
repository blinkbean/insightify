// 第 2 批扩充的地理图表：出图、地名映射、分箱、推荐规则。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generate } from '../scripts/gen-examples.js';
import { dataset } from '../src/core.js';
import { prepare } from '../src/prepare.js';
import { toG2 } from '../src/g2spec.js';
import { renderPng } from '../src/render.js';
import { recommend } from '../src/recommend.js';
import { lint } from '../src/lint.js';
import { CHARTS } from '../src/catalog.js';
import { lookup, detectMap, chinaMap, worldMap } from '../src/geo.js';

const F = generate();
const out = mkdtempSync(join(tmpdir(), 'chart-geo-'));
const load = (name) => dataset({ path: F[name] });
const run = (name, spec) => { const { rows, profile } = load(name); return prepare(rows, profile, spec); };
const inline = (data, spec) => prepare(data, dataset({ data }).profile, spec);

const CASES = {
  choropleth: ['province_users', { chart: 'choropleth', region: 'province', y: 'users' }],
  choropleth_world: ['country_traffic', { chart: 'choropleth', region: 'country', y: 'visits', classify: 'quantile' }],
  tile_map: ['province_users', { chart: 'tile_map', region: 'province', y: 'users' }],
  map_facet: ['province_quarterly', { chart: 'map_facet', region: 'province', y: 'boxes', facet: 'quarter' }],
  geo_bubble: ['city_requests', { chart: 'geo_bubble', region: 'city', y: 'requests', color: 'region' }],
  geo_bubble_cluster: ['box_locations', { chart: 'geo_bubble', lon: 'lon', lat: 'lat', cluster: true }],
  geo_scatter: ['box_locations', { chart: 'geo_scatter', lon: 'lon', lat: 'lat', color: 'vendor' }],
  geo_heatmap: ['box_locations', { chart: 'geo_heatmap', lon: 'lon', lat: 'lat' }],
  geo_grid: ['box_locations', { chart: 'geo_grid', lon: 'lon', lat: 'lat' }],
  geo_hexbin: ['box_locations', { chart: 'geo_hexbin', lon: 'lon', lat: 'lat', y: 'upload_mbps', aggregate: 'mean' }],
  od_map: ['od_requests', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'requests' }],
  od_world: ['world_routes', { chart: 'od_map', source: 'from', target: 'to', y: 'gbps' }],
  geo_path: ['vehicle_tracks', { chart: 'geo_path', series: 'vehicle', x: 'time', lon: 'lon', lat: 'lat' }],
};

test('10 种地理图表都在目录里，共 58 种', () => {
  for (const k of ['choropleth', 'tile_map', 'map_facet', 'geo_bubble', 'geo_scatter', 'geo_heatmap', 'geo_grid', 'geo_hexbin', 'od_map', 'geo_path']) assert.ok(CHARTS[k]?.geo, k);
  assert.equal(Object.keys(CHARTS).length, 58);
});

test('底图：外环都是顺时针，省 34 个、国家 ≥ 170 个', () => {
  const area = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; };
  const cn = chinaMap().features;
  const w = worldMap().features;
  assert.equal(cn.length, 34);
  assert.ok(w.length >= 170);
  for (const f of [...cn, ...w]) for (const p of f.geometry.coordinates) assert.ok(area(p[0]) < 0, f.name);
});

for (const [k, [name, spec]] of Object.entries(CASES)) {
  test(`出图：${k}`, async () => {
    const p = run(name, spec);
    assert.ok(p.rows.length > 0);
    const file = join(out, `${k}.png`);
    await renderPng(toG2(p, { width: 480, height: 360 }), file);
    assert.ok(existsSync(file));
  });
}

test('地名：省、市、国家的各种写法都能对上', () => {
  assert.equal(lookup('广东省', 'china').name, '广东');
  assert.equal(lookup('内蒙古自治区', 'china').name, '内蒙古');
  assert.equal(lookup('深圳市', 'china').province, '广东');
  assert.equal(lookup('深圳', 'china').level, 'city');
  assert.equal(lookup('United States', 'world').name, '美国');
  assert.equal(lookup('KOR', 'world').name, '韩国');
  assert.equal(lookup('台湾', 'world').name, '中国');
  assert.equal(lookup('火星', 'china'), null);
  assert.equal(detectMap(['美国', '日本', '德国']).map, 'world');
  assert.equal(detectMap(['北京', '上海', '广州']).map, 'china');
});

test('整理：市名汇总到省，对不上的地名进 warnings', () => {
  const p = inline([{ c: '深圳', v: 3 }, { c: '广州市', v: 2 }, { c: '杭州', v: 5 }, { c: '火星', v: 1 }], { chart: 'choropleth', region: 'c', y: 'v' });
  assert.equal(p.rows.find((r) => r.name === '广东').y, 5);
  assert.ok(p.notes.some((s) => s.includes('汇总到所在省')));
  assert.ok(p.warnings.some((s) => s.includes('火星')));
});

test('整理：OD 相同起止对汇总，按流量降序', () => {
  const p = run(...CASES.od_map);
  const keys = p.rows.map((r) => `${r.s}>${r.t}`);
  assert.equal(new Set(keys).size, keys.length);
  for (let i = 1; i < p.rows.length; i++) assert.ok(p.rows[i].y <= p.rows[i - 1].y);
  assert.ok(p.rows.length <= 30);
});

test('整理：网格 / 蜂窝的点数加起来等于输入点数', () => {
  for (const k of ['geo_grid', 'geo_hexbin']) {
    const p = run(...CASES[k]);
    assert.equal(p.rows.reduce((s, r) => s + r.n, 0), 4000, k);
  }
});

test('整理：小范围经纬度自动放大，轨迹按时间排序', () => {
  const p = run(...CASES.geo_path);
  assert.ok(p.extra.extent);
  const a = p.rows.filter((r) => r.series === p.domains.series[0]);
  for (let i = 1; i < a.length; i++) assert.ok(a[i].x > a[i - 1].x);
});

test('校验：经纬度写反、缺字段时报错', () => {
  const d = [{ a: 31.2, b: 121.5 }, { a: 39.9, b: 116.4 }];
  assert.throws(() => inline(d, { chart: 'geo_scatter', lon: 'a', lat: 'b' }), /写反/);
  assert.throws(() => inline(d, { chart: 'geo_scatter', lon: 'a' }), /一起传/);
  assert.throws(() => inline([{ c: '火星', v: 1 }], { chart: 'choropleth', region: 'c', y: 'v' }), /没有可绘制/);
});

const top = (name, opts = {}) => { const { rows, profile } = load(name); return recommend(profile, rows, opts); };

test('推荐：省名字段自动识别为地理，首选填色地图', () => {
  const r = top('province_users');
  assert.equal(r.intent, 'geo');
  assert.equal(r.candidates[0].chart, 'choropleth');
});

test('推荐：城市名首选气泡地图，两个地名字段首选 OD', () => {
  assert.equal(top('city_requests').candidates[0].chart, 'geo_bubble');
  assert.equal(top('od_requests', { intent: 'geo' }).candidates[0].chart, 'od_map');
});

test('推荐：4000 个经纬度点首选蜂窝，带时间和 ID 首选轨迹', () => {
  assert.equal(top('box_locations').candidates[0].chart, 'geo_hexbin');
  assert.equal(top('vehicle_tracks').candidates[0].chart, 'geo_path');
});

test('lint：长尾数据填色提示 quantile', () => {
  const p = run(...CASES.choropleth_world.slice(0, 1), { ...CASES.choropleth_world[1], classify: undefined });
  assert.ok(lint(p).some((s) => s.includes('quantile')));
});

test('线动：animate 选项解析与校验', async () => {
  const { animOptions } = await import('../src/anim.js');
  assert.equal(animOptions(false), null);
  assert.deepEqual(animOptions(true), { flow: true, mode: 'dash' });
  assert.deepEqual(animOptions('comet'), { flow: true, mode: 'comet' });
  assert.deepEqual(animOptions({ mode: 'comet', color: '#2f6fdf', width: 1.5 }), { flow: true, mode: 'comet', color: '#2f6fdf', width: 1.5 });
  assert.throws(() => animOptions('blink'), /mode/);
  assert.throws(() => animOptions({ width: 9 }), /width/);
  assert.throws(() => animOptions({ color: 'red' }), /color/);
});

test('线动：流动层保留颜色和粗细编码，单车轨迹按段着色', () => {
  const walk = (o, acc = []) => { if (o && typeof o === 'object') { if (o.style?.flow) acc.push(o); (o.children ?? []).forEach((c) => walk(c, acc)); } return acc; };
  const od = toG2(run('od_requests', { ...CASES.od_map[1], animate: 'comet' }), { width: 480, height: 360 });
  assert.equal(od.__anim.mode, 'comet');
  const f = walk(od);
  assert.equal(f.length, 1);
  assert.equal(f[0].encode.color, 'v');
  assert.equal(f[0].encode.size, 'v');
  const one = toG2(run('vehicle_tracks', { ...CASES.geo_path[1], topN: 1, animate: true }), { width: 480, height: 360 });
  const g = walk(one)[0];
  assert.equal(g.style.flowChain, 1);
  assert.equal(g.encode.color, 't');
  assert.equal(g.encode.series, 'id');
});

test('暗色：换主题、背景，顺序色板反转，数据不变', async () => {
  const { applyTheme } = await import('../src/darkmode.js');
  const p = run(...CASES.choropleth);
  const light = toG2(p, { width: 480, height: 360 });
  const dark = toG2({ ...p, spec: { ...p.spec, theme: 'dark' } }, { width: 480, height: 360 });
  assert.equal(light.theme.type, 'light');
  assert.equal(dark.theme.type, 'dark');
  assert.equal(dark.theme.view.viewFill, '#16181d');
  const s = JSON.stringify(dark);
  assert.ok(!s.includes('"#1d2129"') && !s.includes('"#eef0f3"'));
  assert.deepEqual(dark.children[1].data.map((d) => d.y), light.children[1].data.map((d) => d.y));
  assert.equal(applyTheme(light, 'light'), light);
  assert.throws(() => toG2({ ...p, spec: { ...p.spec, theme: 'blue' } }), /theme/);
});

test('分面地图：色标单独一行，各分面地图都不带图例', () => {
  const g = toG2(run(...CASES.map_facet), { width: 640 });
  const flat = [];
  const walk = (o) => { if (o && typeof o === 'object') { flat.push(o); (o.children ?? []).forEach(walk); } };
  walk(g);
  const withLegend = flat.filter((o) => o.legend && o.legend.color);
  assert.equal(withLegend.length, 1);
  assert.equal(withLegend[0].type, 'point');
  assert.ok(flat.filter((o) => o.type === 'geoView').length === 4);
});

test('线动：base: false 只隐藏底线', async () => {
  const { animOptions } = await import('../src/anim.js');
  assert.deepEqual(animOptions({ mode: 'comet', base: false }), { flow: true, mode: 'comet', base: false });
  assert.throws(() => animOptions({ base: 'no' }), /base/);
  const g = toG2(run(...CASES.od_map), { width: 480, height: 360 });
  assert.equal(JSON.stringify(g).includes('flowBase'), false);
  const a = toG2(run('od_requests', { ...CASES.od_map[1], animate: { base: false } }), { width: 480, height: 360 });
  assert.equal(a.__anim.base, false);
  assert.ok(JSON.stringify(a).includes('"flowBase":1'));
});

test('方格地图 / 分面地图：关掉 G2 自带的图例过滤，由 legendfilter.js 接管', () => {
  for (const [key, kind] of [['tile_map', 'tile'], ['map_facet', 'facet']]) {
    const g = toG2(run(...CASES[key]), { width: 640 });
    assert.equal(g.__legendFilter, kind);
    const flat = [];
    const walk = (o) => { if (o && typeof o === 'object') { flat.push(o); (o.children ?? []).forEach(walk); } };
    walk(g);
    const views = flat.filter((o) => o.interaction && 'legendFilter' in o.interaction);
    assert.ok(views.length > 0);
    assert.ok(views.every((o) => o.interaction.legendFilter === false));
  }
});
