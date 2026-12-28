// 校验 spec，并把原始行整理成可直接绘制的行：类型转换 → 多指标展开 → 聚合 → Top-N → 排序。
// 输出的行使用规范键（x / y / color / facet / size / value），g2spec.js 再换成展示用的字段名。
import { CHARTS } from './catalog.js';
import { parseNumber, parseTime, epochToMs, yearToMs, fmtTimeLabel } from './values.js';
import { prepareGeo } from './geo.js';
import { applyTransforms } from './transform.js';

export const OTHER = '其他';
export class SpecError extends Error {}

// 所有图表用到的通道名；spec 里出现当前图表没有的通道就报错
const ROLE_KEYS = [...new Set(Object.values(CHARTS).flatMap((d) => Object.keys(d.roles)))];

function niceMax(v) {
  if (!(v > 0)) return 1;
  const m = 10 ** Math.floor(Math.log10(v));
  for (const k of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (k * m >= v * 1.1) return k * m;
  return 10 * m;
}
export const AGGS = ['sum', 'mean', 'median', 'max', 'min', 'count', 'none'];
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

const AGG_FN = {
  sum: (a) => a.reduce((s, x) => s + x, 0),
  mean: (a) => a.reduce((s, x) => s + x, 0) / a.length,
  median: (a) => {
    const s = [...a].sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  },
  max: (a) => Math.max(...a),
  min: (a) => Math.min(...a),
  count: (a) => a.length,
};

function regroup(rows, measureRole, fn) {
  const keyRoles = Object.keys(rows[0] ?? {}).filter((k) => k !== measureRole);
  const groups = new Map();
  for (const o of rows) {
    const k = keyRoles.map((r) => o[r]).join('\u0001');
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { o, vals: [] }));
    g.vals.push(o[measureRole]);
  }
  return { groups, out: fn ? [...groups.values()].map(({ o, vals }) => ({ ...o, [measureRole]: fn(vals) })) : null };
}

