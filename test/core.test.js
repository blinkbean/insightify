import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// 测试的输出目录在系统临时目录下，加进白名单
process.env.CHART_ALLOWED_DIRS = tmpdir();
import { parseTime, parseNumber } from '../src/values.js';
import { parseDelimited } from '../src/data.js';
import { profileTool, recommendTool, renderTool } from '../src/core.js';
import { FORMATTERS } from '../src/formatters.js';

const T = new URL('./fixtures/trend.csv', import.meta.url).pathname;
const B = new URL('./fixtures/boxes.json', import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), 'chart-test-'));

test('值解析：无时区字符串按 +8 解释', () => {
  assert.equal(parseTime('2026-12-01'), Date.UTC(2026, 11, 1) - 8 * 3600e3);
  assert.equal(parseTime('2026-12-01T00:00:00Z'), Date.UTC(2026, 11, 1));
  assert.equal(parseNumber('1,234.5'), 1234.5);
  assert.equal(parseNumber('2.5%'), 0.025);
  assert.equal(parseNumber('abc'), null);
});

test('CSV：引号、转义、空值', () => {
  const rows = parseDelimited('a,b\n"x,1","say ""hi"""\n,2\n');
  assert.deepEqual(rows, [{ a: 'x,1', b: 'say "hi"' }, { a: null, b: '2' }]);
});

test('画像：类型与角色', async () => {
  const f = Object.fromEntries((await profileTool({ path: B })).fields.map((x) => [x.name, x]));
  assert.equal(f.box_id.role, 'id');
  assert.equal(f.vendor.role, 'dimension');
  assert.equal(f.disk_gb.type, 'quantitative');
  assert.equal(f.loss_rate.percent, true);
  const t = (await profileTool({ path: T })).fields.find((x) => x.name === 'date');
  assert.equal(t.type, 'temporal');
  assert.equal(t.granularity, 'day');
});

test('推荐：量级差大的趋势优先分面', async () => {
  const r = await recommendTool({ path: T, intent: 'trend' });
  assert.equal(r.candidates[0].chart, 'smallmultiples_line');
});

test('推荐：百分比字段默认 mean 聚合', async () => {
  const r = await recommendTool({ path: B, intent: 'compare', fields: { x: 'vendor', y: 'loss_rate' } });
  assert.equal(r.candidates[0].spec.aggregate, 'mean');
});

test('渲染：PNG 和 HTML 都生成，lint 能报出量级差', async () => {
  const { result } = await renderTool({ path: T, spec: { chart: 'line', x: 'date', y: 'online', color: 'vendor' }, format: 'both', outDir: out, name: 't' });
  assert.ok(existsSync(result.files.png) && existsSync(result.files.html));
  assert.ok(result.lint.some((s) => s.includes('smallmultiples_line')));
});

test('渲染：饼图 Top-N 合并为"其他"', async () => {
  const { result } = await renderTool({ path: B, spec: { chart: 'donut', x: 'vendor', y: 'disk_gb' }, outDir: out, name: 'd' });
  assert.equal(result.rows.plotted, 6);
  assert.ok(result.notes.some((s) => s.includes('其他')));
});

test('校验：字段不存在、类型不匹配会报错', async () => {
  await assert.rejects(renderTool({ path: T, spec: { chart: 'line', x: 'nope', y: 'online' }, outDir: out }), /不存在/);
  await assert.rejects(renderTool({ path: T, spec: { chart: 'pie', x: 'vendor', y: 'date' }, outDir: out }), /quantitative/);
});

test('格式化：连续图例对象优先读 label，非数字不出 NaN', () => {
  assert.equal(FORMATTERS.percent({ value: 0.9, label: '0.022' }), '2.2%');
  assert.equal(FORMATTERS.compact(123456), '12.35万');
  assert.equal(FORMATTERS.number('abc'), 'abc');
});
