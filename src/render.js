// 渲染：PNG 走 g2-ssr（node-canvas），放在子进程里跑（render-worker.js），见 renderPng；HTML 内联 G2 UMD 包，生成离线可开的单文件。
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMATTERS_SRC, RESOLVE_SRC } from './formatters.js';
import { FONT_STACK, TOKENS } from './theme.js';
import { isEn } from './i18n.js';
import { FLOW_SRC } from './anim.js';
import { LEGEND_FILTER_SRC } from './legendfilter.js';
import { L7_SRC, l7Basemaps } from './l7spec.js';

// 内嵌 AntV UMD 时的版权与许可声明注释（MIT 要求保留版权与许可声明）
const ATTRIBUTION = `<!--
AntV G2 Copyright (c) 2021 AntV / AntV L7 Copyright (c) 2018 AntV AI Visualization Team / AntV g2-ssr
Licensed under the MIT License. Full license text and trademark notices: NOTICE (https://github.com/blinkbean/insightify).
insightify is independent and not affiliated with AntV or Alibaba Group.
-->`;

// __anim（线动）、__legendFilter（图例筛选）是给 HTML 用的标记，不是 G2 选项；PNG 是静态图，直接去掉
export const splitAnim = ({ __anim, __legendFilter, ...g2 }) => ({ g2, anim: __anim ?? null, legendFilter: __legendFilter ?? null });

const WORKER = fileURLToPath(new URL('./render-worker.js', import.meta.url));
const DEFAULT_TIMEOUT_MS = 30000;

// PNG 渲染隔离：g2-ssr 的个别异常会绕过 try/catch 直接让进程退出，所以放到子进程（render-worker.js）里画。
// 子进程崩溃 / 报错 / 超时只返回错误，不影响 MCP 服务；超时就杀掉子进程（默认 30 秒，环境变量 CHART_RENDER_TIMEOUT_MS 可改）。
export function renderPng(g2spec, file, { timeoutMs } = {}) {
  const { g2 } = splitAnim(g2spec);
  const envT = Number(process.env.CHART_RENDER_TIMEOUT_MS);
  const timeout = timeoutMs ?? (envT > 0 ? envT : DEFAULT_TIMEOUT_MS);
  const payload = JSON.stringify({ g2, file });
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let done = false;
    const finish = (err, buf) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (err) reject(err); else resolve(buf);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error(`渲染超时（${timeout < 1000 ? `${timeout} 毫秒` : `${Math.round(timeout / 1000)} 秒`}），已终止渲染进程；可减小 width / height 或数据量后重试`));
    }, timeout);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (c) => { stdout += c; });
    child.stderr.on('data', (c) => { stderr += c; });
    child.on('error', (e) => finish(new Error(`启动渲染进程失败：${e.message}`)));
    child.on('close', (code, signal) => {
      let res = null;
      try { res = JSON.parse(stdout.trim().split('\n').pop() || 'null'); } catch { /* 不是 JSON：进程异常退出 */ }
      if (res && res.ok) {
        try { finish(null, readFileSync(file)); } catch (e) { finish(new Error(`渲染进程没有写出 PNG：${e.message}`)); }
        return;
      }
      if (res && res.error) { finish(new Error(`渲染失败：${res.error}`)); return; }
      const lines = stderr.trim().split('\n').map((l) => l.trim()).filter(Boolean);
      const tail = (lines.find((l) => /Error|error:/.test(l)) ?? lines[0] ?? '').slice(0, 200);
      finish(new Error(`渲染进程异常退出（${signal ? `信号 ${signal}` : `退出码 ${code}`}）${tail ? `：${tail}` : ''}；可能是 spec 里有不支持的配置`));
    });
    child.stdin.on('error', () => {}); // 子进程提前退出时忽略 EPIPE
    child.stdin.end(payload);
  });
}

let g2js;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const require = createRequire(import.meta.url);

// 解析依赖包内部文件：先 resolve 包入口，再向上找含 package.json 的目录（即包根），避免依赖提升后路径失效。
function resolveInPackage(spec, rel) {
  const entry = require.resolve(spec);
  let dir = dirname(entry);
  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, 'package.json'))) {
      const p = join(dir, rel);
      if (existsSync(p)) return p;
      break;
    }
    dir = dirname(dir);
  }
  throw new Error(`找不到 ${spec} 的 ${rel}，请确认依赖已正确安装`);
}

