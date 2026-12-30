#!/usr/bin/env node
// 统一 CLI 入口：insightify <command> [--key value ...] 或 --payload '{"tool":"render","args":{...}}'
// 所有能力都在同一入口：HTML/PNG 渲染、L7、dashboard、远程 URL、refine，以及 MCP stdio 服务（mcp 子命令）。
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { catalog } from './catalog.js';
import { profileTool, recommendTool, renderTool, dashboardTool } from './core.js';
import { refine } from './refine.js';

const PKG = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const BOOL_FLAGS = new Set(['help', 'version', 'open']);

function parseArgv(argv) {
  const positionals = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') { opts.help = true; continue; }
    if (a === '-v') { opts.version = true; continue; }
    if (!a.startsWith('--')) { positionals.push(a); continue; }
    let key = a.slice(2);
    let val;
    const eq = key.indexOf('=');
    if (eq >= 0) { val = key.slice(eq + 1); key = key.slice(0, eq); }
    key = key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (BOOL_FLAGS.has(key)) { opts[key] = true; continue; }
    if (val !== undefined) { opts[key] = val; continue; }
    const next = argv[i + 1];
    if (next === undefined || (next.startsWith('--') && !/^--?\d/.test(next))) { opts[key] = true; continue; }
    opts[key] = next;
    i++;
  }
  return { positionals, opts };
}

function parseJson(text, what) {
  try { return JSON.parse(text); } catch (e) { throw new Error(`${what} 不是合法 JSON：${e.message}`); }
}

function jsonArg(opts, key, fileKey, what) {
  const file = opts[fileKey];
  if (file) {
    if (!existsSync(file)) throw new Error(`${what} 文件不存在：${file}`);
    return parseJson(readFileSync(file, 'utf8'), what);
  }
  if (opts[key] === true) throw new Error(`${what} 需要值`);
  const v = opts[key];
  if (v == null) return undefined;
  return typeof v === 'string' ? parseJson(v, what) : v;
}

function sourceOf(opts) {
  const src = {};
  if (opts.path != null) src.path = String(opts.path);
  if (opts.url != null) src.url = String(opts.url);
  if (opts.data != null) src.data = typeof opts.data === 'string' ? parseJson(opts.data, 'data') : opts.data;
  return src;
}

function usage() {
  return [
    `insightify CLI (${PKG.name}@${PKG.version})`,
    '',
    '命令：',
    '  list                                列出支持的图表与选项',
    '  profile  --path data.csv            数据画像（path / url / data）',
    '  recommend --path data.csv --intent trend [--fields {"x":"date","y":"value"}]',
    '  render   --path data.csv --spec \'{"chart":"line","x":"date","y":"value"}\' [--format html|png|both] [--out-dir output] [--name chart] [--open]',
    '  refine   --spec \'{"chart":"line"}\' --instruction "改成柱状图"',
    '  dashboard --charts-file charts.json [--out-dir output] [--title "看板"]',
    '  dashboard --charts \'[{"spec":{"chart":"bar","x":"c","y":"v"}}]\'',
    '  mcp                                 启动 stdio MCP 服务（也可直接用 node src/server.js）',
    '',
    '便捷写法：--payload \'{"tool":"render","args":{"path":"data.csv","spec":{"chart":"bar","x":"c","y":"v"}}}\'',
    '或 --payload-file payload.json。复杂 spec 建议用 --spec-file / --payload。',
    'render 默认输出离线 HTML；--format png / both 需要可选依赖 canvas（缺失时 both 自动降级为 HTML，png 报错）。',
    '环境变量 CHART_ALLOWED_DIRS / CHART_OUT_DIR 控制可读写目录，CHART_LANG=en 切换英文。',
  ].join('\n');
}

function openFile(file) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', file] : [file];
  const r = spawnSync(cmd, args, { stdio: 'ignore' });
  if (r.error) throw new Error(`无法自动打开浏览器：${r.error.message}。请手动打开文件：${file}`);
}

async function dispatch(cmd, rawOpts) {
  const opts = { ...rawOpts };
  if (opts.payloadFile) {
    const p = parseJson(readFileSync(opts.payloadFile, 'utf8'), 'payload');
    cmd = p.tool ?? p.command ?? cmd;
    Object.assign(opts, p.args ?? {});
  } else if (opts.payload) {
    const p = parseJson(String(opts.payload), 'payload');
    cmd = p.tool ?? p.command ?? cmd;
    Object.assign(opts, p.args ?? {});
  }
  if (cmd === 'version' || opts.version) return { name: PKG.name, version: PKG.version };
  if (!cmd || cmd === 'help' || opts.help) { console.log(usage()); return undefined; }
  if (!['list', 'profile', 'recommend', 'render', 'refine', 'dashboard', 'mcp'].includes(cmd)) {
    throw new Error(`未知命令 "${cmd}"。可用：list / profile / recommend / render / refine / dashboard / mcp`);
  }
  if (cmd === 'list') return catalog();
  if (cmd === 'mcp') { await import('./server.js'); return undefined; }

  if (cmd === 'profile') {
    return profileTool(sourceOf(opts));
  }
  if (cmd === 'recommend') {
    return recommendTool({
      ...sourceOf(opts),
      intent: opts.intent != null ? String(opts.intent) : undefined,
      fields: jsonArg(opts, 'fields', 'fieldsFile', 'fields'),
      title: opts.title != null ? String(opts.title) : undefined,
    });
  }
  if (cmd === 'refine') {
    const spec = jsonArg(opts, 'spec', 'specFile', 'spec');
    if (!spec) throw new Error('需要 --spec 或 --spec-file');
    const instruction = opts.instruction;
    if (!instruction || instruction === true) throw new Error('需要 --instruction');
    return refine(spec, String(instruction));
  }
  if (cmd === 'render') {
    const spec = jsonArg(opts, 'spec', 'specFile', 'spec');
    if (!spec) throw new Error('需要 --spec 或 --spec-file');
    const format = opts.format != null ? String(opts.format) : 'html';
    if (!['png', 'html', 'both'].includes(format)) throw new Error('format 只能是 png | html | both');
    const { result } = await renderTool({
      spec,
      format,
      outDir: opts.outDir != null ? String(opts.outDir) : undefined,
      name: opts.name != null ? String(opts.name) : undefined,
      ...sourceOf(opts),
    });
    if (opts.open) {
      const target = result.files?.html ?? result.files?.png;
      if (target) openFile(target);
    }
    return result;
  }
  if (cmd === 'dashboard') {
    const charts = jsonArg(opts, 'charts', 'chartsFile', 'charts');
    if (!Array.isArray(charts)) throw new Error('需要 --charts 或 --charts-file（数组，每项 { spec, title? }）');
    return dashboardTool({
      charts,
      format: 'html',
      title: opts.title != null ? String(opts.title) : undefined,
      outDir: opts.outDir != null ? String(opts.outDir) : undefined,
      name: opts.name != null ? String(opts.name) : undefined,
      ...sourceOf(opts),
    });
  }
  throw new Error(`未知命令：${cmd}`);
}

export async function runCli(argv = process.argv.slice(2)) {
  const { positionals, opts } = parseArgv(argv);
  const cmd = positionals[0];
  try {
    const out = await dispatch(cmd, opts);
    if (out !== undefined) process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } catch (e) {
    process.stderr.write(`Error: ${e.message}\n`);
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  // MCP 客户端会用无参数方式启动（stdin 为管道，非 TTY）；兼容 `npx -y @blinkbean/insightify`。
  if (process.argv.length <= 2 && !process.stdin.isTTY) {
    await import('./server.js');
  } else {
    await runCli();
  }
}
