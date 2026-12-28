// 数值与时间格式化函数。spec 里用 "__fn:<名字>" 占位，渲染前替换成函数。
// 源码以字符串保存，HTML 页面内联同一份，保证 PNG 和 HTML 的格式一致。
// G2 的部分组件（如连续图例）传进来的不是数字而是对象或字符串，所以先统一取值；取不到数字时原样输出，避免显示 NaN。

const TZ = Number(process.env.CHART_TZ_OFFSET ?? 8);

export const FORMATTERS_SRC = `(function () {
  var TZ = ${TZ} * 3600e3;
  function num(v) {
    // 连续图例滑块传对象：value 是滑块位置，真实刻度值在 label 里，所以优先读 label
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      var l = v.label != null ? +v.label : NaN;
      v = !isNaN(l) ? l : 'value' in v ? v.value : v.text;
    }
    return v instanceof Date ? v.getTime() : +v;
  }
  function p(n) { return (n < 10 ? '0' : '') + n; }
  function t(v) { return new Date(num(v) + TZ); }
  function guard(f) { return function (v) { var n = num(v); return isNaN(n) ? String(v) : f(n); }; }
  return {
    number: guard(function (n) { return n.toLocaleString('en-US', { maximumFractionDigits: 2 }); }),
    compact: guard(function (n) {
      var a = Math.abs(n), r = function (x) { return String(+x.toFixed(2)); };
      if (a >= 1e8) return r(n / 1e8) + '亿';
      if (a >= 1e4) return r(n / 1e4) + '万';
      return r(n);
    }),
    percent: guard(function (n) { return String(+(n * 100).toFixed(1)) + '%'; }),
    tyear: guard(function () { return String(t(arguments[0]).getUTCFullYear()); }),
    tmonth: guard(function (n) { var d = t(n); return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1); }),
    tday: guard(function (n) { var d = t(n); return p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()); }),
    tminute: guard(function (n) { var d = t(n); return p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); }),
    thm: guard(function (n) { var d = t(n); return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); }),
    tsecond: guard(function (n) { var d = t(n); return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()); })
  };
})()`;

export const RESOLVE_SRC = `function resolveFns(o, F) {
  if (Array.isArray(o)) return o.map(function (x) { return resolveFns(x, F); });
  if (o && typeof o === 'object') {
    var r = {};
    for (var k in o) r[k] = resolveFns(o[k], F);
    return r;
  }
  if (typeof o === 'string' && o.indexOf('__fn:') === 0) return F[o.slice(5)];
  if (typeof o === 'string' && o.indexOf('__cat:') === 0) {
    var a = JSON.parse(o.slice(6));
    return function (v) { var i = Math.round(+v); return a[i] == null ? '' : a[i]; };
  }
  if (typeof o === 'string' && o.indexOf('__const:') === 0) {
    var c = JSON.parse(o.slice(8));
    return function () { return c; };
  }
  return o;
}`;

export const FORMATTERS = new Function(`return ${FORMATTERS_SRC}`)();
export const resolveFns = new Function(`${RESOLVE_SRC}; return resolveFns;`)();
export const NUMBER_FORMATS = ['number', 'compact', 'percent'];
export const TIME_FORMAT = { year: 'tyear', month: 'tmonth', week: 'tday', day: 'tday', hour: 'tminute', minute: 'tminute', second: 'tsecond' };
