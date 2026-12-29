# v0.2.0 Session 1 Spec — `@mcp-prism/core` (7 → 15 AI Clients Expansion)

## Goal
Upgrade `@mcp-prism/core` to `v0.2.0` (`CORE_VERSION = "0.2.0"`), expanding `ClientFormat` and `CLIENT_FORMATS` from 7 to **15 mainstream AI coding & desktop MCP clients**, with genuine heterogeneous schema normalization, bidirectional lossless conversion, and client-aware audit rules/fix snippets.

## Hard Constraints
- **Scope**: ONLY edit files inside `packages/core/src/**` and `packages/core/tests/**`. Do NOT modify `packages/cli`, `packages/action`, `apps/web`, `scripts/`, or root `package.json`.
- **Zero Node / Third-Party Runtime Dependencies**: Zero `node:*` imports, zero third-party runtime packages.
- **Security & Hygiene**: Never write realistic credential strings, token prefixes, literal auth header strings, or strong-copyleft abbreviations in code or tests (always use plain placeholders like `demo-local-value`).

## The 15 Supported MCP Clients (`ClientFormat` & `CLIENT_FORMATS`)
Keep all 7 existing clients intact and add 8 new mainstream clients:
1. `claude-desktop` — Claude Desktop (`claude_desktop_config.json`, root `mcpServers`, JSON)
2. `claude-code` — Claude Code (`.mcp.json`, root `mcpServers`, JSON)
3. `codex-cli` — Codex CLI (`~/.codex/config.toml`, root `mcp_servers`, TOML)
4. `cursor` — Cursor (`.cursor/mcp.json`, root `mcpServers`, JSON)
5. `vscode` — VS Code (`.vscode/mcp.json`, root `servers`, JSON)
6. `windsurf` — Windsurf (`~/.codeium/windsurf/mcp_config.json`, root `mcpServers`, JSON, `serverUrl`)
7. `cline` — Cline (`cline_mcp_settings.json`, root `mcpServers`, JSON, `alwaysAllow`)
8. **`antigravity`** — Antigravity (`~/.gemini/antigravity/mcp_config.json`, root `mcpServers`, JSON)
   - Detection: path contains `antigravity`
   - Remote endpoint: prefers `serverUrl` (also accepts `url` on input); on convert emits `serverUrl` for remote servers. Supports `disabled`, `headers`, `env`.
9. **`gemini-cli`** — Gemini CLI (`~/.gemini/settings.json`, root `mcpServers`, JSON)
   - Detection: path contains `.gemini/settings` or `gemini` (excluding `antigravity`), or server entries contain `httpUrl` / `trust`
   - Remote endpoint: prefers `httpUrl` for `http` transport and `url` for `sse` transport (accepts both `httpUrl` and `url` on input; on convert emits `httpUrl` for `http`, `url` for `sse`).
   - Trust / auto-approve: **`trust: true`** normalizes into `autoApprove: ["*"]` (preserving `locations.trust`) so **`MP-SEC-003`** automatically catches unrestricted `trust: true` with fix snippet `'{"trust":false}'`! On convert to `gemini-cli`, if `s.autoApprove.includes("*")`, emit `trust: true` (or emit a warning note when partial allowlist cannot be expressed cleanly). Supports `timeout`, `headers`, `env`.
