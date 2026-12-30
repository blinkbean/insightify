# insightify

English | [简体中文](README.zh-CN.md)

[![CI](https://github.com/blinkbean/insightify/actions/workflows/ci.yml/badge.svg)](https://github.com/blinkbean/insightify/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@blinkbean/insightify.svg)](https://www.npmjs.com/package/@blinkbean/insightify)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)
![MCP](https://img.shields.io/badge/MCP-stdio%20%7C%20HTTP-6f42c1)

Local chart generation and validation tool: data profiling, chart recommendation, and rendering all happen on your machine — no network by default.

<table>
<tr>
<td align="center" width="25%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-line"><img src="docs/images/line.png" width="180" alt="line chart"></a></td>
<td align="center" width="25%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-column"><img src="docs/images/column.png" width="180" alt="column chart"></a></td>
<td align="center" width="25%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-pie"><img src="docs/images/pie.png" width="180" alt="pie chart"></a></td>
<td align="center" width="25%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-od_map"><img src="docs/images/od_map.png" width="180" alt="OD map"></a></td>
</tr>
</table>

<p align="center"><sub>One-file offline HTML · 58 chart types · <a href="https://blinkbean.github.io/insightify/gallery/">live gallery</a> · <a href="#supported-charts">all charts</a></sub></p>

## Quick start

### Requirements

Node.js 20+ (no Python, database, or external service required) and a local data file (`.csv` / `.tsv` / `.json` / `.jsonl` with a header row; examples in `examples/data/`). With nvm, use the absolute `node` path (`which node`) in MCP configs.

### 1. Install (npm recommended, no clone needed)

The package is published on npm as [**`@blinkbean/insightify`**](https://www.npmjs.com/package/@blinkbean/insightify).

```bash
# Global install (recommended): CLI + MCP; includes optional canvas for PNG
npm install -g @blinkbean/insightify
# HTML-only install: skip native optional dependencies (PNG unavailable; `both` degrades to HTML)
npm install -g @blinkbean/insightify --omit=optional
# Run the stdio MCP server without a global install
npx -y @blinkbean/insightify mcp
```

Prefer a local clone? Clone the repo and run the setup script instead:

```bash
git clone https://github.com/blinkbean/insightify.git
cd insightify
bash setup.sh   # installs dependencies and registers Claude Code / Claude Desktop MCP
```

On Linux, PNG rendering needs system libraries: `sudo apt-get install libcairo2 libpango-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 fonts-noto-cjk`.

Global installs put `insightify` (unified CLI; `insightify mcp` starts the stdio MCP server), `insightify-http`, and `insightify-install-skill` on your PATH.

### 2. CLI usage

```bash
# Profile data (use the field names it reports)
insightify profile --path data.csv
# Recommend charts (optional)
insightify recommend --path data.csv --intent auto
# Render offline HTML (default --format html)
insightify render --path data.csv \
  --spec '{"chart":"bar","x":"category","y":"value"}' \
  --out-dir output --name demo
# PNG / both, L7 geo charts, dashboard
insightify render --path data.csv \
  --spec '{"chart":"bar","x":"category","y":"value"}' \
  --format both --out-dir output --name demo
insightify dashboard --path data.csv --charts-file charts.json --out-dir output
```

- The output JSON reports `files.html` / `files.png` paths. To read or write other directories, set `CHART_ALLOWED_DIRS=/your/data/dir`.
- **Previewing HTML**: open `files.html` directly in any browser (it is a single offline file). Add `--open` to `render` to launch the default browser automatically (`open` on macOS, `xdg-open` on Linux, `start` on Windows). In a headless/remote environment, serve the output folder with any static server, e.g. `python3 -m http.server -d output 8000`, then visit `http://<host>:8000/<name>.html`. MCP clients can also use the returned `embed.html` iframe snippet or invite the agent to describe the generated `notes` / `lint`.

### 3. Connect an Agent (Skill)

Install the bundled Skill (defaults to `~/.agents/skills/insightify`), or pass `--target` for a host-specific directory:

```bash
# from an npm global install
insightify-install-skill                                # installs ~/.agents/skills/insightify
insightify-install-skill --target ~/.claude/skills      # custom directory
# or from a local clone
npm run install:skill
node scripts/install-skill.mjs --target ~/.claude/skills
```

The installer writes this project's path directly into the installed Skill, so no manual environment variable is needed. If you copy a Skill folder manually instead, run this once inside the project directory:

```bash
export CHART_HOME="$PWD"
```

You can also install the skill straight from GitHub with the skills CLI: `npx skills add blinkbean/insightify`. That route does not bind a local path, so make sure `insightify` is on your PATH (from the npm global install) or set `CHART_HOME`.

After opening a new session, describe the task in natural language, e.g. "profile `/path/data.csv`, recommend a chart, and render it" or "change it to a bar chart, top 10 only".

### 4. Connect MCP (optional)

```bash
# npm only, no clone
claude mcp add insightify -- npx -y @blinkbean/insightify mcp
# or from a local clone
bash setup.sh
# or manually: claude mcp add insightify -- "$(which node)" "$PWD/src/server.js"
```

Restart the client to take effect; JSON config is in [Connect an agent](#connect-an-agent-mcp).

### 5. Common operations & troubleshooting

| Task | How |
|---|---|
| Modify an existing chart | `insightify refine --spec-file spec.json --instruction "make it a bar chart, top 10"` |
| Handle readability lint | Inspect `lint` / `fixes` in the render result, merge `fixes[i].fix` into the spec, and re-render |
| Filter / derive fields | Use `filter` / `calc` in the spec |
| Complex arguments | `--spec-file spec.json` or `--payload '{"tool":"render","args":{...}}'` |
| Verify installation | `insightify version`; `npm test` |
| Path allowlist errors | Set `CHART_ALLOWED_DIRS=/dir1:/dir2` |
| PNG / font issues | Check `canvas`, set `CHART_FONT`, or use `--format html` |

```
profile_data      data profiling (code): field types, roles, cardinality, distribution, granularity
      ↓
recommend_chart   rule-based recommendation (code): intent × field features → up to 3 candidates + reasons + spec
      ↓
LLM               pick a candidate, adjust title / topN / ...
      ↓
render_chart      validate + prepare data (aggregate, Top-N, sort, cumulative) → G2 PNG / HTML
      ↓
lint              readability checks: scale gaps, too many categories, tiny slices → concrete fixes
```

## Capabilities

One package, one CLI (`insightify`), one Skill (`insightify`) — no editions to choose between:

- **Offline HTML charts** (default): single self-contained file with hidden data table, copy-data button, and browser-side "Download PNG" button; zero native dependencies.
- **Server-side PNG / both** via the optional `canvas` + `@antv/g2-ssr` dependencies. If they are unavailable, `--format both` degrades to HTML-only and `--format png` explains why.
- **All chart types, recommendation, lint, refine, annotations, trends**, plus L7 WebGL geo charts (`engine: "l7"`), multi-chart dashboards (`dashboard`), remote URL input, and MCP (stdio / HTTP).

Complex arguments are best passed with `--payload '{"tool":"render","args":{...}}'` or `--spec-file`.

## Capability preview

Online preview (GitHub Pages): <https://blinkbean.github.io/insightify/gallery/> — click any chart in the table below to jump straight to its interactive preview.

```bash
npm run gallery
open gallery/index.html
```

`gallery/index.html` is a single offline file with G2 inlined; charts support hover tooltips. It includes:

- **Chart catalog**: all 58 chart types grouped by purpose, rendered in a 3-column grid, each with tailored example data, spec, and processing notes.
- **Intent-based recommendation**: representative analysis questions with candidates, scores, reasons, and the rendered top spec.
- **Data profiling**: field recognition results for example datasets.
- **Readability checks**: before/after lint warnings.

Example data is generated by `scripts/gen-examples.js` into `examples/data/` (44 synthetic datasets across neutral domains such as library, cafe, courses, weather, bike-share, and orchard; fixed random seed, for demos only).

## Supported charts

<!-- charts:start -->
All example charts share the same size (480×360); the table below uses 3 columns with each image shown at 280×210. 58 chart types.

<table>
<tr><th colspan="3" align="left">Trend</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-line"><img src="docs/images/line.png" width="280" height="210" alt="line"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-line"><code>line</code> Line chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-area"><img src="docs/images/area.png" width="280" height="210" alt="area"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-area"><code>area</code> Area chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-smallmultiples_line"><img src="docs/images/smallmultiples_line.png" width="280" height="210" alt="smallmultiples_line"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-smallmultiples_line"><code>smallmultiples_line</code> Small multiples (line)</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-sparkline"><img src="docs/images/sparkline.png" width="280" height="210" alt="sparkline"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-sparkline"><code>sparkline</code> Sparkline</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-dual_axis"><img src="docs/images/dual_axis.png" width="280" height="210" alt="dual_axis"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-dual_axis"><code>dual_axis</code> Dual-axis chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-candlestick"><img src="docs/images/candlestick.png" width="280" height="210" alt="candlestick"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-candlestick"><code>candlestick</code> Candlestick chart</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-helix"><img src="docs/images/helix.png" width="280" height="210" alt="helix"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-helix"><code>helix</code> Helix chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-step_line"><img src="docs/images/step_line.png" width="280" height="210" alt="step_line"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-step_line"><code>step_line</code> Step line</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-confidence_band"><img src="docs/images/confidence_band.png" width="280" height="210" alt="confidence_band"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-confidence_band"><code>confidence_band</code> Confidence band</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-calendar_heatmap"><img src="docs/images/calendar_heatmap.png" width="280" height="210" alt="calendar_heatmap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-calendar_heatmap"><code>calendar_heatmap</code> Calendar heatmap</a></td>
<td></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">Comparison & ranking</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-column"><img src="docs/images/column.png" width="280" height="210" alt="column"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-column"><code>column</code> Column chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-bar"><img src="docs/images/bar.png" width="280" height="210" alt="bar"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-bar"><code>bar</code> Bar chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-grouped_column"><img src="docs/images/grouped_column.png" width="280" height="210" alt="grouped_column"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-grouped_column"><code>grouped_column</code> Grouped column</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-stacked_column"><img src="docs/images/stacked_column.png" width="280" height="210" alt="stacked_column"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-stacked_column"><code>stacked_column</code> Stacked column</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-radar"><img src="docs/images/radar.png" width="280" height="210" alt="radar"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-radar"><code>radar</code> Radar chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-radial_bar"><img src="docs/images/radial_bar.png" width="280" height="210" alt="radial_bar"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-radial_bar"><code>radial_bar</code> Radial bar chart</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-dumbbell"><img src="docs/images/dumbbell.png" width="280" height="210" alt="dumbbell"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-dumbbell"><code>dumbbell</code> Dumbbell chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-lollipop"><img src="docs/images/lollipop.png" width="280" height="210" alt="lollipop"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-lollipop"><code>lollipop</code> Lollipop chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-slope"><img src="docs/images/slope.png" width="280" height="210" alt="slope"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-slope"><code>slope</code> Slope chart</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-bump"><img src="docs/images/bump.png" width="280" height="210" alt="bump"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-bump"><code>bump</code> Bump chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-bullet"><img src="docs/images/bullet.png" width="280" height="210" alt="bullet"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-bullet"><code>bullet</code> Bullet chart</a></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">Composition</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-pie"><img src="docs/images/pie.png" width="280" height="210" alt="pie"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-pie"><code>pie</code> Pie chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-donut"><img src="docs/images/donut.png" width="280" height="210" alt="donut"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-donut"><code>donut</code> Donut chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-rose"><img src="docs/images/rose.png" width="280" height="210" alt="rose"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-rose"><code>rose</code> Rose chart</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-treemap"><img src="docs/images/treemap.png" width="280" height="210" alt="treemap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-treemap"><code>treemap</code> Treemap</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-waterfall"><img src="docs/images/waterfall.png" width="280" height="210" alt="waterfall"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-waterfall"><code>waterfall</code> Waterfall chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-sunburst"><img src="docs/images/sunburst.png" width="280" height="210" alt="sunburst"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-sunburst"><code>sunburst</code> Sunburst chart</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-venn"><img src="docs/images/venn.png" width="280" height="210" alt="venn"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-venn"><code>venn</code> Venn diagram</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-wordcloud"><img src="docs/images/wordcloud.png" width="280" height="210" alt="wordcloud"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-wordcloud"><code>wordcloud</code> Word cloud</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-percent_stacked_column"><img src="docs/images/percent_stacked_column.png" width="280" height="210" alt="percent_stacked_column"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-percent_stacked_column"><code>percent_stacked_column</code> 100% stacked column</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-percent_area"><img src="docs/images/percent_area.png" width="280" height="210" alt="percent_area"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-percent_area"><code>percent_area</code> 100% stacked area</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-pareto"><img src="docs/images/pareto.png" width="280" height="210" alt="pareto"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-pareto"><code>pareto</code> Pareto chart</a></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">Distribution</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-histogram"><img src="docs/images/histogram.png" width="280" height="210" alt="histogram"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-histogram"><code>histogram</code> Histogram</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-boxplot"><img src="docs/images/boxplot.png" width="280" height="210" alt="boxplot"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-boxplot"><code>boxplot</code> Box plot</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-violin"><img src="docs/images/violin.png" width="280" height="210" alt="violin"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-violin"><code>violin</code> Violin plot</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-beeswarm"><img src="docs/images/beeswarm.png" width="280" height="210" alt="beeswarm"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-beeswarm"><code>beeswarm</code> Beeswarm plot</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-error_bar"><img src="docs/images/error_bar.png" width="280" height="210" alt="error_bar"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-error_bar"><code>error_bar</code> Error bar chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-density_heatmap"><img src="docs/images/density_heatmap.png" width="280" height="210" alt="density_heatmap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-density_heatmap"><code>density_heatmap</code> Density heatmap</a></td>
</tr>
<tr><th colspan="3" align="left">Relations & flow</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-scatter"><img src="docs/images/scatter.png" width="280" height="210" alt="scatter"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-scatter"><code>scatter</code> Scatter plot</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-heatmap"><img src="docs/images/heatmap.png" width="280" height="210" alt="heatmap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-heatmap"><code>heatmap</code> Heatmap</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-sankey"><img src="docs/images/sankey.png" width="280" height="210" alt="sankey"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-sankey"><code>sankey</code> Sankey diagram</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-parallel"><img src="docs/images/parallel.png" width="280" height="210" alt="parallel"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-parallel"><code>parallel</code> Parallel coordinates</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-bubble"><img src="docs/images/bubble.png" width="280" height="210" alt="bubble"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-bubble"><code>bubble</code> Bubble chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-vector"><img src="docs/images/vector.png" width="280" height="210" alt="vector"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-vector"><code>vector</code> Vector field</a></td>
</tr>
<tr><th colspan="3" align="left">Conversion & KPI</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-funnel"><img src="docs/images/funnel.png" width="280" height="210" alt="funnel"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-funnel"><code>funnel</code> Funnel chart</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-gauge"><img src="docs/images/gauge.png" width="280" height="210" alt="gauge"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-gauge"><code>gauge</code> Gauge</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-liquid"><img src="docs/images/liquid.png" width="280" height="210" alt="liquid"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-liquid"><code>liquid</code> Liquid chart</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-gantt"><img src="docs/images/gantt.png" width="280" height="210" alt="gantt"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-gantt"><code>gantt</code> Gantt chart</a></td>
<td></td>
<td></td>
</tr>
<tr><th colspan="3" align="left">Geography</th></tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-choropleth"><img src="docs/images/choropleth.png" width="280" height="210" alt="choropleth"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-choropleth"><code>choropleth</code> Choropleth map</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-tile_map"><img src="docs/images/tile_map.png" width="280" height="210" alt="tile_map"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-tile_map"><code>tile_map</code> Tile grid map</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-map_facet"><img src="docs/images/map_facet.png" width="280" height="210" alt="map_facet"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-map_facet"><code>map_facet</code> Small-multiple map</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_bubble"><img src="docs/images/geo_bubble.png" width="280" height="210" alt="geo_bubble"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_bubble"><code>geo_bubble</code> Bubble map</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_scatter"><img src="docs/images/geo_scatter.png" width="280" height="210" alt="geo_scatter"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_scatter"><code>geo_scatter</code> Scatter map</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_heatmap"><img src="docs/images/geo_heatmap.png" width="280" height="210" alt="geo_heatmap"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_heatmap"><code>geo_heatmap</code> Heat map</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_grid"><img src="docs/images/geo_grid.png" width="280" height="210" alt="geo_grid"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_grid"><code>geo_grid</code> Grid heat map</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_hexbin"><img src="docs/images/geo_hexbin.png" width="280" height="210" alt="geo_hexbin"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_hexbin"><code>geo_hexbin</code> Hexbin heat map</a></td>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-od_map"><img src="docs/images/od_map.png" width="280" height="210" alt="od_map"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-od_map"><code>od_map</code> OD flow map</a></td>
</tr>
<tr>
<td align="center" width="33%"><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_path"><img src="docs/images/geo_path.png" width="280" height="210" alt="geo_path"></a><br><a href="https://blinkbean.github.io/insightify/gallery/#chart-geo_path"><code>geo_path</code> Trajectory map</a></td>
<td></td>
<td></td>
</tr>
</table>
<!-- charts:end -->

### Scenarios and fields

Generated by `npm run gallery` from the chart catalog; do not edit manually.

<!-- scenes:start -->
| Chart | Name | When to use | Channels | Example data |
|---|---|---|---|---|
| `line` | Line chart | Trend: values over time or an ordered dimension; series ≤ 8 | x, y, color (optional) | `library_hours` 24 hours of visitor entries across three library floors; afternoon peak at 16:00 |
| `area` | Area chart | Trend + composition: stacks by default when color is set (stack: false to disable) | x, y, color (optional) | `monthly_sales` 12 months of cup sales for four drink categories at a cafe |
| `smallmultiples_line` | Small multiples (line) | Large series magnitude gaps or many series (≤ 12): one row per series, independent y-axes | x, y, facet | `courses_daily` 30 days of learners for five courses spanning three orders of magnitude |
| `sparkline` | Sparkline | Many series where only trend and latest value matter; one mini line per row | x, y, facet | `courses_daily` 30 days of learners for five courses spanning three orders of magnitude |
| `dual_axis` | Dual-axis chart | Two metrics of different units (e.g. count and rate) over the same dimension; exactly 2 metrics | x, y, y2 | `monthly_revenue` 12 months of bookstore revenue (10k CNY) and month-over-month growth |
| `candlestick` | Candlestick chart | Open, close, high, low prices over time | x, open, close, high, low | `stock_daily` 40 trading days of open, close, high, and low prices for a synthetic index |
| `helix` | Helix chart | Very long time series (≥ 100 points); one cycle per loop shows periodic patterns | x, y | `museum_hourly` Hourly museum visitors for 7 days (thousand visits); afternoon peaks, higher on weekends |
| `step_line` | Step line | Values that jump between levels (quota, price, state) and stay flat in between | x, y, color (optional) | `reading_quota` Reading quotas (books) for two library card tiers over 90 days with tier changes |
| `confidence_band` | Confidence band | Trend with an upper/lower band (prediction interval, quantile band) | x, y, low (optional), high (optional), color (optional) | `temp_forecast` 45-day temperature forecast (°C) with an 80% prediction interval that widens over time |
| `calendar_heatmap` | Calendar heatmap | Per-day values to reveal weekday patterns and special dates (≥ 4 weeks) | x, y | `museum_daily` Daily museum visitors (thousand visits) over 20 weeks; higher on weekends and during the National Day holiday |
| `column` | Column chart | Comparison: ≤ 12 categories with short labels | x, y | `quarterly_revenue` Quarterly revenue for three bookstores (10k CNY) |
| `bar` | Bar chart | Comparison / ranking: many categories or long labels | x, y | `city_parks` Annual park visitors in 15 cities (10k visits), intentionally unsorted |
| `grouped_column` | Grouped column | Compare two dimensions; groups ≤ 6 | x, y, color | `quarterly_revenue` Quarterly revenue for three bookstores (10k CNY) |
| `stacked_column` | Stacked column | Compare totals while showing composition | x, y, color | `library_weekday` Library visits by area for seven weekdays; activity room rises on weekends |
| `radar` | Radar chart | Multi-metric profile: 3–10 metrics, ≤ 5 objects, same units | x, y, color (optional) | `cafe_scores` Scores (0–100) of three cafes across six dimensions |
| `radial_bar` | Radial bar chart | Ranking of ≤ 12 categories, more compact than a bar chart | x, y | `city_parks` Annual park visitors in 15 cities (10k visits), intentionally unsorted |
| `dumbbell` | Dumbbell chart | Before/after comparison of two states per category | x, from, to | `class_scores` Average scores before/after a teaching method change across 8 classes |
| `lollipop` | Lollipop chart | Ranking of many categories (10–30), lighter than a bar chart | x, y | `city_parks` Annual park visitors in 15 cities (10k visits), intentionally unsorted |
| `slope` | Slope chart | Change and rank shift of objects between two periods | x, y, color | `tea_brands` Store counts of 8 tea brands in 2025 and 2026 |
| `bump` | Bump chart | How each object's rank changes over time, ignoring values | x, y, color | `library_rank` Weekly borrows for 6 books over 10 weeks; ranks keep swapping |
| `bullet` | Bullet chart | Actual vs target across categories | x, y, target, range (optional) | `store_targets` Actual, target, and full-scale revenue across 6 stores (10k CNY) |
| `pie` | Pie chart | Composition: ≤ 6 slices, non-negative values | x, y | `reading_share` Library collection by category (books) |
| `donut` | Donut chart | Composition: ≤ 6 slices, non-negative values | x, y | `visitor_sources` Eight booking sources; donut keeps the top 5 |
| `rose` | Rose chart | Composition; 6–16 categories with clearly different sizes | x, y | `province_museums` Museums by province; more on the east coast, fewer in the west; no data for Taiwan/HK/Macao |
| `treemap` | Treemap | Hierarchical composition with many parts (> 8) | x, y, color (optional) | `category_sales` Supermarket sales for 4 categories and 20 subcategories (10k CNY) |
| `waterfall` | Waterfall chart | Breakdown of change from start to end | x, y | `profit_bridge` Cafe surplus change items from last month to this month (10k CNY) |
| `sunburst` | Sunburst chart | Two-level hierarchy: inner ring = top group, outer ring = detail | x, color, y | `category_sales` Supermarket sales for 4 categories and 20 subcategories (10k CNY) |
| `venn` | Venn diagram | Sizes and intersections of 2–3 sets | x, y | `course_overlap` Size and overlap of literature, coding, and art elective students; intersections joined with & |
| `wordcloud` | Word cloud | Keyword frequency; font size shows weight | x, y | `library_keywords` 40 library search keywords and their counts |
| `percent_stacked_column` | 100% stacked column | Composition only, ignoring totals: every bar is 100% | x, y, color | `library_weekday` Library visits by area for seven weekdays; activity room rises on weekends |
| `percent_area` | 100% stacked area | Composition share over time, ignoring totals | x, y, color | `monthly_sales` 12 months of cup sales for four drink categories at a cafe |
| `pareto` | Pareto chart | Find the few categories contributing most (80/20) | x, y | `complaints` Occurrences of 15 venue service complaints; a few dominate |
| `histogram` | Histogram | Distribution of a single numeric field | x | `reading_time` 400 students per class across 5 classes; right-skewed daily reading minutes |
| `boxplot` | Box plot | Distribution comparison across groups | x (optional), y | `reading_time` 400 students per class across 5 classes; right-skewed daily reading minutes |
| `violin` | Violin plot | Distribution shape across groups (multi-modal, skewed), ≥ 30 samples per group | x (optional), y | `orchard_weight` Weight of 80 oranges per variety (grams); one variety is bimodal |
| `beeswarm` | Beeswarm plot | Point-level distribution when the sample is small (≤ 600) | x (optional), y, color (optional) | `orchard_weight` Weight of 80 oranges per variety (grams); one variety is bimodal |
| `error_bar` | Error bar chart | Group means and their uncertainty (confidence interval, standard deviation) | x, y, low (optional), high (optional) | `reading_time` 400 students per class across 5 classes; right-skewed daily reading minutes |
| `density_heatmap` | Density heatmap | 2D density shape of many points | x, y, value (optional) | `reading_sessions` Duration (minutes) and pages read for 3000 reading sessions; two reader types |
| `scatter` | Scatter plot | Relationship between two numeric fields | x, y, color (optional), size (optional) | `book_sales` Price and copies sold for 300 books; book_id looks like an identifier and is profiled as id |
| `heatmap` | Heatmap | Numeric matrix across two dimensions | x, y, value | `cafe_activity` Cafe visitors for 7 weekdays × 24 hours |
| `sankey` | Sankey diagram | Flow: source → target allocation, can be multi-level | source, target, value | `visitor_flow` Three-level flow booking source → exhibition hall → outcome (inflow equals outflow at each node) |
| `parallel` | Parallel coordinates | Overall pattern and group differences across 3–8 numeric dimensions | dims, color (optional) | `orchard_samples` Sugar, acidity, weight, moisture for 150 orchard samples; sample_id is an identifier |
| `bubble` | Bubble chart | Relationship among three values: x, y, bubble size | x, y, size, color (optional), label (optional) | `city_green` Green coverage (%), population (10k), and park count across 12 cities |
| `vector` | Vector field | Direction and magnitude at 2D positions (wind field, flow) | x, y, rotate, size | `wind_field` Wind direction (degrees) and speed (m/s) on a 12 × 8 grid around a low-pressure center |
| `funnel` | Funnel chart | Stage-by-stage conversion, stages in process order | x, y | `funnel` Six stages from browsing a course to completion |
| `gauge` | Gauge | Completion of a single KPI against a full scale | y | `completion` Annual reading goal completion as one percentage string per row |
| `liquid` | Liquid chart | A single ratio metric (completion, utilization) | y | `completion` Annual reading goal completion as one percentage string per row |
| `gantt` | Gantt chart | Start/end times and overlaps of tasks or events | x, start, end, color (optional) | `event_plan` 8 tasks of an outdoor music festival with owning team and start/end dates |
| `choropleth` | Choropleth map | Value comparison by province/country; city names roll up to province | region, y (optional) | `province_museums` Museums by province; more on the east coast, fewer in the west; no data for Taiwan/HK/Macao |
| `tile_map` | Tile grid map | Province comparison with equal tiles so small regions stay visible | region, y (optional) | `province_museums` Museums by province; more on the east coast, fewer in the west; no data for Taiwan/HK/Macao |
| `map_facet` | Small-multiple map | Same metric across 2–4 periods/groups by region, shared color scale | region, y (optional), facet | `province_parks` New pocket parks by province for 2026 Q1–Q4; western provinces grow faster each quarter |
| `geo_bubble` | Bubble map | Magnitude by place using bubble area; clusters lat/lng points when dense | region (optional), lon (optional), lat (optional), y (optional), color (optional), label (optional) | `city_rides` Bike-share rides (10k) and region for 30 cities |
| `geo_scatter` | Scatter map | One position per point (station, store, facility) to see spread; samples above 20k | lon (optional), lat (optional), region (optional), color (optional) | `bike_stations` Lat/lng of 4000 bike-share stations clustered around several city groups; 4 brands |
| `geo_heatmap` | Heat map | Clusters of many points; relative density only | lon, lat, y (optional) | `bike_stations` Lat/lng of 4000 bike-share stations clustered around several city groups; 4 brands |
| `geo_grid` | Grid heat map | Count/value per lat/lng grid cell with a scale; pre-binned raster data also works | lon, lat, y (optional) | `bike_stations` Lat/lng of 4000 bike-share stations clustered around several city groups; 4 brands |
| `geo_hexbin` | Hexbin heat map | Count/value per hexagon cell, less directional bias than a grid | lon, lat, y (optional) | `bike_stations` Lat/lng of 4000 bike-share stations clustered around several city groups; 4 brands |
| `od_map` | OD flow map | Flow from origin → destination (travel, freight, migration); arc width/color show magnitude | source (optional), target (optional), lon (optional), lat (optional), lon2 (optional), lat2 (optional), y (optional) | `city_trips` Intercity trips: source city → destination city with daily detail |
| `geo_path` | Trajectory map | Movement path in time order; a single path uses color for time order | series, x, lon, lat | `bike_tracks` One day of GPS tracks for 3 shared bikes (Hangzhou, every 5 minutes) |
<!-- scenes:end -->

## Tools

| Tool | Input | Output |
|---|---|---|
| `list_charts` | none | Chart types, field channels, spec options, plus `when` / `avoid` / `examples` (ready-to-copy specs) |
| `profile_data` | `path` / `url` / `data` | Per-field type, role, cardinality, null ratio, distribution stats, plus sample rows |
| `recommend_chart` | `path` / `url` / `data`, `intent`, optional `fields` / `title` | Up to 3 candidates with scores, reasons, and render-ready specs; the top candidate gets a conclusion-style title and `insight` (leader / share / peak location) |
| `refine_chart` | `spec`, `instruction` | Deterministically applies a natural-language instruction to a spec (chart type / topN / sort / log / smooth / stack / theme / aggregate / format / size / title); returns the new spec and change list; no data needed |
| `render_chart` | `path` / `url` / `data`, `spec`, `format` (png / html / both) | File paths, aggregation, warnings, `lint` suggestions, executable `fixes`, `meta`; PNG is also returned to the model as an image |
| `render_dashboard` | data source, `charts` (`[{spec, title?}]`, ≤ 12), optional `title` / `outDir` / `name` | A single offline HTML dashboard with a grid of independent interactive charts; returns rendered chart count and `warnings` (HTML only) |

Data can be passed via `path` (`.csv` / `.tsv` / `.json` / `.jsonl`, absolute path) without entering the LLM context. Small datasets can use inline `data`. A http/https `url` lets the **server** fetch remote data (loopback/private hosts are blocked by default; allow with `CHART_ALLOWED_HOSTS`, disable with `CHART_ALLOW_URL=0`).

**Field roles**: `measure` (numeric), `time` (temporal), `dimension` (categorical grouping), `id` (identifier, not used for recommendations). Percentage strings (e.g. `2.5%`) are recognized as numeric; 10/13-digit timestamps are treated as time only when the field name looks temporal.

### Intents and recommendations

| Intent | Meaning | Top candidates (depends on fields) |
|---|---|---|
| `trend` | Change over time | `line`; `smallmultiples_line` when series peaks differ > 30× or series > 8; `sparkline` for many series; `dual_axis` for count + rate; `helix` for ≥ 100 hourly/daily points |
| `compare` / `rank` | Compare categories / Top-N | `column`; `bar` (or `radial_bar`) for many categories, long labels, or ranking; `grouped` / `stacked` for two dimensions; `radar` optional; `dumbbell` for two measures in `y` |
| `composition` | Part-to-whole | `donut` for ≤ 6 parts; `bar`, `treemap`, `rose` for more; `sunburst` with a parent group; `area` over time |
| `distribution` | Numeric distribution | `histogram` without grouping; `boxplot` by group; `violin` when each group has ≥ 30 samples; `beeswarm` when total ≤ 600 |
| `correlation` | Relationship between two numeric fields | `scatter`; `density_heatmap` for > 2000 points; `parallel` optional with ≥ 3 numeric fields |
| `crosstab` | Two-dimensional cross matrix | `heatmap` |
| `flow` | Source → target | `sankey` (`x` = source, `color` = target) |
| `funnel` | Stage-by-stage conversion | `funnel` |
| `breakdown` | Change breakdown | `waterfall`; first row is treated as the starting value when much larger than the rest |
| `kpi` | Single KPI completion | `gauge`; `liquid` optional for ratios |
| `auto` | Detect from fields | |

### Spec example

```json
{
  "chart": "bar",
  "x": "city",
  "y": "users",
  "topN": 10,
  "title": "Top 10 cities by users"
}
```

| Option | Description |
|---|---|
| `aggregate` | `sum` `mean` `median` `max` `min` `count` `none`. Duplicate groups default to sum with a warning; percentage fields recommended with mean |
| `topN` | Keep the top N categories; additive measures fold the rest into "Other" |
| `sort` | `desc` (default), `asc`, `none` (keep data order). `radar` / `funnel` / `waterfall` / `dual_axis` / `bullet` default to none; `radial_bar` defaults to asc |
| `logY` | Log scale on the value axis |
| `stack` | Whether the area chart stacks, default true |
| `bins` | Histogram bin count |
| `base` | Waterfall: first row is the starting value, default false |
| `showTotal` | Waterfall: append a total bar, default true |
| `max` | Full-scale value for gauge / liquid; gauge defaults to 100% for percentages and rounds up otherwise; liquid requires 0~1 when omitted |
| `smooth` | Smooth curve for line / area / smallmultiples_line / sparkline / dual_axis |
| `period` | Points per loop for helix; inferred from granularity by default (hour 24, day 7, month 12) |
| `yFormat` | `auto`, `number`, `compact` (K/M), `percent` |
| `yUnit` / `xTitle` / `yTitle` | Unit and axis titles |
| `colorMap` | Fixed colors for this chart `{"categoryValue": "#hex"}` |
| `referenceLines` | Horizontal reference lines on the value axis, e.g. `[100, 200]` (targets / thresholds / means); line / area / step_line only |
| `annotatePeak` | Mark the peak point (red dot + value); single-series line / area / step_line only |
| `annotateValley` / `annotateOutliers` | Mark the valley point / IQR outliers; single-series line / area / step_line only |
| `trendline` | `mean` (mean line) or `linear` (linear regression); single-series line / area / step_line only |
| `autoSubtitle` | Generate a subtitle (data range, row count, aggregation, input rows); never overrides an explicit `subtitle` |
| `autoTopN` | Choose TopN automatically until ~95% of the total is covered; explicit `topN` wins |
| `yMin` / `yMax` | Value-axis range; truncating a non-zero axis triggers a `TRUNCATED_AXIS` lint |
| `width` / `height` | Size in px; default width 640, height computed by chart type (usually 320) |
| `filter` | Filter rows before aggregation (after `calc`; derived fields usable). Syntax below |
| `calc` | Derived fields `{ newField: "expression" }`, e.g. `{ profit: "revenue - cost", margin: "profit / revenue * 100" }`; syntax below |

`y` accepts an array to plot multiple measures; a color (or facet) encoding is then generated automatically from measure names.

### Data filtering and derived fields

Instead of pre-processing data in external scripts, you can filter and derive fields directly in the spec:

```json
{
  "chart": "line",
  "x": "date",
  "y": "margin",
  "calc": { "profit": "revenue - cost", "margin": "round(profit / revenue * 100, 1)" },
  "filter": { "field": "subject", "in": ["math", "art"] }
}
```

`filter` forms:

```json
{ "field": "date", "gte": "2026-12-05", "lte": "2026-12-07" }
[{ "field": "subject", "ne": "math" }, { "field": "score", "gte": 80 }]
{ "or": [{ "field": "subject", "eq": "math" }, { "field": "subject", "eq": "art" }] }
"score >= 80 && subject == 'math'"
```

- Operators: `eq` `ne` `gt` `gte` `lt` `lte` `in` `notIn` `contains` `between` (`between` takes `[lower, upper]`). Multiple operators in one condition are ANDed; arrays are ANDed; `{ and: [...] }` / `{ or: [...] }` can nest; strings are expressions.
- Literals are parsed by field type: `"2026-12-05"` is compared as time for temporal fields; `"1000"` as a number for numeric fields.
- `calc` expressions: `+ - * / %`, unary `-`, comparisons `== != < <= > >=`, logic `&& || !`, parentheses, strings, functions `abs round ceil floor sqrt pow log log10 exp min max if coalesce lower upper len`; wrap field names with spaces/symbols in `[Field Name]`. Fields are evaluated in definition order and can reference earlier derived fields. Numeric fields are numbers, temporal fields are epoch milliseconds, nominal fields are strings; null propagates to `null`; division by zero yields `null`.
- Derived fields are re-profiled (types and stats) and can be used directly as `x` / `y` / `color`, etc.; an empty result after filtering reports an error.
- Pipeline order: `calc` → `filter` → type conversion / aggregation / Top-N → render. `rows.input` is the original row count; `rows.afterFilter` is the filtered count.

### Response example

```json
{
  "files": { "png": "/…/output/bar-20261222.png" },
  "size": { "width": 640, "height": 310 },
  "rows": { "input": 15, "plotted": 10 },
  "aggregate": "none",
  "warnings": [],
  "lint": [],
  "fixes": [],
  "notes": ["Keep top 10 of city (15 total, sorted by value sum)"],
  "meta": { "chart": "bar", "library": "@antv/g2@5.4.9", "generatedAt": "2026-12-22T08:00:00.000Z", "rows": { "input": 15, "plotted": 10 } }
}
```

- `fixes` corresponds 1:1 with `lint`: each item is `{ code, message, fix }`, where `fix` is a patch mergeable into the spec (e.g. `{ "chart": "bar" }`, `{ "topN": 8 }`) so an agent can re-render directly.
- `meta` records chart type, renderer version, generation time, row counts, `dataHash`, `specVersion`, `dataQuality`, and library version for reproducibility and debugging.
- When filtering leaves no data, instead of throwing a hard error it returns `{ "empty": true, "reason": "…", "files": {} }` so the agent can inform the user gracefully.

When `lint` is non-empty, the agent should adjust the spec and re-render. Built-in checks catch misleading or unreadable charts, for example:

- Series peaks differ > 30×: switch to `smallmultiples_line` or set `logY: true`
- Column chart with too many categories or long labels: switch to `bar`
- Pie slices < 2%: lower `topN` or switch to `bar`
- A funnel stage larger than the previous stage: check stage order
- Radar chart with > 5 objects: lower `topN` or switch to `heatmap`
- Scatter with > 5000 points: sample or switch to `heatmap`
- Stacked chart with negative values / stacked percentage fields / dual-axis misuse / truncated non-zero axis / low-contrast custom colors

Data-level errors fail directly without rendering: missing fields, type mismatch, negative values in pie / funnel / sankey, cycles in sankey, gauge with multiple rows but no `aggregate`.

## One-click setup (recommended)

Run from the project directory:

```bash
bash setup.sh
```

The script:

1. Runs `npm install` if `node_modules` does not exist.
2. Detects Claude Code (`claude` command) and registers with `claude mcp add-json -s user insightify …` (user-level config; restart Claude Code to apply).
3. If Claude Desktop is detected, merges the server into `claude_desktop_config.json` (preserving existing servers; fully quit and restart Claude Desktop).
4. Creates the chart output directory (default `~/Desktop/charts`) and sets the home directory as an allowed data directory (`CHART_ALLOWED_DIRS`).

Common flags:

| Flag | Purpose |
|---|---|
| `--dry-run` | Print the config that would be written; change nothing |
| `--claude-code` / `--desktop` / `--all` | Choose which client to register (auto-detect if omitted) |
| `--out-dir DIR` | Chart output directory |
| `--allowed DIRS` | Additional allowed data directories, `:`-separated; defaults to home |
| `--skip-install` | Do not auto-install dependencies when `node_modules` is missing |

Restart the app afterwards and try "profile the data first, then recommend a chart and draw it". Manual configuration is below if you prefer not to use the script.

## Install (macOS / Linux / Windows)

From your cloned / extracted `insightify` directory:

```bash
npm install                  # includes optional canvas for PNG; .npmrc points canvas prebuilds to npmmirror
npm install --omit=optional  # skip native optional dependencies (HTML-only; PNG unavailable)
npm test                     # unit tests
npm run gallery              # optional: generate example data, gallery/index.html, and docs/images/*.png
```

`canvas` and `@antv/g2-ssr` are **optional dependencies**: if they cannot be installed or native libraries are missing, PNG is unavailable but HTML still renders (`format: both` degrades to HTML-only automatically). Platform prerequisites:

- **macOS**: `npm install` works out of the box (prebuilt canvas).
- **Linux**: `apt-get install libcairo2 libpango-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 fonts-noto-cjk` (or distro equivalents), otherwise PNG falls back to HTML.
- **Windows**: prebuilt canvas; CJK fonts come from `C:\Windows\Fonts` by default, or set `CHART_FONT`.

`vendor/` stores tarballs of G2, g2-ssr, canvas, and the MCP SDK as version archives.

## Connect an agent (MCP)

Claude Code:

```bash
claude mcp add insightify -- "$(which node)" "$PWD/src/server.js"
```

Other MCP clients (JSON config):

```json
{
  "mcpServers": {
    "insightify": {
      "command": "/absolute/path/node",
      "args": ["/absolute/path/insightify/src/server.js"],
      "env": { "CHART_OUT_DIR": "/your/output/dir/charts" }
    }
  }
}
```

Replace `/absolute/path/node` (from `which node`) and `/absolute/path/insightify` with your real paths; nvm users should use the absolute path from `which node` because the wrapper may misbehave.

Or, with the npm package only (no clone):

```json
{
  "mcpServers": {
    "insightify": {
      "command": "npx",
      "args": ["-y", "@blinkbean/insightify", "mcp"],
      "env": { "CHART_OUT_DIR": "/your/output/dir/charts" }
    }
  }
}
```

## HTTP mode and Docker

Besides stdio, the server can run over HTTP (Streamable HTTP transport) for remote or multi-client use:

```bash
PORT=3000 HOST=127.0.0.1 CHART_OUT_DIR=~/Desktop/charts node src/http.js
# Health check: GET /healthz
# MCP endpoint: POST /mcp (client must send Accept: application/json, text/event-stream)
```

Remote client config example:

```json
{
  "mcpServers": {
    "insightify": { "url": "http://127.0.0.1:3000/mcp" }
  }
}
```

Docker (recommended for remote deployment):

```bash
docker compose up --build
# or: docker build -t insightify . && docker run --rm -p 3000:3000 -v "$PWD/output:/data/output" insightify
```

> **HTTP-mode safety**: local `path` reads are **disabled** in remote mode (prevents remote clients from reading/writing local files); use `url` or inline `data`. `outDir` is pinned to the server's `CHART_OUT_DIR`; client values are ignored.

## Configuration

| Environment variable | Default | Description |
|---|---|---|
| `CHART_OUT_DIR` | `./output` | Output directory; overridable with `outDir` in stdio |
| `CHART_TZ_OFFSET` | `8` | Timezone offset for naive timestamp strings and display |
| `CHART_FONT` | auto-detected by platform | CJK font file path for PNG (candidates for macOS / Linux / Windows) |
| `CHART_FONT_FAMILY` | `Hiragino Sans GB` | Font family name registered for PNG |
| `CHART_PALETTE` | `default` | Set to `colorblind` for the colorblind-safe palette (Okabe–Ito) |
| `CHART_LANG` | `zh` | MCP interface language: `zh` / `en`. Affects tool titles, descriptions, parameter docs, intent labels, and **lint messages / refine reasons / empty-state hints** (chart catalog and recommendation reasons stay Chinese) |
| `CHART_COLORS` | `config/colors.json` | Fixed color map |
| `CHART_ALLOWED_DIRS` | none (defaults to project dir, cwd, `CHART_OUT_DIR`) | Extra allowed data/output directories, `:`-separated; `/` disables the allowlist |
| `CHART_RENDER_TIMEOUT_MS` | `30000` | Per-PNG render timeout (ms); kills the render subprocess on timeout |
| `CHART_ALLOW_URL` | on | Set `0` to fully disable remote URL input |
| `CHART_ALLOWED_HOSTS` | none | Allowed remote hostnames (comma-separated) to permit internal sources |
| `CHART_URL_TIMEOUT_MS` | `30000` | Remote data fetch timeout (ms) |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | HTTP mode: listen port and address |
| `CHART_HTTP_ALLOWED_HOSTS` | none | HTTP mode: allowed Host headers when binding a non-loopback address |

`fixed` in `config/colors.json` maps `category value → color` and is shared across all charts so the same category keeps the same color; per-chart `colorMap` overrides it.

## Code structure

```
src/
  values.js      number / time parsing and formatting
  data.js        file loading, CSV parsing (path allowlist enforced)
  paths.js       path allowlist: data files are read-only, output only to allowed dirs
  profile.js     data profiling and quality summary
  catalog.js     chart catalog: channels, type constraints, Top-N defaults
  recommend.js   recommendation rules, insights, whyNot, clarify
  expr.js        calc / filter expression evaluator (hand-written parser, no eval)
  transform.js   data layer: calc derived fields, filter rows
  prepare.js     spec validation, type conversion, aggregation, Top-N, sort, cumulative / share math
  g2spec.js      prepared rows → G2 v5 spec
  formatters.js  axis / legend / tooltip formatters (shared source for PNG and HTML)
  lint.js        post-render readability and anti-misleading checks
  render.js      spawn render subprocess for PNG; inline G2 for HTML; L7 HTML; hidden data table & toolbar
  ssr.js / render-worker.js  actual g2-ssr rendering in a child process (crash / timeout isolated)
  l7spec.js      engine: l7 — L7 (WebGL) config for geo charts: 3D arcs / flow / extrusion / heat
  anim.js        HTML line animation for OD / trajectory (dash flow, comet trail)
  legendfilter.js legend filtering for faceted / tile maps
  darkmode.js    dark theme color mapping
  subtitle.js     auto subtitle helper
  core.js        tool implementations with data cache and reproducibility meta
  cli.js         unified CLI entry (charts / dashboard / refine / mcp); also starts stdio MCP when invoked with no args by a non-TTY client
  server.js      MCP stdio registration
  http.js        Streamable HTTP MCP server
scripts/
  gen-examples.js  generate example datasets
  gallery.js       generate gallery preview page and README images/tables
  setup.mjs        one-click setup: write Claude Code / Claude Desktop MCP config (called by setup.sh)
examples/data/     example datasets (synthetic)
test/              unit tests
```

Adding a chart type: define it in `catalog.js`, convert it in `g2spec.js`, add recommendation / lint rules if needed, add example data in `gen-examples.js`, and add an entry in `GROUPS` in `scripts/gallery.js`.

## License & third-party components

This project is released under the [MIT License](LICENSE). The current rendering layer is built on **AntV G2 / L7** (MIT licensed; see [`NOTICE`](NOTICE) for attribution, full license text, and trademark notices). Rendering is accessed through adapters, so additional visualization libraries can be integrated in future releases. The AntV projects below are used; attribution and the MIT permission notice are retained in [`NOTICE`](NOTICE):

| Component | License | Use |
|---|---|---|
| `@antv/g2` (Copyright © 2021 AntV) | MIT | Conventional chart specs/rendering (PNG via `@antv/g2-ssr`, HTML with inline G2) |
| `@antv/l7` (Copyright © 2018 AntV AI Visualization Team) | MIT | Optional HTML WebGL engine for geographic charts (`engine: "l7"`) |
| `@antv/g2-ssr` | MIT (optional) | Server-side PNG rendering |

Other runtime dependencies (`@modelcontextprotocol/sdk`, `zod`, optional `canvas`) are MIT licensed; see each package under `node_modules/`. Generated HTML files include an attribution/license comment for the inlined AntV code.

`insightify` is an independent project, not affiliated with, endorsed by, or sponsored by AntV or Alibaba Group. "AntV", "G2", and "L7" are trademarks of their respective owners. Rendering is adapter-based (`g2spec` / `geospec` / `l7spec` / `render`), allowing other visualization libraries to be added later; `NOTICE` is updated whenever dependencies change.
