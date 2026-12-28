# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x   | ✅ |

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Preferred: use GitHub's **private vulnerability reporting** on the repository
(Security → Report a vulnerability).

Fallback: contact the maintainer listed in `package.json` (`author`).

We aim to acknowledge reports within a few days and will coordinate a fix and
disclosure timeline with you.

## Scope (areas to test)

`insightify` reads data and writes files on the host, and can run as an
HTTP service. Especially relevant areas:

- **Path allowlist bypass** — `src/paths.js` restricts data reads / output
  writes to `CHART_ALLOWED_DIRS`; symlinks resolving outside must be blocked.
- **SSRF via remote `url`** — `src/data.js` blocks loopback/private/link-local
  hosts by default; verify `CHART_ALLOWED_HOSTS` and redirect handling.
- **HTTP mode exposure** — HTTP mode disables local `path` and pins output to
  `CHART_OUT_DIR`. It has **no authentication**; do not expose it publicly
  without a reverse proxy / authentication layer.
- **Spec injection** — `spec` (including `calc` / `filter` expressions) must not
  allow code execution or filesystem access beyond the allowlist.
- **Renderer isolation** — PNG rendering runs in a subprocess with a timeout;
  report crashes or timeouts that leak resources.

## Deployment hardening

- Bind HTTP mode to `127.0.0.1` unless behind an authenticating proxy.
- Set `CHART_ALLOWED_HOSTS` / `CHART_HTTP_ALLOWED_HOSTS` explicitly.
- Keep `CHART_ALLOW_URL=0` if you do not need remote data sources.
