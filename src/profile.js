// 数据画像：判断每个字段的类型和角色，给出推荐和校验所需的统计量。
//   type: quantitative | temporal | nominal
//   role: measure（数值） | time | dimension（可分组的类别） | id（标识符，不参与推荐） | empty
import { parseNumber, parseTime, epochToMs, yearToMs, isPercentString, fmtTimeFull } from './values.js';

const tokens = (name) =>
  String(name).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const hasToken = (name, set) => tokens(name).some((t) => set.has(t));

const TIME_TOKENS = new Set(['time', 'date', 'day', 'hour', 'minute', 'ts', 'timestamp', 'dt', 'datetime', 'at']);
const ID_TOKENS = new Set(['id', 'uuid', 'guid', 'mac', 'sn', 'ip', 'uid', 'mid', 'rid']);
const isTimeName = (n) => hasToken(n, TIME_TOKENS) || /时间|日期|时刻/.test(n);
const isYearName = (n) => hasToken(n, new Set(['year', 'yr'])) || /年/.test(n);
const isIdName = (n) => hasToken(n, ID_TOKENS);

const r6 = (x) => (Number.isInteger(x) ? x : Number(x.toPrecision(6)));

export function profileRows(rows, { tzOffsetHours = 8, sampleSize = 5 } = {}) {
  const names = [];
  const seen = new Set();
  for (const r of rows.slice(0, 2000)) {
    for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); names.push(k); }
  }
  const fields = names.map((n) => profileField(n, rows.map((r) => r[n]), tzOffsetHours));
  return {
    rowCount: rows.length,
    fieldCount: fields.length,
    fields,
    sample: rows.slice(0, sampleSize),
    quality: qualityOf(rows, names, fields),
  };
}

// 数据质量摘要：重复行、小样本、离群字段、时间缺口。不改变字段统计的既有结构。
function qualityOf(rows, names, fields) {
  const seen = new Set();
  let dup = 0;
  for (const r of rows) {
    const key = JSON.stringify(names.map((n) => r[n]));
    if (seen.has(key)) dup++;
    else seen.add(key);
  }
  const outliers = fields
    .filter((f) => f.type === 'quantitative' && f.stats?.outliers > 0)
    .map((f) => ({ field: f.name, count: f.stats.outliers }));
  const timeGaps = fields
    .filter((f) => f.type === 'temporal' && f.stats?.gaps > 0)
    .map((f) => ({ field: f.name, gaps: f.stats.gaps, maxGapSeconds: f.stats.maxGapSeconds }));
  const nullCells = fields.reduce((s, f) => s + (f.missing ?? 0), 0);
  const totalCells = rows.length * Math.max(1, fields.length);
  return {
    duplicateRows: dup,
    duplicateRate: rows.length ? r6(dup / rows.length) : 0,
    nullCellRate: totalCells ? r6(nullCells / totalCells) : 0,
    smallSample: rows.length < 30,
    outliers,
    timeGaps,
  };
}

function profileField(name, values, tz) {
  const total = values.length;
  const present = values.filter((v) => v !== null && v !== undefined && v !== '');
  const base = { name, missing: total - present.length, missingRate: total ? r6((total - present.length) / total) : 0 };
  if (!present.length) return { ...base, type: 'nominal', role: 'empty', distinct: 0 };
  const distinctSet = new Set(present.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))));
  base.distinct = distinctSet.size;

  const nums = [];
  for (const v of present) { const n = parseNumber(v); if (n !== null) nums.push(n); }
  if (nums.length / present.length >= 0.98) {
    if (isTimeName(name) && nums.every((n) => epochToMs(n) !== null)) return temporal(base, nums.map(epochToMs), 'epoch', tz);
    if (isYearName(name) && nums.every((n) => Number.isInteger(n) && n >= 1900 && n <= 2100)) {
      return temporal(base, nums.map((y) => yearToMs(y, tz)), 'year', tz);
    }
    if (isIdName(name)) return { ...base, type: 'nominal', role: 'id', note: '字段名像标识符，按 ID 处理，不参与推荐' };
    return quantitative(base, nums, present);
  }

  if (present.every((v) => typeof v === 'string' || v instanceof Date)) {
    const times = [];
    for (const v of present) { const t = parseTime(v, tz); if (t !== null) times.push(t); }
    if (times.length / present.length >= 0.98) return temporal(base, times, 'string', tz);
  }
  return nominal(base, present);
}

