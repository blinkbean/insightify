#!/usr/bin/env node
// 生成预览页用的示例数据（合成数据，固定随机种子，每次结果相同），写到 examples/data/*.csv。
// 每种图表都有一份贴合它的数据。用法：node scripts/gen-examples.js
import { mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../src/theme.js';

export const DATA_DIR = join(ROOT, 'examples/data');

const rng = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const normal = (r) => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
const p2 = (n) => String(n).padStart(2, '0');
const rd = (v, d = 0) => +v.toFixed(d);
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const DATASETS = {
  hourly_bandwidth: {
    desc: '三个大区一天 24 小时的带宽，晚高峰在 21 点',
    build(r) {
      const rows = [];
      for (let h = 0; h < 24; h++) {
        for (const [region, base] of [['华东', 120], ['华北', 90], ['华南', 75]]) {
          const shape = 0.3 + 0.7 * Math.exp(-((h - 21) ** 2) / 14) + 0.18 * Math.exp(-((h - 12) ** 2) / 6);
          rows.push({ time: `2026-12-21 ${p2(h)}:00`, region, bandwidth_gbps: rd(base * shape * (0.95 + 0.1 * r()), 1) });
        }
      }
      return rows;
    },
  },
  monthly_traffic: {
    desc: '四类业务 12 个月的流量',
    build(r) {
      const rows = [];
      for (let m = 1; m <= 12; m++) {
        for (const [channel, base] of [['点播', 800], ['直播', 420], ['短视频', 260], ['下载', 120]]) {
          const season = 1 + 0.12 * Math.sin(((m - 4) / 12) * 2 * Math.PI);
          rows.push({ month: `2026-${p2(m)}`, channel, traffic_tb: rd(base * (1 + 0.03 * m) * season * (0.95 + 0.1 * r())) });
        }
      }
      return rows;
    },
  },
  products_daily: {
    desc: '五个产品 30 天的 DAU，量级相差两千多倍',
    build(r) {
      const rows = [];
      const P = [['主站', 2_000_000, 0.002], ['直播', 320_000, 0.006], ['漫画', 48_000, -0.004], ['会员购', 7_500, 0.01], ['工房', 900, 0.015]];
      for (let i = 0; i < 30; i++) {
        const t = Date.UTC(2026, 10, 22) + i * 86400e3;
        const wd = new Date(t).getUTCDay();
        for (const [product, base, g] of P) {
          const weekend = wd === 0 || wd === 6 ? 1.08 : 1;
          rows.push({ date: new Date(t).toISOString().slice(0, 10), product, dau: rd(base * (1 + g * i) * weekend * (0.96 + 0.08 * r())) });
        }
      }
      return rows;
    },
  },
  quarterly_revenue: {
    desc: '三个大区四个季度的营收（万元）',
    build(r) {
      const rows = [];
      ['Q1', 'Q2', 'Q3', 'Q4'].forEach((q, i) => {
        for (const [region, base] of [['华东', 420], ['华北', 310], ['华南', 260]]) {
          rows.push({ quarter: q, region, revenue: rd(base * (1 + 0.08 * i) * (0.92 + 0.16 * r())) });
        }
      });
      return rows;
    },
  },
  city_users: {
    desc: '15 个城市的用户数，文件里是乱序',
    build(r) {
      const C = ['上海', '北京', '深圳', '广州', '杭州', '成都', '重庆', '武汉', '南京', '西安', '苏州', '天津', '长沙', '郑州', '青岛'];
      return shuffle(C.map((city, i) => ({ city, users: rd(1_800_000 * 0.84 ** i * (0.9 + 0.2 * r())) })), r);
    },
  },
  weekday_device: {
    desc: '一周七天各设备的会话数（万次），周末电视明显增加',
    build(r) {
      const rows = [];
      ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].forEach((d, i) => {
        const weekend = i >= 5;
        for (const [device, base, wk] of [['手机', 60, 1.2], ['电视', 18, 1.7], ['平板', 12, 1.3], ['PC', 10, 0.8]]) {
          rows.push({ weekday: d, device, sessions: rd(base * (weekend ? wk : 1) * (0.93 + 0.14 * r()), 1) });
        }
      });
      return rows;
    },
  },
  os_share: {
    desc: '用户操作系统分布（万人）',
    build: () => [{ os: 'Android', users: 5800 }, { os: 'iOS', users: 3100 }, { os: 'HarmonyOS', users: 1600 }, { os: 'Windows', users: 420 }],
  },
  traffic_source: {
    desc: '8 个访问来源，donut 只保留前 5 个',
    build: () => [
      ['首页推荐', 4200], ['搜索', 2100], ['动态', 1500], ['分享', 900], ['热门', 650], ['消息推送', 380], ['外部链接', 210], ['站内广告', 160],
    ].map(([source, visits]) => ({ source, visits })),
  },
  province_orders: {
    desc: '12 个省份的订单量',
    build: () => [
      ['广东', 9800], ['江苏', 7600], ['浙江', 7100], ['山东', 5200], ['河南', 4300], ['四川', 3900],
      ['湖北', 3300], ['福建', 2900], ['湖南', 2500], ['安徽', 2100], ['河北', 1800], ['陕西', 1500],
    ].map(([province, orders]) => ({ province, orders })),
  },
  category_sales: {
    desc: '4 个大类、20 个品类的销售额（万元）',
    build: () => {
      const G = {
        数码: [['手机', 860], ['电脑', 540], ['平板', 210], ['耳机', 180], ['相机', 95]],
        家电: [['空调', 510], ['电视', 460], ['冰箱', 420], ['洗衣机', 380], ['小家电', 230]],
        服饰: [['女装', 390], ['鞋靴', 280], ['男装', 260], ['童装', 150], ['箱包', 120]],
        食品: [['生鲜', 310], ['零食', 240], ['饮料', 170], ['酒水', 140], ['粮油', 90]],
      };
      return Object.entries(G).flatMap(([group, cs]) => cs.map(([category, sales]) => ({ group, category, sales })));
    },
  },
  profit_bridge: {
    desc: '从上月利润到本月利润的增减项（万元）',
    build: () => [
      ['上月利润', 1200], ['新增客户', 320], ['老客增购', 180], ['客户流失', -210], ['降价让利', -95], ['成本优化', 60],
    ].map(([item, amount]) => ({ item, amount })),
  },
  latency: {
    desc: '5 个大区各 400 次请求的延迟（ms），右偏分布',
    build(r) {
      const rows = [];
      for (const [region, median] of [['华东', 38], ['华北', 45], ['华南', 42], ['西南', 62], ['西北', 78]]) {
        for (let i = 0; i < 400; i++) rows.push({ region, latency_ms: rd(median * Math.exp(0.45 * normal(r)), 1) });
      }
      return rows;
    },
  },
  price_sales: {
    desc: '300 个 SKU 的价格与销量；sku 是标识符，画像会识别为 id',
    build(r) {
      const rows = [];
      const C = [['耳机', 220], ['充电器', 80], ['数据线', 35]];
      for (let i = 0; i < 300; i++) {
        const [category, mid] = C[i % 3];
        const price = rd(mid * Math.exp(0.5 * normal(r)), 1);
        rows.push({ sku: `SKU-${String(i + 1).padStart(4, '0')}`, category, price, sales: rd(40000 * price ** -0.8 * Math.exp(0.35 * normal(r))) });
      }
      return rows;
    },
  },
  activity: {
    desc: '一周 7 天 × 24 小时的活跃用户',
    build(r) {
      const rows = [];
      ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].forEach((weekday, d) => {
        for (let hour = 0; hour < 24; hour++) {
          const base = 800 + 3000 * Math.exp(-((hour - 12.5) ** 2) / 3) + 6500 * Math.exp(-((hour - 21) ** 2) / 4) + (hour < 6 ? -500 : 0);
          const wk = d >= 5 ? 1 + 0.35 * Math.exp(-((hour - 15) ** 2) / 20) : 1;
          rows.push({ weekday, hour, active: rd(Math.max(200, base * wk * (0.92 + 0.16 * r()))) });
        }
      });
      return rows;
    },
  },
  vendor_scores: {
    desc: '三家厂商在 6 个维度上的评分（0~100）',
    build: () => {
      const M = ['稳定性', '带宽', '覆盖', '价格', '服务', '扩展性'];
      const S = { 厂商A: [92, 78, 85, 60, 74, 70], 厂商B: [75, 93, 68, 82, 66, 80], 厂商C: [68, 70, 90, 88, 85, 62] };
      return Object.entries(S).flatMap(([vendor, sc]) => sc.map((score, i) => ({ vendor, metric: M[i], score })));
    },
  },
  funnel: {
    desc: '从曝光到支付的六个阶段',
    build: () => [
      ['曝光', 100000], ['点击', 32000], ['详情页', 18500], ['加购', 6400], ['下单', 3100], ['支付', 2650],
    ].map(([stage, users]) => ({ stage, users })),
  },
  traffic_flow: {
    desc: '来源 → 落地页 → 结果的三级流向（每个节点流入等于流出）',
    build: () => [
      ['搜索', '详情页', 420], ['搜索', '首页', 180], ['推荐', '首页', 520], ['推荐', '详情页', 260], ['推荐', '活动页', 140],
      ['分享', '活动页', 230], ['分享', '详情页', 90],
      ['首页', '下单', 120], ['首页', '离开', 580], ['详情页', '下单', 410], ['详情页', '离开', 360], ['活动页', '下单', 150], ['活动页', '离开', 220],
    ].map(([source, target, users]) => ({ source, target, users })),
  },
  completion: {
    desc: '季度目标完成率，一行一个百分比字符串',
    build: () => [{ completion: '87.4%' }],
  },
  monthly_revenue: {
    desc: '12 个月的营收（万元）和环比增长率',
    build(r) {
      let prev = 820;
      return Array.from({ length: 12 }, (_, i) => {
        const revenue = rd(prev * (1 + 0.06 * Math.sin(i / 1.7) + 0.04 * r()));
        const row = { month: `2026-${p2(i + 1)}`, revenue, growth_rate: i ? `${(((revenue - prev) / prev) * 100).toFixed(1)}%` : '0.0%' };
        prev = revenue;
        return row;
      });
    },
  },
  stock_daily: {
    desc: '40 个交易日的开盘、收盘、最高、最低价',
    build(r) {
      const rows = [];
      let price = 32;
      for (let t = Date.UTC(2026, 9, 12); rows.length < 40; t += 86400e3) {
        const wd = new Date(t).getUTCDay();
        if (wd === 0 || wd === 6) continue;
        const open = price * (1 + 0.012 * normal(r));
        const close = open * (1 + 0.022 * normal(r) + 0.002);
        rows.push({
          date: new Date(t).toISOString().slice(0, 10), open: rd(open, 2), close: rd(close, 2),
          high: rd(Math.max(open, close) * (1 + 0.012 * r()), 2), low: rd(Math.min(open, close) * (1 - 0.012 * r()), 2),
        });
        price = close;
      }
      return rows;
    },
  },
  hourly_requests: {
    desc: '7 天每小时的请求量（万次），每天晚高峰，周末更高',
    build(r) {
      const rows = [];
      for (let d = 0; d < 7; d++) {
        for (let h = 0; h < 24; h++) {
          const shape = 0.25 + Math.exp(-((h - 21) ** 2) / 10) + 0.4 * Math.exp(-((h - 12) ** 2) / 8);
          rows.push({ time: `2026-12-${p2(14 + d)} ${p2(h)}:00`, requests: rd(120 * shape * (d >= 5 ? 1.3 : 1) * (0.92 + 0.16 * r()), 1) });
        }
      }
      return rows;
    },
  },
  region_latency: {
    desc: '8 个大区调度优化前后的平均延迟（ms）',
    build: () => [
      ['华东', 48, 31], ['华北', 55, 36], ['华南', 52, 38], ['华中', 61, 40], ['西南', 79, 52], ['西北', 92, 70], ['东北', 66, 69], ['海外', 140, 96],
    ].map(([region, before_ms, after_ms]) => ({ region, before_ms, after_ms })),
  },
  region_targets: {
    desc: '6 个大区的营收实际值、目标值和满刻度（万元）',
    build: () => [
      ['华东', 1180, 1100, 1400], ['华北', 860, 950, 1200], ['华南', 990, 900, 1200], ['西南', 520, 600, 800], ['西北', 310, 400, 600], ['东北', 280, 260, 400],
    ].map(([region, actual, target, full]) => ({ region, actual, target, full })),
  },
  box_upload: {
    desc: '三家厂商各 80 台盒子的上行带宽（Mbps），其中一家是双峰',
    build(r) {
      const rows = [];
      for (let i = 0; i < 80; i++) {
        rows.push({ vendor: '厂商A', upload_mbps: rd(Math.max(5, 60 + 12 * normal(r)), 1) });
        rows.push({ vendor: '厂商B', upload_mbps: rd(Math.max(5, (i % 2 ? 35 : 85) + 8 * normal(r)), 1) });
        rows.push({ vendor: '厂商C', upload_mbps: rd(Math.max(5, 45 * Math.exp(0.35 * normal(r))), 1) });
      }
      return rows;
    },
  },
  sessions: {
    desc: '3000 个会话的时长（分钟）和浏览页数，有两类用户',
    build(r) {
      return Array.from({ length: 3000 }, (_, i) => {
        const deep = i % 3 === 0;
        return { duration_min: rd(Math.max(0.5, (deep ? 24 : 6) + (deep ? 6 : 2.5) * normal(r)), 1), pages: rd(Math.max(1, (deep ? 18 : 5) + (deep ? 4 : 1.8) * normal(r))) };
      });
    },
  },
  box_metrics: {
    desc: '150 台盒子的带宽、延迟、丢包率、在线时长；box_id 是标识符',
    build(r) {
      const V = [['厂商A', 120, 35, 0.6, 22], ['厂商B', 80, 50, 1.4, 18], ['厂商C', 160, 60, 0.9, 12]];
      return Array.from({ length: 150 }, (_, i) => {
        const [vendor, bw, lat, loss, up] = V[i % 3];
        return {
          box_id: `box-${String(i + 1).padStart(4, '0')}`, vendor,
          bandwidth_mbps: rd(bw * (0.8 + 0.4 * r())), latency_ms: rd(lat * (0.8 + 0.4 * r())),
          loss_pct: rd(loss * (0.5 + r()), 2), uptime_h: rd(Math.min(24, up * (0.8 + 0.4 * r())), 1),
        };
      });
    },
  },
  wind_field: {
    desc: '12 × 8 网格上的风向（度）和风速（m/s），绕一个低压中心旋转',
    build(r) {
      const rows = [];
      for (let x = 0; x < 12; x++) {
        for (let y = 0; y < 8; y++) {
          const dx = x - 6.5;
          const dy = y - 3.5;
          const direction = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360 + 10 * normal(r)) % 360;
          rows.push({ east_km: x * 10, north_km: y * 10, direction: rd(direction), speed: rd(2 + 9 * Math.exp(-(dx * dx + dy * dy) / 30) + r(), 1) });
        }
      }
      return rows;
    },
  },
  user_overlap: {
    desc: '点播、直播、会员三类用户的规模和重叠（万人），交集用 & 连接',
    build: () => [
      ['点播', 820], ['直播', 460], ['会员', 210], ['点播&直播', 260], ['点播&会员', 170], ['直播&会员', 90], ['点播&直播&会员', 70],
    ].map(([set, users]) => ({ set, users })),
  },
  search_terms: {
    desc: '40 个搜索热词及搜索次数',
    build(r) {
      const T = ['带宽', '延迟', '卡顿', '盒子', '收益', '提现', '在线率', '丢包', '回源', '命中率', '节点', '流量', '上行', '下行', '路由器', 'NAT',
        '硬盘', '缓存', '调度', '直播', '点播', '高峰', '测速', '掉线', '重启', '固件', '升级', '绑定', '分成', '结算', '运营商', '宽带', 'IPv6', '端口', '温度',
        '功耗', '噪音', '风扇', '质保', '客服'];
      return T.map((term, i) => ({ term, count: rd(5000 * 0.9 ** i * (0.85 + 0.3 * r())) }));
    },
  },
  plan_quota: {
    desc: '两档套餐 90 天的带宽配额（TB），按档位调整',
    build() {
      const rows = [];
      for (let i = 0; i < 90; i += 3) {
        const date = new Date(Date.UTC(2026, 8, 1) + i * 86400e3).toISOString().slice(0, 10);
        rows.push({ date, plan: '标准版', quota_tb: i < 30 ? 100 : i < 60 ? 150 : 200 });
        rows.push({ date, plan: '基础版', quota_tb: i < 45 ? 60 : i < 75 ? 90 : 120 });
      }
      return rows;
    },
  },
  city_metrics: {
    desc: '12 个城市的用户数（万）、ARPU（元）和同比增长（%）',
    build: () => [
      ['上海', '华东', 171, 42, 6], ['北京', '华北', 140, 45, 4], ['深圳', '华南', 118, 39, 11], ['广州', '华南', 114, 33, 8],
      ['杭州', '华东', 93, 36, 14], ['成都', '西南', 78, 24, 19], ['重庆', '西南', 60, 21, 16], ['武汉', '华中', 54, 23, 12],
      ['南京', '华东', 50, 30, 7], ['西安', '西北', 42, 20, 15], ['长沙', '华中', 33, 22, 21], ['天津', '华北', 31, 27, 2],
    ].map(([city, region, users_w, arpu, growth]) => ({ city, region, users_w, arpu, growth })),
  },
  error_codes: {
    desc: '15 种错误码的发生次数，少数几种占了大部分',
    build: () => ['E1001', 'E2003', 'E1007', 'E3010', 'E2011', 'E4002', 'E1015', 'E3001', 'E5004', 'E2020', 'E4013', 'E1030', 'E5001', 'E3022', 'E6000']
      .map((code, i) => ({ code, count: Math.round(5200 * 0.62 ** i + 40) })),
  },
  dau_forecast: {
    desc: '未来 45 天 DAU 预测（万）及 80% 预测区间，越往后越宽',
    build(r) {
      return Array.from({ length: 45 }, (_, i) => {
        const f = 210 + 0.6 * i + 8 * Math.sin(i / 3.5) + 2 * normal(r);
        const w = 4 + 0.45 * i;
        return { date: new Date(Date.UTC(2026, 11, 25) + i * 86400e3).toISOString().slice(0, 10), forecast: rd(f, 1), low: rd(f - w, 1), high: rd(f + w, 1) };
      });
    },
  },
  vendor_bandwidth_yoy: {
    desc: '8 家厂商 2025 和 2026 年的日均带宽（Tbps）',
    build: () => [
      ['qny', 18.2, 21.5], ['wx', 14.1, 12.3], ['ppio', 9.6, 11.8], ['jd', 6.2, 7.9], ['jk', 4.8, 3.6], ['ppio-zj', 3.1, 4.4], ['xd', 2.4, 2.1], ['bili', 1.2, 2.6],
    ].flatMap(([vendor, a, b]) => [{ vendor, year: '2025', bandwidth_tbps: a }, { vendor, year: '2026', bandwidth_tbps: b }]),
  },
  app_downloads_weekly: {
    desc: '6 个应用 10 周的下载量（万），排名交替变化',
    build(r) {
      const A = [['应用A', 120, -2.5], ['应用B', 110, 1.5], ['应用C', 100, 4], ['应用D', 95, -1], ['应用E', 80, 5], ['应用F', 75, 0.5]];
      const rows = [];
      for (let w = 0; w < 10; w++) {
        const date = new Date(Date.UTC(2026, 9, 5) + w * 7 * 86400e3).toISOString().slice(0, 10);
        for (const [app, base, g] of A) rows.push({ week: date, app, downloads: rd(base + g * w + 6 * normal(r), 1) });
      }
      return rows;
    },
  },
  daily_active: {
    desc: '20 周的每日活跃用户（万），周末高、国庆长假明显更高',
    build(r) {
      return Array.from({ length: 140 }, (_, i) => {
        const t = Date.UTC(2026, 7, 3) + i * 86400e3; // 2026-08-03 是周一
        const d = new Date(t);
        const wd = d.getUTCDay();
        const holiday = d.getUTCMonth() === 9 && d.getUTCDate() <= 7;
        const v = 120 * (wd === 0 || wd === 6 ? 1.25 : 1) * (holiday ? 1.45 : 1) * (1 + 0.001 * i) * (0.95 + 0.1 * r());
        return { date: d.toISOString().slice(0, 10), active: rd(v, 1) };
      });
    },
  },
  release_plan: {
    desc: '一个版本的 8 项任务、负责组和起止日期',
    build: () => [
      ['需求评审', '产品', '2026-11-02', '2026-11-04'], ['方案设计', '后端', '2026-11-05', '2026-11-11'], ['接口开发', '后端', '2026-11-10', '2026-11-25'],
      ['页面开发', '前端', '2026-11-12', '2026-11-27'], ['联调', '前端', '2026-11-26', '2026-12-03'], ['测试', '测试', '2026-12-01', '2026-12-10'],
      ['灰度', '运维', '2026-12-11', '2026-12-15'], ['全量上线', '运维', '2026-12-16', '2026-12-16'],
    ].map(([task, team, start, end]) => ({ task, team, start, end })),
  },
  // —— 地理图表示例 ——
  province_users: {
    desc: '各省用户数（万人），沿海高、西部低；台湾、港澳没有数据',
    build(r) {
      const P = [['广东省', 980], ['江苏省', 720], ['山东省', 650], ['浙江省', 640], ['河南省', 560], ['四川省', 520], ['湖北省', 410], ['福建省', 380],
        ['湖南省', 370], ['上海市', 360], ['北京市', 340], ['河北省', 330], ['安徽省', 320], ['陕西省', 260], ['辽宁省', 250], ['江西省', 240],
        ['重庆市', 230], ['广西壮族自治区', 220], ['云南省', 200], ['山西省', 180], ['天津市', 160], ['贵州省', 150], ['黑龙江省', 140],
        ['吉林省', 110], ['内蒙古自治区', 100], ['新疆维吾尔自治区', 90], ['甘肃省', 80], ['海南省', 60], ['宁夏回族自治区', 30], ['青海省', 25], ['西藏自治区', 12]];
      return P.map(([province, v]) => ({ province, users: rd(v * (0.9 + 0.2 * r()), 1) }));
    },
  },
  province_quarterly: {
    desc: '各省盒子数，2026 Q1 ~ Q4；西部省份逐季增长更快',
    build(r) {
      const P = ['广东', '江苏', '山东', '浙江', '河南', '四川', '湖北', '福建', '湖南', '上海', '北京', '河北', '安徽', '陕西', '辽宁', '江西', '重庆', '广西', '云南',
        '山西', '天津', '贵州', '黑龙江', '吉林', '内蒙古', '新疆', '甘肃', '海南', '宁夏', '青海', '西藏'];
      const rows = [];
      P.forEach((province, k) => {
        const base = 5000 / (1 + k * 0.35);
        const g = k > 15 ? 0.35 : 0.08;
        ['2026Q1', '2026Q2', '2026Q3', '2026Q4'].forEach((quarter, q) => rows.push({ quarter, province, boxes: Math.round(base * (1 + g * q) * (0.92 + 0.16 * r())) }));
      });
      return rows;
    },
  },
  country_traffic: {
    desc: '各国访问量（万次），中文、英文名和 ISO 代码混用',
    build(r) {
      const C = [['中国', 9800], ['United States', 2100], ['日本', 1600], ['KOR', 900], ['印度', 1200], ['德国', 700], ['United Kingdom', 650], ['法国', 520], ['巴西', 610],
        ['俄罗斯', 480], ['加拿大', 400], ['澳大利亚', 380], ['印度尼西亚', 560], ['越南', 450], ['泰国', 420], ['马来西亚', 330], ['新加坡', 300], ['菲律宾', 360],
        ['墨西哥', 340], ['西班牙', 280], ['意大利', 300], ['土耳其', 240], ['沙特阿拉伯', 180], ['埃及', 150], ['南非', 120], ['尼日利亚', 110], ['阿根廷', 160], ['哈萨克斯坦', 90], ['ZA', 40]];
      return C.map(([country, v]) => ({ country, visits: rd(v * (0.9 + 0.2 * r()), 0) }));
    },
  },
  box_locations: {
    desc: '4000 台盒子的经纬度，集中在几个城市群；厂商 4 家',
    build(r) {
      const H = [[121.47, 31.23, 0.18], [113.26, 23.13, 0.16], [116.4, 39.9, 0.12], [104.07, 30.66, 0.09], [114.31, 30.59, 0.07], [108.94, 34.34, 0.05],
        [120.15, 30.27, 0.08], [118.8, 32.06, 0.06], [106.55, 29.56, 0.05], [117.2, 39.12, 0.04], [126.64, 45.76, 0.03], [87.62, 43.83, 0.02], [102.71, 25.04, 0.05]];
      const V = ['qny', 'wx', 'ppio', 'jd'];
      const rows = [];
      for (let i = 0; i < 4000; i++) {
        let u = r(); let h = H[0];
        for (const c of H) { if (u < c[2]) { h = c; break; } u -= c[2]; }
        const s = 0.35 + 0.9 * r();
        rows.push({ lon: rd(h[0] + normal(r) * s, 3), lat: rd(h[1] + normal(r) * s * 0.75, 3), vendor: V[Math.floor(r() ** 1.6 * 4)], upload_mbps: rd(20 + 80 * r(), 1) });
      }
      return rows;
    },
  },
  city_requests: {
    desc: '30 个城市的请求量（万次）与所属大区',
    build(r) {
      const C = [['上海', 860, '华东'], ['北京', 820, '华北'], ['深圳', 700, '华南'], ['广州', 660, '华南'], ['成都', 480, '西南'], ['杭州', 470, '华东'], ['重庆', 420, '西南'],
        ['武汉', 400, '华中'], ['西安', 330, '西北'], ['南京', 360, '华东'], ['天津', 280, '华北'], ['苏州', 300, '华东'], ['郑州', 260, '华中'], ['长沙', 250, '华中'],
        ['沈阳', 190, '东北'], ['青岛', 200, '华北'], ['昆明', 170, '西南'], ['哈尔滨', 160, '东北'], ['大连', 150, '东北'], ['厦门', 160, '华南'], ['合肥', 210, '华东'],
        ['福州', 170, '华南'], ['济南', 180, '华北'], ['南宁', 130, '华南'], ['贵阳', 120, '西南'], ['兰州', 80, '西北'], ['乌鲁木齐', 70, '西北'], ['呼和浩特', 60, '华北'], ['拉萨', 15, '西南'], ['海口', 60, '华南']];
      return C.map(([city, v, region]) => ({ city, region, requests: rd(v * (0.9 + 0.2 * r()), 1) }));
    },
  },
  od_requests: {
    desc: '跨城调度请求：源城市 → 目标城市，按天明细',
    build(r) {
      const hubs = ['上海', '北京', '广州', '成都', '武汉'];
      const cities = ['南京', '杭州', '深圳', '重庆', '西安', '郑州', '长沙', '沈阳', '昆明', '乌鲁木齐', '哈尔滨', '福州', '济南'];
      const rows = [];
      for (let d = 1; d <= 7; d++) {
        for (const s of hubs) for (const t of [...hubs, ...cities]) {
          if (s === t || r() < 0.55) continue;
          rows.push({ date: `2026-12-${p2(d)}`, src_city: s, dst_city: t, requests: Math.round(200 + 2000 * r() ** 2) });
        }
      }
      return rows;
    },
  },
  world_routes: {
    desc: '国际回源链路：中国到各国的流量（Gbps）',
    build(r) {
      const T = ['美国', '日本', '德国', '新加坡', '英国', '巴西', '澳大利亚', '印度', '俄罗斯', '南非', '加拿大', '法国', '韩国', '阿拉伯联合酋长国'];
      return T.map((to, i) => ({ from: '中国', to, gbps: rd((40 / (1 + i * 0.5)) * (0.8 + 0.4 * r()), 1) }));
    },
  },
  vehicle_tracks: {
    desc: '3 辆巡检车一天的 GPS 轨迹（上海，每 5 分钟一个点）',
    build(r) {
      const rows = [];
      [['沪A-01', 121.47, 31.23, 0.6], ['沪A-02', 121.38, 31.12, 2.2], ['沪A-03', 121.6, 31.3, 4.1]].forEach(([id, lon0, lat0, a0]) => {
        let lon = lon0, lat = lat0, a = a0;
        for (let k = 0; k < 96; k++) {
          a += (r() - 0.5) * 0.7;
          lon += Math.cos(a) * 0.006; lat += Math.sin(a) * 0.005;
          const m = 8 * 60 + k * 5;
          rows.push({ vehicle: id, time: `2026-12-23 ${p2(Math.floor(m / 60))}:${p2(m % 60)}`, lon: rd(lon, 5), lat: rd(lat, 5) });
        }
      });
      return rows;
    },
  },
};

const cell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function generate() {
  mkdirSync(DATA_DIR, { recursive: true });
  const out = {};
  Object.entries(DATASETS).forEach(([name, d], i) => {
    const rows = d.build(rng(1000 + i * 7919));
    const cols = Object.keys(rows[0]);
    const text = [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
    out[name] = join(DATA_DIR, `${name}.csv`);
    // 原子写入：先写本进程临时文件再 rename，避免并发测试进程读到写了一半的文件
    const tmp = `${out[name]}.tmp-${process.pid}`;
    writeFileSync(tmp, text);
    renameSync(tmp, out[name]);
  });
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = generate();
  console.error(`examples/data：${Object.keys(out).length} 份数据`);
}
