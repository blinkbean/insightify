// CHART_LANG=en：运行时反馈（lint / refine / 空状态）应为英文。LANG 在模块加载时读取，
// 所以用子进程隔离验证。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const lintUrl = new URL('../src/lint.js', import.meta.url).href;
const refineUrl = new URL('../src/refine.js', import.meta.url).href;
const catalogUrl = new URL('../src/catalog.js', import.meta.url).href;
const recommendUrl = new URL('../src/recommend.js', import.meta.url).href;
const profileUrl = new URL('../src/profile.js', import.meta.url).href;

function runEn(body) {
  const code = `
    import { lintDetailed } from ${JSON.stringify(lintUrl)};
    import { refine } from ${JSON.stringify(refineUrl)};
    ${body}
  `;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    env: { ...process.env, CHART_LANG: 'en' },
    encoding: 'utf8',
  });
  return JSON.parse(out.trim().split('\n').pop());
}

test('CHART_LANG=en：lint 消息为英文', () => {
  const j = runEn('console.log(JSON.stringify({ m: lintDetailed({ chart: "column", rows: [], domains: {}, spec: {} })[0].message }));');
  assert.match(j.m, /No data to plot/);
});

test('CHART_LANG=en：list_charts 目录为英文', () => {
  const code = `
    import { catalog } from ${JSON.stringify(catalogUrl)};
    const c = catalog();
    const line = c.charts.find((x) => x.chart === 'line');
    console.log(JSON.stringify({ label: line.label, field: line.fields.x, opt: c.options.topN, count: c.charts.length }));
  `;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, CHART_LANG: 'en' }, encoding: 'utf8' });
  const j = JSON.parse(out.trim().split('\n').pop());
  assert.equal(j.label, 'Line chart');
  assert.equal(j.field, 'required, nominal/temporal/quantitative');
  assert.match(j.opt, /top N/i);
  assert.ok(j.count >= 50);
});

test('CHART_LANG=en：refine 改动理由为英文，且无匹配时提示为英文', () => {
  const j = runEn(`console.log(JSON.stringify({
    reason: refine({ chart: 'column' }, '改成条形图').changes[0].reason,
    note: refine({ chart: 'column' }, '随便看看').notes,
  }));`);
  assert.match(j.reason, /Change to bar chart/);
  assert.match(j.note, /No executable change/);
});

test('CHART_LANG=en：推荐候选 label 与理由为英文', () => {
  const code = `
    import { recommend } from ${JSON.stringify(recommendUrl)};
    import { profileRows } from ${JSON.stringify(profileUrl)};
    const data = [{ date: '2026-01-01', v: 1 }, { date: '2026-01-02', v: 3 }, { date: '2026-01-03', v: 2 }];
    const rec = recommend(profileRows(data, { tzOffsetHours: 8 }), data, { intent: 'trend' });
    console.log(JSON.stringify({ label: rec.candidates[0].label, reason: rec.candidates[0].reason }));
  `;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, CHART_LANG: 'en' }, encoding: 'utf8' });
  const j = JSON.parse(out.trim().split('\n').pop());
  assert.equal(j.label, 'Line chart');
  assert.match(j.reason, /Trend/);
});
