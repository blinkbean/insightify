#!/bin/bash
# 基础版一键接入：只需 Node 20+，不安装 canvas 等原生依赖，默认输出离线 HTML。
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "没有找到 Node.js。请先安装 Node 20 或更新版本（https://nodejs.org/），然后重新运行：bash setup-basic.sh"
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "首次运行，安装依赖（跳过 canvas 等原生可选依赖，需要联网）…"
  npm install --omit=optional
fi
node src/cli-basic.js version
echo ""
echo "基础版已就绪。可以直接试一下："
echo "  node src/cli-basic.js render --path <你的数据.csv> --spec '{\"chart\":\"bar\",\"x\":\"类别字段\",\"y\":\"数值字段\"}' --out-dir output"
echo "安装 Skill：npm run install:skill:basic（自动写入项目路径，无需手动设置 CHART_HOME）"
