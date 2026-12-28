// 值解析：数字、时间。时间统一转成毫秒时间戳；不带时区的字符串按 tzOffsetHours（默认 +8）解释，与机器时区无关。

const NUM_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
const THOUSANDS_RE = /^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
const PCT_RE = /^([-+]?(?:\d+\.?\d*|\.\d+))%$/;
const TIME_RE =
  /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

export function parseNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v == null || typeof v === 'boolean' || typeof v === 'object') return null;
  const s = String(v).trim();
  if (!s) return null;
  if (NUM_RE.test(s)) return Number(s);
  if (THOUSANDS_RE.test(s)) return Number(s.replace(/,/g, ''));
  const p = PCT_RE.exec(s);
  if (p) return Number(p[1]) / 100;
  return null;
}

export const isPercentString = (v) => typeof v === 'string' && PCT_RE.test(v.trim());

// 10 位按秒、13 位按毫秒；其他范围的数字不当时间。
export function epochToMs(n) {
  if (!Number.isFinite(n)) return null;
  if (n >= 1e9 && n < 1e11) return n * 1000;
  if (n >= 1e11 && n < 1e14) return n;
  return null;
}

export const yearToMs = (y, tzOffsetHours = 8) => Date.UTC(y, 0, 1) - tzOffsetHours * 3600e3;

export function parseTime(v, tzOffsetHours = 8) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v === 'number') return epochToMs(v);
  if (v == null || typeof v === 'object') return null;
  const s = String(v).trim();
  if (/^\d{10}$|^\d{13}$/.test(s)) return epochToMs(Number(s));
  const m = TIME_RE.exec(s);
  if (!m) return null;
  const [, Y, Mo, D = '1', h = '0', mi = '0', se = '0', frac = '0', tz] = m;
  if (+Mo < 1 || +Mo > 12 || +D < 1 || +D > 31 || +h > 23 || +mi > 59 || +se > 60) return null;
  const ms = Date.UTC(+Y, +Mo - 1, +D, +h, +mi, +se, Number(frac.padEnd(3, '0').slice(0, 3)));
  let offsetMin = tzOffsetHours * 60;
  if (tz) {
    if (tz.toUpperCase() === 'Z') offsetMin = 0;
    else {
      const sign = tz[0] === '-' ? -1 : 1;
      const d = tz.slice(1).replace(':', '');
      offsetMin = sign * (Number(d.slice(0, 2)) * 60 + Number(d.slice(2, 4)));
    }
  }
  return ms - offsetMin * 60e3;
}

// 按粒度给时间点出标签，用于类别轴（柱状、热力、箱线）和 tooltip。
export function fmtTimeLabel(ms, granularity, tzOffsetHours = 8) {
  const full = fmtTimeFull(ms, tzOffsetHours);
  switch (granularity) {
    case 'year': return full.slice(0, 4);
    case 'month': return full.slice(0, 7);
    case 'week':
    case 'day': return full.slice(0, 10);
    case 'hour':
    case 'minute': return full.slice(0, 16);
    default: return full;
  }
}

export function fmtTimeFull(ms, tzOffsetHours = 8) {
  const d = new Date(ms + tzOffsetHours * 3600e3);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}
