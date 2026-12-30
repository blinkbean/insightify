#!/bin/bash
# 一键接入 insightify：装依赖 + 注册到 Claude Code / Claude Desktop
# 用法：bash setup.sh   （可带 --dry-run / --out-dir / --allowed 等参数，见 scripts/setup.mjs）
# 只需 HTML、跳过原生可选依赖时：npm install --omit=optional && node scripts/setup.mjs --skip-install
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "没有找到 Node.js。请先安装 Node 20 或更新版本（https://nodejs.org/），然后再运行：bash setup.sh"
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "首次运行，安装依赖（需要联网，大约 1 分钟）…"
  npm install
fi
node scripts/setup.mjs "$@"
