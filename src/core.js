// 工具层：MCP Server 和命令行都调这里。数据按 path + mtime 缓存，避免重复解析。
import { statSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve, join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { subtitleOf } from './subtitle.js';
import { loadRows } from './data.js';
import { profileRows } from './profile.js';
import { recommend } from './recommend.js';
import { prepare } from './prepare.js';
import { toG2 } from './g2spec.js';
import { lintDetailed } from './lint.js';
import { renderPng, renderHtml, renderL7Html, renderDashboardHtml } from './render.js';
import { toL7 } from './l7spec.js';
import { ROOT } from './theme.js';
import { assertAllowed } from './paths.js';
import { tr } from './i18n.js';

const cache = new Map();
const urlCache = new Map();
const URL_CACHE_MS = 60000;
const TZ = Number(process.env.CHART_TZ_OFFSET ?? 8);

const PKG = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const G2_VERSION = PKG.dependencies?.['@antv/g2'] ?? 'unknown';

// 稳定序列化 + 短哈希：用于复现性 meta（dataHash / specVersion）
const stableStringify = (v) => {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
};
const shortHash = (v) => createHash('sha256').update(typeof v === 'string' ? v : stableStringify(v)).digest('hex').slice(0, 16);

const meta = (spec, p, ctx = {}) => ({
  chart: spec.chart,
  library: `@antv/g2@${G2_VERSION}`,
  libVersion: PKG.version,
  generatedAt: new Date().toISOString(),
  rows: p.counts,
  dataHash: ctx.dataHash ?? null,
  specVersion: shortHash(spec),
  ...(ctx.quality ? { dataQuality: ctx.quality } : {}),
});

const escAttr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// 可视化隐藏数据表（无障碍回退 / 复制数据用）：取前 50 行，跳过内部字段。
function tableOf(p) {
  const rows = (p.rows ?? []).slice(0, 50);
  const keys = rows.length ? Object.keys(rows[0]).filter((k) => !k.startsWith('__')) : [];
  const label = (k) => p.enc?.[k]?.field ?? k;
  const columns = keys.map((key) => ({ key, label: label(key) }));
  const data = rows.map((r) => keys.map((k) => (r[k] == null ? '' : String(r[k]))));
  return { columns, rows: data };
}

// 同步读取本地 path / 内联 data（保持既有调用方不变）
export function dataset({ path, data }) {
  if (data) {
    const { rows } = loadRows({ data });
    return { rows, profile: profileRows(rows, { tzOffsetHours: TZ }), dataHash: shortHash(rows) };
  }
  if (!path) throw new Error('需要 path（本地数据文件）、url（远程数据）或 data（对象数组）');
  const abs = resolve(path);
  const mtime = statSync(abs).mtimeMs;
  const hit = cache.get(abs);
  if (hit && hit.mtime === mtime) return hit;
  const { rows } = loadRows({ path: abs });
  const entry = { mtime, rows, profile: profileRows(rows, { tzOffsetHours: TZ }), dataHash: shortHash(rows) };
  cache.set(abs, entry);
  if (cache.size > 20) cache.delete(cache.keys().next().value);
  return entry;
}

// 工具层统一入口：有 url 时异步拉取（带 60s 缓存），否则走同步 dataset
export async function loadDataset({ url, ...rest }) {
  if (!url) return dataset(rest);
  const hit = urlCache.get(url);
  if (hit && Date.now() - hit.time < URL_CACHE_MS) return hit.value;
  const { rows } = await loadRows({ url });
  const value = { rows, profile: profileRows(rows, { tzOffsetHours: TZ }), dataHash: shortHash(rows) };
  urlCache.set(url, { time: Date.now(), value });
  if (urlCache.size > 20) urlCache.delete(urlCache.keys().next().value);
  return value;
}

export async function profileTool(args) {
  return (await loadDataset(args)).profile;
}

export async function recommendTool({ intent, fields, title, ...src }) {
  const { rows, profile } = await loadDataset(src);
  return recommend(profile, rows, { intent, fields, title });
}

const safeName = (s) => String(s).replace(/[^\p{L}\p{N}_.-]+/gu, '_').slice(0, 80);
const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

export async function renderTool({ spec, format = 'png', outDir, name, ...src }) {
  const { rows, profile, dataHash } = await loadDataset(src);
  let p;
  try {
    p = prepare(rows, profile, spec, { tzOffsetHours: TZ });
  } catch (e) {
    // 过滤后为空：给友好空状态，而不是让 agent 看到一条硬错误
    if (/filter 后没有数据/.test(e.message)) {
      const emptyMsg = tr(e.message, 'No data after filtering; relax or check the filter conditions.');
      return {
        result: {
          files: {}, empty: true, reason: emptyMsg,
          size: { width: spec.width ?? 640, height: spec.height ?? 320 },
          rows: { input: rows.length, plotted: 0 }, aggregate: 'none', warnings: [],
          lint: [emptyMsg], fixes: [{ code: 'EMPTY', message: emptyMsg, fix: null }], notes: [],
          meta: meta(spec, { counts: { input: rows.length, plotted: 0 } }, { dataHash, quality: profile.quality }),
        },
        png: undefined,
      };
    }
    throw e;
  }
  if (spec.autoSubtitle && !spec.subtitle && p?.spec) p.spec = { ...p.spec, subtitle: subtitleOf(p, { tzOffsetHours: TZ }) };
  const engine = spec.engine ?? 'g2';
  if (!['g2', 'l7'].includes(engine)) throw new Error('engine 只能是 g2 | l7');
  if (engine === 'l7' && !p.def.geo) throw new Error(`engine: "l7" 只用于地理图表，${spec.chart} 请用默认的 g2`);

  // 空数据：友好返回空状态，不尝试渲染
  if (!p.rows.length) {
    const items = lintDetailed(p);
    return {
      result: {
        files: {}, empty: true,
        size: { width: spec.width ?? 640, height: spec.height ?? 320 },
        rows: p.counts, aggregate: p.agg, warnings: p.warnings,
        lint: items.map((i) => i.message), fixes: items, notes: p.notes,
        meta: meta(p.spec ?? spec, p, { dataHash, quality: profile.quality }),
      },
      png: undefined,
    };
  }

  const g2 = toG2(p);
  // L7 只出 HTML；PNG 仍是 G2 静态图（先生成配置，选项写错时在渲染前报错）
  const l7 = engine === 'l7' ? toL7(p, { width: g2.width }) : null;
  if (l7) p.notes.push(`engine: l7：HTML 用 AntV L7（WebGL）渲染${spec.l7?.arcHeight ? '，3D 弧线' : ''}${spec.l7?.extrude ? '，按数值挤出' : ''}；PNG 是 G2 静态版`);
  const detailed = lintDetailed(p, { height: g2.height });
  const issues = detailed.map((i) => i.message);
  const fixes = detailed;
  // HTTP 模式：忽略客户端指定的 outDir，固定写到服务端 CHART_OUT_DIR / output，防止远程写任意白名单目录
  const fixedDir = process.env.CHART_HTTP_MODE === '1' ? (process.env.CHART_OUT_DIR ?? join(ROOT, 'output')) : (outDir ?? process.env.CHART_OUT_DIR ?? join(ROOT, 'output'));
  if (process.env.CHART_HTTP_MODE === '1' && outDir) p.warnings.push('HTTP 模式忽略客户端 outDir，已写入服务端配置的输出目录');
  const dir = assertAllowed(fixedDir, '输出目录');
  mkdirSync(dir, { recursive: true });
  const base = join(dir, safeName(name ?? `${spec.chart}-${stamp()}`));
  const files = {};
  let png;
  if (format === 'png' || format === 'both') {
    try {
      png = await renderPng(g2, `${base}.png`);
      files.png = `${base}.png`;
    } catch (e) {
      // both 模式下 canvas 不可用时降级为仅 HTML；单 png 请求则原样报错
      if (format === 'both' && /PNG 不可用/.test(e.message)) {
        p.warnings.push(`${e.message}（已跳过 PNG，仅生成 HTML）`);
      } else {
        throw e;
      }
    }
  }
  let embed;
  if (format === 'html' || format === 'both') {
    const title = (p.spec ?? spec).title ?? spec.chart;
    const table = tableOf(p);
    const htmlOpts = { title, notes: p.notes, warnings: [...p.warnings, ...issues], table };
    files.html = l7 ? renderL7Html(l7, `${base}.html`, htmlOpts) : renderHtml(g2, `${base}.html`, htmlOpts);
    embed = {
      html: `<iframe src="${escAttr(basename(files.html))}" width="${g2.width}" height="${g2.height + 96}" style="border:0" title="${escAttr(title)}" loading="lazy"></iframe>`,
    };
  }
  return {
    result: {
      files,
      size: { width: g2.width, height: g2.height },
      rows: p.counts,
      aggregate: p.agg,
      warnings: p.warnings,
      lint: issues,
      fixes,
      notes: p.notes,
      ...(embed ? { embed } : {}),
      meta: meta(p.spec ?? spec, p, { dataHash, quality: profile.quality }),
    },
    png,
  };
}

// 多图仪表盘：同一份数据 + 多个 spec → 一个离线 HTML。只支持 html。
export async function dashboardTool({ charts, format = 'html', outDir, name, title, ...src }) {
  if (!Array.isArray(charts) || !charts.length) throw new Error(tr('需要 charts 数组（至少 1 个）', 'charts array is required (at least 1)'));
  if (format !== 'html') throw new Error(tr('仪表盘只支持 format: html', 'Dashboard supports format: html only'));
  const { rows, profile, dataHash } = await loadDataset(src);
  const built = [];
  const warnings = [];
  for (const c of charts) {
    if (!c || !c.spec) throw new Error(tr('每个 chart 需要 spec', 'Each chart needs a spec'));
    const label = c.spec.chart ?? 'chart';
    try {
      const p = prepare(rows, profile, c.spec, { tzOffsetHours: TZ });
      if (c.spec.autoSubtitle && !c.spec.subtitle && p?.spec) p.spec = { ...p.spec, subtitle: subtitleOf(p, { tzOffsetHours: TZ }) };
      if (!p.rows.length) { warnings.push(`${label}: ${tr('无数据', 'no data')}`); continue; }
      built.push({ g2spec: toG2(p), title: c.title ?? c.spec.title ?? label });
      for (const w of p.warnings) warnings.push(`${label}: ${w}`);
    } catch (e) {
      warnings.push(`${label}: ${e.message}`);
    }
  }
  if (!built.length) throw new Error(tr('没有可绘制的图表', 'No chart could be rendered'));

  const httpMode = process.env.CHART_HTTP_MODE === '1';
  const fixedDir = httpMode ? (process.env.CHART_OUT_DIR ?? join(ROOT, 'output')) : (outDir ?? process.env.CHART_OUT_DIR ?? join(ROOT, 'output'));
  const dir = assertAllowed(fixedDir, '输出目录');
  mkdirSync(dir, { recursive: true });
  const base = join(dir, safeName(name ?? `dashboard-${stamp()}`));
  const file = `${base}.html`;
  renderDashboardHtml(built, file, { title: title ?? tr('仪表盘', 'Dashboard'), warnings });
  return {
    files: { html: file },
    charts: built.length,
    warnings,
    meta: {
      generatedAt: new Date().toISOString(), library: `@antv/g2@${G2_VERSION}`, libVersion: PKG.version,
      charts: built.length, rows: { input: rows.length },
      dataHash, specVersion: shortHash(charts.map((c) => c.spec)), dataQuality: profile.quality,
    },
  };
}
