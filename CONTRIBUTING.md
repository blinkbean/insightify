# Contributing

Thanks for your interest in improving `insightify`! This document explains
how to set up the project, run checks, and submit changes.

By participating you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Requirements

- Node.js **>= 20** (the CI target is 20/22; see `.nvmrc` if present)
- npm

## Setup

```bash
git clone <your-fork-url>
cd insightify
npm install
npm test
```

PNG rendering needs native `canvas` + `@antv/g2-ssr`. They are optional
dependencies — for an HTML-only, build-free setup run:

```bash
npm install --omit=optional
```

## Checks before opening a PR

```bash
node --check src/*.js     # syntax
npm run lint              # ESLint
npm test                  # unit + integration tests
npm pack --dry-run        # verify the published file list
```

All three must pass. If you changed rendering, also run `npm run gallery` and
confirm the generated images look correct.

## Project layout

```
src/        core modules (data, profile, recommend, prepare, g2spec, render, ...)
scripts/    generators (examples, gallery, setup)
config/     fixed color map
examples/   synthetic sample data
test/       node:test suites + fixtures
```

See the "代码结构" section of [README.zh-CN.md](README.zh-CN.md#代码结构) for a module-by-module map (English summary: [README.md](README.md)).

## Adding a chart type

1. Add a definition in `src/catalog.js`.
2. Add the transform in `src/g2spec.js`.
3. Optionally add rules in `src/recommend.js` and `src/lint.js`.
4. Add sample data in `scripts/gen-examples.js`.
5. Register a gallery entry (`GROUPS`) in `scripts/gallery.js`.
6. Add a test in `test/`.

## Coding conventions

- Pure ESM (`"type": "module"`); no TypeScript. Keep `node --check` clean.
- Follow the existing style: 2-space indentation, `===`/`!==`, explicit errors.
- User-facing MCP strings should go through `tr(zh, en)` from `src/i18n.js`
  so `CHART_LANG=en` works.
- New `*.js` under `src/` is covered by the `files` allowlist automatically.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add violin chart
fix: reject negative values in pie
docs: clarify CHART_LANG
```

## Pull requests

- Keep changes focused; one topic per PR.
- Fill the PR template and link related issues.
- Add or update tests for behavior changes.
- Update `CHANGELOG.md` under the `Unreleased`/current version section.

## Release (maintainers)

1. Bump `version` in `package.json`.
2. Move `CHANGELOG.md` entries under the new version.
3. Commit, then `git tag vX.Y.Z && git push --tags`.
4. The pushed tag triggers `.github/workflows/release.yml`, which runs lint +
   tests and publishes with npm provenance. Configure either the `NPM_TOKEN`
   secret or npm **Trusted Publishing** (OIDC) in the repository settings.

Repository metadata is configured for `blinkbean/insightify`; update
`package.json`, `README.md`, `.github/CODEOWNERS`, and
`.github/ISSUE_TEMPLATE/config.yml` if the repository moves.
