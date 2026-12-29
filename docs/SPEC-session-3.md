# Session 3 Spec — `@mcp-prism/action` & `action.yml`

## Goal
Implement the complete, zero-third-party-runtime-dependency GitHub Action in `packages/action/` and root `action.yml` on top of `@mcp-prism/core`, bundled deterministically into `packages/action/dist/action.cjs`.

## Hard Constraints
- **Scope**: ONLY create/edit files inside `packages/action/src/**`, `packages/action/tests/**`, `packages/action/dist/action.cjs`, and root `action.yml`. Do NOT modify `packages/core`, `packages/cli`, `apps/web`, `scripts/`, or root `package.json`.
- **Dependencies**: Only Node.js built-ins (`node:*`), native `fetch`, and `@mcp-prism/core`. Zero third-party runtime dependencies.
- **Windows Sandbox Testing**: In `tests/bundle.integration.test.ts`, fall back to temporary file-descriptor stdio redirection on `win32` `EPERM`.
- **Security & Hygiene**: Never write realistic credential strings, token prefixes, literal auth header tokens, or strong-copyleft license abbreviations. Never log tokens. Always enforce workspace boundary via `realpathSync`, sanitize workflow annotations (with structured `title`), cap PR comment pagination (max 20 pages), safely truncate comments > 65,536 chars closing any open code fence, and recursively `mkdirSync` temp dir before `mkdtempSync`.

## `action.yml` Contract
- `name: MCP Prism`
- `description: Audit MCP client configs (Claude, Codex TOML, Cursor, VS Code, Windsurf, Cline) for security risks, Windows npx compatibility, and conflicts.`
- `branding`: `icon: shield`, `color: blue`
- `runs`: `using: node20`, `main: packages/action/dist/action.cjs`
- **Inputs**:
  - `files`: Comma/newline-separated MCP config files or directories (optional; defaults to scanning workspace for MCP config files)
  - `base-files`: Optional baseline MCP files/directories for Diff comparison
  - `platform`: `auto` | `windows` | `posix` (default `auto`)
  - `locale`: `en` | `zh` (default `en`)
  - `min-severity`: `info` | `warning` | `error` (default `info`)
  - `fail-on`: `error` | `warning` | `info` | `none` (default `error`)
  - `ignore-rules`: Comma/newline-separated rule IDs to suppress
  - `include-mermaid`: `true` | `false` (default `true`)
  - `max-findings`: Positive integer string (default `40`)
  - `write-summary`: `true` | `false` (default `true`)
  - `annotate`: `true` | `false` (default `true`, structured `::error file=...,line=...,title=...::...`, capped at 50)
  - `comment-pr`: `true` | `false` (default `false`, idempotent `<!-- mcp-prism-comment -->`)
  - `github-token`: Optional token (falls back to `env.GITHUB_TOKEN` when unset; never logged)
  - `working-directory`: Optional base directory inside workspace
- **Outputs**:
  - `score`, `grade`, `server-count`, `high-risk-count`, `conflict-count`, `error-count`, `warning-count`, `info-count`, `passed`, `score-delta`, `report-json-path`, `report-markdown-path`

## Verification
Write thorough tests in `packages/action/tests/`:
- `inputs.test.ts`, `github.test.ts`, `action.test.ts`, `manifest.test.ts`, `bundle.integration.test.ts`

All commands must pass:
- `npm run -w @mcp-prism/action typecheck`
- `npm run -w @mcp-prism/action build`
- `npm run -w @mcp-prism/action test`