export function prepare(rows, profile, spec, { tzOffsetHours: tz = 8 } = {}) {
  const def = CHARTS[spec?.chart];
  if (!def) throw new SpecError(`未知图表类型 "${spec?.chart}"。可选：${Object.keys(CHARTS).join(', ')}`);
  const warnings = [];
  const notes = [];
  const agg0 = spec.aggregate;
  if (agg0 != null && !AGGS.includes(agg0)) throw new SpecError(`aggregate 只能是 ${AGGS.join(' | ')}`);
  for (const k of ['yMin', 'yMax']) {
    if (spec[k] != null && !Number.isFinite(spec[k])) throw new SpecError(`${k} 必须是数值`);
  }
  if (spec.yMin != null && spec.yMax != null && spec.yMin >= spec.yMax) throw new SpecError('yMin 必须小于 yMax');
  if (agg0 != null && !def.aggregate) throw new SpecError(`${spec.chart} 不做聚合，不能传 aggregate`);
  const countMode = agg0 === 'count';

  for (const k of ROLE_KEYS) {
    if (spec[k] != null && !def.roles[k]) {
      throw new SpecError(`${spec.chart} 没有 ${k} 通道，可用：${Object.keys(def.roles).join(', ')}`);
    }
  }

  // —— 数据层：calc 派生字段、filter 过滤行（在类型转换、聚合之前） ——
  const inputRows = rows;
  let tx = null;
  if (spec.calc != null || spec.filter != null) {
    tx = applyTransforms(rows, profile, spec, { tz, convert });
    rows = tx.rows;
    profile = tx.profile;
  }
  // 把变换的 notes 并进结果，counts.input 记原始行数，过滤后另记 afterFilter
  const finish = (res) => {
    if (tx) {
      res.notes.unshift(...tx.notes);
      res.counts = { input: inputRows.length, afterFilter: rows.length, plotted: res.counts.plotted };
    }
    return res;
  };

  // 地理图表走 geo.js
  if (def.geo) return finish(prepareGeo(rows, profile, spec, def, tz));

  // 每行有多个数值字段的图表（双轴、K 线、哑铃、子弹、平行坐标、向量场）走单独的整理流程
  if (def.multi) return finish(prepareMulti(rows, profile, spec, def, tz));

  const fieldsByName = new Map(profile.fields.map((f) => [f.name, f]));

  const measureRole = def.measure;
  const measures = list(spec[measureRole]);
  const fold = measures.length > 1;
  if (fold && def.foldInto && spec[def.foldInto] != null) {
    throw new SpecError(`${measureRole} 传了多个指标时会按指标生成 ${def.foldInto}，不能再指定 ${def.foldInto}`);
  }

  // —— 字段校验 ——
  const enc = {};
  for (const [role, r] of Object.entries(def.roles)) {
    const names = list(spec[role]);
    if (names.length > 1 && !r.multi) throw new SpecError(`${role} 只能是一个字段`);
    if (!names.length) {
      const byFold = fold && role === def.foldInto;
      const byCount = countMode && role === measureRole;
      if (r.required && !byFold && !byCount) throw new SpecError(`${spec.chart} 需要 ${role}（${r.desc}）`);
      continue;
    }
    for (const n of names) {
      const f = fieldsByName.get(n);
      if (!f) throw new SpecError(`字段 "${n}" 不存在。可用字段：${[...fieldsByName.keys()].join(', ')}`);
      if (f.role === 'empty') throw new SpecError(`字段 "${n}" 全部为空`);
      if (!r.types.includes(f.type)) {
        throw new SpecError(`字段 "${n}" 的类型是 ${f.type}，${spec.chart} 的 ${role} 需要 ${r.types.join('/')}`);
      }
    }
    enc[role] = { field: names[0], profile: fieldsByName.get(names[0]) };
  }
  const measureProfiles = measures.map((m) => fieldsByName.get(m));
  const measurePercent = measureProfiles.some((p) => p?.percent);

  // —— 类型转换 + 多指标展开 ——
  const conv = (f, v) => convert(f, v, tz);
  const dimRoles = Object.keys(enc).filter((r) => r !== measureRole);
  let out = [];
  let dropped = 0;
  for (const r of rows) {
    const base = {};
    let ok = true;
    for (const role of dimRoles) {
      const v = conv(enc[role].profile, r[enc[role].field]);
      if (v == null) { ok = false; break; }
      base[role] = v;
    }
    if (!ok) { dropped++; continue; }
    for (const m of measures.length ? measures : [null]) {
      const o = { ...base };
      if (m == null) o[measureRole] = 1;
      else {
        const v = parseNumber(r[m]);
        if (v == null) { dropped++; continue; }
        o[measureRole] = v;
      }
      if (fold) o[def.foldInto] = m;
      out.push(o);
    }
  }
  if (dropped) notes.push(`${dropped} 行（或单元格）因字段为空或无法解析被跳过`);
  if (fold) enc[def.foldInto] = { field: null, synthetic: true };
  // 日历热力图按天统计：先把时间取整到当天 0 点，后面的聚合就是按天汇总
  if (spec.chart === 'calendar_heatmap') {
    for (const o of out) o.x = dayStart(o.x, tz);
    if (['second', 'minute', 'hour'].includes(enc.x.profile.granularity)) notes.push(`${enc.x.field} 是 ${enc.x.profile.granularity} 级数据，按天汇总`);
  }

  // —— 时间 / 数值字段放到类别轴上：转成有序标签 ——
  const ordered = {};
  for (const role of def.categorical ?? []) {
    const e = enc[role];
    if (!e || role === measureRole) continue;
    const f = e.profile;
    if (f.type === 'nominal') continue;
    const uniq = [...new Set(out.map((o) => o[role]))].sort((a, b) => a - b);
    const label = new Map(uniq.map((v) => [v, f.type === 'temporal' ? fmtTimeLabel(v, f.granularity, tz) : String(v)]));
    for (const o of out) o[role] = label.get(o[role]);
    ordered[role] = [...new Set(uniq.map((v) => label.get(v)))];
  }
  // 折线的类别型横轴：保持数据中出现的顺序
  if (enc.x && enc.x.profile.type === 'nominal' && !def.categorical?.includes('x')) {
    ordered.x = [...new Set(out.map((o) => o.x))];
  }

  // —— 聚合 ——
  let agg = 'none';
  if (def.aggregate && out.length) {
    const { groups } = regroup(out, measureRole);
    const dup = groups.size < out.length;
    agg = agg0 ?? (dup ? 'sum' : 'none');
    if (dup && agg0 == null) {
      warnings.push(`同一组合有多行（${out.length} 行 → ${groups.size} 组），已按 sum 聚合；比率、均值类指标请传 aggregate: "mean"`);
    }
    if (agg !== 'none') out = regroup(out, measureRole, AGG_FN[agg]).out;
    else if (dup) warnings.push('有重复组合但 aggregate 为 none，图形会重叠');
    if (agg === 'sum' && measurePercent) warnings.push('百分比字段做了 sum，结果可能没有意义，建议 aggregate: "mean"');
    if (agg !== 'none') notes.push(`按 ${agg} 聚合`);
  }
  const additive = agg === 'sum' || agg === 'count' || (agg === 'none' && !measurePercent);

  // —— Top-N ——
  const tRole = def.topNRole;
  if (tRole && enc[tRole] && !ordered[tRole] && !(fold && tRole === def.foldInto)) {
    const byCount = !def.aggregate;
    const tot = new Map();
    for (const o of out) tot.set(o[tRole], (tot.get(o[tRole]) ?? 0) + (byCount ? 1 : Math.abs(o[measureRole])));
    let n = spec.topN ?? def.defaultTopN;
    if (spec.autoTopN && spec.topN == null) {
      const ranked = [...tot].sort((a, b) => b[1] - a[1]);
      const sumAll = ranked.reduce((s, [, v]) => s + v, 0);
      let acc = 0;
      let k = 0;
      for (const [, v] of ranked) {
        acc += v; k++;
        if (sumAll > 0 && acc / sumAll >= 0.95) break;
      }
      n = Math.max(1, Math.min(ranked.length, k));
    }
    if (tot.size > n) {
      const keep = new Set([...tot].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k));
      const fieldName = enc[tRole].field;
      const rest = tot.size - n;
      if (spec.chart === 'scatter' || spec.chart === 'bubble') {
        for (const o of out) if (!keep.has(o[tRole])) o[tRole] = OTHER;
        notes.push(`${fieldName} 只区分前 ${n} 个，其余 ${rest} 个归为"${OTHER}"`);
      } else if (def.mergeOther && additive) {
        for (const o of out) if (!keep.has(o[tRole])) o[tRole] = OTHER;
        out = regroup(out, measureRole, AGG_FN.sum).out;
        notes.push(`${fieldName} 保留前 ${n} 个，其余 ${rest} 个合并为"${OTHER}"`);
      } else {
        out = out.filter((o) => keep.has(o[tRole]));
        notes.push(`只显示 ${fieldName} 前 ${n} 个（共 ${tot.size} 个，按${byCount ? '行数' : '数值合计'}排序）`);
        if (def.mergeOther) warnings.push(`${agg} 聚合的值不能相加，没有合并为"${OTHER}"，其余类别直接省略`);
      }
    }
  }

  // —— 对数轴 ——
  if (spec.logY) {
    const before = out.length;
    out = out.filter((o) => o[measureRole] > 0);
    if (out.length < before) warnings.push(`logY 需要正数，${before - out.length} 个 ≤ 0 的点被去掉`);
  }

  // —— 排序与值域 ——
  const totals = (role) => {
    const m = new Map();
    for (const o of out) m.set(o[role], (m.get(o[role]) ?? 0) + (def.aggregate ? Math.abs(o[measureRole]) : 1));
    return m;
  };
  const otherLast = (arr) => [...arr.filter((v) => v !== OTHER), ...(arr.includes(OTHER) ? [OTHER] : [])];
  const domainOf = (role, sort) => {
    const present = new Set(out.map((o) => o[role]));
    if (fold && role === def.foldInto) return measures.filter((m) => present.has(m));
    const t = totals(role);
    const byTotal = (dir) => otherLast([...t].sort((a, b) => (dir === 'asc' ? a[1] - b[1] : b[1] - a[1])).map(([k]) => k));
    if (ordered[role]) {
      if (sort === 'desc' || sort === 'asc') return byTotal(sort);
      return ordered[role].filter((v) => present.has(v));
    }
    if (sort === 'none') return otherLast([...present]);
    return byTotal(sort ?? 'desc');
  };
  const domains = {};
  for (const role of ['x', 'y', 'color', 'facet']) {
    if (!enc[role] || role === measureRole) continue;
    const isCat = def.categorical?.includes(role) || role === 'color' || role === 'facet' || ordered[role];
    if (!isCat) continue;
    domains[role] = domainOf(role, role === 'x' ? (spec.sort ?? def.defaultSort ?? (ordered.x ? undefined : 'desc')) : role === 'y' ? spec.sort : 'desc');
  }

  if (domains.x) {
    const idx = new Map(domains.x.map((v, i) => [v, i]));
    out.sort((a, b) => idx.get(a.x) - idx.get(b.x));
  } else if (enc.x && typeof out[0]?.x === 'number' && measureRole !== 'x') {
    out.sort((a, b) => a.x - b.x);
  }

  // —— 图表特有处理 ——
  if (['pie', 'donut', 'rose', 'treemap', 'funnel', 'sankey', 'radial_bar', 'sunburst', 'wordcloud', 'venn',
    'pareto', 'percent_stacked_column', 'percent_area'].includes(spec.chart)) {
    if (out.some((o) => o[measureRole] < 0)) throw new SpecError(`${spec.chart} 的值不能为负，改用 bar 或 waterfall`);
  }
  if (spec.chart === 'pie' || spec.chart === 'donut') {
    const total = out.reduce((s, o) => s + o.y, 0) || 1;
    for (const o of out) o.__label = `${o.x} ${((o.y / total) * 100).toFixed(1)}%`;
  }
  if (spec.chart === 'funnel' && out.length) {
    const first = out[0].y || 1;
    for (const o of out) o.__label = `${((o.y / first) * 100).toFixed(1)}%`;
  }
  if (spec.chart === 'waterfall' && out.length) {
    let run = 0;
    out = out.map((o, i) => {
      const isBase = i === 0 && spec.base;
      const start = isBase ? 0 : run;
      run = start + o.y;
      return { x: o.x, start, end: run, delta: o.y, kind: isBase ? '期初' : o.y >= 0 ? '增加' : '减少' };
    });
    if (spec.showTotal !== false) {
      out.push({ x: '合计', start: 0, end: run, delta: run, kind: '合计' });
      domains.x = [...domains.x.filter((v) => v !== '合计'), '合计'];
    }
    domains.color = ['期初', '增加', '减少', '合计'].filter((k) => out.some((o) => o.kind === k));
  }
  if (spec.chart === 'sankey') {
    const adj = new Map();
    for (const o of out) {
      if (o.source === o.target) throw new SpecError(`桑基图不能有自环：${o.source} → ${o.target}`);
      if (!adj.has(o.source)) adj.set(o.source, []);
      adj.get(o.source).push(o.target);
    }
    const state = new Map();
    const dfs = (n) => {
      state.set(n, 1);
      for (const m of adj.get(n) ?? []) {
        if (state.get(m) === 1) throw new SpecError(`桑基图不能有环：${n} → ${m} 形成回路`);
        if (!state.has(m)) dfs(m);
      }
      state.set(n, 2);
    };
    for (const n of adj.keys()) if (!state.has(n)) dfs(n);
  }
  let gauge;
  if (spec.chart === 'gauge') {
    if (out.length !== 1) throw new SpecError('仪表盘只显示一个值：多行数据请传 aggregate（sum / mean / max …）');
    let max = spec.max;
    if (max == null) {
      max = measurePercent ? 1 : niceMax(out[0].y);
      notes.push(`未传 max，按 ${max} 作为满刻度`);
    }
    gauge = { value: out[0].y, max };
  }
  const extra = {};
  if (spec.chart === 'liquid') {
    if (out.length !== 1) throw new SpecError('水波图只显示一个值：多行数据请传 aggregate（sum / mean / max …）');
    const v = out[0].y;
    if (spec.max == null && (v < 0 || v > 1)) throw new SpecError(`水波图的值 ${v} 不在 0~1 之间：传 max 指定满刻度，或改用 gauge`);
    const max = spec.max ?? 1;
    extra.liquid = { value: v, max, ratio: v / max };
  }
  if (spec.chart === 'venn') {
    const split = (s) => String(s).split('&').map((t) => t.trim()).filter(Boolean);
    const singles = new Map(out.filter((o) => split(o.x).length === 1).map((o) => [split(o.x)[0], o.y]));
    if (singles.size < 2) throw new SpecError('韦恩图至少需要 2 个单独的集合（不含 & 的行），交集写成 "A&B"');
    extra.venn = out.map((o) => {
      const sets = split(o.x);
      for (const k of sets) if (!singles.has(k)) throw new SpecError(`交集 "${o.x}" 里的 "${k}" 没有单独的一行`);
      if (sets.length > 1 && sets.some((k) => o.y > singles.get(k))) throw new SpecError(`交集 "${o.x}" 比其中的集合还大，检查数据`);
      return { sets, size: o.y };
    });
    if (singles.size > 3) warnings.push('超过 3 个集合时，圆形韦恩图无法准确表示所有交集');
    const inters = extra.venn.filter((d) => d.sets.length > 1);
    if (inters.length) notes.push(`交集：${inters.map((d) => `${d.sets.join(' ∩ ')} = ${d.size}`).join('，')}`);
  }
  if (spec.chart === 'helix') {
    const g = enc.x.profile.granularity;
    const period = spec.period ?? { minute: 60, hour: 24, day: 7, week: 52, month: 12 }[g] ?? 24;
    extra.helix = { period, turns: out.length / period };
    notes.push(`每圈 ${period} 个点，共 ${(out.length / period).toFixed(1)} 圈`);
  }

  // —— 第 1 批扩充 ——
  if (spec.chart === 'percent_stacked_column' || spec.chart === 'percent_area') {
    const tot = new Map();
    for (const o of out) tot.set(o.x, (tot.get(o.x) ?? 0) + o.y);
    for (const o of out) o.__pct = tot.get(o.x) ? o.y / tot.get(o.x) : 0;
    if (!additive) warnings.push(`${agg} 聚合的值相加没有意义，占比可能不对；占比图应使用可加和的指标（sum / count）`);
  }
  if (spec.chart === 'pareto' && out.length) {
    const total = out.reduce((s, o) => s + o.y, 0) || 1;
    const th = spec.threshold ?? 0.8;
    if (!(th > 0 && th < 1)) throw new SpecError('threshold 要在 0~1 之间，如 0.8');
    let run = 0;
    for (const o of out) { run += o.y; o.__share = o.y / total; o.__cum = run / total; }
    const k = out.findIndex((o) => o.__cum >= th - 1e-9) + 1;
    const label = `累计前 ${Math.round(th * 100)}%`;
    out.forEach((o, i) => { o.__grp = i < k ? label : '其余'; });
    domains.color = [label, '其余'].filter((g) => out.some((o) => o.__grp === g));
    extra.pareto = { threshold: th, count: k, label };
    notes.push(`前 ${k} 个 ${enc.x.field}（共 ${out.length} 个）累计占 ${Math.round(out[k - 1].__cum * 100)}%`);
    if (!additive) warnings.push(`${agg} 聚合的值相加没有意义，帕累托图应使用可加和的指标`);
  }
  if (spec.chart === 'error_bar' || spec.chart === 'confidence_band') {
    const given = !!(enc.low || enc.high);
    if (given && !(enc.low && enc.high)) throw new SpecError('low 和 high 要一起传；都不传时由原始样本计算区间');
    const how = spec.interval ?? (spec.chart === 'error_bar' ? 'ci95' : 'p10-p90');
    if (!INTERVALS.includes(how)) throw new SpecError(`interval 只能是 ${INTERVALS.join(' | ')}`);
    const groups = new Map();
    for (const o of out) {
      const k = `${o.x}\u0001${o.color ?? ''}`;
      if (!groups.has(k)) groups.set(k, { o, ys: [], lo: [], hi: [] });
      const g = groups.get(k);
      g.ys.push(o.y);
      if (given) { g.lo.push(o.low); g.hi.push(o.high); }
    }
    let few = 0;
    const minN = how === 'ci95' || how === 'std' ? 3 : 5;
    out = [...groups.values()].map(({ o, ys, lo, hi }) => {
      let c, l, h;
      if (given) {
        [c, l, h] = [AGG_FN.mean(ys), AGG_FN.mean(lo), AGG_FN.mean(hi)];
        if (l > h) throw new SpecError(`${o.x} 的 low（${l}）大于 high（${h}），检查字段是否写反`);
      } else {
        ({ c, l, h } = intervalOf(ys, how));
        if (ys.length < minN) few++;
      }
      const r = { x: o.x, y: c, low: l, high: h, n: ys.length };
      if (o.color != null) r.color = o.color;
      return r;
    });
    const center = given ? enc.y.field : CENTER_OF[how];
    extra.interval = { how: given ? 'given' : how, center };
    notes.push(given ? `区间来自 ${enc.low.field} / ${enc.high.field} 字段` : `区间：${INTERVAL_LABEL[how]}，中心点是${center}`);
    if (few) warnings.push(`${few} 组样本少于 ${minN} 个，区间不可靠`);
    if (given && groups.size < out.length) notes.push('同一位置有多行，中心值和上下界都取平均');
  }
  if (spec.chart === 'slope') {
    const dom = domains.x;
    if (dom.length < 2) throw new SpecError('坡度图至少需要两个时期');
    const [a, b] = [dom[0], dom[dom.length - 1]];
    if (dom.length > 2) notes.push(`${enc.x.field} 有 ${dom.length} 个值，坡度图只取第一个（${a}）和最后一个（${b}）；要看全过程改用 line 或 bump`);
    out = out.filter((o) => o.x === a || o.x === b);
    domains.x = [a, b];
    const cnt = new Map();
    for (const o of out) cnt.set(o.color, (cnt.get(o.color) ?? 0) + 1);
    const single = [...cnt].filter(([, n]) => n < 2).map(([k]) => k);
    if (single.length) warnings.push(`${single.join('、')} 只在一个时期有数据，画成单点`);
  }
  if (spec.chart === 'bump') {
    const byX = new Map();
    for (const o of out) {
      if (!byX.has(o.x)) byX.set(o.x, []);
      byX.get(o.x).push(o);
    }
    for (const g of byX.values()) g.sort((p, q) => q.y - p.y).forEach((o, i) => { o.rank = i + 1; });
    extra.bump = { n: Math.max(...[...byX.values()].map((g) => g.length)) };
    notes.push(`每个 ${enc.x.field} 内按 ${enc.y.field} 从大到小排名，1 为第一`);
  }
  if (spec.chart === 'calendar_heatmap' && out.length) {
    const WD = ['一', '二', '三', '四', '五', '六', '日'];
    const span = Math.max(...out.map((o) => o.x)) - Math.min(...out.map((o) => o.x));
    const longSpan = span > 300 * 86400e3;
    out = out.sort((a, b) => a.x - b.x).map((o) => {
      const wd = (new Date(o.x + tz * 3600e3).getUTCDay() + 6) % 7;
      const weekStart = o.x - wd * 86400e3;
      const ws = fmtTimeLabel(weekStart, 'day', tz);
      return { x: o.x, y: o.y, date: fmtTimeLabel(o.x, 'day', tz), week: longSpan ? ws : ws.slice(5), weekday: `周${WD[wd]}` };
    });
    domains.week = [...new Set(out.map((o) => o.week))];
    domains.weekday = WD.map((d) => `周${d}`);
    extra.calendar = { days: out.length, weeks: domains.week.length };
  }

  if (enc.x?.profile.type === 'temporal' && !ordered.x) {
    for (const o of out) o.__xl = fmtTimeLabel(o.x, enc.x.profile.granularity, tz);
  }

  if (spec.chart === 'histogram') {
    const vals = out.map((o) => o.x);
    if (vals.length) {
      let min = Math.min(...vals);
      let max = Math.max(...vals);
      if (min === max) { min -= 0.5; max += 0.5; }
      const bins = Math.max(2, Math.min(200, spec.bins ?? Math.min(40, Math.max(8, Math.round(Math.sqrt(vals.length))))));
      const w = (max - min) / bins;
      const counts = new Array(bins).fill(0);
      for (const v of vals) counts[Math.min(bins - 1, Math.floor((v - min) / w))]++;
      out = counts.map((count, i) => ({ x0: min + i * w, x1: min + (i + 1) * w, count }));
      notes.push(`${bins} 个等宽分箱，样本 ${vals.length} 个`);
      const skew = enc.x.profile.stats?.skew ?? 0;
      if (skew > 2) warnings.push(`${enc.x.field} 严重右偏（偏度 ${skew}），大部分样本会挤在左侧几个箱里；可以先截断到 p95 或换箱线图`);
    }
  }

  // —— 轴标题 ——
  const unit = spec.yUnit ? `（${spec.yUnit}）` : '';
  const measureTitle =
    spec.chart === 'histogram' ? '行数' : countMode ? '行数' : fold ? '数值' : measures[0];
  const info = {};
  for (const role of Object.keys(enc)) {
    const e = enc[role];
    const f = e.profile;
    let kind;
    if (domains[role] && role !== 'color' && role !== 'facet') kind = def.categorical?.includes(role) ? 'band' : 'point';
    else if (f?.type === 'temporal') kind = 'time';
    else if (f?.type === 'quantitative') kind = 'linear';
    let span;
    if (kind === 'time') {
      const ts = out.map((o) => o[role]).filter((v) => typeof v === 'number');
      if (ts.length) span = Math.max(...ts) - Math.min(...ts);
    }
    info[role] = {
      field: e.synthetic ? '指标' : e.field,
      kind,
      span,
      granularity: f?.granularity,
      title: e.synthetic ? '指标' : e.field,
    };
  }
  info[measureRole] = { ...(info[measureRole] ?? { kind: 'linear' }), field: measureTitle, title: `${spec.yTitle ?? measureTitle}${unit}` };
  if (spec.chart === 'histogram') info.x.title = spec.xTitle ?? enc.x.field;
  else if (info.x && spec.xTitle) info.x.title = spec.xTitle;
  if (spec.chart === 'histogram') info.y = { field: '行数', kind: 'linear', title: spec.yTitle ?? '行数' };

  return finish({
    chart: spec.chart, def, spec, rows: out, enc: info, domains, agg, warnings, notes, gauge, extra,
    measureProfiles, counts: { input: rows.length, plotted: out.length },
  });
}

