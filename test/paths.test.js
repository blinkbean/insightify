// 路径白名单：数据文件只能读允许的目录，输出目录只能写允许的目录。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { allowedDirs, isAllowed, assertAllowed } from '../src/paths.js';
import { loadRows } from '../src/data.js';
import { renderTool } from '../src/core.js';
import { ROOT } from '../src/theme.js';
import { generate } from '../scripts/gen-examples.js';

const F = generate();

test('默认允许项目目录和当前目录；别的目录要 CHART_ALLOWED_DIRS 追加', () => {
  const dirs = allowedDirs();
  assert.ok(dirs.includes(assertAllowed(ROOT)));
  assert.ok(isAllowed(join(ROOT, 'examples/data/od_requests.csv')));
  assert.ok(!isAllowed('/etc/passwd'));
  assert.throws(() => assertAllowed('/etc/passwd', '数据文件'), /不在允许的目录里/);
  assert.throws(() => loadRows({ path: '/etc/passwd' }), /不在允许的目录里/);
  const extra = mkdtempSync(join(tmpdir(), 'chart-paths-'));
  const prev = process.env.CHART_ALLOWED_DIRS;
  try {
    process.env.CHART_ALLOWED_DIRS = [tmpdir(), extra].join(process.platform === 'win32' ? ';' : ':');
    assert.ok(isAllowed(extra));
  } finally {
    if (prev === undefined) delete process.env.CHART_ALLOWED_DIRS; else process.env.CHART_ALLOWED_DIRS = prev;
  }
});

test('输出目录不在白名单里时拒绝写入', async () => {
  const spec = { chart: 'column', x: 'quarter', y: 'revenue' };
  const dir = mkdtempSync(join(tmpdir(), 'chart-out-'));
  await assert.rejects(renderTool({ path: F.quarterly_revenue, spec, format: 'html', outDir: dir }), /输出目录 .* 不在允许的目录里/);
  const prev = process.env.CHART_ALLOWED_DIRS;
  try {
    process.env.CHART_ALLOWED_DIRS = tmpdir();
    const r = await renderTool({ path: F.quarterly_revenue, spec, format: 'html', outDir: dir, name: 'ok' });
    assert.ok(r.result.files.html.startsWith(dir));
  } finally {
    if (prev === undefined) delete process.env.CHART_ALLOWED_DIRS; else process.env.CHART_ALLOWED_DIRS = prev;
  }
});

test('白名单里的符号链接指到外面也会被挡住；CHART_OUT_DIR 自动允许', () => {
  const base = mkdtempSync(join(tmpdir(), 'chart-link-'));
  const dir = join(base, 'allowed');
  mkdirSync(dir);
  const link = join(dir, 'passwd');
  symlinkSync('/etc/passwd', link);
  const prev = process.env.CHART_ALLOWED_DIRS;
  const prevOut = process.env.CHART_OUT_DIR;
  try {
    process.env.CHART_ALLOWED_DIRS = dir;
    assert.ok(isAllowed(join(dir, 'a.csv')));
    assert.ok(!isAllowed(link));
    process.env.CHART_OUT_DIR = join(base, 'out');
    assert.ok(isAllowed(join(base, 'out', 'x.png')));
  } finally {
    if (prev === undefined) delete process.env.CHART_ALLOWED_DIRS; else process.env.CHART_ALLOWED_DIRS = prev;
    if (prevOut === undefined) delete process.env.CHART_OUT_DIR; else process.env.CHART_OUT_DIR = prevOut;
  }
});
