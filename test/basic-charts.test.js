// G2 示例页"基础图表"补充的 16 种图表：每种都要能整理数据、转 G2 spec 并出 PNG；数据矛盾时报错。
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
import { CHARTS } from '../src/catalog.js';

const F = generate();
const out = mkdtempSync(join(tmpdir(), 'chart-basic-'));
const load = (name) => dataset({ path: F[name] });
const run = (name, spec) => { const { rows, profile } = load(name); return prepare(rows, profile, spec); };

const CASES = {
  sparkline: ['products_daily', { chart: 'sparkline', x: 'date', y: 'dau', facet: 'product' }],
  dual_axis: ['monthly_revenue', { chart: 'dual_axis', x: 'month', y: 'revenue', y2: 'growth_rate' }],
  candlestick: ['stock_daily', { chart: 'candlestick', x: 'date', open: 'open', close: 'close', high: 'high', low: 'low' }],
  helix: ['hourly_requests', { chart: 'helix', x: 'time', y: 'requests' }],
  radial_bar: ['city_users', { chart: 'radial_bar', x: 'city', y: 'users', topN: 8 }],
  dumbbell: ['region_latency', { chart: 'dumbbell', x: 'region', from: 'before_ms', to: 'after_ms' }],
  bullet: ['region_targets', { chart: 'bullet', x: 'region', y: 'actual', target: 'target', range: 'full' }],
  sunburst: ['category_sales', { chart: 'sunburst', x: 'category', color: 'group', y: 'sales' }],
  violin: ['box_upload', { chart: 'violin', x: 'vendor', y: 'upload_mbps' }],
  beeswarm: ['box_upload', { chart: 'beeswarm', x: 'vendor', y: 'upload_mbps' }],
  density_heatmap: ['sessions', { chart: 'density_heatmap', x: 'duration_min', y: 'pages' }],
  parallel: ['box_metrics', { chart: 'parallel', dims: ['bandwidth_mbps', 'latency_ms', 'loss_pct', 'uptime_h'], color: 'vendor' }],
  vector: ['wind_field', { chart: 'vector', x: 'east_km', y: 'north_km', rotate: 'direction', size: 'speed' }],
  venn: ['user_overlap', { chart: 'venn', x: 'set', y: 'users' }],
  liquid: ['completion', { chart: 'liquid', y: 'completion', aggregate: 'mean' }],
  wordcloud: ['search_terms', { chart: 'wordcloud', x: 'term', y: 'count' }],
};

test('16 种新图表都在目录里', () => {
  for (const k of Object.keys(CASES)) assert.ok(CHARTS[k], k);
  assert.ok(Object.keys(CHARTS).length >= 36);
});

for (const [chart, [name, spec]] of Object.entries(CASES)) {
  test(`出图：${chart}`, async () => {
    const p = run(name, spec);
    assert.ok(p.rows.length > 0);
    const file = join(out, `${chart}.png`);
    await renderPng(toG2(p, { width: 480, height: 360 }), file);
    assert.ok(existsSync(file));
  });
}

test('整理：K 线按交易日汇总、标出涨跌', () => {
  const p = run(...CASES.candlestick);
  assert.equal(p.rows.length, 40);
  assert.ok(p.rows.every((r) => r.trend === (r.close >= r.open ? '涨' : '跌')));
});

test('整理：子弹图标出是否达标', () => {
  const p = run(...CASES.bullet);
  const east = p.rows.find((r) => r.x === '华东');
  assert.equal(east.hit, '达标');
});

test('整理：韦恩图交集写进 notes', () => {
  const p = run(...CASES.venn);
  assert.ok(p.notes.some((s) => s.includes('点播 ∩ 直播')));
});

test('校验：数据矛盾时报错', () => {
  const data = [{ d: '2026-12-01', o: 10, c: 12, h: 11, l: 9 }];
  const prof = dataset({ data }).profile;
  assert.throws(() => prepare(data, prof, { chart: 'candlestick', x: 'd', open: 'o', close: 'c', high: 'h', low: 'l' }), /矛盾/);
  const v = [{ s: 'A', n: 10 }, { s: 'B', n: 8 }, { s: 'A&B', n: 12 }];
  assert.throws(() => prepare(v, dataset({ data: v }).profile, { chart: 'venn', x: 's', y: 'n' }), /比其中的集合还大/);
  const l = [{ v: 87 }];
  assert.throws(() => prepare(l, dataset({ data: l }).profile, { chart: 'liquid', y: 'v' }), /0~1/);
  const m = [{ a: 1, b: 2 }];
  assert.throws(() => prepare(m, dataset({ data: m }).profile, { chart: 'parallel', dims: ['a', 'b'] }), /至少需要 3 个/);
});

test('推荐：数量 + 比率的趋势首选双轴图', () => {
  const { rows, profile } = load('monthly_revenue');
  const r = recommend(profile, rows, { intent: 'trend', fields: { y: ['revenue', 'growth_rate'] } });
  assert.equal(r.candidates[0].chart, 'dual_axis');
});

test('推荐：两个指标的对比首选哑铃图', () => {
  const { rows, profile } = load('region_latency');
  const r = recommend(profile, rows, { intent: 'compare', fields: { x: 'region', y: ['before_ms', 'after_ms'] } });
  assert.equal(r.candidates[0].chart, 'dumbbell');
});

test('推荐：点数多的相关首选密度热力图', () => {
  const { rows, profile } = load('sessions');
  const r = recommend(profile, rows, { intent: 'correlation' });
  assert.equal(r.candidates[0].chart, 'density_heatmap');
});
