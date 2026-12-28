// 对话式细化：把一句自然语言指令映射成对 spec 的确定性修改（不依赖 LLM，可复现）。
// 返回 { spec, changes: [{ field, from, to, reason }], notes? }。reason 跟随 CHART_LANG。
import { tr } from './i18n.js';

const TYPE_RULES = [
  [/横向|水平|条形|(?:^|\b)bar\b/i, 'bar', '改为条形图', 'Change to bar chart'],
  [/柱状|柱形|(?:^|\b)column\b/i, 'column', '改为柱状图', 'Change to column chart'],
  [/折线|(?:^|\b)line\b/i, 'line', '改为折线图', 'Change to line chart'],
  [/面积|(?:^|\b)area\b/i, 'area', '改为面积图', 'Change to area chart'],
  [/饼图|(?:^|\b)pie\b/i, 'pie', '改为饼图', 'Change to pie chart'],
  [/环[图状]|甜甜圈|(?:^|\b)donut\b/i, 'donut', '改为环图', 'Change to donut chart'],
  [/散点|(?:^|\b)scatter\b/i, 'scatter', '改为散点图', 'Change to scatter plot'],
  [/直方图|(?:^|\b)histogram\b/i, 'histogram', '改为直方图', 'Change to histogram'],
  [/桑基|(?:^|\b)sankey\b/i, 'sankey', '改为桑基图', 'Change to sankey'],
];

export function refine(inputSpec, instruction) {
  if (!inputSpec || typeof inputSpec !== 'object') throw new Error(tr('需要 spec 对象', 'A spec object is required'));
  if (!instruction || typeof instruction !== 'string') throw new Error(tr('需要 instruction 文本', 'An instruction string is required'));
  const spec = JSON.parse(JSON.stringify(inputSpec));
  const changes = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const set = (field, value, reason) => {
    if (same(spec[field], value)) return;
    changes.push({ field, from: spec[field] ?? null, to: value, reason });
    spec[field] = value;
  };

  const s = instruction;

  for (const [re, chart, zh, en] of TYPE_RULES) {
    if (re.test(s)) { set('chart', chart, tr(zh, en)); break; }
  }

  const top = s.match(/(?:top\s*n?\s*|前\s*)(\d{1,3})/i);
  if (top) set('topN', Number(top[1]), tr('限制类别数量', 'Limit number of categories'));

  if (/(升序|从小到大|\basc\b)/i.test(s)) set('sort', 'asc', tr('按数值升序', 'Sort ascending'));
  else if (/(降序|从大到小|\bdesc\b)/i.test(s)) set('sort', 'desc', tr('按数值降序', 'Sort descending'));
  else if (/(不排序|保持顺序|\bnone\b)/i.test(s)) set('sort', 'none', tr('保持数据顺序', 'Keep data order'));

  if (/(对数|log)/i.test(s)) set('logY', true, tr('数值轴用对数刻度', 'Use log scale on the value axis'));

  if (/(不堆叠|取消堆叠|unstack)/i.test(s)) set('stack', false, tr('关闭堆叠', 'Disable stacking'));
  else if (/(堆叠|stack)/i.test(s)) set('stack', true, tr('开启堆叠', 'Enable stacking'));

  if (/(平滑|smooth)/i.test(s)) set('smooth', true, tr('平滑曲线', 'Smooth curve'));

  if (/(暗色|深色|\bdark\b)/i.test(s)) set('theme', 'dark', tr('暗色主题', 'Dark theme'));
  else if (/(亮色|浅色|\blight\b)/i.test(s)) set('theme', 'light', tr('浅色主题', 'Light theme'));

  if (/(平均|均值|\bmean\b)/i.test(s)) set('aggregate', 'mean', tr('按均值聚合', 'Aggregate by mean'));
  else if (/(求和|总和|\bsum\b)/i.test(s)) set('aggregate', 'sum', tr('按求和聚合', 'Aggregate by sum'));
  else if (/(中位数|\bmedian\b)/i.test(s)) set('aggregate', 'median', tr('按中位数聚合', 'Aggregate by median'));

  if (/(百分比|\bpercent\b)/i.test(s)) set('yFormat', 'percent', tr('百分比格式', 'Percent format'));
  else if (/(万|亿|紧凑|\bcompact\b)/i.test(s)) set('yFormat', 'compact', tr('紧凑数值', 'Compact number format'));

  if (/(大一点|大一些|放大|更大|\bbigger\b|\blarger\b)/i.test(s)) {
    set('width', Math.min(4000, Math.round((spec.width ?? 640) * 1.25)), tr('放大尺寸', 'Enlarge'));
    set('height', Math.min(4000, Math.round((spec.height ?? 320) * 1.25)), tr('放大尺寸', 'Enlarge'));
  } else if (/(小一点|小一些|缩小|更小|\bsmaller\b)/i.test(s)) {
    set('width', Math.max(200, Math.round((spec.width ?? 640) * 0.8)), tr('缩小尺寸', 'Shrink'));
    set('height', Math.max(150, Math.round((spec.height ?? 320) * 0.8)), tr('缩小尺寸', 'Shrink'));
  }

  const tm = s.match(/(?:标题\s*(?:改成|设为|:|：)\s*[:：]?\s*)([^\n]+)$/) || s.match(/\btitle\s*[:=]\s*([^\n]+)$/i);
  if (tm) set('title', tm[1].trim(), tr('修改标题', 'Change title'));

  if (/(回归线|线性趋势|趋势线|\blinear\b|\btrendline\b)/i.test(s) && !/(均值|平均|\bmean\b)/i.test(s)) set('trendline', 'linear', tr('添加线性趋势线', 'Add linear trendline'));
  else if (/(均值线|平均线|\bmean\s*line\b)/i.test(s)) set('trendline', 'mean', tr('添加均值线', 'Add mean line'));
  if (/(自动副标题|\bauto\s*subtitle\b)/i.test(s)) set('autoSubtitle', true, tr('自动生成副标题', 'Auto-generate subtitle'));
  if (/(自动\s*top|覆盖\s*95|\bauto\s*topn\b)/i.test(s)) set('autoTopN', true, tr('自动 TopN 到 95% 覆盖', 'Auto TopN to 95% coverage'));
  if (/(标注峰值|峰值标注|\bannotate\s*peak\b)/i.test(s)) set('annotatePeak', true, tr('标注峰值', 'Annotate peak'));
  if (/(标注谷值|谷值标注|\bannotate\s*valley\b)/i.test(s)) set('annotateValley', true, tr('标注谷值', 'Annotate valley'));
  if (/(标注离群|离群点|\bannotate\s*outliers?\b)/i.test(s)) set('annotateOutliers', true, tr('标注离群点', 'Annotate outliers'));

  return changes.length
    ? { spec, changes }
    : { spec, changes, notes: tr('没有识别到可执行的修改；支持：图表类型、topN、排序、对数、平滑、堆叠、主题、聚合、格式、尺寸、标题', 'No executable change recognized; supported: chart type, topN, sort, log, smooth, stack, theme, aggregate, format, size, title') };
}
