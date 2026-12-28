// 远程 URL 输入：SSRF 防护、允许列表、解析与端到端画像。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { isPrivateHost, assertFetchableUrl, loadRemote } from '../src/data.js';
import { profileTool } from '../src/core.js';

const CSV = 'city,users\n北京,120\n上海,90\n广州,60\n';

async function serve(handler) {
  const srv = createServer(handler);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => srv.close(r)) };
}

test('isPrivateHost：内网/回环/链路本地', () => {
  for (const h of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.1.1', '100.64.0.1', 'localhost', '::1', 'fc00::1', 'fe80::1', '[::1]']) {
    assert.equal(isPrivateHost(h), true, h);
  }
  for (const h of ['8.8.8.8', '1.1.1.1', 'example.com']) {
    assert.equal(isPrivateHost(h), false, h);
  }
});

test('assertFetchableUrl：拦截私网、非 http(s)，放行公网', () => {
  assert.throws(() => assertFetchableUrl('http://127.0.0.1/x.csv'), /内网|回环/);
  assert.throws(() => assertFetchableUrl('ftp://example.com/x.csv'), /只支持 http\/https/);
  assert.throws(() => assertFetchableUrl('not a url'), /不是合法的 URL/);
  assert.equal(assertFetchableUrl('https://example.com/data.csv'), 'https://example.com/data.csv');
});

test('loadRemote + 允许列表：拉取 CSV 并解析', async () => {
  const srv = await serve((_req, res) => { res.setHeader('content-type', 'text/csv'); res.end(CSV); });
  const prev = process.env.CHART_ALLOWED_HOSTS;
  try {
    process.env.CHART_ALLOWED_HOSTS = '127.0.0.1';
    // 允许列表放行后不再被 SSRF 拦截
    assertFetchableUrl(`${srv.url}/data.csv`);
    const { rows, source } = await loadRemote(`${srv.url}/data.csv`);
    assert.equal(rows.length, 3);
    assert.equal(rows[0].city, '北京');
    assert.equal(source, `${srv.url}/data.csv`);

    const prof = await profileTool({ url: `${srv.url}/data.csv` });
    const f = Object.fromEntries(prof.fields.map((x) => [x.name, x]));
    assert.equal(f.city.role, 'dimension');
    assert.equal(f.users.role, 'measure');
  } finally {
    if (prev === undefined) delete process.env.CHART_ALLOWED_HOSTS; else process.env.CHART_ALLOWED_HOSTS = prev;
    await srv.close();
  }
});

test('CHART_ALLOW_URL=0 时完全关闭远程 URL', async () => {
  const prevAllow = process.env.CHART_ALLOWED_HOSTS;
  const prevOff = process.env.CHART_ALLOW_URL;
  process.env.CHART_ALLOWED_HOSTS = '127.0.0.1';
  process.env.CHART_ALLOW_URL = '0';
  try {
    await assert.rejects(loadRemote('http://127.0.0.1/whatever.csv'), /CHART_ALLOW_URL=0/);
  } finally {
    if (prevAllow === undefined) delete process.env.CHART_ALLOWED_HOSTS; else process.env.CHART_ALLOWED_HOSTS = prevAllow;
    if (prevOff === undefined) delete process.env.CHART_ALLOW_URL; else process.env.CHART_ALLOW_URL = prevOff;
  }
});

test('loadRemote：非 200 报错', async () => {
  const srv = await serve((_req, res) => { res.statusCode = 500; res.end('boom'); });
  const prev = process.env.CHART_ALLOWED_HOSTS;
  process.env.CHART_ALLOWED_HOSTS = '127.0.0.1';
  try {
    await assert.rejects(loadRemote(`${srv.url}/x.csv`), /HTTP 500/);
  } finally {
    if (prev === undefined) delete process.env.CHART_ALLOWED_HOSTS; else process.env.CHART_ALLOWED_HOSTS = prev;
    await srv.close();
  }
});
