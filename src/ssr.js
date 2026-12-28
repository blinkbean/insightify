// g2-ssr 出 PNG 的实际渲染，只在渲染子进程（render-worker.js）里用。
// 单独成文件是为了让子进程只加载渲染需要的东西；主进程不再加载 canvas / g2-ssr。
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { FORMATTERS, resolveFns } from './formatters.js';
import { FONT_FAMILY } from './theme.js';

const require = createRequire(import.meta.url);

// 按平台列出中文字体候选（CHART_FONT 最高优先级）。
const FONT_CANDIDATES = [
  process.env.CHART_FONT,
  // macOS
  '/System/Library/Fonts/Hiragino Sans GB.ttc',
  '/System/Library/Fonts/STHeiti Medium.ttc',
  '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
  // Linux
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf',
  '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
  '/usr/share/fonts/truetype/arphic/uming.ttc',
  // Windows
  `${process.env.SystemRoot ?? 'C:\\Windows'}\\Fonts\\msyh.ttc`,
  `${process.env.SystemRoot ?? 'C:\\Windows'}\\Fonts\\msyh.ttf`,
  `${process.env.SystemRoot ?? 'C:\\Windows'}\\Fonts\\simhei.ttf`,
].filter(Boolean);

let ssr;
function ensureSsr() {
  if (ssr) return ssr;
  let canvas;
  try {
    canvas = require('canvas');
  } catch (e) {
    throw new Error(
      `PNG 不可用：未安装原生 canvas（${e.code ?? e.message}）。` +
      '请安装 canvas 依赖（macOS: 预编译包；Linux 需 cairo/pango 等系统库），或改用 format: "html"。'
    );
  }
  const font = FONT_CANDIDATES.find((f) => existsSync(f));
  if (!font) throw new Error('找不到中文字体，请用环境变量 CHART_FONT 指定字体文件路径（PNG 需要；format: "html" 不需要）');
  canvas.registerFont(font, { family: FONT_FAMILY });
  ssr = require('@antv/g2-ssr');
  return ssr;
}

// g2 是已经去掉 __anim / __legendFilter 的 G2 spec（__fn: 占位符在这里换成函数）
export async function renderPngNow(g2, file) {
  const { createChart } = ensureSsr();
  const chart = await createChart({ ...resolveFns(g2, FORMATTERS), imageType: 'png' });
  try {
    const buf = chart.toBuffer();
    writeFileSync(file, buf);
    return buf;
  } finally {
    chart.destroy(); // 不调用的话 node 进程不会退出
  }
}
