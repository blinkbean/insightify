// 补齐 dataviz 对比缺口：数据质量 / 防误导 lint / 可选注释与趋势线 / 自动副标题与 TopN / 可访问性 / 复现性 meta。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { profileRows } from '../src/profile.js';
import { prepare } from '../src/prepare.js';
import { toG2 } from '../src/g2spec.js';
import { lintDetailed } from '../src/lint.js';
import { recommend } from '../src/recommend.js';
import { refine } from '../src/refine.js';
import { subtitleOf } from '../src/subtitle.js';
import { renderTool } from '../src/core.js';

process.env.CHART_ALLOWED_DIRS = tmpdir();
const prof = (rows) => profileRows(rows, { tzOffsetHours: 8 });
const out = mkdtempSync(join(tmpdir(), 'dataviz-parity-'));

test('画像：重复行 / 离群 / 时间缺口 / 小样本写入 quality', () => {
  const rows = [];
  for (let i = 0; i < 12; i++) rows.push({ date: i < 6 ? `2026-12-${String(i + 1).padStart(2, '0')}` : `2026-12-${String(i + 5).padStart(2, '0')}`, v: i === 3 ? 999 : i });
  rows.push({ ...rows[0] });
  const p = prof(rows);
  assert.ok(p.quality.duplicateRows >= 1);
  assert.equal(p.quality.smallSample, true);
  assert.ok(p.quality.outliers.some((o) => o.field === 'v' && o.count > 0));
  assert.ok(p.quality.timeGaps.some((o) => o.field === 'date' && o.gaps > 0));
});

test('lint：截断轴 / 百分比堆叠 / 双轴误用 / 对比度 / 注释不适用', () => {
  const data = [{ c: 'A', v: 10 }, { c: 'B', v: 20 }, { c: 'C', v: 30 }];
  const p1 = prepare(data, prof(data), { chart: 'column', x: 'c', y: 'v', yMin: 5 });
  assert.ok(lintDetailed(p1).some((i) => i.code === 'TRUNCATED_AXIS' && i.fix?.yMin === 0));

  const pct = [{ g: 'x', v: '0.4' }, { g: 'y', v: '0.6' }].map((r) => ({ ...r, v: `${r.v}%` }));
  const p2 = prepare([...pct, { g: 'y', v: '10%' }], prof([...pct, { g: 'y', v: '10%' }]), { chart: 'stacked_column', x: 'g', y: 'v', color: 'g', aggregate: 'mean' });
  assert.ok(lintDetailed(p2).some((i) => i.code === 'PERCENT_STACK'));

  const dual = [{ x: 'a', y: 10, y2: 11 }, { x: 'b', y: 20, y2: 19 }];
  const p3 = prepare(dual, prof(dual), { chart: 'dual_axis', x: 'x', y: 'y', y2: 'y2' });
  assert.ok(lintDetailed(p3).some((i) => i.code === 'DUAL_AXIS_MISUSE'));

  const p4 = prepare(data, prof(data), { chart: 'column', x: 'c', y: 'v', colorMap: { A: '#f5f5f5' } });
  assert.ok(lintDetailed(p4).some((i) => i.code === 'COLOR_CONTRAST'));

  const p5 = prepare(data, prof(data), { chart: 'column', x: 'c', y: 'v', annotatePeak: true, trendline: 'mean' });
  assert.equal(lintDetailed(p5).filter((i) => i.code === 'ANNOTATE_UNSUPPORTED').length, 2);
});