10. **`opencode`** — OpenCode (`opencode.json`, root **`mcp`**, JSON)
    - Detection: path matches `opencode.json` / `opencode.jsonc`, or parsed root has `mcp` object
    - Heterogeneous schema:
      - Root key: `mcp`
      - Transport: `type: "local"` → `"stdio"`, `type: "remote"` → `"http"` (or `"sse"` if URL ends with `/sse`)
      - Command: **`command`** can be **`string[]`** (`[executable, ...args]`)! On normalize: unpack `command[0]` into `server.command` and `command.slice(1)` into `server.args` (preserving `locations["command"]` and `locations["command." + i]` / `locations["args." + i]` so line jumps work cleanly!). Also tolerate string `command` + `args` gracefully.
      - Environment: **`environment`** object normalizes into `server.env` (preserving `locations["environment." + key]`)!
      - Enabled state: `enabled: true | false` (default true).
      - On convert to `opencode`:
        - For stdio: `{ type: "local", command: [cmd, ...args], environment?: {...}, enabled?: false, timeout?: ... }` (respecting `platform: "windows"` → `["cmd", "/c", ...]` and `platform: "posix"` unwrapping!).
        - For remote: `{ type: "remote", url, headers?: {...}, enabled?: false, timeout?: ... }`.
        - Uses `{env:VAR}` or `${VAR}`? OpenCode supports `{env:VAR}` syntax! (Wait: recognize BOTH `${VAR}`, `${env:VAR}`, and `{env:VAR}` in `security.ts` `variables()` & `singleVariable()` so OpenCode `{env:API_KEY}` is recognized as safe variable interpolation and NOT flagged as plaintext secret `MP-SEC-001`!)
11. **`zed`** — Zed (`.zed/settings.json`, root **`context_servers`**, JSON)
    - Detection: path contains `.zed/` or `zed`, or parsed root has `context_servers` object
    - Heterogeneous schema:
      - Root key: `context_servers`
      - Command: Supports BOTH nested object **`command: { path: string, args?: string[], env?: Record<string, string> }`** AND flat `command`/`args`/`env`!
      - On normalize: unpack `command.path`, `command.args`, `command.env` cleanly with accurate `lineMap` locations (`command.path`, `command.args.N`, `command.env.KEY`)!
      - Enabled state: `enabled: true | false` (also tolerate `disabled`).
      - On convert to `zed`:
        - For stdio: `{ source: "custom", command: { path: cmd, args: [...], env?: {...} }, enabled?: false }` (with Windows `cmd /c` wrapping / POSIX unwrapping applied cleanly to `path` & `args`!).
        - For remote: `{ source: "custom", url, headers?: {...}, enabled?: false }`.
12. **`roo-code`** — Roo Code (`.roo/mcp.json`, root `mcpServers`, JSON)
    - Detection: path contains `.roo/` or `roo_mcp` or `roo-code`
    - Schema: `mcpServers`, `alwaysAllow`, `disabled`, `timeout`, `url`/`headers`/`env` (on convert emits `alwaysAllow` like Cline).
13. **`trae`** — Trae (`.trae/mcp.json`, root `mcpServers`, JSON)
    - Detection: path contains `.trae/` or `trae`
    - Schema: `mcpServers`, standard `command`/`args`/`env`/`url`/`headers`/`disabled`.
14. **`kiro`** — Kiro (`.kiro/settings/mcp.json`, root `mcpServers`, JSON)
    - Detection: path contains `.kiro/` or `kiro`
    - Schema: `mcpServers`, `autoApprove`, `disabled`, `url`/`headers`/`env` (on convert emits `autoApprove`).
15. **`cherry-studio`** — Cherry Studio (`cherry_studio_mcp.json`, root `mcpServers`, JSON)
    - Detection: path contains `cherry` or entries use `isActive` / `baseUrl`
    - Schema: `mcpServers`, `type` (`"stdio" | "streamableHttp" | "sse"`), remote endpoint accepts `baseUrl` or `url` (on convert emits `baseUrl` and `type: "streamableHttp"` for HTTP / `"sse"` for SSE / `"stdio"` for stdio), **`isActive: boolean`** (`isActive: false` normalizes to `enabled: false`; on convert emits `isActive: s.enabled`), `headers`, `env`, `timeout`.

## Key Core Refinements Required
1. **`types.ts`**:
   - Expand `ClientFormat` union to all 15 IDs.
   - Expand `urlFieldUsed?: "url" | "serverUrl" | "httpUrl" | "baseUrl"`.
