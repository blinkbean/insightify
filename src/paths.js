// 路径白名单：数据文件（path）只能读白名单目录里的文件，输出目录（outDir / CHART_OUT_DIR）只能写白名单目录里的。
// 防止 spec 被注入（或被诱导）后读写本机任意文件（如 ~/.ssh、/etc）。
// 默认允许：项目目录、进程当前目录、CHART_OUT_DIR；其他目录用环境变量 CHART_ALLOWED_DIRS 追加
// （多个目录用系统路径分隔符：macOS / Linux 是 ":"，Windows 是 ";"）。想不限制就设成 "/"。
import { existsSync, realpathSync } from 'node:fs';
import { basename, delimiter, dirname, join, resolve, sep } from 'node:path';
import { ROOT } from './theme.js';

// 路径可能还不存在（比如还没创建的输出目录）：找到最近一个存在的上级目录求真实路径，再接回剩下的部分。
// 这样白名单里的符号链接指到外面也会被挡住。
function canonical(p) {
  let cur = resolve(p);
  const rest = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    rest.unshift(basename(cur));
    cur = parent;
  }
  let real = cur;
  try { real = realpathSync(cur); } catch { /* 读不到真实路径就按原路径比较 */ }
  return rest.length ? join(real, ...rest) : real;
}

export function allowedDirs() {
  const extra = (process.env.CHART_ALLOWED_DIRS ?? '').split(delimiter).map((s) => s.trim()).filter(Boolean);
  const dirs = [ROOT, process.cwd(), process.env.CHART_OUT_DIR, ...extra].filter(Boolean).map(canonical);
  return [...new Set(dirs)];
}

export function isAllowed(p) {
  const c = canonical(p);
  return allowedDirs().some((d) => c === d || c.startsWith(d.endsWith(sep) ? d : d + sep));
}

export function assertAllowed(p, what = '路径') {
  if (!isAllowed(p)) {
    throw new Error(`${what} ${resolve(p)} 不在允许的目录里。当前允许：${allowedDirs().join(delimiter)}。要访问其他目录，用环境变量 CHART_ALLOWED_DIRS 追加（多个目录用 ${delimiter} 分隔）`);
  }
  return resolve(p);
}
