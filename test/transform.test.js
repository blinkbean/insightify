// 数据层变换：spec.calc（派生字段）和 spec.filter（过滤行）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../scripts/gen-examples.js';
import { dataset } from '../src/core.js';
import { prepare } from '../src/prepare.js';
import { compileExpr } from '../src/expr.js';

const F = generate();
const run = (name, spec) => { const { rows, profile } = dataset({ path: F[name] }); return prepare(rows, profile, spec); };

test('calc：算术、函数、链式引用，派生字段能当 y / color 用', () => {
  const p = run('monthly_revenue', { chart: 'column', x: 'month', y: 'margin', calc: { profit: 'revenue * 0.3', margin: 'round(profit / revenue * 100, 1)' } });
  assert.deepEqual(p.rows.map((r) => r.y), p.rows.map((r) => r.y).map(() => 30));
  assert.equal(p.enc.y.field, 'margin');
  assert.ok(p.notes[0].startsWith('calc：新增字段'));
  // 字符串派生字段是类别
  const s = run('monthly_revenue', { chart: 'stacked_column', x: 'month', y: 'revenue', color: 'level', calc: { level: "if(revenue > 1000, '高', '低')" } });
  assert.ok(s.rows.every((r) => r.color === '高' || r.color === '低'));
  assert.deepEqual(s.domains.color.sort(), ['低', '高']);
});

test('calc：空值不报错，结果是 null；除零得 null', () => {
  const { rows, profile } = dataset({ data: [{ k: 'a', v: 10 }, { k: 'b', v: 0 }, { k: 'c', v: null }] });
  const p = prepare(rows, profile, { chart: 'column', x: 'k', y: 'r', calc: { r: '100 / v' } });
  // 空值 / 除零得 null，绘制的行里被跳过（和字段为空的行一样）
  assert.deepEqual(p.rows.map((r) => [r.x, r.y]), [['a', 10]]);
  assert.ok(p.notes.some((n) => n.includes('被跳过')));
});

test('filter：条件对象的各种运算符', () => {
  const base = { chart: 'bar', x: 'src_city', y: 'trips' };
  // 日期范围：字符串按时间字段解析
  const a = run('city_trips', { ...base, filter: { field: 'date', gte: '2026-12-05', lte: '2026-12-06' } });
  assert.ok(a.counts.input > 100);
  assert.ok(a.counts.afterFilter > 0 && a.counts.afterFilter < a.counts.input);
  const dates = new Set(a.rows.map((r) => r.x));
  assert.ok(dates.size > 1);
  assert.match(a.notes[0], new RegExp(`^filter：${a.counts.input} 行 → \\d+ 行$`));
  // in / notIn / contains / between
  const b = run('bike_stations', { chart: 'geo_scatter', lon: 'lon', lat: 'lat', filter: { field: 'brand', in: ['橙风', '青禾'] } });
  const c = run('bike_stations', { chart: 'geo_scatter', lon: 'lon', lat: 'lat', filter: { field: 'brand', notIn: ['橙风', '青禾'] } });
  assert.equal(c.counts.afterFilter + b.counts.afterFilter, 4000);
  const d = run('orchard_samples', { chart: 'scatter', x: 'sugar_pct', y: 'weight_g', filter: { field: 'sugar_pct', between: [12, 14] } });
  assert.ok(d.counts.afterFilter > 0 && d.rows.every((r) => r.x >= 12 && r.x <= 14));
  assert.ok(d.counts.afterFilter < 150);
  const e = run('city_trips', { chart: 'od_map', source: 'src_city', target: 'dst_city', y: 'trips', filter: { field: 'src_city', contains: '京' } });
  assert.ok(e.rows.every((r) => r.s.includes('京')));
});

