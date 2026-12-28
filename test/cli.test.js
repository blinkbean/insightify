// 双版本入口：基础版（HTML-only，零原生依赖）与完全版 CLI。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'chart-cli-'));
const dataPath = join(out, 'data.csv');
import { writeFileSync } from 'node:fs';
writeFileSync(dataPath, 'c,v\nA,3\nB,5\nC,2\n');
const env = { ...process.env, CHART_ALLOWED_DIRS: out };

function cli(script, args) {
  const r = spawnSync(process.execPath, [join(ROOT, 'src', script), ...args], { cwd: ROOT, env, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json: r.stdout ? (() => { try { return JSON.parse(r.stdout); } catch { return null; } })() : null };
}

test('基础版：list 隐藏 L7/engine 选项并标记 edition', () => {
  const r = cli('cli-basic.js', ['list']);
  assert.equal(r.status, 0);
  assert.equal(r.json.edition, 'basic');
  assert.equal(r.json.options.engine, undefined);
  assert.equal(r.json.options.l7, undefined);
  assert.ok(r.json.charts.some((c) => c.chart === 'line'));
});

test('基础版：HTML 渲染端到端（含 payload 模式）', () => {
  const r = cli('cli-basic.js', ['--payload', JSON.stringify({ tool: 'render', args: { path: dataPath, spec: { chart: 'bar', x: 'c', y: 'v' }, outDir: out, name: 'basic-bar' } })]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.json.files.html && existsSync(r.json.files.html));
  assert.equal(r.json.files.png, undefined);
  assert.match(r.json.meta.dataHash, /^[0-9a-f]{16}$/);
  const html = readFileSync(r.json.files.html, 'utf8');
  assert.match(html, /id="chart-data" class="sr-only"/);
});

test('基础版：拒绝 PNG / L7 / dashboard / 远程 URL / png 文件', () => {
  assert.match(cli('cli-basic.js', ['render', '--data', '[{"c":"A","v":1}]', '--spec', '{"chart":"bar","x":"c","y":"v"}', '--format', 'png']).stderr, /HTML/);
  assert.match(cli('cli-basic.js', ['render', '--data', '[{"c":"A","v":1}]', '--spec', '{"chart":"bar","x":"c","y":"v","engine":"l7"}']).stderr, /L7/);
  assert.match(cli('cli-basic.js', ['dashboard', '--data', '[]', '--charts', '[]']).stderr, /dashboard/);
  assert.match(cli('cli-basic.js', ['profile', '--url', 'https://example.com/a.csv']).stderr, /URL/);
});

test('完全版：保留全部选项，payload refine / dashboard / HTML render 可用', () => {
  const list = cli('cli-full.js', ['list']);
  assert.equal(list.json.edition, 'full');
  assert.ok(list.json.options.engine);
  assert.ok(list.json.options.l7);

  const ref = cli('cli-full.js', ['--payload', JSON.stringify({ tool: 'refine', args: { spec: { chart: 'bar', x: 'c', y: 'v' }, instruction: '加线性趋势线' } })]);
  assert.equal(ref.status, 0, ref.stderr);
  assert.equal(ref.json.spec.trendline, 'linear');

  const dash = cli('cli-full.js', ['dashboard', '--path', dataPath, '--charts', JSON.stringify([{ spec: { chart: 'bar', x: 'c', y: 'v' } }, { spec: { chart: 'pie', x: 'c', y: 'v' } }]), '--outDir', out, '--name', 'cli-dash']);
  assert.equal(dash.status, 0, dash.stderr);
  assert.equal(dash.json.charts, 2);
  assert.ok(existsSync(dash.json.files.html));

  const render = cli('cli-full.js', ['render', '--path', dataPath, '--spec', '{"chart":"bar","x":"c","y":"v"}', '--format', 'html', '--outDir', out, '--name', 'full-bar']);
  assert.equal(render.status, 0, render.stderr);
  assert.ok(existsSync(render.json.files.html));
});