// —— 区间与时间工具 ——
export const INTERVALS = ['ci95', 'std', 'p25-p75', 'p10-p90', 'minmax'];
const INTERVAL_LABEL = {
  ci95: '均值的 95% 置信区间（正态近似）', std: '均值 ± 1 个标准差', 'p25-p75': '25%~75% 分位数',
  'p10-p90': '10%~90% 分位数', minmax: '最小值 ~ 最大值',
};
const CENTER_OF = { ci95: '均值', std: '均值', 'p25-p75': '中位数', 'p10-p90': '中位数', minmax: '均值' };

function quantile(sorted, p) {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

function intervalOf(vals, how) {
  const s = [...vals].sort((a, b) => a - b);
  const n = s.length;
  const mean = s.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  switch (how) {
    case 'ci95': { const e = (1.96 * sd) / Math.sqrt(n); return { c: mean, l: mean - e, h: mean + e }; }
    case 'std': return { c: mean, l: mean - sd, h: mean + sd };
    case 'p25-p75': return { c: quantile(s, 0.5), l: quantile(s, 0.25), h: quantile(s, 0.75) };
    case 'p10-p90': return { c: quantile(s, 0.5), l: quantile(s, 0.1), h: quantile(s, 0.9) };
    default: return { c: mean, l: s[0], h: s[n - 1] };
  }
}

const dayStart = (ms, tz) => Math.floor((ms + tz * 3600e3) / 86400e3) * 86400e3 - tz * 3600e3;

function humanDuration(ms) {
  const h = ms / 3600e3;
  if (h >= 48) return `${+(h / 24).toFixed(1)} 天`;
  if (h >= 1) return `${+h.toFixed(1)} 小时`;
  return `${Math.round(h * 60)} 分钟`;
}

export function convert(f, v, tz = 8) {
  if (v == null || v === '') return null;
  if (f.type === 'quantitative') return parseNumber(v);
  if (f.type === 'temporal') {
    if (f.timeFormat === 'year') {
      const n = parseNumber(v);
      return n == null ? null : yearToMs(n, tz);
    }
    if (f.timeFormat === 'epoch') return epochToMs(parseNumber(v));
    return parseTime(v, tz);
  }
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

// 按 x 汇总成一行一个类别的图表；平行坐标、向量场逐行绘制
const GROUPED_MULTI = new Set(['dual_axis', 'candlestick', 'dumbbell', 'bullet']);

function prepareMulti(rows, profile, spec, def, tz) {
  const warnings = [];
  const notes = [];
  const fmap = new Map(profile.fields.map((f) => [f.name, f]));
  const enc = {};
  for (const [role, r] of Object.entries(def.roles)) {
    const names = list(spec[role]);
    if (names.length > 1 && !r.multi) throw new SpecError(`${role} 只能是一个字段`);
    if (!names.length) {
      if (r.required) throw new SpecError(`${spec.chart} 需要 ${role}（${r.desc}）`);
      continue;
    }
    if (r.min && names.length < r.min) throw new SpecError(`${spec.chart} 的 ${role} 至少需要 ${r.min} 个字段`);
    for (const n of names) {
      const f = fmap.get(n);
      if (!f) throw new SpecError(`字段 "${n}" 不存在。可用字段：${[...fmap.keys()].join(', ')}`);
      if (f.role === 'empty') throw new SpecError(`字段 "${n}" 全部为空`);
      if (!r.types.includes(f.type)) throw new SpecError(`字段 "${n}" 的类型是 ${f.type}，${spec.chart} 的 ${role} 需要 ${r.types.join('/')}`);
    }
    enc[role] = r.multi ? names.map((n) => fmap.get(n)) : fmap.get(names[0]);
  }
  const measureRoles = Object.keys(enc).filter((r) => r !== 'x' && r !== 'color' && r !== 'dims');

  // —— 类型转换：任一字段为空就跳过这一行 ——
  let out = [];
  let dropped = 0;
  for (const r of rows) {
    const o = {};
    let ok = true;
    for (const [role, f] of Object.entries(enc)) {
      const fs = role === 'dims' ? f : [f];
      for (let i = 0; i < fs.length && ok; i++) {
        const v = convert(fs[i], r[fs[i].name], tz);
        if (v == null) ok = false;
        else o[role === 'dims' ? `d${i}` : role] = v;
      }
      if (!ok) break;
    }
    if (ok) out.push(o);
    else dropped++;
  }
  if (dropped) notes.push(`${dropped} 行因字段为空或无法解析被跳过`);
  if (enc.x && enc.x.type !== 'nominal') out.sort((a, b) => a.x - b.x);

  // —— 按 x 聚合 ——
  let agg = 'none';
  if (GROUPED_MULTI.has(spec.chart) && out.length) {
    const groups = new Map();
    for (const o of out) {
      if (!groups.has(o.x)) groups.set(o.x, []);
      groups.get(o.x).push(o);
    }
    if (groups.size < out.length) {
      const pct = measureRoles.some((r) => enc[r].percent);
      agg = def.aggBy ? 'ohlc' : spec.aggregate ?? (pct ? 'mean' : 'sum');
      if (!def.aggBy && spec.aggregate == null) {
        warnings.push(`同一 ${enc.x.name} 有多行（${out.length} 行 → ${groups.size} 组），已按 ${agg} 聚合；需要别的口径请传 aggregate`);
      }
      if (agg === 'none') warnings.push('有重复的 x 但 aggregate 为 none，图形会重叠');
      else {
        out = [...groups].map(([x, g]) => {
          const o = { x };
          for (const role of measureRoles) {
            const vals = g.map((z) => z[role]);
            const how = def.aggBy?.[role] ?? agg;
            o[role] = how === 'first' ? vals[0] : how === 'last' ? vals[vals.length - 1] : AGG_FN[how](vals);
          }
          return o;
        });
        notes.push(def.aggBy ? `按 ${enc.x.name} 汇总：开盘取第一行、收盘取最后一行、最高取 max、最低取 min` : `按 ${agg} 聚合`);
      }
    }
  }

  // —— 抽样 ——
  if (def.maxRows && out.length > def.maxRows) {
    const step = out.length / def.maxRows;
    const before = out.length;
    out = Array.from({ length: def.maxRows }, (_, i) => out[Math.floor(i * step)]);
    notes.push(`${before} 行等间隔抽样到 ${def.maxRows} 行`);
  }

  // —— 类别轴与排序 ——
  const domains = {};
  if (enc.x && GROUPED_MULTI.has(spec.chart)) {
    if (enc.x.type === 'temporal') for (const o of out) o.x = fmtTimeLabel(o.x, enc.x.granularity, tz);
    else if (enc.x.type === 'quantitative') for (const o of out) o.x = String(o.x);
    const sort = spec.sort ?? def.defaultSort ?? 'none';
    if (enc.x.type === 'nominal' && sort !== 'none') {
      const m = def.measure;
      out.sort((a, b) => (sort === 'asc' ? a[m] - b[m] : b[m] - a[m]));
    }
    domains.x = [...new Set(out.map((o) => o.x))];
  }
  if (enc.color) {
    const cnt = new Map();
    for (const o of out) cnt.set(o.color, (cnt.get(o.color) ?? 0) + 1);
    let dom = [...cnt].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const n = spec.topN ?? 8;
    if (dom.length > n) {
      const keep = new Set(dom.slice(0, n));
      for (const o of out) if (!keep.has(o.color)) o.color = OTHER;
      notes.push(`${enc.color.name} 只区分前 ${n} 个，其余 ${dom.length - n} 个归为"${OTHER}"`);
      dom = [...dom.slice(0, n), OTHER];
    }
    domains.color = dom;
  }

  // —— 图表特有处理 ——
  if (spec.chart === 'candlestick') {
    for (const o of out) {
      if (o.high < Math.max(o.open, o.close) || o.low > Math.min(o.open, o.close)) {
        throw new SpecError(`${o.x} 的最高 / 最低价和开盘、收盘价矛盾，检查字段是否对应`);
      }
      o.trend = o.close >= o.open ? '涨' : '跌';
    }
    domains.color = ['涨', '跌'];
  }
  if (spec.chart === 'bullet') {
    for (const o of out) o.hit = o.y >= o.target ? '达标' : '未达标';
    domains.color = ['达标', '未达标'].filter((k) => out.some((o) => o.hit === k));
  }
  if (spec.chart === 'gantt') {
    // 日级（或更粗）的结束日期按"当天结束"算：12-01 ~ 12-01 是一整天，不是 0 长度
    const coarse = (f) => ['day', 'week', 'month', 'year'].includes(f.granularity);
    const inclusive = coarse(enc.start) && coarse(enc.end);
    for (const o of out) {
      if (inclusive) o.end += 86400e3;
      if (o.end < o.start) throw new SpecError(`任务 ${o.x} 的结束时间早于开始时间`);
    }
    if (inclusive) notes.push('开始、结束都是日期：结束日期算到当天结束');
    out.sort((a, b) => a.start - b.start);
    domains.x = [...new Set(out.map((o) => o.x))];
    const g = inclusive ? 'day' : 'minute';
    for (const o of out) {
      o.__s = fmtTimeLabel(o.start, g, tz);
      o.__e = fmtTimeLabel(inclusive ? o.end - 86400e3 : o.end, g, tz);
      o.__dur = humanDuration(o.end - o.start);
    }
    if (out.length > domains.x.length) notes.push('同一任务有多段时间，画在同一行');
  }

  // —— 标题 ——
  const unit = spec.yUnit ? `（${spec.yUnit}）` : '';
  const info = {};
  for (const [role, f] of Object.entries(enc)) {
    if (role === 'dims') { info.dims = f.map((ff) => ({ field: ff.name, title: ff.name })); continue; }
    const kind = domains[role] && role !== 'color' ? 'band' : f.type === 'temporal' ? 'time' : f.type === 'quantitative' ? 'linear' : undefined;
    info[role] = { field: f.name, title: f.name, kind, granularity: f.granularity, percent: !!f.percent };
  }
  if (info.y) info.y.title = `${spec.yTitle ?? info.y.title}${unit}`;
  if (info.x && spec.xTitle) info.x.title = spec.xTitle;

  return {
    chart: spec.chart, def, spec, rows: out, enc: info, domains, agg, warnings, notes, extra: {},
    measureProfiles: measureRoles.filter((r) => r !== 'y2' && r !== 'rotate').map((r) => enc[r]),
    counts: { input: rows.length, plotted: out.length },
  };
}
