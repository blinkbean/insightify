// 第 1 批扩充的 12 种基础图表变体：出图、整理结果和推荐规则。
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

const F = generate();
const out = mkdtempSync(join(tmpdir(), 'chart-variant-'));
const load = (name) => dataset({ path: F[name] });
const run = (name, spec) => { const { rows, profile } = load(name); return prepare(rows, profile, spec); };

const CASES = {
  percent_stacked_column: ['weekday_device', { chart: 'percent_stacked_column', x: 'weekday', y: 'sessions', color: 'device' }],
  percent_area: ['monthly_traffic', { chart: 'percent_area', x: 'month', y: 'traffic_tb', color: 'channel' }],
  step_line: ['plan_quota', { chart: 'step_line', x: 'date', y: 'quota_tb', color: 'plan' }],
  lollipop: ['city_users', { chart: 'lollipop', x: 'city', y: 'users' }],
  bubble: ['city_metrics', { chart: 'bubble', x: 'arpu', y: 'growth', size: 'users_w', color: 'region', label: 'city' }],
  pareto: ['error_codes', { chart: 'pareto', x: 'code', y: 'count' }],
  error_bar: ['latency', { chart: 'error_bar', x: 'region', y: 'latency_ms' }],
  confidence_band: ['dau_forecast', { chart: 'confidence_band', x: 'date', y: 'forecast', low: 'low', high: 'high' }],
  slope: ['vendor_bandwidth_yoy', { chart: 'slope', x: 'year', y: 'bandwidth_tbps', color: 'vendor' }],
  bump: ['app_downloads_weekly', { chart: 'bump', x: 'week', y: 'downloads', color: 'app' }],
  calendar_heatmap: ['daily_active', { chart: 'calendar_heatmap', x: 'date', y: 'active' }],
  gantt: ['release_plan', { chart: 'gantt', x: 'task', start: 'start', end: 'end', color: 'team' }],
};

test('12 种变体都在目录里', () => {
  for (const k of Object.keys(CASES)) assert.ok(CHARTS[k], k);
  assert.ok(Object.keys(CHARTS).length >= 48);
});

for (const [chart, [name, spec]] of Object.entries(CASES)) {
  test(`出图：${chart}`, async () => {
    const p = run(name, spec);
    assert.ok(p.rows.length > 0);
    assert.deepEqual(lint(p, { height: 360 }), [], `${chart} 的示例不应触发 lint`);
    const file = join(out, `${chart}.png`);
    await renderPng(toG2(p, { width: 480, height: 360 }), file);
    assert.ok(existsSync(file));
  });
}

test('整理：百分比堆叠每根柱子合计 100%', () => {
  const p = run(...CASES.percent_stacked_column);
  const sum = new Map();
  for (const r of p.rows) sum.set(r.x, (sum.get(r.x) ?? 0) + r.__pct);
  for (const v of sum.values()) assert.ok(Math.abs(v - 1) < 1e-9);
});

test('整理：帕累托累计占比递增到 100%', () => {
  const p = run(...CASES.pareto);
  for (let i = 1; i < p.rows.length; i++) assert.ok(p.rows[i].__cum >= p.rows[i - 1].__cum);
  assert.ok(Math.abs(p.rows.at(-1).__cum - 1) < 1e-9);
  assert.ok(p.rows.every((r, i) => i === 0 || r.y <= p.rows[i - 1].y), '按数值降序');
});

test('整理：误差线区间包住均值', () => {
  const p = run(...CASES.error_bar);
  assert.ok(p.rows.every((r) => r.low < r.y && r.y < r.high && r.n > 1));
});

test('整理：排名变化图每期排名是 1..N', () => {
  const p = run(...CASES.bump);
  const by = new Map();
  for (const r of p.rows) by.set(r.x, [...(by.get(r.x) ?? []), r.rank]);
  for (const ranks of by.values()) assert.deepEqual([...ranks].sort((a, b) => a - b), ranks.map((_, i) => i + 1));
});

test('整理：坡度图只保留两个时期', () => {
  const p = run(...CASES.slope);
  assert.equal(new Set(p.rows.map((r) => r.x)).size, 2);
});

test('整理：甘特图结束不早于开始', () => {
  const p = run(...CASES.gantt);
  assert.ok(p.rows.every((r) => r.end >= r.start));
});

test('整理：日历热力图按天一格并标出星期', () => {
  const p = run(...CASES.calendar_heatmap);
  assert.equal(p.rows.length, 140);
  assert.ok(p.rows.every((r) => /^周[一二三四五六日]$/.test(r.weekday)));
});

const top = (name, opts) => { const { rows, profile } = load(name); return recommend(profile, rows, opts).candidates.map((c) => c.chart); };

test('推荐：带上下界字段的趋势首选置信带', () => {
  assert.equal(top('dau_forecast', { intent: 'trend', fields: { y: 'forecast' } })[0], 'confidence_band');
});

test('推荐：只有两个时期首选坡度图', () => {
  assert.equal(top('vendor_bandwidth_yoy', { intent: 'trend', fields: { y: 'bandwidth_tbps', color: 'vendor' } })[0], 'slope');
});

test('推荐：取值档位少的趋势候选里有阶梯线', () => {
  assert.ok(top('plan_quota', { intent: 'trend' }).includes('step_line'));
});

test('推荐：两个时间字段 + 任务自动识别为排期', () => {
  const { rows, profile } = load('release_plan');
  const r = recommend(profile, rows, {});
  assert.equal(r.intent, 'schedule');
  assert.equal(r.candidates[0].chart, 'gantt');
});

test('推荐：带分组的构成首选百分比堆叠柱', () => {
  assert.equal(top('weekday_device', { intent: 'composition', fields: { x: 'weekday', color: 'device', y: 'sessions' } })[0], 'percent_stacked_column');
});

test('推荐：三个数值字段的相关候选里有气泡图', () => {
  assert.ok(top('city_metrics', { intent: 'correlation', fields: { y: ['arpu', 'growth'] } }).includes('bubble'));
});

test('lint：天数太少的日历热力图报警', () => {
  const data = Array.from({ length: 10 }, (_, i) => ({ d: `2026-12-${String(i + 1).padStart(2, '0')}`, v: i }));
  const p = prepare(data, dataset({ data }).profile, { chart: 'calendar_heatmap', x: 'd', y: 'v' });
  assert.ok(lint(p).some((s) => s.includes('只有 10 天')));
});
