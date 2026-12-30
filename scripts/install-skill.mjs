#!/usr/bin/env node
// 安装内置 Skill 到本机 Agent Skills 目录（默认 ~/.agents/skills）。
// 用法：node scripts/install-skill.mjs [--target DIR]
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NAME = 'insightify';

function usage() {
  return [
    'Usage: node scripts/install-skill.mjs [--target DIR]',
    '',
    '  --target DIR    Destination skills directory (default: ~/.agents/skills)',
    '',
    'Examples:',
    '  insightify-install-skill',
    '  npm run install:skill',
    '  node scripts/install-skill.mjs --target ~/.claude/skills',
  ].join('\n');
}

const argv = process.argv.slice(2);
let target;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--help' || a === '-h') { console.log(usage()); process.exit(0); }
  if (a === '--target' || a === '-t') { target = argv[++i]; continue; }
  if (a.startsWith('--target=')) { target = a.slice('--target='.length); continue; }
  if (!a.startsWith('-')) {
    console.error(`Unknown argument: ${a}\n\n${usage()}`);
    process.exit(2);
  }
  console.error(`Unknown argument: ${a}\n\n${usage()}`);
  process.exit(2);
}
const src = join(ROOT, 'skills', NAME);
if (!existsSync(join(src, 'SKILL.md'))) {
  console.error(`Skill source not found: ${src}`);
  process.exit(1);
}
const destRoot = target ? resolve(target.replace(/^~(?=$|\/)/, homedir())) : join(homedir(), '.agents', 'skills');
mkdirSync(destRoot, { recursive: true });
const dest = join(destRoot, NAME);
cpSync(src, dest, { recursive: true, force: true });
// 把本机项目路径直接写入安装后的 Skill，用户无需手动设置 CHART_HOME
const skillFile = join(dest, 'SKILL.md');
const installed = readFileSync(skillFile, 'utf8').replaceAll('/path/to/insightify', ROOT);
writeFileSync(skillFile, installed);
const shellQuote = (v) => `'${v.replaceAll("'", "'\\''")}'`;
writeFileSync(join(dest, 'env.sh'), `export CHART_HOME=${shellQuote(ROOT)}\n`);
console.log(`Installed ${NAME} -> ${dest}`);
console.log(`项目路径已自动写入 Skill（${ROOT}），无需手动设置 CHART_HOME。`);
console.log('');
console.log('Next step: restart or open a new session in your agent, then ask it to chart a local data file.');
