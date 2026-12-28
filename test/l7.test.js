// engine: "l7"：各地理图表生成 L7 配置、选项校验、单张 HTML 输出。浏览器里的实际渲染在预览页里人工验证。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// 测试的输出目录在系统临时目录下，加进白名单
process.env.CHART_ALLOWED_DIRS = tmpdir();
import { generate } from '../scripts/gen-examples.js';
import { dataset, renderTool } from '../src/core.js';
import { prepare } from '../src/prepare.js';
import { toL7 } from '../src/l7spec.js';

const F = generate();
const out = mkdtempSync(join(tmpdir(), 'chart-l7-'));
const run = (name, spec) => { const { rows, profile } = dataset({ path: F[name] }); return toL7(prepare(rows, profile, spec), { width: 580 }); };
const types = (cfg) => cfg.layers.map((l) => l.type);

test('od_map：平面弧线 / 3D 弧线 / 流光', () => {
  const flat = run('od_requests', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'requests' });
  assert.deepEqual(types(flat).slice(0, 4), ['polygon', 'polygon', 'polygon', 'line']);
  assert.equal(flat.pitch, 0);
  const arc = run('od_requests', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'requests', animate: 'comet', l7: { arcHeight: 0.3 } });
  const flow = arc.layers.find((l) => l.id === 'od-flow');
  assert.equal(flow.type, 'arc');
  assert.equal(flow.arcHeight, 0.3);
  assert.ok(flow.strokeAnimation.duration > 0);
  assert.equal(arc.pitch, 45);
  const nobase = run('od_requests', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'requests', animate: { mode: 'dash', base: false } });
  assert.ok(!nobase.layers.some((l) => l.id === 'od-base'));
  assert.ok(nobase.layers.find((l) => l.id === 'od-flow').pickable);
});

test('geo_path：animate 用 trips 回放，时间戳和点数一致', () => {
  const cfg = run('vehicle_tracks', { chart: 'geo_path', series: 'vehicle', x: 'time', lon: 'lon', lat: 'lat', animate: true });
  const trips = cfg.layers.find((l) => l.type === 'trips');
  for (const f of trips.data.features) assert.equal(f.properties.timestamps.length, f.geometry.coordinates.length);
  assert.equal(cfg.legend.type, 'items');
});

test('填色、蜂窝、热力、气泡都能生成，挤出和暗色生效', () => {
  const ch = run('province_users', { chart: 'choropleth', region: 'province', y: 'users', l7: { extrude: true }, theme: 'dark' });
  assert.ok(ch.layers.find((l) => l.id === 'fill').extruded);
  assert.equal(ch.bg, '#16181d');
  assert.ok(types(run('box_locations', { chart: 'geo_hexbin', lon: 'lon', lat: 'lat' })).includes('polygon'));
  assert.ok(types(run('box_locations', { chart: 'geo_heatmap', lon: 'lon', lat: 'lat' })).includes('heatmap'));
  const b = run('city_requests', { chart: 'geo_bubble', region: 'city', y: 'requests', color: 'region', l7: { pulse: true } });
  assert.ok(b.layers.find((l) => l.id === 'points').pulse);
});

test('选项校验', () => {
  assert.throws(() => run('od_requests', { chart: 'od_map', source: 'src_city', target: 'dst_city', l7: { arcHeight: 2 } }), /arcHeight/);
  assert.throws(() => run('od_requests', { chart: 'od_map', source: 'src_city', target: 'dst_city', l7: { foo: 1 } }), /l7 选项/);
  assert.throws(() => run('province_users', { chart: 'tile_map', region: 'province', y: 'users' }), /还没有 L7 版本/);
});

test('render_chart：engine l7 出 L7 HTML，PNG 仍是 G2；非地理图表报错', async () => {
  const r = await renderTool({ path: F.od_requests, spec: { chart: 'od_map', source: 'src_city', target: 'dst_city', engine: 'l7', animate: true }, format: 'both', outDir: out, name: 'od' });
  const html = readFileSync(r.result.files.html, 'utf8');
  assert.match(html, /mountL7/);
  assert.ok(!html.includes('G2.Chart'));
  assert.ok(r.png.length > 1000);
  assert.ok(r.result.notes.some((n) => n.includes('engine: l7')));
  await assert.rejects(renderTool({ path: F.quarterly_revenue, spec: { chart: 'column', x: 'quarter', y: 'revenue', engine: 'l7' }, outDir: out }), /只用于地理图表/);
});
