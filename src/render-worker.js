#!/usr/bin/env node
// 渲染子进程：stdin 读 { g2, file }，用 g2-ssr 画 PNG 写到 file，结果以一行 JSON 写到 stdout：
//   { ok: true, bytes }  或  { ok: false, error }
// g2-ssr 个别异常会让进程直接被带走，所以每次渲染单独起一个子进程；超时 / 崩溃由父进程（render.js）处理。
import { renderPngNow } from './ssr.js';

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { input += c; });
process.stdin.on('end', async () => {
  let out;
  let code = 0;
  try {
    const { g2, file } = JSON.parse(input);
    const buf = await renderPngNow(g2, file);
    out = { ok: true, bytes: buf.length };
  } catch (e) {
    out = { ok: false, error: String(e?.message ?? e) };
    code = 1;
  }
  process.stdout.write(JSON.stringify(out), () => process.exit(code));
});
