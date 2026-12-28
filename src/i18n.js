// 语言层：CHART_LANG=zh|en。默认中文，保持向后兼容。
// 只影响 MCP 接口面（工具标题/描述、参数说明、意图标签）；图表目录与运行时结果文本仍是中文。
const raw = (process.env.CHART_LANG ?? 'zh').trim().toLowerCase();
export const LANG = raw.startsWith('en') ? 'en' : 'zh';
export const isEn = LANG === 'en';

// 选文案：tr('中文', 'English')
export function tr(zh, en) {
  return isEn ? en : zh;
}
