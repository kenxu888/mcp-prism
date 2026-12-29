# Session 2 Spec — `@mcp-prism/cli` (with Built-in `ui` Local Workbench)

## Goal
Implement the complete, zero-third-party-runtime-dependency CLI in `packages/cli/` on top of `@mcp-prism/core`, including the built-in `mcp-prism ui [paths...]` local Liquid Glass Workbench server so standalone / SEA packages work out of the box with zero extra session.

## Hard Constraints
- **Scope**: ONLY create/edit files inside `packages/cli/src/**` and `packages/cli/tests/**`. Do NOT modify `packages/core`, `packages/action`, `apps/web`, `scripts/`, or root files.
- **Dependencies**: Only Node.js built-ins (`node:*`) and `@mcp-prism/core`. Zero third-party runtime dependencies.
- **CommonJS / SEA Compatibility**:
  - Do NOT use `.mts` files, do NOT use `import.meta.url`, do NOT use dynamic `import()`, and do NOT use top-level `await` in `packages/cli/src/bin.ts` (use `void runCli(...).then(code => { process.exitCode = code; })`) so `scripts/build-standalone.mjs` can bundle all `packages/cli/src/*.ts` into CommonJS cleanly!
- **Windows Sandbox Testing**: In `tests/bin.integration.test.ts`, if `spawnSync` with piped stdio fails with `error.code === "EPERM"` on `win32`, automatically fall back to temporary file-descriptor stdio redirection (`fs.openSync`).
- **Security & Hygiene**: Never write realistic credential strings, token prefixes, authorization header literal tokens, or strong-copyleft license abbreviations anywhere.

## Shared Frozen Global Contracts (Do Not Rename)
1. Embedded Web Assets (set by standalone/SEA bundler):
   `globalThis.__MCP_PRISM_WEB_ASSETS__?: Record<"/index.html" | "/styles.css" | "/app.js", string>`
   When absent (running inside monorepo), walk up at most 5 parent dirs from `process.argv[1]` directory and `process.cwd()` to locate `apps/web/dist/index.html` and read the 3 static files.
2. Browser Preload Script (`/initial.js`, keeping strict `connect-src 'none'` CSP intact):
   `globalThis.__MCP_PRISM_INITIAL__ = {"files":[...]};`
   Escape `<`, `>`, `&`, `\u2028`, `\u2029` safely! Inject `<script defer src="./initial.js"></script>` before `<script defer src="./app.js"></script>` ONLY when local MCP files were preloaded.

## Subcommands & Flags
1. `mcp-prism audit [paths...]`
   - Recursively discovers MCP configs when passed directories (or `.` by default): matches `mcp.json`, `mcp.jsonc`, `.mcp.json`, `claude_desktop_config.json`, `mcp_config.json`, `cline_mcp_settings.json`, `config.toml` (only when file contains `mcp_servers` or explicitly passed!), skipping `.git`, `node_modules`, `dist`, `coverage` (max depth 6).
   - Flags: `-f, --format <text|markdown|json>`, `--lang, --locale <en|zh>`, `--platform <auto|windows|posix>`, `--min-severity <error|warning|info>`, `--fail-on <error|warning|info|none>` (default `error`, exits `2`), `--ignore <ruleIds>` (repeatable/comma), `--mermaid`, `--stdin` / `-`, `--client <ClientFormat>` (optional format override for stdin/ambiguous file), `--out <file>` (auto-creates parent dirs), `--no-color` (respect `NO_COLOR` non-empty check).
2. `mcp-prism convert [paths...] --to <ClientFormat>`
   - Converts/merges input MCP configs into target client (`claude-desktop|claude-code|codex-cli|cursor|vscode|windsurf|cline`).
   - Flags: `--to <ClientFormat>` (required), `--platform <auto|windows|posix>`, `--redact` (convert plaintext secrets to env interpolation), `--no-disabled` (`includeDisabled: false`), `--stdin` / `-`, `--client <ClientFormat>`, `--out <file>`, `--lang, --locale <en|zh>` (prints conversion notes to stderr when non-empty).
3. `mcp-prism merge [paths...] --to <ClientFormat>`
   - Alias/dedicated multi-file merge command with `--fail-on-conflict` (exits `2` if `serverConflicts.length > 0`).
4. `mcp-prism graph [paths...]`
   - Outputs Mermaid `flowchart LR` (`--format mermaid`, default) or raw JSON (`--format json`), supports `--out`.
5. `mcp-prism diff <base> <head>` (or `--base <paths> --head <paths>`)
   - Compares two sets of MCP configs, supports `-f, --format <text|markdown|json>`, `--lang, --locale <en|zh>`, `--platform`, `--ignore`, `--fail-on-regression` (exits `2` if `scoreDelta < 0` or new `error` findings or `newlyAddedHighRisk.length > 0`), `--out`.
6. `mcp-prism rules`
   - Prints all 22 rules (`RULE_CATALOG`) in `text` or `json` (`--lang en|zh`).
7. `mcp-prism ui [paths...]`
   - Launches local HTTP server serving the Liquid Glass Workbench on `--host` (default `127.0.0.1`, warns on stderr if non-loopback, normalizes `0.0.0.0`/`::` to `127.0.0.1`/`[::1]` for browser URL) and `--port` (default `4173`, retries up to 10 consecutive ports then `0` if default busy; fails if explicit `--port` busy).
   - Supports `--no-open`, `--lang, --locale <en|zh>`, injectable `CliIO.signal` and `CliIO.openBrowser` for tests.
   - If explicit `[paths...]` provided, fails if missing/empty; if no paths provided, silently preloads any discovered MCP configs in `cwd`, or starts cleanly with built-in presets if none exist.
   - Strict allowlist routes ONLY (`/`, `/index.html`, `/styles.css`, `/app.js`, and `/initial.js` when preloaded), `GET`/`HEAD` only (`405` otherwise), `404` for everything else.
8. Global `-h, --help`, `-v, --version` (short-circuit before validating unrelated flags!).

Exit codes: `0` success, `1` usage/IO error, `2` policy failure.

## Verification
Write thorough Vitest tests in `packages/cli/tests/`:
- `args.test.ts`, `discovery.test.ts`, `cli.test.ts`, `ui.test.ts`, `bin.integration.test.ts`

All commands must pass:
- `npm run -w @mcp-prism/cli typecheck`
- `npm run -w @mcp-prism/cli build`
- `npm run -w @mcp-prism/cli test`
