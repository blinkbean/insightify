#!/usr/bin/env node
// 本地 MCP Server（stdio）。所有数据和渲染都在本机，不访问网络（远程 url 需显式开启）。
// stdout 是 MCP 协议通道，任何日志都必须写 stderr。
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './mcp.js';

console.log = (...a) => console.error(...a);
console.info = console.log;

const server = createServer();
await server.connect(new StdioServerTransport());
console.error('insightify MCP server ready (stdio)');
