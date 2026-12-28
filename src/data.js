// 读取本地数据文件：.csv / .tsv / .json / .jsonl；内联对象数组；或远程 URL（服务端拉取）。
import { readFileSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { assertAllowed } from './paths.js';

const MAX_BYTES = 200 * 1024 * 1024;
const URL_TIMEOUT_MS = Number(process.env.CHART_URL_TIMEOUT_MS) > 0 ? Number(process.env.CHART_URL_TIMEOUT_MS) : 30000;

export function loadRows({ path, data, url } = {}) {
  if (Array.isArray(data)) {
    if (data.some((r) => r === null || typeof r !== 'object' || Array.isArray(r))) {
      throw new Error('data 必须是对象数组，例如 [{"time":"2026-12-01","value":1}]');
    }
    return { rows: data, source: 'inline' };
  }
  if (url) return loadRemote(url);
  if (!path) throw new Error('需要提供 path（本地数据文件）、url（远程数据）或 data（对象数组）');
  if (process.env.CHART_HTTP_MODE === '1') {
    throw new Error('HTTP 模式已禁用本地 path 读取（防止远程读写本机文件）；请改用 url 或 data');
  }
  const abs = assertAllowed(path, '数据文件');
  const size = statSync(abs).size;
  if (size > MAX_BYTES) throw new Error(`文件 ${(size / 1048576).toFixed(0)}MB，超过 200MB 上限，请先聚合或抽样`);
  const text = readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  return { rows: parseText(text, extname(abs).toLowerCase()), source: abs };
}

export async function loadRemote(url) {
  const target = assertFetchableUrl(url);
  if (process.env.CHART_ALLOW_URL === '0') throw new Error('远程 URL 输入已通过环境变量 CHART_ALLOW_URL=0 关闭');

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), URL_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(target, { signal: ac.signal, redirect: 'follow' });
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`拉取远程数据超时（${URL_TIMEOUT_MS} 毫秒）：${target}`);
    throw new Error(`拉取远程数据失败：${e.message}`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`拉取远程数据失败：HTTP ${res.status} ${res.statusText}（${target}）`);

  // 重定向后再次校验最终地址，防止跳到内网
  assertFetchableUrl(res.url || target);

  const len = Number(res.headers.get('content-length'));
  if (len && len > MAX_BYTES) throw new Error(`远程数据 ${(len / 1048576).toFixed(0)}MB，超过 200MB 上限，请先聚合或抽样`);

  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BYTES) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new Error(`远程数据超过 200MB 上限，请先聚合或抽样`);
    }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '');
  const ext = pickExt(target, res.headers.get('content-type') ?? '');
  return { rows: parseText(text, ext), source: target };
}

// 只允许 http(s)，并默认拦截内网 / 回环 / 链路本地地址，防止 SSRF；必要时用 CHART_ALLOWED_HOSTS 放行。
export function assertFetchableUrl(input) {
  let u;
  try { u = new URL(input); } catch { throw new Error(`不是合法的 URL：${input}`); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`只支持 http/https URL，收到 ${u.protocol}`);
  const host = u.hostname.toLowerCase();
  const allowed = (process.env.CHART_ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.includes(host)) return u.toString();
  if (isPrivateHost(host)) {
    throw new Error(`拒绝访问内网 / 回环地址 ${host}（防 SSRF）。如确需访问，把主机名加入环境变量 CHART_ALLOWED_HOSTS`);
  }
  return u.toString();
}

export function isPrivateHost(host) {
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  // IPv6
  if (host.includes(':')) {
    const h = host.replace(/^\[|\]$/g, '');
    if (h === '::1' || h === '::') return true;
    if (/^f[cd][0-9a-f]{2}:/i.test(h)) return true; // fc00::/7
    if (/^fe[89ab][0-9a-f]:/i.test(h)) return true; // fe80::/10
    const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) return isPrivateHost(mapped[1]);
    return false;
  }
  // IPv4
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false; // 域名，交给 DNS 解析后再判断；这里不做解析
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 192 && b === 0) return true;
  return false;
}

function pickExt(u, contentType) {
  const e = extname(new URL(u).pathname).toLowerCase();
  if (['.csv', '.tsv', '.json', '.jsonl', '.ndjson'].includes(e)) return e;
  const ct = contentType.toLowerCase();
  if (ct.includes('json')) return '.json';
  if (ct.includes('tab-separated')) return '.tsv';
  return '.csv';
}

function parseText(text, ext) {
  if (ext === '.json') {
    const j = JSON.parse(text);
    const rows = Array.isArray(j) ? j : j?.data ?? j?.rows;
    if (!Array.isArray(rows)) throw new Error('JSON 需要是数组，或 {data: [...]} / {rows: [...]}');
    return rows;
  }
  if (ext === '.jsonl' || ext === '.ndjson') {
    return text.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
  }
  if (ext === '.tsv') return parseDelimited(text, '\t');
  if (ext === '.csv') return parseDelimited(text, ',');
  throw new Error(`不支持的文件类型 ${ext}，支持 .csv .tsv .json .jsonl`);
}

// RFC 4180 风格：支持引号包裹、引号内换行和 "" 转义。空单元格读成 null。
export function parseDelimited(text, sep = ',') {
  const records = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      records.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); records.push(row); }

  const header = (records.shift() ?? []).map((h, j) => h.trim() || `col_${j + 1}`);
  return records
    .filter((r) => !(r.length === 1 && r[0].trim() === ''))
    .map((r) => Object.fromEntries(header.map((h, j) => [h, r[j] === undefined || r[j] === '' ? null : r[j]])));
}
