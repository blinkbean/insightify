#!/usr/bin/env node
// 一键接入：把 insightify 注册到 Claude Code / Claude Desktop 的 MCP 配置里。
// 用法：
//   bash setup.sh                 （推荐：先装依赖再跑这个脚本）
//   node scripts/setup.mjs [选项]
// 选项：
//   --claude-code     只注册到 Claude Code（claude mcp add-json -s user insightify）
//   --desktop         只注册到 Claude Desktop（改 claude_desktop_config.json，合并保留其他服务器）
//   --all             两个都注册
//   --out-dir DIR     图表输出目录（默认 ~/Desktop/charts，没有 Desktop 用 ~/charts）
//   --allowed DIRS    额外允许读写的目录，多个用 ":" 分隔；默认允许主目录（数据文件可以放在主目录里的任意位置）
//   --dry-run         只打印配置，不写入
//   --skip-install    node_modules 不存在也不自动装依赖
// 不带 --claude-code / --desktop / --all 时自动检测：能找到 claude 命令就注册 Claude Code，检测到 Claude Desktop 就写它的配置。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { delimiter, dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HOME = homedir();

function parseArgs(argv) {
  const o = { dryRun: false, skipInstall: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--claude-code') o.claudeCode = true;
    else if (a === '--desktop') o.desktop = true;
    else if (a === '--all') { o.claudeCode = true; o.desktop = true; }
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--skip-install') o.skipInstall = true;
    else if (a === '--out-dir') o.outDir = argv[++i];
    else if (a === '--allowed') o.allowed = argv[++i];
    else if (a === '--help' || a === '-h') { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 17).join('\n').replace(/^\/\/ ?/gm, '')); process.exit(0); }
    else { console.error(`未知参数：${a}（用 --help 看用法）`); process.exit(2); }
  }
  return o;
}

function findClaude() {
  const names = process.platform === 'win32' ? ['claude.cmd', 'claude.exe', 'claude'] : ['claude'];
  const dirs = [dirname(process.execPath), ...(process.env.PATH ?? '').split(delimiter)].filter(Boolean);
  for (const d of dirs) for (const n of names) { const p = join(d, n); if (existsSync(p)) return p; }
  return null;
}

function desktopConfigPath() {
  if (process.platform === 'darwin') return join(HOME, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(HOME, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  return join(HOME, '.config', 'Claude', 'claude_desktop_config.json');
}

const opts = parseArgs(process.argv.slice(2));
const outDir = opts.outDir ?? (existsSync(join(HOME, 'Desktop')) ? join(HOME, 'Desktop', 'charts') : join(HOME, 'charts'));
const allowed = opts.allowed ?? HOME;
const server = {
  command: process.execPath,
  args: [join(ROOT, 'src/server.js')],
  env: { CHART_OUT_DIR: outDir, CHART_ALLOWED_DIRS: allowed },
};
const jsonText = JSON.stringify({ type: 'stdio', ...server }, null, 2);

console.log('insightify 接入配置：');
console.log(`  程序目录  ${ROOT}`);
console.log(`  输出目录  ${outDir}`);
console.log(`  允许目录  ${allowed}`);
console.log(`  配置      ${jsonText}`);
console.log('');

if (opts.dryRun) { console.log('（--dry-run：没有写入任何配置）'); process.exit(0); }

// 1. 依赖
if (!existsSync(join(ROOT, 'node_modules')) && !opts.skipInstall) {
  console.log('首次运行，安装依赖（需要联网，大约 1 分钟）…');
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npm, ['install'], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) { console.error('依赖安装失败。请手动在项目目录运行 npm install 后再试。'); process.exit(1); }
}

const claude = findClaude();
const desktopDetected = existsSync(dirname(desktopConfigPath()));
const explicit = !!(opts.claudeCode || opts.desktop);
const doCode = explicit ? !!opts.claudeCode : !!claude;
const doDesktop = explicit ? !!opts.desktop : desktopDetected;
const done = [];

// 2. Claude Code
if (doCode) {
  if (!claude) {
    console.log('✗ 没找到 claude 命令，跳过 Claude Code。可以在 Claude Code 里运行：');
    console.log(`  claude mcp add-json -s user insightify '${JSON.stringify({ type: 'stdio', ...server })}'`);
  } else {
    const clean = { type: 'stdio', ...server };
    const add = () => spawnSync(claude, ['mcp', 'add-json', '-s', 'user', 'insightify', JSON.stringify(clean)], { encoding: 'utf8', cwd: ROOT });
    let r = add();
    if (r.status !== 0) { spawnSync(claude, ['mcp', 'remove', '-s', 'user', 'insightify'], { encoding: 'utf8', cwd: ROOT }); r = add(); }
    if (r.status === 0) { console.log('✓ 已注册到 Claude Code（用户级配置，重启 Claude Code 后生效）'); done.push('Claude Code'); }
    else console.log(`✗ 注册 Claude Code 失败：${(r.stderr || r.stdout || '').trim().split('\n')[0]}`);
  }
}

// 3. Claude Desktop
if (doDesktop) {
  const cfg = desktopConfigPath();
  try {
    const old = existsSync(cfg) ? JSON.parse(readFileSync(cfg, 'utf8')) : {};
    const next = { ...old, mcpServers: { ...(old.mcpServers ?? {}), 'insightify': server } };
    mkdirSync(dirname(cfg), { recursive: true });
    writeFileSync(cfg, JSON.stringify(next, null, 2) + '\n');
    console.log(`✓ 已写入 Claude Desktop 配置：${cfg}（完全退出并重启 Claude Desktop 后生效）`);
    done.push('Claude Desktop');
  } catch (e) {
    console.log(`✗ 写入 Claude Desktop 配置失败：${e.message}`);
    console.log('  请手动把上面的配置加到 claude_desktop_config.json 的 mcpServers 里。');
  }
}

if (!doCode && !doDesktop) {
  console.log('没有检测到 Claude Code（claude 命令）或 Claude Desktop。请手动把下面的配置加到 MCP 客户端的 mcpServers 里：');
  console.log(JSON.stringify({ mcpServers: { 'insightify': server } }, null, 2));
}

// 4. 输出目录
try { mkdirSync(outDir, { recursive: true }); } catch { /* 目录建不出来时服务第一次渲染会再报错 */ }

console.log('');
if (done.length) {
  console.log(`完成（${done.join('、')}）。接下来：重启对应的应用，然后让它画图试试，例如：`);
  console.log('  “先看一下 ~/Desktop/data.csv 的数据画像，再推荐一个图并画出来”');
  console.log(`图表文件会保存到：${outDir}`);
} else if (!opts.claudeCode && !opts.desktop) {
  console.log('未做任何修改。');
}