function quantitative(base, nums, present) {
  const s = [...nums].sort((a, b) => a - b);
  const n = s.length;
  const mean = s.reduce((a, b) => a + b, 0) / n;
  const variance = s.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  const skew = n > 2 && std > 0 ? s.reduce((a, b) => a + (b - mean) ** 3, 0) / n / std ** 3 : 0;
  const q = (p) => s[Math.min(n - 1, Math.floor(p * (n - 1)))];
  const q1 = q(0.25), q3 = q(0.75), iqr = q3 - q1;
  const outliers = iqr > 0 ? s.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr).length : 0;
  const out = {
    ...base,
    type: 'quantitative',
    role: 'measure',
    integer: s.every(Number.isInteger),
    stats: {
      min: r6(s[0]), p05: r6(q(0.05)), median: r6(q(0.5)), p95: r6(q(0.95)), max: r6(s[n - 1]),
      mean: r6(mean), std: r6(std), skew: r6(skew),
      negatives: s.filter((x) => x < 0).length, zeros: s.filter((x) => x === 0).length,
      outliers,
    },
  };
  if (present.some(isPercentString)) out.percent = true;
  return out;
}

export function granularityOf(stepMs) {
  if (!stepMs) return 'day';
  if (stepMs < 45e3) return 'second';
  if (stepMs < 45 * 60e3) return 'minute';
  if (stepMs < 20 * 3600e3) return 'hour';
  if (stepMs < 5 * 86400e3) return 'day';
  if (stepMs < 25 * 86400e3) return 'week';
  if (stepMs < 300 * 86400e3) return 'month';
  return 'year';
}

function temporal(base, times, format, tz) {
  const u = [...new Set(times)].sort((a, b) => a - b);
  const diffs = [];
  for (let i = 1; i < u.length; i++) diffs.push(u[i] - u[i - 1]);
  const sortedDiffs = [...diffs].sort((a, b) => a - b);
  const step = sortedDiffs.length ? sortedDiffs[Math.floor(sortedDiffs.length / 2)] : 0;
  const gaps = step > 0 ? diffs.filter((d) => d > step * 1.5).length : 0;
  const maxGap = diffs.length ? Math.max(...diffs) : 0;
  return {
    ...base,
    type: 'temporal',
    role: 'time',
    timeFormat: format,
    granularity: format === 'year' ? 'year' : granularityOf(step),
    stats: {
      min: fmtTimeFull(u[0], tz), max: fmtTimeFull(u[u.length - 1], tz), points: u.length, stepSeconds: step / 1000,
      gaps, maxGapSeconds: maxGap / 1000,
    },
  };
}

function nominal(base, present) {
  const counts = new Map();
  let lenSum = 0;
  let maxLength = 0;
  for (const v of present) {
    const k = typeof v === 'object' ? JSON.stringify(v) : String(v);
    counts.set(k, (counts.get(k) ?? 0) + 1);
    lenSum += k.length;
    if (k.length > maxLength) maxLength = k.length;
  }
  const idLike = base.distinct > 50 && base.distinct >= 0.9 * present.length;
  return {
    ...base,
    type: 'nominal',
    role: idLike || isIdName(base.name) ? 'id' : 'dimension',
    topValues: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([value, count]) => ({ value, count })),
    avgLength: r6(lenSum / present.length),
    maxLength,
  };
}
