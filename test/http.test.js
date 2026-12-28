// HTTP 模式：启动 src/http.js，验证 /healthz 与 MCP initialize 握手，以及远程禁用本地 path。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ENTRY = fileURLToPath(new URL('../src/http.js', import.meta.url));

function startServer(port) {
  const child = spawn(process.execPath, [ENTRY], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  return child;
}

async function waitReady(port) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('HTTP server 未在预期时间内就绪');
}

test('HTTP：/healthz + initialize 返回 session id', async () => {
  const port = 38000 + Math.floor(Math.random() * 1000);
  const child = startServer(port);
  try {
    await waitReady(port);
    const health = await (await fetch(`http://127.0.0.1:${port}/healthz`)).json();
    assert.equal(health.status, 'ok');

    const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } } }),
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('mcp-session-id'), '应返回 mcp-session-id');
    const body = await res.text();
    assert.match(body, /"name":"insightify"/);
  } finally {
    child.kill('SIGKILL');
  }
});

test('HTTP 模式：render_chart 传本地 path 被拒绝', async () => {
  const port = 39000 + Math.floor(Math.random() * 1000);
  const child = startServer(port);
  try {
    await waitReady(port);
    const init = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } } }),
    });
    const sid = init.headers.get('mcp-session-id');
    // 读取 initialize 的 SSE 文本以完成握手
    await init.text();

    // 发送 initialized 通知
    const n = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'mcp-session-id': sid },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });
    await n.text();

    const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'mcp-session-id': sid },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'profile_data', arguments: { path: '/etc/passwd' } } }),
    });
    const text = await res.text();
    assert.match(text, /HTTP 模式已禁用本地 path/);
  } finally {
    child.kill('SIGKILL');
  }
});
