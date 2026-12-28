#!/usr/bin/env node
// 基础版 CLI：HTML-only、零原生依赖（不需要 canvas）、本地 path/data、无 L7/dashboard/远程 URL。
import { runCli } from './cli.js';

await runCli('basic');
