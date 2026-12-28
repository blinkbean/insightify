// 表达式求值：calc 派生字段、filter 表达式共用。不依赖 eval，手写的词法分析 + 递归下降解析。
// 语法：
//   数字、字符串（'...' / "..."）、true / false / null
//   字段名：普通标识符（字母、下划线、中文开头），或 [带空格 或-符号 的字段名]
//   运算：+ - * / %、一元 -、比较 == != < <= > >=、逻辑 && || !、括号
//   函数：abs round ceil floor sqrt pow log log10 min max if coalesce lower upper len
// 类型：字段按画像的类型取值——数值字段 → 数字，时间字段 → 毫秒时间戳，类别字段 → 字符串；空值参与运算得 null。
import { parseNumber, parseTime } from './values.js';

const FUNCS = {
  abs: { min: 1, max: 1 }, round: { min: 1, max: 2 }, ceil: { min: 1, max: 1 }, floor: { min: 1, max: 1 },
  sqrt: { min: 1, max: 1 }, pow: { min: 2, max: 2 }, log: { min: 1, max: 1 }, log10: { min: 1, max: 1 },
  exp: { min: 1, max: 1 }, min: { min: 1, max: 99 }, max: { min: 1, max: 99 },
  if: { min: 3, max: 3 }, coalesce: { min: 1, max: 99 }, lower: { min: 1, max: 1 }, upper: { min: 1, max: 1 }, len: { min: 1, max: 1 },
};
export const FUNC_NAMES = Object.keys(FUNCS);

