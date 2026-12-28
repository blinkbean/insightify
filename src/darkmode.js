// 暗色主题：在生成好的 G2 spec 上统一换色，所有图表共用一份规则，不用改每种图的代码。
// 源码以字符串保存：PNG / 单张 HTML 在 node 里用，预览页在浏览器里切换主题时用同一份。
// 规则：
//   1. G2 主题切到 dark（坐标轴、图例、tooltip），背景填 BG。
//   2. 浅色主题里写死的文字色、灰色、底图色换成暗色版本。
//   2b. 类别色板 PALETTE 按位置换成 PALETTE_DARK（同色相、更亮），亮暗两套默认色表一一对应。
//   3. 顺序色板（浅 → 深）换成暗 → 亮，暗背景上"越亮越大"。
//   4. 分隔用的白色描边（饼图切片、地图省界等，键名以 stroke 结尾）换成背景色；白色文字不变。
//   5. 不改 data 里的值。
import { PALETTE, PALETTE_DARK } from './theme.js';

export const THEMES = ['light', 'dark'];
// 类别色板按位置换成暗色版（同色相、更亮），写进下面的换色表
const PAL_MAP = Object.fromEntries(PALETTE.map((c, i) => [c, PALETTE_DARK[i]]));
export const THEME_SRC = `function applyTheme(spec, name) {
  if (name !== 'dark') return spec;
  var BG = '#16181d';
  var MAP = {
    '#1d2129': '#e5e6eb', '#4e5969': '#a9aeb8', '#5a6270': '#a9aeb8', '#86909c': '#8a919f', '#a3a9b3': '#6b7280',
    '#c9cdd4': '#4a515c', '#e5e6eb': '#2f343d', '#eef0f3': '#262a31', '#eef1f5': '#232831', '#c9cfd8': '#3d4450',
    '#f4f4f4': '#3a3f48', '#b8c4d6': '#4a5568', '#c9d3e0': '#3a4250', '#8a96a8': '#5c6676', '#9aa4b2': '#5c6676',
    '#eef4fc': '#23395f', '#d6e4f7': '#263d66', '#a3c2ec': '#2f5290', '#6c9bdc': '#3461a8', '#3a6fc9': '#4a86e0',
    '#1d4fa8': '#7fb2ff', '#c6dbf5': '#2a4470', '#9cc3ee': '#2a4778', '#163f8c': '#8ab8ff',
    '#f7c58f': '#7a3e1a', '#c43c0e': '#ff7a45',
    '#fff1d6': '#2b1a12', '#fbb45c': '#9c3b1f', '#e5533a': '#f06a3a', '#9d0f2b': '#ffd36b',
    '#fffffe': '#16181d', '#3f7fd6': '#5b9bff', '#9cb6e8': '#4a6ea8', '#2255b0': '#3a78e0'
  };
  var PAL = ${JSON.stringify(PAL_MAP)};
  for (var pk in PAL) MAP[pk] = PAL[pk];
  var WHITE = { '#fff': 1, '#ffffff': 1 };
  function walk(o, key) {
    if (Array.isArray(o)) return o.map(function (x) { return walk(x, key); });
    if (o && typeof o === 'object') {
      var r = {};
      for (var k in o) r[k] = k === 'data' ? o[k] : walk(o[k], k);
      return r;
    }
    if (typeof o === 'string') {
      var v = o.toLowerCase();
      if (WHITE[v] && key && /stroke$/i.test(key)) return BG;
      if (MAP[v]) return MAP[v];
    }
    return o;
  }
  var out = walk(spec);
  var th = out.theme || {};
  var theme = Object.assign({}, th, { type: 'dark', view: Object.assign({}, th.view, { viewFill: BG }) });
  out.theme = theme;
  // 图例文字：G2 暗色主题下连续图例的标题、刻度仍偏暗，看不清，统一写明颜色。
  // spaceFlex 的子 view 不继承顶层主题（分面地图的色标在子 view 里），子 view 也设一遍主题。
  var LEG = { titleFill: '#c5cad3', titleFillOpacity: 1, labelFill: '#a9aeb8', labelFillOpacity: 1, itemLabelFill: '#c5cad3', itemLabelFillOpacity: 1 };
  function fix(o, top) {
    if (Array.isArray(o)) { o.forEach(function (x) { fix(x, false); }); return; }
    if (!o || typeof o !== 'object') return;
    if (!top && /^(view|geoView|spaceFlex)$/.test(o.type)) o.theme = Object.assign({}, theme, o.theme, { type: 'dark' });
    if (o.legend && typeof o.legend === 'object') {
      for (var ch in o.legend) if (o.legend[ch] && typeof o.legend[ch] === 'object') o.legend[ch] = Object.assign({}, LEG, o.legend[ch]);
    }
    if (o.children) fix(o.children, false);
  }
  fix(out, true);
  return out;
}`;
export const applyTheme = new Function(`${THEME_SRC}; return applyTheme;`)();
export const DARK_BG = '#16181d';
