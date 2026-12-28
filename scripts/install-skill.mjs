#!/usr/bin/env node
// 安装内置 Skill 到本机 Agent Skills 目录（默认 ~/.agents/skills）。
// 用法：node scripts/install-skill.mjs basic|full [--target DIR]
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKILLS = { basic: 'insightify-basic', full: 'insightify-full' };

function usage() {
  return [
    'Usage: node scripts/install-skill.mjs basic|full [--target DIR]',
    '',
    '  basic | full    Skill edition to install',
    '  --target DIR    Destination skills directory (default: ~/.agents/skills)',
    '',
    'Examples:',
    '  npm run install:skill:basic',
    '  node scripts/install-skill.mjs full --target ~/.claude/skills',
  ].join('\n');
}

const argv = process.argv.slice(2);
let edition;
let target;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--help' || a === '-h') { console.log(usage()); process.exit(0); }
  if (a === '--target' || a === '-t') { target = argv[++i]; continue; }
  if (a.startsWith('--target=')) { target = a.slice('--target='.length); continue; }
  if (!a.startsWith('-') && !edition) { edition = a; continue; }
  console.error(`Unknown argument: ${a}\n\n${usage()}`);
  process.exit(2);
}
if (!edition || !SKILLS[edition]) {
  console.error(edition ? `Unknown edition "${edition}". Use basic or full.\n\n${usage()}` : usage());
  process.exit(edition ? 2 : 0);
}
const name = SKILLS[edition];
const src = join(ROOT, 'skills', name);
if (!existsSync(join(src, 'SKILL.md'))) {
  console.error(`Skill source not found: ${src}`);
  process.exit(1);
}
const destRoot = target ? resolve(target.replace(/^~(?=$|\/)/, homedir())) : join(homedir(), '.agents', 'skills');
mkdirSync(destRoot, { recursive: true });
const dest = join(destRoot, name);
cpSync(src, dest, { recursive: true, force: true });
// 把本机项目路径直接写入安装后的 Skill，用户无需手动设置 CHART_HOME
const skillFile = join(dest, 'SKILL.md');
const installed = readFileSync(skillFile, 'utf8').replaceAll('/path/to/insightify', ROOT);
writeFileSync(skillFile, installed);
const shellQuote = (v) => `'${v.replaceAll("'", "'\\''")}'`;
writeFileSync(join(dest, 'env.sh'), `export CHART_HOME=${shellQuote(ROOT)}\n`);
console.log(`Installed ${name} -> ${dest}`);
console.log(`项目路径已自动写入 Skill（${ROOT}），无需手动设置 CHART_HOME。`);
console.log('');
console.log('Next step: restart or open a new session in your agent, then ask it to chart a local data file.');
