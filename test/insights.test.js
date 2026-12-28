// P0 借鉴 dataviz：结构化 lint + 可执行 fix、空状态、meta、结论式标题、catalog 指引。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { profileRows } from '../src/profile.js';
import { recommend } from '../src/recommend.js';
import { prepare } from '../src/prepare.js';
import { lintDetailed } from '../src/lint.js';
import { renderTool } from '../src/core.js';
import { catalog } from '../src/catalog.js';

process.env.CHART_ALLOWED_DIRS = tmpdir();
const out = mkdtempSync(join(tmpdir(), 'chart-insights-'));
const data = [{ c: '北京', v: 120 }, { c: '上海', v: 90 }, { c: '广州', v: 60 }];
const prof = (rows) => profileRows(rows, { tzOffsetHours: 8 });

test('catalog：关键图表带 avoid + examples', () => {
  const charts = catalog().charts;
  for (const name of ['line', 'pie', 'scatter', 'sankey']) {
    const c = charts.find((x) => x.chart === name);
    assert.ok(c.avoid, `${name} 应有 avoid`);
    assert.ok(Array.isArray(c.examples) && c.examples[0].chart === name, `${name} 应有 examples`);
  }
});

test('lintDetailed：给出可执行 fix', () => {
  const days = Array.from({ length: 10 }, (_, i) => ({ d: `2026-12-${String(i + 1).padStart(2, '0')}`, v: i + 1 }));
  const p = prepare(days, prof(days), { chart: 'calendar_heatmap', x: 'd', y: 'v' });
  const item = lintDetailed(p).find((i) => i.code === 'CALENDAR_SHORT');
  assert.ok(item);
  assert.deepEqual(item.fix, { chart: 'line' });
});

test('lintDetailed：空数据返回 EMPTY', () => {
  const items = lintDetailed({ chart: 'column', rows: [], domains: {}, spec: {} });
  assert.equal(items[0].code, 'EMPTY');
});

test('render：过滤后为空时返回友好空状态而非抛错', async () => {
  const r = await renderTool({
    data, format: 'html', outDir: out,
    spec: { chart: 'column', x: 'c', y: 'v', filter: { field: 'c', eq: '不存在' } },
  });
  assert.equal(r.result.empty, true);
  assert.deepEqual(r.result.files, {});
  assert.ok(r.result.reason.includes('filter'));
});

test('render：结果包含 fixes 与 meta', async () => {
  const r = await renderTool({ data, format: 'html', outDir: out, name: 'meta', spec: { chart: 'bar', x: 'c', y: 'v' } });
  assert.ok(Array.isArray(r.result.fixes));
  assert.match(r.result.meta.library, /^@antv\/g2@/);
  assert.equal(r.result.meta.chart, 'bar');
  assert.ok(r.result.meta.generatedAt);
});

test('推荐：首选候选带结论式标题与洞察', () => {
  const rec = recommend(prof(data), data, { intent: 'compare', fields: { x: 'c', y: 'v' } });
  const top = rec.candidates[0];
  assert.ok(top.insight);
  assert.equal(top.insight.mode, 'share');
  assert.match(top.spec.title, /居首/);
});

test('推荐：用户给了 title 时不覆盖', () => {
  const rec = recommend(prof(data), data, { intent: 'compare', fields: { x: 'c', y: 'v' }, title: '自定义标题' });
  assert.equal(rec.candidates[0].spec.title, '自定义标题');
  assert.equal(rec.candidates[0].insight, undefined);
});
