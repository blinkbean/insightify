# 多平台镜像：Node + canvas 运行库 + 中文字体，运行 HTTP MCP Server。
FROM node:22-bookworm-slim

# canvas 需要的运行库 + 中文字体（Noto Sans CJK）
RUN apt-get update && apt-get install -y --no-install-recommends \
      libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo \
      libgif7 librsvg2-2 libstdc++6 fonts-noto-cjk ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 先装依赖（利用缓存）；.npmrc 里配了 canvas 预编译镜像
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev

COPY src ./src
COPY scripts ./scripts
COPY config ./config

ENV HOST=0.0.0.0 \
    PORT=3000 \
    CHART_OUT_DIR=/data/output \
    CHART_ALLOWED_DIRS=/data \
    CHART_FONT=/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc

RUN mkdir -p /data/output
VOLUME ["/data"]
EXPOSE 3000

CMD ["node", "src/http.js"]
