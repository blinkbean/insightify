#!/usr/bin/env node
// HTTP MCP Server：Streamable HTTP transport（有状态：每个会话独立一个 McpServer）。
// 远程模式下禁用本地 path 读取（防远程读写本机文件），数据走 url / data。
import { randomUUID } from 'node:crypto';
import { createServer } from './mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';

process.env.CHART_HTTP_MODE = '1';

const PORT = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 3000;
const HOST = process.env.HOST ?? '127.0.0.1';
const allowedHosts = (process.env.CHART_HTTP_ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const app = createMcpExpressApp({ host: HOST, allowedHosts: allowedHosts.length ? allowedHosts : undefined });

// 会话表：sessionId -> transport
const sessions = new Map();

app.get('/healthz', (_req, res) => res.json({ status: 'ok', sessions: sessions.size }));

app.post('/mcp', async (req, res) => {
  try {
    const sid = req.headers['mcp-session-id'];
    if (sid) {
      const transport = sessions.get(sid);
      if (!transport) return res.status(404).json(rpcError(-32001, '未知会话，请重新初始化'));
      return await transport.handleRequest(req, res, req.body);
    }
    // 初始化：为新会话创建独立 server + transport
    let server;
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id) => { sessions.set(id, transport); },
    });
    transport.onclose = () => { if (transport.sessionId) sessions.delete(transport.sessionId); };
    server = createServer();
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error('[http] POST /mcp error:', e);
    if (!res.headersSent) res.status(500).json(rpcError(-32603, `内部错误：${e.message}`));
  }
});

// GET 用于服务端到客户端的 SSE 流（需要有效会话）
const handleSse = async (req, res) => {
  const sid = req.headers['mcp-session-id'];
  const transport = sid ? sessions.get(sid) : undefined;
  if (!transport) return res.status(400).json(rpcError(-32000, '缺少或无效的 mcp-session-id'));
  await transport.handleRequest(req, res);
};
app.get('/mcp', handleSse);

// DELETE 终止会话
app.delete('/mcp', async (req, res) => {
  const sid = req.headers['mcp-session-id'];
  const transport = sid ? sessions.get(sid) : undefined;
  if (!transport) return res.status(404).json(rpcError(-32001, '未知会话'));
  await transport.handleRequest(req, res);
  if (sid) sessions.delete(sid);
});

function rpcError(code, message) {
  return { jsonrpc: '2.0', error: { code, message }, id: null };
}

const httpServer = app.listen(PORT, HOST, () => {
  console.error(`insightify MCP server ready (http) http://${HOST}:${PORT}/mcp  health: /healthz`);
});

// 优雅退出
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.error(`[http] ${sig}, shutting down…`);
    for (const t of sessions.values()) { try { t.close(); } catch { /* ignore */ } }
    sessions.clear();
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
