// HTML 里的线动效果：OD 流向线、轨迹线沿起点 → 终点方向动起来。PNG 仍是静态图。
// 源码以字符串保存，预览页和单张 HTML 内联同一份。
//
// 两种模式（spec.animate 的 mode）：
//   dash  —— 虚线流动：线条本身改成虚线，用 G 的 animate 改 lineDashOffset。
//   comet —— 彗星流光：亮点带拖尾沿线移动。拖尾是线条的 3 个克隆，各自只露出一小段（lineDash），
//            越靠近亮点越粗、越亮；亮点是一个带光晕的圆，每帧用 getPoint 取位置。
// 颜色和粗细默认跟随每条线自己的编码（流量越大越粗越深）；color 统一改色，width 是粗细倍数，speed 是 px/s。
// base: false 隐藏静态底线和箭头（style.flowBase），只剩动的部分；不播放动画（减少动态效果）时底线照常显示。
// 返回 stop()，重新渲染同一个容器前调用。
//
// G2 画出的线条带 style.flow 才会动。style.flowChain 表示同一图层的多段线首尾相接，
// 要当成一条连续的线（单条轨迹按时间分段着色时用），虚线和彗星都连续地跨段走、每段保留自己的颜色。
// 点图例、改尺寸后 G2 会重建线条，所以每 500ms 检查一次，有变化就整体重建动画。
// 系统设置了"减少动态效果"时不播放。
export const FLOW_SRC = `function startFlow(chart, container, opts) {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return function () {};
  opts = opts || {};
  var mode = opts.mode === 'comet' ? 'comet' : 'dash';
  var wMul = +opts.width > 0 ? +opts.width : 1;
  var color = opts.color || null;
  var SPEED = +opts.speed > 0 ? +opts.speed : (mode === 'comet' ? 110 : 36);
  var tracked = [], fx = [], anims = [], comets = [];
  var t0 = performance.now(), raf = 0, timer = 0;

  function flows() {
    var ctx = chart.getContext();
    if (!ctx || !ctx.canvas) return [];
    return Array.prototype.filter.call(ctx.canvas.document.documentElement.querySelectorAll('.element'), function (el) { return el.style && el.style.flow; });
  }
  function near(a, b) { return a && b && Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) < 0.6; }

  // 分成"连续链"：flowChain 的线段按首尾相接排好，其余每条线单独一链
  function chains(list) {
    var out = [], info = [];
    list.forEach(function (el) {
      if (el.style.flowChain) info.push({ el: el, s: el.getPoint(0, true), e: el.getPoint(1, true), used: false });
      else out.push([el]);
    });
    info.forEach(function (a) {
      if (a.used) return;
      var head = a;
      for (var k = 0; k < info.length; k++) {
        var prev = info.find(function (b) { return !b.used && b !== head && near(b.e, head.s); });
        if (!prev || prev === a) break;
        head = prev;
      }
      var chain = [], cur = head;
      while (cur && !cur.used) {
        cur.used = true; chain.push(cur.el);
        var c = cur;
        cur = info.find(function (b) { return !b.used && near(c.e, b.s); });
      }
      out.push(chain);
    });
    return out;
  }

  function teardown() {
    anims.forEach(function (a) { try { a.cancel(); } catch (e) {} });
    fx.forEach(function (s) { if (s.parentNode) s.parentNode.removeChild(s); });
    anims = []; fx = []; comets = [];
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function setup(list) {
    tracked = list;
    var doc = chart.getContext().canvas.document;
    chains(list).forEach(function (chain, ci) {
      var S = 0;
      var segs = chain.map(function (el) {
        el.__flowOn = true;
        if (el.__w0 == null) { el.__w0 = +el.style.lineWidth || 2; el.__s0 = el.style.stroke; }
        var len = el.getTotalLength();
        var seg = { el: el, S: S, len: len, w: el.__w0 * wMul, stroke: color || el.__s0 };
        S += len;
        return seg;
      });
      var total = S;
      if (!(total > 1)) return;
      if (mode === 'dash') {
        var w = segs[0].w, dash = Math.max(4, w * 3), gap = Math.max(6, w * 4), L = dash + gap;
        segs.forEach(function (g) {
          g.el.style.stroke = g.stroke;
          g.el.style.lineWidth = g.w;
          g.el.style.strokeOpacity = 1;
          g.el.style.lineDash = [dash, gap];
          // 后面的段要接上前面各段的虚线相位：offset 从 起点累计长度 + L 减到 起点累计长度，虚线朝终点移动
          anims.push(g.el.animate([{ lineDashOffset: g.S + L }, { lineDashOffset: g.S }], { duration: (L / SPEED) * 1000, iterations: Infinity }));
        });
        return;
      }
      // —— 彗星 ——
      var Lt = Math.min(90, Math.max(18, total * 0.3));
      var TAILS = [[1, 0.22, 1], [0.5, 0.5, 1.35], [0.18, 0.95, 1.7]]; // [长度比例, 不透明度, 粗细倍数]
      segs.forEach(function (g) {
        g.el.style.strokeOpacity = 0; // 原线条只用来取几何，静态底线另有一层
        g.tails = TAILS.map(function (t, k) {
          var c = g.el.cloneNode();
          c.className = 'flow-fx';
          c.style.flow = 0; c.style.flowChain = 0;
          c.style.stroke = g.stroke; c.style.strokeOpacity = t[1];
          c.style.lineWidth = g.w * t[2]; c.style.lineCap = 'round';
          c.style.lineDash = [Lt * t[0], 1e5];
          c.style.lineDashOffset = 1e5;
          c.style.pointerEvents = 'none';
          if (k === TAILS.length - 1) { c.style.shadowColor = g.stroke; c.style.shadowBlur = 6; }
          g.el.parentNode.appendChild(c);
          fx.push(c);
          return { el: c, L: Lt * t[0] };
        });
      });
      var head = doc.createElement('circle', { style: {
        cx: 0, cy: 0, r: Math.max(2.2, segs[0].w * 1.1 + 1), fill: '#ffffff', stroke: segs[0].stroke, lineWidth: 1.2,
        shadowColor: segs[0].stroke, shadowBlur: 10, visibility: 'hidden', pointerEvents: 'none',
      } });
      head.className = 'flow-fx';
      doc.documentElement.appendChild(head);
      fx.push(head);
      var period = (total + Lt) / SPEED + 0.5;
      // 各条线错开出发，避免所有彗星同时起跑
      comets.push({ segs: segs, total: total, head: head, period: period, phase: ((ci * 0.618) % 1) * period });
    });
    if (comets.length) raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    var sec = (now - t0) / 1000;
    comets.forEach(function (c) {
      var d = ((sec + c.phase) % c.period) * SPEED;
      // 虚线 [len, 很长的空白]，offset = len - 局部位置 时，露出的一段正好在 (位置 - len, 位置]
      c.segs.forEach(function (g) { g.tails.forEach(function (t) { t.el.style.lineDashOffset = t.L - (d - g.S); }); });
      if (d > c.total) { c.head.style.visibility = 'hidden'; return; }
      var g = c.segs.find(function (s) { return d <= s.S + s.len; }) || c.segs[c.segs.length - 1];
      var p = g.el.getPoint(Math.max(0, Math.min(1, (d - g.S) / (g.len || 1))), true);
      c.head.style.cx = p.x; c.head.style.cy = p.y;
      c.head.style.stroke = g.stroke; c.head.style.shadowColor = g.stroke;
      c.head.style.visibility = 'visible';
    });
    raf = requestAnimationFrame(frame);
  }

  // 隐藏底线：图层透明但还在，tooltip 照常可用。G2 重建图形后新图形没有标记，每次检查都补一遍
  function hideBase() {
    if (opts.base !== false) return;
    var ctx = chart.getContext();
    if (!ctx || !ctx.canvas) return;
    ctx.canvas.document.documentElement.querySelectorAll('.element').forEach(function (el) {
      if (el.style && el.style.flowBase && !el.__baseHid) { el.__baseHid = true; el.style.opacity = 0; }
    });
  }

  function check() {
    if (!document.body.contains(container)) { clearInterval(timer); teardown(); return; }
    hideBase();
    var list = flows();
    var changed = list.length !== tracked.length || list.some(function (el) { return !el.__flowOn; }) || tracked.some(function (el) { return !el.parentNode; });
    if (changed) { teardown(); list.forEach(function (el) { el.__flowOn = false; }); if (list.length) setup(list); }
  }
  timer = setInterval(check, 500);
  check();
  return function stop() { clearInterval(timer); teardown(); };
}`;

