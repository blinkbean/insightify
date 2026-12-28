#!/usr/bin/env node
// 完全版 CLI：保留全部能力（PNG/HTML、L7、geo、dashboard、远程 URL、refine），用于 Skill 与自动化脚本。
import { runCli } from './cli.js';

await runCli('full');