2. **`security.ts`**:
   - Support `{env:VAR_NAME}` interpolation syntax (used by OpenCode) in `variables()` and `singleVariable()` alongside `${VAR}` and `${env:VAR}` so OpenCode configs don't falsely trigger `MP-SEC-001` / `MP-SEC-002`.
3. **`normalize.ts`**:
   - Update `CLIENT_FORMATS` (15 entries, with English `label` & Chinese `labelZh`).
   - Update `detectClientFormat()` with clear precedence (explicit filenames/paths first → unique root keys `mcp` / `context_servers` / `servers` / `mcp_servers` → distinctive entry keys `isActive`/`baseUrl`, `httpUrl`/`trust`, `serverUrl`, `alwaysAllow`/`autoApprove`, `type`, `url` → fallback `claude-desktop`).
   - Update root key lookup to check `[clientInfo(client).rootKey, "mcpServers", "servers", "mcp_servers", "mcp", "context_servers"]`.
   - Normalize OpenCode (`type: "local"|"remote"`, `command: string[]`, `environment`), Zed (`command: { path, args, env }`), Gemini CLI (`httpUrl`, `trust: true` → `autoApprove: ["*"]`), Cherry Studio (`baseUrl`, `isActive: false` → `enabled: false`, `type: "streamableHttp"`), Antigravity (`serverUrl`), Roo Code (`alwaysAllow`), Trae, Kiro.
4. **`audit.ts`**:
   - Set `CORE_VERSION = "0.2.0"`.
   - Ensure client-aware fix snippets & rules work cleanly for all 15 clients:
     - `MP-COMPAT-003`: checks `file.rootKey !== clientInfo(file.format).rootKey`, emits client's expected root key (`mcp`, `context_servers`, `servers`, `mcp_servers`, `mcpServers`).
     - `MP-COMPAT-004`: validates remote URL field per client (`windsurf` & `antigravity` accept `serverUrl`; `gemini-cli` accepts `httpUrl` for HTTP & `url` for SSE; `cherry-studio` accepts `baseUrl` or `url`; others expect `url`).
     - `MP-SEC-001` / `MP-HYG-002`: emit `environment` with `{env:KEY}` for OpenCode, nested `command.env` for Zed, `${env:KEY}` for VS Code/Cursor, `env_vars` for Codex CLI.
     - `MP-SEC-003`: emit `{"trust":false}` when triggered via Gemini CLI `trust: true`.
     - `MP-COMPAT-001` / `MP-COMPAT-002`: emit array `command: ["cmd", "/c", ...]` for OpenCode and `{ command: { path, args } }` for Zed!
     - `MP-HYG-001`: emit `{"isActive":false}` for Cherry Studio, `{"enabled":false}` for OpenCode/Zed, `enabled = false` for Codex CLI, `{"disabled":true}` for others.
5. **`convert.ts`**:
   - Full lossless conversion into all 15 clients (including OpenCode `mcp` + `type: "local"|"remote"` + `command[]` + `environment` + `{env:VAR}`, Zed `context_servers` + `command: { path, args, env }`, Gemini CLI `httpUrl`/`url`/`trust`, Antigravity `serverUrl`, Cherry Studio `baseUrl`/`isActive`/`streamableHttp`, Roo Code `alwaysAllow`, Kiro `autoApprove`, Trae standard).
   - Round-trip fidelity: converting any valid config → OpenCode → Zed → Codex CLI → Gemini CLI → Cherry Studio → Claude Code preserves servers, commands, args, env references, and URLs cleanly!

## Verification
- Update and expand tests across `packages/core/tests/` (detection, normalization, round-trip conversion for all 8 new clients, OpenCode `{env:VAR}` interpolation, Gemini `trust: true` audit, Zed nested command audit & fix snippets, Cherry Studio `isActive` & `baseUrl`, `MP-COMPAT-003`/`004` across all 15 clients).
- Run `npm run -w @mcp-prism/core typecheck`, `npm run -w @mcp-prism/core build`, `npm run -w @mcp-prism/core test` — all passing with 0 errors.
