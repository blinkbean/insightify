#!/usr/bin/env node
// 生成预览页用的示例数据（合成数据，固定随机种子，每次结果相同），写到 examples/data/*.csv。
// 所有数据集均为中性、虚构的公开领域场景（图书馆、咖啡店、课程、气象、共享单车、果园等），
// 不对应任何真实业务。每种图表都有一份贴合它的数据。用法：node scripts/gen-examples.js
import { mkdirSync, writeFileSync, renameSync, readdirSync, rmSync } from 'node:fs';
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
  library_hours: {
    desc: '图书馆三个楼层一天 24 小时的入馆人次，下午高峰在 16 点',
    build(r) {
      const rows = [];
      for (let h = 0; h < 24; h++) {
        for (const [floor, base] of [['一楼借阅区', 120], ['二楼自习区', 90], ['三楼活动区', 75]]) {
          const shape = 0.3 + 0.7 * Math.exp(-((h - 16) ** 2) / 14) + 0.18 * Math.exp(-((h - 10) ** 2) / 6);
          rows.push({ time: `2026-12-21 ${p2(h)}:00`, floor, visitors: rd(base * shape * (0.95 + 0.1 * r()), 1) });
        }
      }
      return rows;
    },
  },
  monthly_sales: {
    desc: '咖啡店四类饮品 12 个月的销量（杯）',
    build(r) {
      const rows = [];
      for (let m = 1; m <= 12; m++) {
        for (const [drink, base] of [['咖啡', 800], ['茶饮', 420], ['果汁', 260], ['烘焙', 120]]) {
          const season = 1 + 0.12 * Math.sin(((m - 4) / 12) * 2 * Math.PI);
          rows.push({ month: `2026-${p2(m)}`, drink, cups: rd(base * (1 + 0.03 * m) * season * (0.95 + 0.1 * r())) });
        }
      }
      return rows;
    },
  },
  courses_daily: {
    desc: '五门课程 30 天的学习人数，量级相差两千多倍',
    build(r) {
      const rows = [];
      const C = [['数学', 200_000, 0.002], ['英语', 32_000, 0.006], ['绘画', 4_800, -0.004], ['音乐', 750, 0.01], ['手工', 90, 0.015]];
      for (let i = 0; i < 30; i++) {
        const t = Date.UTC(2026, 10, 22) + i * 86400e3;
        const wd = new Date(t).getUTCDay();
        for (const [course, base, g] of C) {
          const weekend = wd === 0 || wd === 6 ? 1.08 : 1;
          rows.push({ date: new Date(t).toISOString().slice(0, 10), course, learners: rd(base * (1 + g * i) * weekend * (0.96 + 0.08 * r())) });
        }
      }
      return rows;
    },
  },
  quarterly_revenue: {
    desc: '三家书店四个季度的营收（万元）',
    build(r) {
      const rows = [];
      ['Q1', 'Q2', 'Q3', 'Q4'].forEach((q, i) => {
        for (const [store, base] of [['中心店', 420], ['滨江店', 310], ['大学城店', 260]]) {
          rows.push({ quarter: q, store, revenue: rd(base * (1 + 0.08 * i) * (0.92 + 0.16 * r())) });
        }
      });
      return rows;
    },
  },
  city_parks: {
    desc: '15 个城市公园年接待游客（万人次），文件里是乱序',
    build(r) {
      const C = ['上海', '北京', '深圳', '广州', '杭州', '成都', '重庆', '武汉', '南京', '西安', '苏州', '天津', '长沙', '郑州', '青岛'];
      return shuffle(C.map((city, i) => ({ city, visitors: rd(180 * 0.84 ** i * (0.9 + 0.2 * r()), 1) })), r);
    },
  },
  library_weekday: {
    desc: '一周七天各区域的入馆人次，周末活动区明显增加',
    build(r) {
      const rows = [];
      ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].forEach((d, i) => {
        const weekend = i >= 5;
        for (const [area, base, wk] of [['阅览室', 60, 1.2], ['自习室', 18, 1.7], ['借阅区', 12, 1.3], ['活动区', 10, 0.8]]) {
          rows.push({ weekday: d, area, visits: rd(base * (weekend ? wk : 1) * (0.93 + 0.14 * r()), 1) });
        }
      });
      return rows;
    },
  },
  reading_share: {
    desc: '图书馆四类藏书数量（册）',
    build: () => [{ category: '文学', books: 5800 }, { category: '科普', books: 3100 }, { category: '历史', books: 1600 }, { category: '艺术', books: 420 }],
  },
  visitor_sources: {
    desc: '8 个预约来源，donut 只保留前 5 个',
    build: () => [
      ['官网预约', 4200], ['小程序', 2100], ['公众号', 1500], ['学校团体', 900], ['社区组织', 650], ['旅行社', 380], ['媒体报道', 210], ['朋友推荐', 160],
    ].map(([source, visitors]) => ({ source, visitors })),
  },
  category_sales: {
    desc: '超市 4 个大类、20 个品类的销售额（万元）',
    build: () => {
      const G = {
        生鲜: [['蔬菜', 860], ['水果', 540], ['肉类', 210], ['水产', 180], ['蛋奶', 95]],
        粮油: [['大米', 510], ['食用油', 460], ['面粉', 420], ['调味品', 380], ['干货', 230]],
        日用: [['洗护', 390], ['纸品', 280], ['清洁', 260], ['厨具', 150], ['家居', 120]],
        零食: [['坚果', 310], ['饼干', 240], ['饮料', 170], ['糖果', 140], ['茶点', 90]],
      };
      return Object.entries(G).flatMap(([group, cs]) => cs.map(([category, sales]) => ({ group, category, sales })));
    },
  },
  profit_bridge: {
    desc: '咖啡店从上月结余到本月结余的增减项（万元）',
    build: () => [
      ['上月结余', 1200], ['新增营业收入', 320], ['原材料成本', -140], ['房租水电', -110], ['市场推广', -85], ['其他收入', 55],
    ].map(([item, amount]) => ({ item, amount })),
  },
  reading_time: {
    desc: '5 个班级各 400 名学生的每日阅读时长（分钟），右偏分布',
    build(r) {
      const rows = [];
      for (const [group, median] of [['一班', 25], ['二班', 30], ['三班', 28], ['四班', 38], ['五班', 45]]) {
        for (let i = 0; i < 400; i++) rows.push({ group, minutes: rd(median * Math.exp(0.45 * normal(r)), 1) });
      }
      return rows;
    },
  },
  book_sales: {
    desc: '300 本图书的定价与销量；book_id 是标识符，画像会识别为 id',
    build(r) {
      const rows = [];
      const C = [['小说', 45], ['科普', 68], ['童书', 35]];
      for (let i = 0; i < 300; i++) {
        const [category, mid] = C[i % 3];
        const price = rd(mid * Math.exp(0.5 * normal(r)), 1);
        rows.push({ book_id: `BK-${String(i + 1).padStart(4, '0')}`, category, price, copies: rd(40000 * price ** -0.8 * Math.exp(0.35 * normal(r))) });
      }
      return rows;
    },
  },
  cafe_activity: {
    desc: '一周 7 天 × 24 小时的咖啡馆客流',
    build(r) {
      const rows = [];
      ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].forEach((weekday, d) => {
        for (let hour = 0; hour < 24; hour++) {
          const base = 80 + 300 * Math.exp(-((hour - 10) ** 2) / 3) + 650 * Math.exp(-((hour - 15) ** 2) / 4) + (hour < 6 ? -50 : 0);
          const wk = d >= 5 ? 1 + 0.35 * Math.exp(-((hour - 14) ** 2) / 20) : 1;
          rows.push({ weekday, hour, visitors: rd(Math.max(20, base * wk * (0.92 + 0.16 * r()))) });
        }
      });
      return rows;
    },
  },
  cafe_scores: {
    desc: '三家咖啡馆在 6 个维度上的评分（0~100）',
    build: () => {
      const M = ['环境', '口味', '服务', '价格', '出餐速度', '位置'];
      const S = {
        街角咖啡: [92, 78, 85, 60, 74, 70],
        河畔咖啡: [75, 93, 68, 82, 66, 80],
        巷口咖啡: [68, 70, 90, 88, 85, 62],
      };
      return Object.entries(S).flatMap(([cafe, sc]) => sc.map((score, i) => ({ cafe, metric: M[i], score })));
    },
  },
  funnel: {
    desc: '课程从浏览到结课的六个阶段',
    build: () => [
      ['浏览课程', 100000], ['试听', 32000], ['报名', 18500], ['缴费', 6400], ['开课', 3100], ['结课', 2650],
    ].map(([stage, learners]) => ({ stage, learners })),
  },
  visitor_flow: {
    desc: '预约来源 → 展厅 → 去向的三级流向（每个节点流入等于流出）',
    build: () => [
      ['预约', '常设展厅', 420], ['预约', '特展厅', 180], ['现场', '常设展厅', 260], ['现场', '儿童区', 140], ['学校团体', '常设展厅', 90], ['学校团体', '特展厅', 80],
      ['常设展厅', '参观', 400], ['常设展厅', '参加活动', 200], ['常设展厅', '离开', 170], ['特展厅', '参观', 160], ['特展厅', '参加活动', 60], ['特展厅', '离开', 40], ['儿童区', '参加活动', 90], ['儿童区', '离开', 50],
    ].map(([source, target, visitors]) => ({ source, target, visitors })),
  },
  completion: {
    desc: '年度阅读目标完成率，一行一个百分比字符串',
    build: () => [{ completion: '76.8%' }],
  },
  monthly_revenue: {
    desc: '书店 12 个月的营收（万元）和环比增长率',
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
    desc: '合成价格指数 40 个交易日的开盘、收盘、最高、最低价',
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
  museum_hourly: {
    desc: '7 天每小时的入馆人次（千人次），每天下午高峰，周末更高',
    build(r) {
      const rows = [];
      for (let d = 0; d < 7; d++) {
        for (let h = 0; h < 24; h++) {
          const shape = 0.25 + Math.exp(-((h - 15) ** 2) / 10) + 0.4 * Math.exp(-((h - 11) ** 2) / 8);
          rows.push({ time: `2026-12-${p2(14 + d)} ${p2(h)}:00`, visitors: rd(12 * shape * (d >= 5 ? 1.3 : 1) * (0.92 + 0.16 * r()), 1) });
        }
      }
      return rows;
    },
  },
  class_scores: {
    desc: '8 个班级教学方法调整前后的平均成绩（分）',
    build: () => [
      ['一班', 68, 81], ['二班', 75, 86], ['三班', 72, 84], ['四班', 81, 90], ['五班', 66, 74], ['六班', 79, 83], ['七班', 85, 87], ['八班', 61, 72],
    ].map(([group, before_score, after_score]) => ({ class: group, before_score, after_score })),
  },
  store_targets: {
    desc: '6 家门店的营收实际值、目标值和满刻度（万元）',
    build: () => [
      ['中心店', 1180, 1100, 1400], ['滨江店', 860, 950, 1200], ['大学城店', 990, 900, 1200], ['城西店', 520, 600, 800], ['城北店', 310, 400, 600], ['城南店', 280, 260, 400],
    ].map(([store, actual, target, full]) => ({ store, actual, target, full })),
  },
  orchard_weight: {
    desc: '三个品种各 80 个橙子的单果重量（克），其中一个品种呈双峰',
    build(r) {
      const rows = [];
      for (let i = 0; i < 80; i++) {
        rows.push({ variety: '品种A', weight_g: rd(Math.max(60, 180 + 22 * normal(r)), 1) });
        rows.push({ variety: '品种B', weight_g: rd(Math.max(60, (i % 2 ? 130 : 230) + 14 * normal(r)), 1) });
        rows.push({ variety: '品种C', weight_g: rd(Math.max(60, 150 * Math.exp(0.25 * normal(r))), 1) });
      }
      return rows;
    },
  },
  reading_sessions: {
    desc: '3000 次阅读会话的时长（分钟）和阅读页数，有两类读者',
    build(r) {
      return Array.from({ length: 3000 }, (_, i) => {
        const deep = i % 3 === 0;
        return { duration_min: rd(Math.max(0.5, (deep ? 24 : 6) + (deep ? 6 : 2.5) * normal(r)), 1), pages: rd(Math.max(1, (deep ? 18 : 5) + (deep ? 4 : 1.8) * normal(r))) };
      });
    },
  },
  orchard_samples: {
    desc: '150 个果园样点的甜度、酸度、单果重和含水率；sample_id 是标识符',
    build(r) {
      const V = [['品种A', 13.5, 3.2, 190, 84], ['品种B', 12.0, 4.1, 170, 82], ['品种C', 14.2, 2.8, 210, 86]];
      return Array.from({ length: 150 }, (_, i) => {
        const [variety, sugar, acid, weight, moist] = V[i % 3];
        return {
          sample_id: `sample-${String(i + 1).padStart(4, '0')}`, variety,
          sugar_pct: rd(sugar * (0.85 + 0.3 * r()), 1), acidity: rd(acid * (0.8 + 0.4 * r()), 2),
          weight_g: rd(weight * (0.8 + 0.4 * r()), 1), moisture_pct: rd(moist * (0.95 + 0.1 * r()), 1),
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
  course_overlap: {
    desc: '文学、编程、艺术三类选修课的学生规模和重叠（人），交集用 & 连接',
    build: () => [
      ['文学', 820], ['编程', 460], ['艺术', 210], ['文学&编程', 260], ['文学&艺术', 170], ['编程&艺术', 90], ['文学&编程&艺术', 70],
    ].map(([set, students]) => ({ set, students })),
  },
  library_keywords: {
    desc: '40 个馆藏检索热词及检索次数',
    build(r) {
      const T = ['小说', '历史', '科幻', '心理', '艺术', '传记', '哲学', '诗歌', '绘本', '科普',
        '地理', '天文', '数学', '物理', '化学', '生物', '医学', '经济', '管理', '法律',
        '教育', '语言', '写作', '设计', '摄影', '音乐', '电影', '旅行', '美食', '园艺',
        '手工', '养生', '运动', '亲子', '职场', '理财', '编程', '人工智能', '漫画', '建筑'];
      return T.map((term, i) => ({ term, count: rd(5000 * 0.9 ** i * (0.85 + 0.3 * r())) }));
    },
  },
  reading_quota: {
    desc: '图书馆两档借阅卡 90 天的借阅额度（本），按档位调整',
    build() {
      const rows = [];
      for (let i = 0; i < 90; i += 3) {
        const date = new Date(Date.UTC(2026, 8, 1) + i * 86400e3).toISOString().slice(0, 10);
        rows.push({ date, plan: '年度卡', quota_books: i < 30 ? 40 : i < 60 ? 60 : 80 });
        rows.push({ date, plan: '季度卡', quota_books: i < 45 ? 20 : i < 75 ? 30 : 40 });
      }
      return rows;
    },
  },
  city_green: {
    desc: '12 个城市的绿化率（%）、常住人口（万）和公园数量（个）',
    build: () => [
      ['上海', '华东', 39, 2487, 410], ['北京', '华北', 44, 2185, 520], ['深圳', '华南', 45, 1779, 360], ['广州', '华南', 43, 1882, 330],
      ['杭州', '华东', 42, 1252, 280], ['成都', '西南', 41, 2140, 260], ['重庆', '西南', 40, 3191, 240], ['武汉', '华中', 38, 1377, 210],
      ['南京', '华东', 45, 955, 190], ['西安', '西北', 36, 1308, 160], ['长沙', '华中', 42, 1051, 150], ['天津', '华北', 37, 1364, 140],
    ].map(([city, region, green_rate, population_w, parks]) => ({ city, region, green_rate, population_w, parks })),
  },
  complaints: {
    desc: '15 种场馆服务反馈问题的次数，少数几类占了大部分',
    build: () => ['排队等候', '座位不足', '标识不清', '空调温度', '噪音干扰', '开放时间', '卫生间卫生', '餐饮价格', '活动预约', '图书查找',
      '借阅流程', '停车不便', '无障碍设施', '服务态度', '环境卫生']
      .map((issue, i) => ({ issue, count: Math.round(5200 * 0.62 ** i + 40) })),
  },
  temp_forecast: {
    desc: '未来 45 天气温预测（℃）及 80% 预测区间，越往后越宽',
    build(r) {
      return Array.from({ length: 45 }, (_, i) => {
        const f = 12 + 0.15 * i + 3.5 * Math.sin(i / 3.5) + 1.2 * normal(r);
        const w = 1.5 + 0.12 * i;
        return { date: new Date(Date.UTC(2026, 11, 25) + i * 86400e3).toISOString().slice(0, 10), forecast: rd(f, 1), low: rd(f - w, 1), high: rd(f + w, 1) };
      });
    },
  },
  tea_brands: {
    desc: '8 家茶饮品牌 2025 和 2026 年的门店数（家）',
    build: () => [
      ['茶语', 1800, 2150], ['山野', 1410, 1230], ['轻杯', 960, 1180], ['云栖', 620, 790], ['一叶', 480, 360], ['青禾', 310, 440], ['暖集', 240, 210], ['慢煮', 120, 260],
    ].flatMap(([brand, a, b]) => [{ brand, year: '2025', stores: a }, { brand, year: '2026', stores: b }]),
  },
  library_rank: {
    desc: '6 本书 10 周的借阅量（册），排名交替变化',
    build(r) {
      const A = [['《星河》', 120, -2.5], ['《四季》', 110, 1.5], ['《山海》', 100, 4], ['《微光》', 95, -1], ['《长街》', 80, 5], ['《远山》', 75, 0.5]];
      const rows = [];
      for (let w = 0; w < 10; w++) {
        const date = new Date(Date.UTC(2026, 9, 5) + w * 7 * 86400e3).toISOString().slice(0, 10);
        for (const [book, base, g] of A) rows.push({ week: date, book, borrows: rd(base + g * w + 6 * normal(r), 1) });
      }
      return rows;
    },
  },
  museum_daily: {
    desc: '20 周的每日参观人数（千人次），周末高、国庆长假明显更高',
    build(r) {
      return Array.from({ length: 140 }, (_, i) => {
        const t = Date.UTC(2026, 7, 3) + i * 86400e3; // 2026-08-03 是周一
        const d = new Date(t);
        const wd = d.getUTCDay();
        const holiday = d.getUTCMonth() === 9 && d.getUTCDate() <= 7;
        const v = 12 * (wd === 0 || wd === 6 ? 1.25 : 1) * (holiday ? 1.45 : 1) * (1 + 0.001 * i) * (0.95 + 0.1 * r());
        return { date: d.toISOString().slice(0, 10), visitors: rd(v, 1) };
      });
    },
  },
  event_plan: {
    desc: '一场户外音乐节的 8 项筹备任务、负责组和起止日期',
    build: () => [
      ['场地确认', '策划', '2026-11-02', '2026-11-04'], ['海报设计', '设计', '2026-11-05', '2026-11-11'], ['嘉宾邀请', '运营', '2026-11-10', '2026-11-25'],
      ['物料采购', '后勤', '2026-11-12', '2026-11-27'], ['志愿者招募', '运营', '2026-11-26', '2026-12-03'], ['宣传推广', '运营', '2026-12-01', '2026-12-10'],
      ['现场彩排', '后勤', '2026-12-11', '2026-12-15'], ['活动执行', '策划', '2026-12-16', '2026-12-16'],
    ].map(([task, team, start, end]) => ({ task, team, start, end })),
  },
  // —— 地理图表示例 ——
  province_museums: {
    desc: '各省博物馆数量（家），东部沿海多、西部少；台湾、港澳没有数据',
    build(r) {
      const P = [['广东省', 980], ['江苏省', 720], ['山东省', 650], ['浙江省', 640], ['河南省', 560], ['四川省', 520], ['湖北省', 410], ['福建省', 380],
        ['湖南省', 370], ['上海市', 360], ['北京市', 340], ['河北省', 330], ['安徽省', 320], ['陕西省', 260], ['辽宁省', 250], ['江西省', 240],
        ['重庆市', 230], ['广西壮族自治区', 220], ['云南省', 200], ['山西省', 180], ['天津市', 160], ['贵州省', 150], ['黑龙江省', 140],
        ['吉林省', 110], ['内蒙古自治区', 100], ['新疆维吾尔自治区', 90], ['甘肃省', 80], ['海南省', 60], ['宁夏回族自治区', 30], ['青海省', 25], ['西藏自治区', 12]];
      return P.map(([province, v]) => ({ province, museums: rd(v * (0.9 + 0.2 * r()), 1) }));
    },
  },
  province_parks: {
    desc: '各省新建口袋公园数量，2026 Q1 ~ Q4；西部省份逐季增长更快',
    build(r) {
      const P = ['广东', '江苏', '山东', '浙江', '河南', '四川', '湖北', '福建', '湖南', '上海', '北京', '河北', '安徽', '陕西', '辽宁', '江西', '重庆', '广西', '云南',
        '山西', '天津', '贵州', '黑龙江', '吉林', '内蒙古', '新疆', '甘肃', '海南', '宁夏', '青海', '西藏'];
      const rows = [];
      P.forEach((province, k) => {
        const base = 500 / (1 + k * 0.35);
        const g = k > 15 ? 0.35 : 0.08;
        ['2026Q1', '2026Q2', '2026Q3', '2026Q4'].forEach((quarter, q) => rows.push({ quarter, province, parks: Math.round(base * (1 + g * q) * (0.92 + 0.16 * r())) }));
      });
      return rows;
    },
  },
  country_tourism: {
    desc: '各国入境游客人数（万人次），中文、英文名和 ISO 代码混用',
    build(r) {
      const C = [['中国', 9800], ['United States', 2100], ['日本', 1600], ['KOR', 900], ['印度', 1200], ['德国', 700], ['United Kingdom', 650], ['法国', 520], ['巴西', 610],
        ['俄罗斯', 480], ['加拿大', 400], ['澳大利亚', 380], ['印度尼西亚', 560], ['越南', 450], ['泰国', 420], ['马来西亚', 330], ['新加坡', 300], ['菲律宾', 360],
        ['墨西哥', 340], ['西班牙', 280], ['意大利', 300], ['土耳其', 240], ['沙特阿拉伯', 180], ['埃及', 150], ['南非', 120], ['尼日利亚', 110], ['阿根廷', 160], ['哈萨克斯坦', 90], ['ZA', 40]];
      return C.map(([country, v]) => ({ country, visitors: rd(v * (0.9 + 0.2 * r()), 0) }));
    },
  },
  bike_stations: {
    desc: '4000 个共享单车站点的经纬度，集中在几个城市群；4 个品牌',
    build(r) {
      const H = [[121.47, 31.23, 0.18], [113.26, 23.13, 0.16], [116.4, 39.9, 0.12], [104.07, 30.66, 0.09], [114.31, 30.59, 0.07], [108.94, 34.34, 0.05],
        [120.15, 30.27, 0.08], [118.8, 32.06, 0.06], [106.55, 29.56, 0.05], [117.2, 39.12, 0.04], [126.64, 45.76, 0.03], [87.62, 43.83, 0.02], [102.71, 25.04, 0.05]];
      const B = ['橙风', '青禾', '蓝鲸', '白羽'];
      const rows = [];
      for (let i = 0; i < 4000; i++) {
        let u = r(); let h = H[0];
        for (const c of H) { if (u < c[2]) { h = c; break; } u -= c[2]; }
        const s = 0.35 + 0.9 * r();
        rows.push({ lon: rd(h[0] + normal(r) * s, 3), lat: rd(h[1] + normal(r) * s * 0.75, 3), brand: B[Math.floor(r() ** 1.6 * 4)], bikes: rd(20 + 80 * r(), 1) });
      }
      return rows;
    },
  },
  city_rides: {
    desc: '30 个城市的共享单车骑行量（万次）与所属区域',
    build(r) {
      const C = [['上海', 860, '华东'], ['北京', 820, '华北'], ['深圳', 700, '华南'], ['广州', 660, '华南'], ['成都', 480, '西南'], ['杭州', 470, '华东'], ['重庆', 420, '西南'],
        ['武汉', 400, '华中'], ['西安', 330, '西北'], ['南京', 360, '华东'], ['天津', 280, '华北'], ['苏州', 300, '华东'], ['郑州', 260, '华中'], ['长沙', 250, '华中'],
        ['沈阳', 190, '东北'], ['青岛', 200, '华北'], ['昆明', 170, '西南'], ['哈尔滨', 160, '东北'], ['大连', 150, '东北'], ['厦门', 160, '华南'], ['合肥', 210, '华东'],
        ['福州', 170, '华南'], ['济南', 180, '华北'], ['南宁', 130, '华南'], ['贵阳', 120, '西南'], ['兰州', 80, '西北'], ['乌鲁木齐', 70, '西北'], ['呼和浩特', 60, '华北'], ['拉萨', 15, '西南'], ['海口', 60, '华南']];
      return C.map(([city, v, region]) => ({ city, region, rides: rd(v * (0.9 + 0.2 * r()), 1) }));
    },
  },
  city_trips: {
    desc: '跨城出行量：源城市 → 目标城市，按天明细',
    build(r) {
      const hubs = ['上海', '北京', '广州', '成都', '武汉'];
      const cities = ['南京', '杭州', '深圳', '重庆', '西安', '郑州', '长沙', '沈阳', '昆明', '乌鲁木齐', '哈尔滨', '福州', '济南'];
      const rows = [];
      for (let d = 1; d <= 7; d++) {
        for (const s of hubs) for (const t of [...hubs, ...cities]) {
          if (s === t || r() < 0.55) continue;
          rows.push({ date: `2026-12-${p2(d)}`, src_city: s, dst_city: t, trips: Math.round(200 + 2000 * r() ** 2) });
        }
      }
      return rows;
    },
  },
  world_flights: {
    desc: '国际航线：中国到各国的每周航班数（班）',
    build(r) {
      const T = ['美国', '日本', '德国', '新加坡', '英国', '巴西', '澳大利亚', '印度', '俄罗斯', '南非', '加拿大', '法国', '韩国', '阿拉伯联合酋长国'];
      return T.map((to, i) => ({ from: '中国', to, flights: rd((40 / (1 + i * 0.5)) * (0.8 + 0.4 * r()), 1) }));
    },
  },
  bike_tracks: {
    desc: '3 辆共享单车一天的骑行轨迹（杭州，每 5 分钟一个点）',
    build(r) {
      const rows = [];
      [['单车01', 120.15, 30.27, 0.6], ['单车02', 120.08, 30.20, 2.2], ['单车03', 120.22, 30.32, 4.1]].forEach(([id, lon0, lat0, a0]) => {
        let lon = lon0, lat = lat0, a = a0;
        for (let k = 0; k < 96; k++) {
          a += (r() - 0.5) * 0.7;
          lon += Math.cos(a) * 0.006; lat += Math.sin(a) * 0.005;
          const m = 8 * 60 + k * 5;
          rows.push({ bike: id, time: `2026-12-23 ${p2(Math.floor(m / 60))}:${p2(m % 60)}`, lon: rd(lon, 5), lat: rd(lat, 5) });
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
  // 清理旧数据集遗留的 CSV（避免已脱敏的旧文件残留）
  const keep = new Set(Object.keys(out).map((k) => `${k}.csv`));
  for (const f of readdirSync(DATA_DIR)) {
    if (f.endsWith('.csv') && !keep.has(f)) rmSync(join(DATA_DIR, f));
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = generate();
  console.error(`examples/data：${Object.keys(out).length} 份数据`);
}
