// 数据层变换：spec.calc（派生字段）和 spec.filter（过滤行），在类型转换、聚合之前对原始行做。
// 先算 calc 再 filter，所以过滤条件可以用派生出来的字段。变换后重新做数据画像（类型、统计量都会更新）。
//   calc:   { profit: "revenue - cost", margin: "profit / revenue * 100" }   —— 表达式语法见 expr.js
//   filter: { field: "date", gte: "2026-12-05" } / [条件, ...] / { or: [...] } / { and: [...] } / "requests >= 1000 && region == '华东'"
//           条件运算符：eq ne gt gte lt lte in notIn contains between
import { profileRows } from './profile.js';
import { compileExpr, truthy } from './expr.js';
import { SpecError } from './prepare.js';

export const FILTER_OPS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'notIn', 'contains', 'between'];

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

const fail = (msg) => new SpecError(msg);

// 把表达式的计算结果规整成行里的值：数字保留 12 位有效数字（去掉 0.30000000000000004 这类浮点尾巴）
function tidy(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Number(v.toPrecision(12)) : null;
  if (v === '' || v === undefined) return null;
  return v;
}

export function applyTransforms(inputRows, profile, spec, { tz = 8, convert } = {}) {
  const notes = [];
  let rows = inputRows;
  let prof = profile;

  // —— calc：派生字段 ——
  if (spec.calc != null) {
    if (!isObj(spec.calc)) throw fail('calc 要写成 { 新字段名: "表达式" }，如 { profit: "revenue - cost" }');
    const defs = Object.entries(spec.calc);
    if (!defs.length) throw fail('calc 不能是空对象');
    const fmap = new Map(prof.fields.map((f) => [f.name, f]));
    // 原始字段按画像类型取值：数值 → 数字，时间 → 毫秒时间戳，类别 → 字符串
    const getters = new Map([...fmap].map(([name, f]) => [name, (r) => convert(f, r[name], tz)]));
    const known = new Set(getters.keys());
    const compiled = [];
    for (const [name, src] of defs) {
      if (typeof name !== 'string' || !name.trim()) throw fail('calc 的字段名必须是非空字符串');
      if (getters.has(name)) throw fail(`calc 的字段 "${name}" 和已有字段重名，换一个名字`);
      if (typeof src !== 'string' || !src.trim()) throw fail(`calc 的 "${name}" 需要表达式字符串，如 "revenue - cost"`);
      let fn;
      try { fn = compileExpr(src, known); } catch (e) { throw fail(`calc 字段 "${name}"：${e.message}`); }
      compiled.push({ name, src, fn });
      known.add(name);
    }
    rows = rows.map((r) => {
      const o = { ...r };
      for (const { name, fn } of compiled) {
        // 原始字段按画像类型取值；前面算出来的派生字段已经在 o 里
        const v = fn((k) => (getters.has(k) ? getters.get(k)(r) : o[k]));
        o[name] = tidy(v);
      }
      return o;
    });
    notes.push(`calc：新增字段 ${compiled.map((c) => `${c.name} = ${c.src}`).join('；')}`);
    prof = profileRows(rows, { tzOffsetHours: tz });
  }

  // —— filter：过滤行 ——
  if (spec.filter != null) {
    const fmap = new Map(prof.fields.map((f) => [f.name, f]));
    const names = [...fmap.keys()];
    const typed = (f, r) => convert(f, r[f.name], tz);
    const coerce = (f, v, where) => {
      if (v == null) return null;
      const x = convert(f, v, tz);
      if (x == null) throw fail(`filter ${where}：值 ${JSON.stringify(v)} 无法按字段 "${f.name}" 的类型（${f.type}）解析`);
      return x;
    };

    const compileString = (src) => {
      let fn;
      try { fn = compileExpr(src, names); } catch (e) { throw fail(`filter 表达式 "${src}"：${e.message}`); }
      return (r) => truthy(fn((k) => typed(fmap.get(k), r)));
    };

    const makeCheck = (f, op, arg) => {
      const where = `字段 "${f.name}" 的 ${op}`;
      if (op === 'contains') {
        const s = String(arg ?? '');
        return (tv) => tv != null && String(tv).includes(s);
      }
      if (op === 'in' || op === 'notIn') {
        if (!Array.isArray(arg)) throw fail(`filter ${where}：值要写成数组，如 ["华东", "华南"]`);
        const vals = arg.map((v) => coerce(f, v, where));
        const hit = (tv) => vals.some((v) => v === tv);
        return op === 'in' ? hit : (tv) => !hit(tv);
      }
      if (op === 'between') {
        if (!Array.isArray(arg) || arg.length !== 2) throw fail(`filter ${where}：值要写成 [下界, 上界]，如 [100, 500]`);
        const [lo, hi] = arg.map((v) => coerce(f, v, where));
        return (tv) => tv != null && tv >= lo && tv <= hi;
      }
      const x = coerce(f, arg, where);
      switch (op) {
        case 'eq': return (tv) => tv === x;
        case 'ne': return (tv) => tv !== x;
        case 'gt': return (tv) => tv != null && tv > x;
        case 'gte': return (tv) => tv != null && tv >= x;
        case 'lt': return (tv) => tv != null && tv < x;
        default: return (tv) => tv != null && tv <= x;
      }
    };

    const compileCond = (c) => {
      if (typeof c === 'string') return compileString(c);
      if (Array.isArray(c)) {
        if (!c.length) throw fail('filter 条件数组不能是空的');
        const ps = c.map(compileCond);
        return (r) => ps.every((p) => p(r));
      }
      if (!isObj(c)) throw fail('filter 要写成条件对象 { field, gt: ... }、条件数组、{ and: [...] } / { or: [...] } 或表达式字符串');
      if ('and' in c || 'or' in c) {
        const keys = Object.keys(c);
        if (keys.length !== 1) throw fail('{ and: [...] } / { or: [...] } 里不能再写别的键');
        const arr = c.and ?? c.or;
        if (!Array.isArray(arr) || !arr.length) throw fail(`filter 的 ${keys[0]} 要写成非空数组`);
        const ps = arr.map(compileCond);
        return keys[0] === 'and' ? (r) => ps.every((p) => p(r)) : (r) => ps.some((p) => p(r));
      }
      const { field, ...ops } = c;
      if (typeof field !== 'string' || !field) throw fail('filter 条件需要 field（字段名）');
      const f = fmap.get(field);
      if (!f) throw fail(`filter 引用的字段 "${field}" 不存在。可用字段：${names.join(', ')}`);
      const keys = Object.keys(ops);
      if (!keys.length) throw fail(`filter 字段 "${field}" 缺少条件，可用：${FILTER_OPS.join(' / ')}`);
      const checks = keys.map((op) => {
        if (!FILTER_OPS.includes(op)) throw fail(`filter 字段 "${field}" 不支持 "${op}"，可用：${FILTER_OPS.join(' / ')}`);
        const check = makeCheck(f, op, ops[op]);
        return (r) => check(typed(f, r));
      });
      return (r) => checks.every((ch) => ch(r));
    };

    const pred = compileCond(spec.filter);
    const before = rows.length;
    rows = rows.filter(pred);
    notes.push(`filter：${before} 行 → ${rows.length} 行`);
    if (!rows.length) throw fail('filter 后没有数据，放宽或检查过滤条件后重试');
    prof = profileRows(rows, { tzOffsetHours: tz });
  }

  return { rows, profile: prof, notes };
}