test('g2spec：谷值 / 离群点 / 趋势线为可选，默认不产生额外 mark', () => {
  const data = [
    { d: '2026-12-01', v: 10 }, { d: '2026-12-02', v: 12 }, { d: '2026-12-03', v: 11 },
    { d: '2026-12-04', v: 13 }, { d: '2026-12-05', v: 100 },
  ];
  const base = toG2(prepare(data, prof(data), { chart: 'line', x: 'd', y: 'v' }));
  assert.ok(!(base.children ?? []).some((c) => c.type === 'text'));

  const p = prepare(data, prof(data), { chart: 'line', x: 'd', y: 'v', annotatePeak: true, annotateValley: true, annotateOutliers: true, trendline: 'linear', yMin: 0, yMax: 120 });
  const g2 = toG2(p);
  const kids = g2.children ?? [];
  assert.ok(kids.filter((c) => c.type === 'text').length >= 3);
  assert.ok(kids.some((c) => c.type === 'line' && c.style?.stroke === '#7d55c7'));
  assert.equal(g2.scale.y.min, 0);
  assert.equal(g2.scale.y.max, 120);
});

test('autoSubtitle 与 autoTopN 为显式开关，默认不改变结果', () => {
  const data = [{ c: 'A', v: 96 }, { c: 'B', v: 2 }, { c: 'C', v: 1 }, { c: 'D', v: 0.5 }, { c: 'E', v: 0.3 }, { c: 'F', v: 0.2 }];
  const p = prepare(data, prof(data), { chart: 'column', x: 'c', y: 'v' });
  assert.equal(p.rows.length, 6);

  const auto = prepare(data, prof(data), { chart: 'column', x: 'c', y: 'v', autoTopN: true });
  assert.equal(auto.rows.length, 1);

  const small = [{ c: 'A', v: 3 }, { c: 'B', v: 5 }];
  const withSub = prepare(small, prof(small), { chart: 'bar', x: 'c', y: 'v', autoSubtitle: true });
  assert.match(subtitleOf(withSub), /2 条数据/);
  assert.equal(subtitleOf(prepare(small, prof(small), { chart: 'bar', x: 'c', y: 'v' })) !== '', true);
});

test('recommend：洞察补充谷值/环比/离群，whyNot 说明未选项', () => {
  const data = [
    { d: '2026-12-01', v: 10 }, { d: '2026-12-02', v: 20 }, { d: '2026-12-03', v: 15 },
    { d: '2026-12-04', v: 18 }, { d: '2026-12-05', v: 500 },
  ];
  const p = prof(data);
  const rec = recommend(p, data, { intent: 'trend', fields: { x: 'd', y: 'v' } });
  const top = rec.candidates[0];
  assert.ok(top.insight.valley);
  assert.ok(top.insight.change);
  assert.ok(top.insights.some((i) => i.code === 'OUTLIER'));
  assert.ok(Array.isArray(rec.whyNot));
  assert.ok(rec.whyNot.some((w) => w.chart === 'dual_axis'));
});

test('refine：新开关可被自然语言设置', () => {
  const r = refine({ chart: 'line', x: 'd', y: 'v' }, '加线性趋势线，自动副标题，标注谷值');
  assert.equal(r.spec.trendline, 'linear');
  assert.equal(r.spec.autoSubtitle, true);
  assert.equal(r.spec.annotateValley, true);
});

test('render：meta 带 dataHash/specVersion/libVersion，HTML 带隐藏数据表、工具条与嵌入片段', async () => {
  const data = [{ c: 'A', v: 3 }, { c: 'B', v: 5 }];
  const r = await renderTool({ data, format: 'html', outDir: out, name: 'parity', spec: { chart: 'bar', x: 'c', y: 'v', autoSubtitle: true } });
  assert.match(r.result.meta.dataHash, /^[0-9a-f]{16}$/);
  assert.match(r.result.meta.specVersion, /^[0-9a-f]{16}$/);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(r.result.meta.libVersion, pkg.version);
  assert.ok(r.result.meta.dataQuality);
  assert.match(r.result.embed.html, /iframe/);
  const html = readFileSync(r.result.files.html, 'utf8');
  assert.match(html, /id="chart-data" class="sr-only"/);
  assert.match(html, /下载 PNG/);
  assert.match(html, /aria-describedby="chart-data"/);
});
