// P1：对话式细化、参考线/峰值注释、可访问性、色盲友好色板。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refine } from '../src/refine.js';
import { profileRows } from '../src/profile.js';
import { prepare } from '../src/prepare.js';
import { toG2 } from '../src/g2spec.js';
import { colorRange } from '../src/theme.js';
import { renderTool } from '../src/core.js';

process.env.CHART_ALLOWED_DIRS = tmpdir();
const prof = (rows) => profileRows(rows, { tzOffsetHours: 8 });

test('refine：图表类型 / topN / 排序 / 标题', () => {
  const { spec, changes } = refine({ chart: 'column', x: 'c', y: 'v' }, '改成条形图，只看前 5 个');
  assert.equal(spec.chart, 'bar');
  assert.equal(spec.topN, 5);
  assert.ok(changes.length >= 2);

  assert.equal(refine({ chart: 'bar', x: 'c', y: 'v' }, '升序').spec.sort, 'asc');
  assert.equal(refine({ chart: 'area', x: 'd', y: 'v' }, '不堆叠').spec.stack, false);
  assert.equal(refine({ chart: 'column', x: 'c', y: 'v' }, '标题改成：月度营收').spec.title, '月度营收');
});

test('refine：尺寸放大、无匹配时给提示、非法输入报错', () => {
  const big = refine({ chart: 'bar', x: 'c', y: 'v' }, '大一点').spec;
  assert.equal(big.width, 800);
  assert.equal(big.height, 400);

  const none = refine({ chart: 'bar', x: 'c', y: 'v' }, '随便看看');
  assert.equal(none.changes.length, 0);
  assert.ok(none.notes);

  assert.throws(() => refine(null, 'x'), /spec/);
  assert.throws(() => refine({ chart: 'bar' }, ''), /instruction/);
});

test('g2spec：referenceLines 与 annotatePeak 生成注释 mark', () => {
  const data = [{ d: '2026-12-01', v: 10 }, { d: '2026-12-02', v: 30 }, { d: '2026-12-03', v: 20 }];
  const p = prepare(data, prof(data), { chart: 'line', x: 'd', y: 'v', referenceLines: [25], annotatePeak: true });
  const g2 = toG2(p, { width: 480, height: 300 });
  const kids = g2.children ?? [];
  assert.ok(kids.some((c) => c.type === 'line' && Array.isArray(c.style?.lineDash)), '应有参考线 mark');
  assert.ok(kids.some((c) => c.type === 'text'), '应有峰值文字标注');
});

test('可访问性：HTML 带 lang / role / aria-label', async () => {
  const out = mkdtempSync(join(tmpdir(), 'a11y-'));
  const data = [{ c: 'A', v: 3 }, { c: 'B', v: 5 }];
  const r = await renderTool({ data, format: 'html', outDir: out, name: 'a', spec: { chart: 'bar', x: 'c', y: 'v', title: '销量对比' } });
  const html = readFileSync(r.result.files.html, 'utf8');
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="销量对比"/);
});

test('色盲友好色板：CHART_PALETTE=colorblind', () => {
  const prev = process.env.CHART_PALETTE;
  try {
    process.env.CHART_PALETTE = 'colorblind';
    assert.deepEqual(colorRange(['a', 'b'], {}).slice(0, 2), ['#0072B2', '#E69F00']);
  } finally {
    if (prev === undefined) delete process.env.CHART_PALETTE; else process.env.CHART_PALETTE = prev;
  }
});