// G2 UMD 包源码，已转义 </script，可直接内联进 <script>
export function g2Bundle() {
  g2js ??= readFileSync(resolveInPackage('@antv/g2', 'dist/g2.min.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
  return g2js;
}

let l7js;
// L7 UMD 包源码（约 830KB），已转义 </script
export function l7Bundle() {
  l7js ??= readFileSync(resolveInPackage('@antv/l7', 'dist/l7.min.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
  return l7js;
}
// 只内联图层用到的底图（中国 / 世界）
export function basemapsFor(cfgs) {
  const all = l7Basemaps();
  const used = new Set(cfgs.flatMap((c) => c.layers.map((l) => (typeof l.data === 'string' && l.data[0] === '@' ? l.data.slice(1) : null)).filter(Boolean)));
  return Object.fromEntries([...used].map((k) => [k, all[k]]));
}

// 无障碍数据表（视觉隐藏，读屏可用）+ 复制数据 / 下载 PNG 工具条。
// 只加在图表容器外部，不改变画布尺寸与图表渲染。
const SR_ONLY_CSS = '.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}';
function tableHtml(table) {
  if (!table || !table.rows?.length) return '';
  const head = table.columns.map((c) => `<th scope="col">${esc(c.label)}</th>`).join('');
  const body = table.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('');
  return `<table id="chart-data" class="sr-only"><caption>${esc(isEn ? 'Chart data' : '图表数据')}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}
function toolsHtml(table) {
  if (!table || !table.rows?.length) return '';
  const tsv = table.rows.map((r) => r.join('\t')).join('\n');
  const copyLabel = isEn ? 'Copy data' : '复制数据';
  const copiedLabel = isEn ? 'Copied' : '已复制';
  return `<div class="tools" data-tsv="${esc(tsv)}"><button type="button" onclick="downloadPng()">${esc(isEn ? 'Download PNG' : '下载 PNG')}</button><button type="button" data-label="${esc(copyLabel)}" data-copied="${esc(copiedLabel)}" onclick="copyData(this)">${esc(copyLabel)}</button></div>`;
}
const TOOLS_CSS = '.tools{display:flex;gap:8px;margin-top:10px}.tools button{font:12px ' + FONT_STACK + ';padding:4px 10px;border:1px solid #d9dde3;border-radius:4px;background:#fff;color:#1f2329;cursor:pointer}.tools button:hover{background:#f2f4f7}';
const TOOLS_SRC = 'function downloadPng(){var c=document.querySelector("#chart canvas");if(!c)return;var a=document.createElement("a");a.href=c.toDataURL("image/png");a.download=document.title+".png";a.click();}function copyData(btn){var t=btn.parentNode.getAttribute("data-tsv")||"";var d=function(n){btn.textContent=btn.getAttribute(n)||btn.textContent;};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t);d("data-copied");setTimeout(function(){d("data-label");},1200);}else{var a=document.createElement("textarea");a.value=t;document.body.appendChild(a);a.select();document.execCommand("copy");a.remove();}}';

// engine: "l7" 的单张 HTML：L7（WebGL）渲染，离线可开
export function renderL7Html(cfg, file, { title = '图表', notes = [], warnings = [], table } = {}) {
  const dark = cfg.bg !== '#ffffff';
  const foot = [...warnings.map((w) => `<li class="w">${esc(w)}</li>`), ...notes.map((n) => `<li>${esc(n)}</li>`)].join('');
  const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
  const tableMarkup = tableHtml(table);
  const html = `<!doctype html>
${ATTRIBUTION}
<html lang="${isEn ? 'en' : 'zh-CN'}"><head><meta charset="utf-8"><meta name="description" content="${esc(title)}"><title>${esc(title)}</title>
<style>
body{margin:0;background:${dark ? '#0f1115' : '#f5f6f8'};font:14px ${FONT_STACK};color:${dark ? '#e5e6eb' : '#1f2329'}}
.card{background:${cfg.bg};margin:24px auto;padding:12px;border-radius:8px;width:${cfg.width}px;box-shadow:0 1px 3px rgba(0,0,0,${dark ? '.5' : '.08'})}
ul{margin:12px 0 0;padding-left:18px;color:${dark ? '#a9aeb8' : '#646a73'};font-size:12px}
li.w{color:${dark ? '#f0a35e' : '#b35c00'}}
${SR_ONLY_CSS}
</style>
<script>${l7Bundle()}</script></head>
<body><div class="card"><div id="chart" role="img" aria-label="${esc(title)}"${tableMarkup ? ' aria-describedby="chart-data"' : ''}></div>${tableMarkup}${foot ? `<ul>${foot}</ul>` : ''}</div>
<script>
${L7_SRC}
mountL7(document.getElementById('chart'), ${json(cfg)}, ${json(basemapsFor([cfg]))});
</script></body></html>
`;
  writeFileSync(file, html);
  return file;
}

export function renderHtml(g2spec, file, { title = '图表', notes = [], warnings = [], table } = {}) {
  g2Bundle();
  const { g2, anim, legendFilter } = splitAnim(g2spec);
  const spec = { ...g2, theme: { ...(g2.theme ?? {}), fontFamily: FONT_STACK } };
  const dark = spec.theme.type === 'dark';
  const darkCss = dark ? `body{background:${TOKENS.dark.bg};color:${TOKENS.dark.text}}.card{background:${TOKENS.dark.card};box-shadow:${TOKENS.dark.shadow}}ul{color:${TOKENS.dark.muted}}li.w{color:${TOKENS.dark.warn}}` : '';
  const payload = JSON.stringify(spec).replace(/</g, '\\u003c');
  const foot = [...warnings.map((w) => `<li class="w">${esc(w)}</li>`), ...notes.map((n) => `<li>${esc(n)}</li>`)].join('');
  const tableMarkup = tableHtml(table);
  const tools = toolsHtml(table);
  const html = `<!doctype html>
${ATTRIBUTION}
<html lang="${isEn ? 'en' : 'zh-CN'}"><head><meta charset="utf-8"><meta name="description" content="${esc(title)}"><title>${esc(title)}</title>
<style>
body{margin:0;background:${TOKENS.light.bg};font:${TOKENS.fontMd} ${FONT_STACK};color:${TOKENS.light.text}}
.card{background:${TOKENS.light.card};margin:24px auto;padding:${TOKENS.cardPadding};border-radius:${TOKENS.cardRadius};width:max-content;box-shadow:${TOKENS.light.shadow}}
ul{margin:12px 0 0;padding-left:18px;color:${TOKENS.light.muted};font-size:${TOKENS.fontSm};max-width:${spec.width}px}
li.w{color:${TOKENS.light.warn}}
${SR_ONLY_CSS}
${TOOLS_CSS}
${darkCss}
</style>
<script>${g2js}</script></head>
<body><div class="card"><div id="chart" role="img" aria-label="${esc(title)}"${tableMarkup ? ' aria-describedby="chart-data"' : ''}></div>${tableMarkup}${foot ? `<ul>${foot}</ul>` : ''}${tools}</div>
<script>
var F = ${FORMATTERS_SRC};
${RESOLVE_SRC}
${anim ? FLOW_SRC : ''}
${legendFilter ? LEGEND_FILTER_SRC : ''}
var chart = new G2.Chart({ container: 'chart' });
chart.options(resolveFns(${payload}, F));
Promise.resolve(chart.render()).then(function () {
  ${anim ? `startFlow(chart, document.getElementById('chart'), ${JSON.stringify(anim)});` : ''}
  ${legendFilter ? 'bindFacetFilter(chart);' : ''}
});
${tools ? TOOLS_SRC : ''}
</script></body></html>
`;
  writeFileSync(file, html);
  return file;
}

// 多图仪表盘：把多个 G2 spec 渲染到一个离线 HTML 网格里（每张图独立交互）。
export function renderDashboardHtml(charts, file, { title = 'Dashboard', warnings = [] } = {}) {
  const items = charts.map((c, i) => {
    const { g2, anim, legendFilter } = splitAnim(c.g2spec);
    const spec = { ...g2, theme: { ...(g2.theme ?? {}), fontFamily: FONT_STACK } };
    return { id: `chart${i}`, title: c.title, spec, anim, legendFilter };
  });
  const needFlow = items.some((x) => x.anim);
  const needLegend = items.some((x) => x.legendFilter);
  const json = JSON.stringify(items).replace(/</g, '\\u003c');
  const cards = items.map((x) => `<figure class="card"><div id="${x.id}" role="img" aria-label="${esc(x.title)}"></div><figcaption>${esc(x.title)}</figcaption></figure>`).join('');
  const foot = warnings.length ? `<ul class="notes">${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '';
  const html = `<!doctype html>
${ATTRIBUTION}
<html lang="${isEn ? 'en' : 'zh-CN'}"><head><meta charset="utf-8"><meta name="description" content="${esc(title)}"><title>${esc(title)}</title>
<style>
body{margin:0;background:#f5f6f8;font:14px ${FONT_STACK};color:#1f2329}
header{padding:20px 24px 0}
h1{font-size:20px;margin:0 0 4px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:16px;padding:16px 24px 24px}
.card{margin:0;background:#fff;padding:12px;border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,.08);overflow:hidden}
figcaption{margin-top:8px;font-size:13px;color:#5a6270}
.notes{margin:0 24px 24px;padding-left:18px;color:#b35c00;font-size:12px}
</style>
<script>${g2Bundle()}</script></head>
<body><header><h1>${esc(title)}</h1></header><div class="grid">${cards}</div>${foot}
<script>
var F = ${FORMATTERS_SRC};
${RESOLVE_SRC}
${needFlow ? FLOW_SRC : ''}
${needLegend ? LEGEND_FILTER_SRC : ''}
var ITEMS = ${json};
ITEMS.forEach(function (item) {
  var el = document.getElementById(item.id);
  var chart = new G2.Chart({ container: el });
  chart.options(resolveFns(item.spec, F));
  Promise.resolve(chart.render()).then(function () {
    if (item.anim && typeof startFlow === 'function') startFlow(chart, el, item.anim);
    if (item.legendFilter && typeof bindFacetFilter === 'function') bindFacetFilter(chart);
  });
});
</script></body></html>
`;
  writeFileSync(file, html);
  return file;
}
