// 多图仪表盘：同一份数据 + 多个 spec → 单个离线 HTML。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.CHART_ALLOWED_DIRS = tmpdir();
const { dashboardTool } = await import('../src/core.js');

const data = [{ c: 'A', v: 3 }, { c: 'B', v: 5 }, { c: 'C', v: 2 }];

test('dashboard：多图渲染成单个 HTML，含多个容器', async () => {
  const out = mkdtempSync(join(tmpdir(), 'dash-'));
  const r = await dashboardTool({
    data, outDir: out, name: 'd', title: '测试看板',
    charts: [{ spec: { chart: 'bar', x: 'c', y: 'v' }, title: '条形' }, { spec: { chart: 'pie', x: 'c', y: 'v' }, title: '饼图' }],
  });
  assert.equal(r.charts, 2);
  const html = readFileSync(r.files.html, 'utf8');
  assert.match(html, /id="chart0"/);
  assert.match(html, /id="chart1"/);
  assert.match(html, /new G2\.Chart/);
  assert.match(html, /测试看板/);
});

test('dashboard：format 只支持 html', async () => {
  await assert.rejects(dashboardTool({ data, format: 'png', charts: [{ spec: { chart: 'bar', x: 'c', y: 'v' } }] }), /html/i);
});

test('dashboard：charts 为空报错', async () => {
  await assert.rejects(dashboardTool({ data, charts: [] }), /charts/i);
});

test('dashboard：坏图被跳过并记入 warnings', async () => {
  const out = mkdtempSync(join(tmpdir(), 'dash2-'));
  const r = await dashboardTool({
    data, outDir: out, name: 'd2',
    charts: [{ spec: { chart: 'bar', x: 'c', y: 'v' } }, { spec: { chart: 'bar', x: '不存在', y: 'v' } }],
  });
  assert.equal(r.charts, 1);
  assert.ok(r.warnings.length >= 1);
});
