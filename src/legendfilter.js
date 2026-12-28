// 分面地图、方格地图的色标筛选（只在 HTML 里有效）。
// G2 自带的图例过滤在 spaceFlex 多视图下会报错（取不到另一个 view 的比例尺），所以 geospec 把它关掉了，
// 结果是拖色标两端的手柄没有任何效果。这里改成自己处理：色标拖动时组件仍会发出 valuechange，
// 收到后遍历所有数据图形（分面地图的地区、方格地图的方格和文字），数值不在所选区间的设为透明：
// 分面地图露出下面的"无数据"底色，方格地图露出底下的灰色方格；tooltip 也一起关掉。
// 所有分面 / 方格共用一个色标，所以一次筛选同时作用于全部。
// 源码以字符串保存，预览页和单张 HTML 内联同一份。返回 stop()。
export const LEGEND_FILTER_SRC = `function bindFacetFilter(chart) {
  var bound = null, range = null, timer = 0;
  function root() { var c = chart.getContext(); return c && c.canvas ? c.canvas.document.documentElement : null; }
  function apply() {
    var r = root();
    if (!r) return;
    r.querySelectorAll('.element').forEach(function (el) {
      var d = el.__data__ && el.__data__.data;
      // 只处理带数值的数据图形：分面地图的 geoPath、方格地图的 cell 和 text；底图、无数据方格、标题没有 y
      if (!d || typeof d.y !== 'number') return;
      var on = !range || (d.y >= range[0] && d.y <= range[1]);
      el.style.opacity = on ? 1 : 0;
      el.style.pointerEvents = on ? 'auto' : 'none';
    });
  }
  function onChange(e) {
    var v = e && e.detail && e.detail.value;
    if (Array.isArray(v) && v.length === 2) { range = [Math.min(v[0], v[1]), Math.max(v[0], v[1])]; apply(); }
  }
  // 改尺寸、重渲染后 G2 会重建色标和图形，定时检查一次，换了就重新绑定并重新应用筛选
  function check() {
    var r = root();
    var leg = r && r.querySelector('.legend-continuous');
    if (leg && leg !== bound) {
      if (bound) bound.removeEventListener('valuechange', onChange);
      leg.addEventListener('valuechange', onChange);
      bound = leg;
      apply();
    }
  }
  timer = setInterval(check, 500);
  check();
  return function stop() { clearInterval(timer); if (bound) bound.removeEventListener('valuechange', onChange); };
}`;
