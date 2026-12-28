// 配色与字体。固定颜色写在 config/colors.json 的 fixed 里（类别值 → 颜色），所有图共用，保证同一类别颜色不变。
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
// PNG 里注册字体用的 family 名（与 ssr.js 的 registerFont 保持一致）；可用 CHART_FONT_FAMILY 覆盖。
export const FONT_FAMILY = process.env.CHART_FONT_FAMILY ?? 'Hiragino Sans GB';
export const FONT_STACK = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

// 10 色类别色板，相邻颜色色相差开；"其他"固定灰色。
export const PALETTE = ['#2f6fdf', '#f08a24', '#14a3a3', '#d9a400', '#c2399a', '#3c9a3c', '#7d55c7', '#d64545', '#5b8db8', '#a0703c'];
// 色盲友好色板（Okabe–Ito），CHART_PALETTE=colorblind 时启用。
export const PALETTE_CB = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#F0E442', '#7f7f7f', '#86b8e3', '#a0703c'];
const activePalette = () => (process.env.CHART_PALETTE === 'colorblind' ? PALETTE_CB : PALETTE);
// 暗色背景用的类别色板，和 PALETTE 一一对应：同色相，提高亮度，在 #16181d 背景上对比度都在 4.5:1 以上。
// 暗色主题按位置把 PALETTE[i] 换成 PALETTE_DARK[i]（src/darkmode.js），同一类别在两种主题下颜色对应。
export const PALETTE_DARK = ['#5b9bff', '#ffa04d', '#2fc7c7', '#f2c230', '#e86cc4', '#5cc866', '#a68af5', '#ff6b6b', '#86b8e3', '#d19e66'];
export const OTHER_COLOR = '#a3a9b3';
export const SEQUENTIAL = ['#eef4fc', '#1d4fa8'];

// 设计 token：颜色 / 间距 / 圆角 / 字号集中在这里，HTML 壳层和新增组件统一引用。
export const TOKENS = {
  light: { bg: '#f5f6f8', card: '#ffffff', text: '#1f2329', muted: '#646a73', warn: '#b35c00', shadow: '0 1px 3px rgba(0,0,0,.08)' },
  dark: { bg: '#0f1115', card: '#16181d', text: '#e5e6eb', muted: '#a9aeb8', warn: '#f0a35e', shadow: '0 1px 3px rgba(0,0,0,.5)' },
  cardRadius: '8px',
  cardPadding: '20px',
  gap: '16px',
  fontSm: '12px',
  fontMd: '14px',
};

let cached;
export function colorConfig() {
  if (cached) return cached;
  const p = process.env.CHART_COLORS ?? `${ROOT}config/colors.json`;
  cached = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
  cached.fixed ??= {};
  return cached;
}

export function colorRange(domain, colorMap = {}, other = '其他') {
  const fixed = { ...colorConfig().fixed, ...colorMap };
  const used = new Set(domain.map((d) => fixed[d]).filter(Boolean));
  const pool = activePalette().filter((c) => !used.has(c));
  let i = 0;
  return domain.map((d) => fixed[d] ?? (d === other ? OTHER_COLOR : pool[i++ % pool.length]));
}