function tokenize(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(src.slice(i));
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (c === '"' || c === "'") {
      let s = '';
      let j = i + 1;
      for (; j < n && src[j] !== c; j++) {
        if (src[j] === '\\' && j + 1 < n) {
          j++;
          s += { n: '\n', t: '\t', r: '\r' }[src[j]] ?? src[j];
        } else s += src[j];
      }
      if (j >= n) throw new Error(`字符串缺少结尾的引号 ${c}`);
      out.push({ t: 'str', v: s });
      i = j + 1;
      continue;
    }
    if (c === '[') {
      const j = src.indexOf(']', i + 1);
      if (j < 0) throw new Error('字段名缺少结尾的 ]');
      const name = src.slice(i + 1, j).trim();
      if (!name) throw new Error('[] 里要写字段名');
      out.push({ t: 'id', v: name });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_\u4e00-\u9fff]/.test(c)) {
      const m = /^[A-Za-z_\u4e00-\u9fff][\w\u4e00-\u9fff]*/.exec(src.slice(i));
      out.push({ t: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>!(),'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`无法识别的字符 "${c}"`);
  }
  out.push({ t: 'eof', v: '' });
  return out;
}

// 解析成语法树；fields 是允许引用的字段名集合
function parse(src, fields) {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const isOp = (v) => peek().t === 'op' && peek().v === v;
  const eat = (v) => {
    if (!isOp(v)) throw new Error(`这里需要 "${v}"，实际是 "${peek().v || '结尾'}"`);
    return next();
  };

  function primary() {
    const t = next();
    if (t.t === 'num') return { t: 'lit', v: t.v };
    if (t.t === 'str') return { t: 'lit', v: t.v };
    if (t.t === 'id') {
      if (t.v === 'true') return { t: 'lit', v: true };
      if (t.v === 'false') return { t: 'lit', v: false };
      if (t.v === 'null') return { t: 'lit', v: null };
      if (isOp('(')) {
        next();
        const args = [];
        if (!isOp(')')) {
          args.push(or());
          while (isOp(',')) { next(); args.push(or()); }
        }
        eat(')');
        const f = FUNCS[t.v];
        if (!f) throw new Error(`未知函数 ${t.v}()，可用：${FUNC_NAMES.join(', ')}`);
        if (args.length < f.min || args.length > f.max) throw new Error(`${t.v}() 需要 ${f.min === f.max ? f.min : `${f.min}~${f.max}`} 个参数，实际 ${args.length} 个`);
        return { t: 'call', fn: t.v, args };
      }
      if (!fields.has(t.v)) throw new Error(`未知字段 "${t.v}"。可用字段：${[...fields].join(', ')}（名字带空格或符号时写成 [字段名]）`);
      return { t: 'id', v: t.v };
    }
    if (t.t === 'op' && t.v === '(') {
      const e = or();
      eat(')');
      return e;
    }
    throw new Error(`这里需要数字、字符串、字段名或括号，实际是 "${t.v || '结尾'}"`);
  }
  function unary() {
    if (isOp('-')) { next(); return { t: 'neg', e: unary() }; }
    if (isOp('!')) { next(); return { t: 'not', e: unary() }; }
    if (isOp('+')) { next(); return unary(); }
    return primary();
  }
  function mul() {
    let l = unary();
    while (isOp('*') || isOp('/') || isOp('%')) { const op = next().v; l = { t: 'bin', op, l, r: unary() }; }
    return l;
  }
  function add() {
    let l = mul();
    while (isOp('+') || isOp('-')) { const op = next().v; l = { t: 'bin', op, l, r: mul() }; }
    return l;
  }
  function cmp() {
    let l = add();
    if (peek().t === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(peek().v)) { const op = next().v; l = { t: 'bin', op, l, r: add() }; }
    return l;
  }
  function not() { if (isOp('!')) { next(); return { t: 'not', e: not() }; } return cmp(); }
  function and() {
    let l = not();
    while (isOp('&&')) { next(); l = { t: 'and', l, r: not() }; }
    return l;
  }
  function or() {
    let l = and();
    while (isOp('||')) { next(); l = { t: 'or', l, r: and() }; }
    return l;
  }
  const ast = or();
  if (peek().t !== 'eof') throw new Error(`多余的内容 "${peek().v}"（比较运算不能连写，如 a < b < c 要写成 a < b && b < c）`);
  return ast;
}

const truthy = (v) => v != null && v !== false && v !== '' && !(typeof v === 'number' && (v === 0 || Number.isNaN(v)));
const numOf = (v) => (v == null || v === '' || typeof v === 'boolean' ? null : typeof v === 'number' ? (Number.isFinite(v) ? v : null) : parseNumber(v));
const fin = (x) => (Number.isFinite(x) ? x : null);

// 比较：数值按大小；字符串和数字混比时，把字符串解析成数字或时间（如 '2026-12-05'）；都不行按字符串比
function compare(a, b, op) {
  if (a == null || b == null) {
    if (op === '==') return a == null && b == null;
    if (op === '!=') return !(a == null && b == null);
    return false;
  }
  let x = a;
  let y = b;
  if (typeof x !== typeof y) {
    const s = typeof x === 'string' ? x : y;
    let v = parseNumber(s);
    if (v == null) v = parseTime(s);
    if (v != null) { if (typeof x === 'string') x = v; else y = v; } else { x = String(x); y = String(y); }
  } else if (typeof x === 'string') {
    const nx = parseNumber(x);
    const ny = parseNumber(y);
    if (nx != null && ny != null) { x = nx; y = ny; }
  }
  switch (op) {
    case '==': return x === y;
    case '!=': return x !== y;
    case '<': return x < y;
    case '<=': return x <= y;
    case '>': return x > y;
    default: return x >= y;
  }
}

function callFn(fn, evaled, lazy) {
  if (fn === 'if') return truthy(lazy(0)) ? lazy(1) : lazy(2);
  if (fn === 'coalesce') { for (let i = 0; i < evaled.length; i++) { const v = lazy(i); if (v != null) return v; } return null; }
  const a = evaled;
  switch (fn) {
    case 'abs': { const x = numOf(a[0]); return x == null ? null : Math.abs(x); }
    case 'round': { const x = numOf(a[0]); const d = a.length > 1 ? numOf(a[1]) : 0; if (x == null || d == null) return null; const k = 10 ** Math.trunc(d); return Math.round(x * k) / k; }
    case 'ceil': { const x = numOf(a[0]); return x == null ? null : Math.ceil(x); }
    case 'floor': { const x = numOf(a[0]); return x == null ? null : Math.floor(x); }
    case 'sqrt': { const x = numOf(a[0]); return x != null && x >= 0 ? Math.sqrt(x) : null; }
    case 'pow': { const x = numOf(a[0]); const y = numOf(a[1]); return x == null || y == null ? null : fin(x ** y); }
    case 'log': { const x = numOf(a[0]); return x != null && x > 0 ? Math.log(x) : null; }
    case 'log10': { const x = numOf(a[0]); return x != null && x > 0 ? Math.log10(x) : null; }
    case 'exp': { const x = numOf(a[0]); return x == null ? null : fin(Math.exp(x)); }
    case 'min': case 'max': { const xs = a.map(numOf); if (xs.some((x) => x == null)) return null; return fn === 'min' ? Math.min(...xs) : Math.max(...xs); }
    case 'lower': return a[0] == null ? null : String(a[0]).toLowerCase();
    case 'upper': return a[0] == null ? null : String(a[0]).toUpperCase();
    case 'len': return a[0] == null ? null : String(a[0]).length;
    default: return null;
  }
}

function evalNode(n, get) {
  switch (n.t) {
    case 'lit': return n.v;
    case 'id': return get(n.v);
    case 'neg': { const v = numOf(evalNode(n.e, get)); return v == null ? null : -v; }
    case 'not': return !truthy(evalNode(n.e, get));
    case 'and': return truthy(evalNode(n.l, get)) && truthy(evalNode(n.r, get));
    case 'or': return truthy(evalNode(n.l, get)) || truthy(evalNode(n.r, get));
    case 'call': {
      if (n.fn === 'if') return truthy(evalNode(n.args[0], get)) ? evalNode(n.args[1], get) : evalNode(n.args[2], get);
      if (n.fn === 'coalesce') { for (const a of n.args) { const v = evalNode(a, get); if (v != null) return v; } return null; }
      return callFn(n.fn, n.args.map((a) => evalNode(a, get)), () => null);
    }
    case 'bin': {
      const op = n.op;
      if (['+', '-', '*', '/', '%'].includes(op)) {
        const a = evalNode(n.l, get);
        const b = evalNode(n.r, get);
        if (a == null || b == null) return null;
        if (op === '+') {
          if (typeof a === 'string' || typeof b === 'string') return String(a) + String(b);
          return fin(numOf(a) + numOf(b));
        }
        const x = numOf(a);
        const y = numOf(b);
        if (x == null || y == null) return null;
        if (op === '-') return fin(x - y);
        if (op === '*') return fin(x * y);
        if (op === '/') return y === 0 ? null : fin(x / y);
        return y === 0 ? null : fin(x % y);
      }
      return compare(evalNode(n.l, get), evalNode(n.r, get), op);
    }
    default: return null;
  }
}

// 编译表达式：fields 是允许引用的字段名集合（Set 或数组）。返回 get(fieldName) => 值的函数，或 { fn(get) }。
export function compileExpr(src, fields) {
  const set = fields instanceof Set ? fields : new Set(fields);
  const ast = parse(String(src ?? ''), set);
  const fn = (get) => evalNode(ast, get);
  fn.ast = ast;
  return fn;
}

export { truthy };
