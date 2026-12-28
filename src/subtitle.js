// 自动副标题：说明数据范围、样本量与聚合口径。默认关闭，只在 spec.autoSubtitle 为 true 且未手填 subtitle 时启用。
import { isEn } from './i18n.js';
import { fmtTimeLabel } from './values.js';

export function subtitleOf(p, { tzOffsetHours = 8 } = {}) {
  const parts = [];
  const enc = p.enc ?? {};
  const rows = p.rows ?? [];
  const x = enc.x;
  if (x?.kind === 'time' && rows.length) {
    const ts = rows.map((r) => r.x).filter((v) => typeof v === 'number');
    if (ts.length) {
      const a = fmtTimeLabel(Math.min(...ts), x.granularity, tzOffsetHours);
      const b = fmtTimeLabel(Math.max(...ts), x.granularity, tzOffsetHours);
      parts.push(isEn ? `${x.field}: ${a} ~ ${b}` : `${x.field}：${a} ~ ${b}`);
    }
  } else if (x?.field && p.domains?.x?.length) {
    parts.push(isEn ? `${x.field}: ${p.domains.x.length} categories` : `${x.field}：${p.domains.x.length} 个类别`);
  }
  const n = p.counts?.plotted ?? rows.length;
  parts.push(isEn ? `${n} ${n === 1 ? 'row' : 'rows'}` : `${n} 条数据`);
  if (p.agg && p.agg !== 'none') parts.push(isEn ? `aggregate: ${p.agg}` : `聚合：${p.agg}`);
  if (p.counts?.input != null && p.counts.input !== n) {
    parts.push(isEn ? `input: ${p.counts.input}` : `原始 ${p.counts.input} 行`);
  }
  return parts.join(isEn ? ' · ' : '，');
}
