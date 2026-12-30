// 统一 CLI 入口：单一 insightify CLI 支持全部能力（HTML/PNG、L7、dashboard、URL、refine、MCP）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'chart-cli-'));
const dataPath = join(out, 'data.csv');
writeFileSync(dataPath, 'c,v\nA,3\nB,5\nC,2\n');
const env = { ...process.env, CHART_ALLOWED_DIRS: out };

function cli(args) {
  const r = spawnSync(process.execPath, [join(ROOT, 'src', 'cli.js'), ...args], { cwd: ROOT, env, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json: r.stdout ? (() => { try { return JSON.parse(r.stdout); } catch { return null; } })() : null };
}

test('统一 CLI：list 返回完整目录（含 L7/engine 选项），不再带 edition 字段', () => {
  const r = cli(['list']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.edition, undefined);
  assert.ok(r.json.options.engine);
  assert.ok(r.json.options.l7);
  assert.ok(r.json.charts.some((c) => c.chart === 'line'));
});

test('统一 CLI：默认 HTML 渲染端到端（含 payload 模式）', () => {
  const r = cli(['--payload', JSON.stringify({ tool: 'render', args: { path: dataPath, spec: { chart: 'bar', x: 'c', y: 'v' }, outDir: out, name: 'cli-bar' } })]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.json.files.html && existsSync(r.json.files.html));
  assert.equal(r.json.files.png, undefined);
  assert.match(r.json.meta.dataHash, /^[0-9a-f]{16}$/);
  const html = readFileSync(r.json.files.html, 'utf8');
  assert.match(html, /id="chart-data" class="sr-only"/);
});

test('统一 CLI：refine / dashboard / HTML 渲染可用', () => {
  const ref = cli(['--payload', JSON.stringify({ tool: 'refine', args: { spec: { chart: 'bar', x: 'c', y: 'v' }, instruction: '加线性趋势线' } })]);
  assert.equal(ref.status, 0, ref.stderr);
  assert.equal(ref.json.spec.trendline, 'linear');

  const dash = cli(['dashboard', '--path', dataPath, '--charts', JSON.stringify([{ spec: { chart: 'bar', x: 'c', y: 'v' } }, { spec: { chart: 'pie', x: 'c', y: 'v' } }]), '--outDir', out, '--name', 'cli-dash']);
  assert.equal(dash.status, 0, dash.stderr);
  assert.equal(dash.json.charts, 2);
  assert.ok(existsSync(dash.json.files.html));

  const render = cli(['render', '--path', dataPath, '--spec', '{"chart":"bar","x":"c","y":"v"}', '--format', 'html', '--outDir', out, '--name', 'cli-bar2']);
  assert.equal(render.status, 0, render.stderr);
  assert.ok(existsSync(render.json.files.html));
});

test('统一 CLI：version / help / 未知命令', () => {
  const v = cli(['version']);
  assert.equal(v.status, 0);
  assert.match(v.json.name, /insightify/);
  assert.match(v.json.version, /^\d+\.\d+\.\d+/);
  assert.equal(v.json.edition, undefined);

  const h = cli(['--help']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /mcp/);

  const bad = cli(['nope']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /未知命令/);
});
