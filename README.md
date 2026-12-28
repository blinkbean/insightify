# insightify

English | [简体中文](README.zh-CN.md)

Local chart generation and validation for agents: data loading, profiling, chart
recommendation, validation, and rendering all happen on your machine — no
network by default.

The current rendering layer is built on **AntV G2 / L7** (MIT licensed; see
[`NOTICE`](NOTICE) for attribution, full license text, and trademark notices).
Rendering is accessed through adapters, so additional visualization libraries
can be integrated in future releases; see [License & third-party components](#license--third-party-components).

Ships as **Skill + CLI + MCP** (stdio / HTTP) and can run in Docker.

## Two editions

| Edition | Intended users | Capabilities | Entry points |
|---|---|---|---|
| **Basic** | General users / quick charting | Offline HTML, core charts, recommendation, lint, basic annotations; zero native dependencies; excludes PNG / L7 / dashboard / remote URL / HTTP | `bash setup-basic.sh` · Skill `skills/insightify-basic/SKILL.md` · CLI `node src/cli-basic.js` |
| **Full** | Users with a local setup who need all capabilities | Everything: PNG/HTML, L7 WebGL, geo, dashboard, HTTP, URL, refine | `bash setup.sh` · Skill `skills/insightify-full/SKILL.md` · CLI `node src/cli-full.js` · MCP `src/server.js` |

Both editions share the same core code and differ only in entry points and Skill docs. For complex arguments use `--payload '{"tool":"render","args":{...}}'` or `--spec-file`.

```
profile_data      data profiling (code): types, roles, cardinality, distribution
      ↓
recommend_chart   rule-based recommendation (code): intent × field features → ≤3 candidates
      ↓
LLM               pick one, tweak title / topN / ...
      ↓
render_chart      validate + prepare data (aggregate, Top-N, sort, cumulative) → G2 PNG / HTML
      ↓
lint              readability checks → concrete fix suggestions
```

## Quick start (install & use)

Two editions share the same core code:

- **Basic** (for general users, HTML-only, zero native dependencies): `bash setup-basic.sh` · skill `skills/insightify-basic/SKILL.md` · CLI `node src/cli-basic.js`
- **Full** (for users with a local development environment; all features): `bash setup.sh` · skill `skills/insightify-full/SKILL.md` · CLI `node src/cli-full.js` · MCP `src/server.js`

### 1. Get the code

```bash
git clone https://github.com/blinkbean/insightify.git
cd insightify
```

Requires **Node.js 20+**. Some nvm setups have a broken `node` wrapper; use `which node` for MCP config.

### 2. Install (pick one)

```bash
bash setup-basic.sh          # Basic: npm install --omit=optional (no canvas / native deps)
bash setup.sh                # Full: install deps + register Claude Code / Claude Desktop MCP
```

### 3. Try it from the CLI

```bash
node src/cli-basic.js profile --path /abs/data.csv
node src/cli-basic.js recommend --path /abs/data.csv --intent auto
node src/cli-basic.js render --path /abs/data.csv \
  --spec '{"chart":"bar","x":"category","y":"value","title":"Demo"}' \
  --out-dir output --name demo      # JSON result -> files.html
node src/cli-full.js render --path /abs/data.csv \
  --spec '{"chart":"bar","x":"category","y":"value"}' --format both --out-dir output --name demo
```

If data lives outside the repo/cwd, add `CHART_ALLOWED_DIRS=/your/data/dir`.

### 4. Use as an Agent Skill

Copy `skills/insightify-basic` (or `skills/insightify-full`) into your agent's skills directory (e.g. `~/.claude/skills/`, project `.agents/skills/`), then:

```bash
export CHART_HOME=/absolute/path/insightify
```

Ask your agent e.g. "profile /abs/data.csv, recommend a chart, and render it". The skill runs the CLI and returns the HTML/PNG path plus lint/fixes. See both `SKILL.md` files for details.

### 5. Optional: MCP (Full edition)

```bash
bash setup.sh
# or: claude mcp add insightify -- "$(which node)" "$PWD/src/server.js"
```

### 6. Common operations & troubleshooting

| Task | How |
|---|---|
| Modify an existing chart | `node src/cli-basic.js refine --spec-file spec.json --instruction "make it a bar chart, top 10"` |
| Handle readability lint | Inspect `lint` / `fixes` in the render result; merge `fixes[i].fix` into the spec and re-render |
| Filter / derive fields | Use `filter` / `calc` in the spec |
| Complex arguments | `--spec-file spec.json` or `--payload '{"tool":"render","args":{...}}'` |
| Verify installation | `node src/cli-basic.js version` / `node src/cli-full.js version`; `npm test` |
| Path allowlist errors | Set `CHART_ALLOWED_DIRS=/dir1:/dir2` |
| PNG / font errors | Check `canvas`, set `CHART_FONT`, or use `--format html` |
| Missing feature in Basic | PNG / L7 / dashboard / URL require the Full edition (`src/cli-full.js`) |

## Chart gallery

Run `npm run gallery` and open `gallery/index.html` for an offline interactive gallery of 58 chart types with example data, recommendations, profiling, and lint demos. The Chinese README includes the full chart image table: [README.zh-CN.md](README.zh-CN.md#支持的图表).

## Features

- **58 chart types** across trend, comparison, composition, distribution, relation/flow, conversion/KPI, and geography (including L7 WebGL 3D maps).
- **Data never enters the LLM context**: pass a local `path`, an inline `data` array, or a server-fetched `url`.
- **Deterministic pipeline**: profiling + rule-based recommendation + lint feedback, all in code (not left to the LLM).
- **Data prep built in**: `filter`, `calc` derived fields, `aggregate`, `topN`, `sort`, percent/stack.
- **Two outputs**: PNG (for in-chat preview) and a single-file, offline, interactive HTML.
- **Privacy & safety**: path allowlist, PNG rendered in an isolated subprocess with timeout.

## Tools

| Tool | Input | Output |
|---|---|---|
| `list_charts` | none | chart types, field channels, spec options, plus `when` / `avoid` / `examples` |
| `profile_data` | `path` / `url` / `data` | per-field type/role/cardinality/null ratio/stats + sample rows |
| `recommend_chart` | source, `intent`, optional `fields`/`title` | up to 3 candidates with scores, reasons, and render-ready specs; the top candidate gets a conclusion-style title + `insight` |
| `refine_chart` | `spec`, `instruction` | deterministically apply a natural-language instruction to a spec (chart type, topN, sort, log, smooth, stack, theme, aggregate, format, size, title); returns the new spec + change list; no data needed |
| `render_chart` | source, `spec`, `format` (png / html / both) | file paths, aggregation, warnings, `lint`, executable `fixes`, `meta`; PNG returned to the model |
| `render_dashboard` | source, `charts` (`[{spec, title?}]`, ≤ 12), optional `title`/`outDir`/`name` | one offline HTML dashboard (grid of interactive charts); returns rendered `charts` count and `warnings` (html only) |

## Install (macOS / Linux / Windows)

```bash
npm install
npm test
npm run gallery   # generates examples, gallery/index.html, docs/images
```

`canvas` and `@antv/g2-ssr` are **optional dependencies**. If they cannot be
installed (or native libs are missing), PNG is unavailable but HTML still works;
`format: both` degrades to HTML-only automatically.

- **macOS**: works out of the box (prebuilt canvas).
- **Linux**: `apt-get install libcairo2 libpango-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 fonts-noto-cjk` (or distro equivalents).
- **Windows**: uses prebuilt canvas; CJK fonts default to `C:\Windows\Fonts`.

## Connect a client

### stdio (Claude Code)

```bash
claude mcp add insightify -- "$(which node)" "$PWD/src/server.js"
```

### stdio (JSON config)

```json
{
  "mcpServers": {
    "insightify": {
      "command": "node",
      "args": ["/absolute/path/insightify/src/server.js"],
      "env": { "CHART_OUT_DIR": "/Users/you/Desktop/charts" }
    }
  }
}
```

### HTTP

```bash
PORT=3000 HOST=127.0.0.1 CHART_OUT_DIR=~/Desktop/charts node src/http.js
# GET /healthz  ·  MCP endpoint: POST /mcp
```

```json
{ "mcpServers": { "insightify": { "url": "http://127.0.0.1:3000/mcp" } } }
```

### Docker

```bash
docker compose up --build
# or: docker build -t insightify . && docker run --rm -p 3000:3000 -v "$PWD/output:/data/output" insightify
```

> **HTTP-mode safety**: local `path` input is **disabled** in HTTP mode (prevents
> remote clients from reading/writing local files); use `url` or inline `data`.
> `outDir` is pinned to the server's `CHART_OUT_DIR`.

## Configuration

| Env var | Default | Description |
|---|---|---|
| `CHART_OUT_DIR` | `./output` | Output directory (overridable by `outDir` in stdio) |
| `CHART_TZ_OFFSET` | `8` | Timezone offset for naive timestamps |
| `CHART_FONT` | auto-detected | CJK font file for PNG |
| `CHART_FONT_FAMILY` | `Hiragino Sans GB` | Font family name registered for PNG |
| `CHART_PALETTE` | `default` | Set to `colorblind` to use a colorblind-safe palette (Okabe–Ito) |
| `CHART_LANG` | `zh` | MCP interface language: `zh` / `en`. Affects tool titles, descriptions, parameter docs, intent labels, and **lint messages / refine reasons / empty-state hints** (chart catalog and recommendation reasons stay Chinese) |
| `CHART_COLORS` | `config/colors.json` | Fixed category → color map |
| `CHART_ALLOWED_DIRS` | project dir, cwd, out dir | Extra allowed data/output dirs (`:`-separated) |
| `CHART_RENDER_TIMEOUT_MS` | `30000` | Per-PNG render timeout |
| `CHART_ALLOW_URL` | on | Set `0` to fully disable remote URL input |
| `CHART_ALLOWED_HOSTS` | none | Allowed remote hosts (comma-separated), to permit internal sources |
| `CHART_URL_TIMEOUT_MS` | `30000` | Remote fetch timeout |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | HTTP mode bind |
| `CHART_HTTP_ALLOWED_HOSTS` | none | Allowed Host headers when binding a non-loopback address |

## License & third-party components

This project is released under the [MIT License](LICENSE). The current rendering
layer uses the AntV projects below; attribution and the MIT permission notice are
retained in [`NOTICE`](NOTICE):

| Component | License | Use |
|---|---|---|
| `@antv/g2` (Copyright © 2021 AntV) | MIT | Conventional chart specs/rendering (PNG via `@antv/g2-ssr`, HTML with inline G2) |
| `@antv/l7` (Copyright © 2018 AntV AI Visualization Team) | MIT | Optional HTML WebGL engine for geographic charts (`engine: "l7"`) |
| `@antv/g2-ssr` | MIT (optional) | Server-side PNG rendering |

Other runtime dependencies (`@modelcontextprotocol/sdk`, `zod`, optional `canvas`)
are MIT licensed; see each package under `node_modules/`. Generated HTML files
include an attribution/license comment for the inlined AntV code.

`insightify` is an independent project, not affiliated with, endorsed by, or
sponsored by AntV or Alibaba Group. "AntV", "G2", and "L7" are trademarks of
their respective owners. Rendering is adapter-based (`g2spec` / `geospec` /
`l7spec` / `render`), allowing other visualization libraries to be added later;
`NOTICE` is updated whenever dependencies change.

## Known limitations

- Relationship/diagram types (G6 network/org/mind map) and S2 pivot tables are not included.
- g2-ssr 0.2.0 lacks some marks (sunburst/partition/beeswarm are approximated).
- Data must be aggregated/filtered beforehand for very large inputs (200MB in-memory cap; no SQL/window functions).
- Parquet is not supported.
- PNG requires native canvas; it is isolated in a subprocess so a render crash/timeout does not take down the server.

## License

MIT. See [LICENSE](LICENSE).