// spec.animate → 动画选项；不开动画返回 null。true / 'dash' / 'comet' / { mode, color, width, speed }
export const ANIM_MODES = ['dash', 'comet'];
export function animOptions(a) {
  if (a == null || a === false) return null;
  const o = a === true ? { mode: 'dash' } : typeof a === 'string' ? { mode: a } : { mode: 'dash', ...a };
  if (!ANIM_MODES.includes(o.mode)) throw new Error(`animate 的 mode 只能是 ${ANIM_MODES.join(' | ')}`);
  if (o.width != null && !(o.width > 0 && o.width <= 5)) throw new Error('animate.width 是粗细倍数，范围 (0, 5]');
  if (o.speed != null && !(o.speed > 0 && o.speed <= 1000)) throw new Error('animate.speed 是移动速度 px/s，范围 (0, 1000]');
  if (o.color != null && !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(o.color)) throw new Error('animate.color 要写成 #rrggbb');
  if (o.base != null && typeof o.base !== 'boolean') throw new Error('animate.base 是布尔值：false 隐藏静态底线');
  return {
    flow: true, mode: o.mode, ...(o.color ? { color: o.color } : {}), ...(o.width ? { width: o.width } : {}),
    ...(o.speed ? { speed: o.speed } : {}), ...(o.base === false ? { base: false } : {}),
  };
}