test('filter：数组是且，and / or 嵌套，表达式字符串，先 calc 再 filter', () => {
  const spec = { chart: 'line', x: 'time', y: 'visitors', color: 'floor' };
  const a = run('library_hours', { ...spec, filter: { and: [{ field: 'floor', ne: '三楼活动区' }, { or: [{ field: 'time', gte: '2026-12-21 18:00' }, { field: 'time', lt: '2026-12-21 06:00' }] }] } });
  assert.equal(a.counts.afterFilter, 24);
  assert.ok(a.rows.every((r) => r.color !== '三楼活动区'));
  assert.ok(a.rows.every((r) => ['00:00', '01:00', '02:00', '03:00', '04:00', '05:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00'].includes(r.__xl.slice(11))));
  const b = run('library_hours', { ...spec, filter: "floor != '三楼活动区' && visitors >= 80 && time >= '2026-12-21 18:00'" });
  assert.ok(b.counts.afterFilter > 0);
  assert.ok(b.rows.every((r) => r.color !== '三楼活动区' && r.y >= 80 && r.__xl.slice(11) >= '18:00'));
  const c = run('monthly_revenue', { chart: 'column', x: 'month', y: 'revenue', calc: { rev2: 'revenue * 2' }, filter: { field: 'rev2', gte: 1800 } });
  assert.ok(c.rows.every((r) => r.y * 2 >= 1800));
  assert.deepEqual(c.notes.map((n) => n.slice(0, 6)), ['calc：新', 'filter']);
});

test('filter 在 geo / 多指标图表上也生效', () => {
  const g = run('bike_stations', { chart: 'geo_scatter', lon: 'lon', lat: 'lat', filter: { field: 'bikes', gte: 90 } });
  assert.equal(g.counts.input, 4000);
  assert.ok(g.counts.afterFilter > 0 && g.counts.afterFilter < 4000);
  const m = run('orchard_samples', { chart: 'dual_axis', x: 'sample_id', y: 'sugar_pct', y2: 'weight_g', filter: { field: 'variety', eq: '品种A' } });
  assert.equal(m.counts.afterFilter, 50);
});

test('calc / filter 的错误信息', () => {
  const base = { chart: 'column', x: 'month', y: 'revenue' };
  assert.throws(() => run('monthly_revenue', { ...base, filter: { field: 'nope', eq: 1 } }), /字段 "nope" 不存在/);
  assert.throws(() => run('monthly_revenue', { ...base, filter: { field: 'month', like: 'x' } }), /不支持 "like"/);
  assert.throws(() => run('monthly_revenue', { ...base, filter: { field: 'revenue', gte: 'abc' } }), /无法按字段 "revenue" 的类型/);
  assert.throws(() => run('monthly_revenue', { ...base, filter: { field: 'month', eq: '1999' } }), /无法按字段 "month" 的类型/);
  assert.throws(() => run('monthly_revenue', { ...base, filter: { field: 'month', eq: '2026-01-15' } }), /filter 后没有数据/);
  assert.throws(() => run('monthly_revenue', { ...base, filter: { field: 'revenue', in: 'x' } }), /要写成数组/);
  assert.throws(() => run('monthly_revenue', { ...base, filter: { field: 'revenue', between: [1] } }), /\[下界, 上界\]/);
  assert.throws(() => run('monthly_revenue', { ...base, calc: { a: 'revenue +' } }), /calc 字段 "a"/);
  assert.throws(() => run('monthly_revenue', { ...base, calc: { a: 'nope * 2' } }), /未知字段 "nope"/);
  assert.throws(() => run('monthly_revenue', { ...base, calc: { a: 'foo(1)' } }), /未知函数 foo/);
  assert.throws(() => run('monthly_revenue', { ...base, calc: { revenue: '1' } }), /和已有字段重名/);
  assert.throws(() => run('monthly_revenue', { ...base, calc: { a: 'if(1, 2)' } }), /if\(\) 需要 3 个参数/);
  assert.throws(() => run('monthly_revenue', { ...base, calc: {} }), /不能是空对象/);
});

test('表达式：字段名带空格用 []，字符串、比较、逻辑', () => {
  const get = { '单价': 3, '数量': 4, name: 'abc' };
  assert.equal(compileExpr('[单价] * 数量', ['单价', '数量'])((k) => get[k]), 12);
  assert.equal(compileExpr("name == 'abc' && 数量 > 3", ['name', '数量'])((k) => get[k]), true);
  assert.equal(compileExpr("len(name) + 1", ['name'])((k) => get[k]), 4);
  assert.equal(compileExpr("coalesce(null, 5)", [])(() => null), 5);
  assert.equal(compileExpr("min(3, 1, 2) + max(1, 2)", [])(() => null), 3);
  assert.equal(compileExpr("round(3.14159, 2)", [])(() => null), 3.14);
  assert.equal(compileExpr("log10(1000)", [])(() => null), 3);
  assert.equal(compileExpr("1 / 0", [])(() => null), null);
  assert.equal(compileExpr("!(1 > 2)", [])(() => null), true);
});
