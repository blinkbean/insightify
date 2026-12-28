// 共享 CLI：基础版（HTML-only，零原生依赖）与完全版（全部能力）都通过这里执行。
// 用法：node src/cli-basic.js <command> [--key value ...] 或 --payload '{"tool":"render","args":{...}}'
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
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

function usage(edition) {
  const basic = edition === 'basic';
  return [
    `insightify ${basic ? '基础版' : '完全版'} CLI (${PKG.name}@${PKG.version})`,
    '',
    '命令：',
    '  list                                列出支持的图表与选项',
    '  profile  --path data.csv            数据画像（path / data；完全版还支持 url）',
    '  recommend --path data.csv --intent trend [--fields {"x":"date","y":"value"}]',
    '  render   --path data.csv --spec \'{"chart":"line","x":"date","y":"value"}\' [--out-dir output] [--name chart] [--open]',
    basic ? '           （基础版固定输出 HTML，默认 --format html；--open 自动在浏览器打开）' : '           [--format png|html|both]',
    '  refine   --spec \'{"chart":"line"}\' --instruction "改成柱状图"',
    ...(basic ? [] : ['  dashboard --charts-file charts.json [--out-dir output] [--title "看板"]', '  dashboard --charts \'[{"spec":{"chart":"bar","x":"c","y":"v"}}]\'']),
    '',
    '便捷写法：--payload \'{"tool":"render","args":{"path":"data.csv","spec":{"chart":"bar","x":"c","y":"v"}}}\'',
    '或 --payload-file payload.json。复杂 spec 建议用 --spec-file / --payload。',
    '环境变量 CHART_ALLOWED_DIRS / CHART_OUT_DIR 控制可读写目录，CHART_LANG=en 切换英文。',
  ].join('\n');
}

function catalogFor(edition) {
  const c = catalog();
  if (edition === 'basic') {
    delete c.options?.engine;
    delete c.options?.l7;
  }
  return { edition, ...c };
}

function openFile(file) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', file] : [file];
  const r = spawnSync(cmd, args, { stdio: 'ignore' });
  if (r.error) throw new Error(`无法自动打开浏览器：${r.error.message}。请手动打开文件：${file}`);
}

async function dispatch(edition, cmd, rawOpts) {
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
  if (cmd === 'version' || opts.version) return { name: PKG.name, version: PKG.version, edition };
  if (!cmd || cmd === 'help' || opts.help) { console.log(usage(edition)); return undefined; }
  if (!['list', 'profile', 'recommend', 'render', 'refine', 'dashboard'].includes(cmd)) throw new Error(`未知命令 "${cmd}"。可用：list / profile / recommend / render / refine${edition === 'basic' ? '' : ' / dashboard'}`);
  if (cmd === 'list') return catalogFor(edition);

  if (edition === 'basic') {
    if (cmd === 'dashboard') throw new Error('基础版不包含 dashboard；请使用完全版');
    if (opts.url != null) throw new Error('基础版不支持远程 URL，请先把数据保存到本地并用 --path，或用 --data 传内联数组');
    if (cmd === 'render' && opts.format != null && opts.format !== 'html') throw new Error('基础版只支持 HTML 输出（不包含 PNG 渲染）；需要 PNG 请使用完全版');
  }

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
    const format = opts.format != null ? String(opts.format) : (edition === 'basic' ? 'html' : 'png');
    if (!['png', 'html', 'both'].includes(format)) throw new Error('format 只能是 png | html | both');
    if (edition === 'basic' && spec.engine === 'l7') throw new Error('基础版不包含 L7 渲染引擎；请去掉 engine 或使用完全版');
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

export async function runCli(edition, argv = process.argv.slice(2)) {
  const { positionals, opts } = parseArgv(argv);
  const cmd = positionals[0];
  try {
    const out = await dispatch(edition, cmd, opts);
    if (out !== undefined) process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } catch (e) {
    process.stderr.write(`Error: ${e.message}\n`);
    process.exitCode = 1;
  }
}
