# v0.2.0 Session 2 Spec — `@mcp-prism/cli` & `@mcp-prism/action` (15 Clients + v0.2.0)

## Goal
Upgrade `@mcp-prism/cli` and `@mcp-prism/action` (plus root `action.yml` and deterministic `packages/action/dist/action.cjs`) to `v0.2.0`, supporting all **15 MCP clients** introduced in `@mcp-prism/core`.

## Hard Constraints
- **Scope**: ONLY edit files inside `packages/cli/src/**`, `packages/cli/tests/**`, `packages/action/src/**`, `packages/action/tests/**`, `packages/action/dist/action.cjs`, and root `action.yml`. Do NOT modify `packages/core`, `apps/web`, `scripts/`, or root `package.json`.
- **Zero Third-Party Runtime Dependencies**, zero `.mts` / `import.meta.url` / dynamic `import()` in CLI.
- **Security & Hygiene**: Never include realistic credential strings, token prefixes, or literal auth header strings.

## CLI Requirements (`packages/cli/`)
1. Bump `CLI_VERSION = "0.2.0"` in `packages/cli/src/cli.ts` (and keep `packages/cli/src/index.ts` consistent).
2. `packages/cli/src/args.ts`:
   - Accept all **15** `ClientFormat` IDs for `--to` and `--client` (read dynamically from `CLIENT_FORMATS` in `@mcp-prism/core` so it can never drift out of sync!).
   - Update `--help` text (en & zh) to list all 15 supported client formats cleanly.
3. `packages/cli/src/discovery.ts`:
   - Auto-discover the new client config filenames safely during directory walk:
     - Dedicated filenames (no content guard needed): `mcp.json`, `mcp.jsonc`, `.mcp.json`, `.mcp.jsonc`, `claude_desktop_config.json`, `mcp_config.json`, `cline_mcp_settings.json`, `opencode.json`, `opencode.jsonc`, `cherry_studio_mcp.json`
     - Content-guarded shared filenames (only include when content actually contains an MCP root key so generic Cargo/VSCode/Zed/Gemini configs without MCP are NEVER false-matched!):
       - `config.toml` → include only if content contains `mcp_servers`
       - `settings.json` / `settings.jsonc` → include only if content matches `/"(?:mcpServers|context_servers|servers)"\s*:/`
4. Tests (`packages/cli/tests/`):
   - Verify `--version` prints `0.2.0`.
   - Verify `convert --to opencode`, `--to zed`, `--to gemini-cli`, `--to antigravity`, `--to cherry-studio`, `--to roo-code`, `--to trae`, `--to kiro` all work cleanly.
   - Verify `discovery.ts` auto-discovers `opencode.json`, `.roo/mcp.json`, `.trae/mcp.json`, `.kiro/settings/mcp.json`, `.zed/settings.json` (with `context_servers`), `.gemini/settings.json` (with `mcpServers`), `cherry_studio_mcp.json`, while SKIPPING plain `settings.json` with no MCP section!

## GitHub Action Requirements (`packages/action/` & `action.yml`)
1. Bump `ACTION_VERSION = "0.2.0"` in `packages/action/src/index.ts`.
2. Update root `action.yml` and `packages/action/src/manifest.ts` description to reflect 15 MCP clients (Claude, Codex TOML, Cursor, VS Code, Windsurf, Cline, Antigravity, Gemini CLI, OpenCode, Zed, Roo Code, Trae, Kiro, Cherry Studio).
3. Update `packages/action/src/action.ts` workspace discovery (`isConfigName` / `isConfigCandidate`):
   - Support `opencode.json`, `opencode.jsonc`, `cherry_studio_mcp.json`, `.roo/mcp.json`, `.trae/mcp.json`, `.kiro/settings/mcp.json`, `.gemini/antigravity/mcp_config.json`, `.gemini/settings.json` (content-guarded for `mcpServers`), `.zed/settings.json` (content-guarded for `context_servers`), and check `/mcpServers|mcp_servers|context_servers|"mcp"\s*:/u` in `isConfigCandidate`.
   - Ensure generic non-MCP `settings.json` and `config.toml` are NOT false-matched!
4. Rebuild deterministic `packages/action/dist/action.cjs` (verify SHA-256 identical on 2 consecutive builds).
5. Expand `packages/action/tests/` to cover OpenCode, Zed, Gemini CLI (`trust: true` error annotation), and non-MCP `settings.json` exclusion.

## Verification
- `npm run -w @mcp-prism/cli typecheck && npm run -w @mcp-prism/cli build && npm run -w @mcp-prism/cli test`
- `npm run -w @mcp-prism/action typecheck && npm run -w @mcp-prism/action build && npm run -w @mcp-prism/action test`
- Verify `packages/action/dist/action.cjs` is deterministically reproducible (2 identical SHA-256 hashes) and clean working tree (no temp dirs left behind).
