// Skill 安装脚本：把内置 Skill 复制到指定 skills 目录。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const run = (args) => spawnSync(process.execPath, [join(ROOT, 'scripts/install-skill.mjs'), ...args], { cwd: ROOT, encoding: 'utf8' });

test('install-skill：安装 basic / full 到自定义目录', () => {
  const target = mkdtempSync(join(tmpdir(), 'skill-install-'));
  const b = run(['basic', '--target', target]);
  assert.equal(b.status, 0, b.stderr);
  assert.ok(existsSync(join(target, 'insightify-basic', 'SKILL.md')));
  assert.match(readFileSync(join(target, 'insightify-basic', 'SKILL.md'), 'utf8'), /name: insightify-basic/);

  const f = run(['full', `--target=${target}`]);
  assert.equal(f.status, 0, f.stderr);
  assert.ok(existsSync(join(target, 'insightify-full', 'SKILL.md')));
  assert.ok(existsSync(join(target, 'insightify-full', 'env.sh')));
  assert.match(f.stdout, /无需手动设置 CHART_HOME/);
  assert.ok(readFileSync(join(target, 'insightify-full', 'SKILL.md'), 'utf8').includes(ROOT));
});

test('install-skill：非法参数/版本报错', () => {
  const bad = run(['pro']);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /basic or full/);
  const u = run(['--help']);
  assert.equal(u.status, 0);
  assert.match(u.stdout, /install-skill\.mjs/);
});
