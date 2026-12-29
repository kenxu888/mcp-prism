# v0.2.0 Session 3 Spec — `@mcp-prism/web` (15-Client iOS 27 Liquid Glass Workbench)

## Goal
Upgrade `@mcp-prism/web` to `v0.2.0` (`WEB_VERSION = "0.2.0"`), showcasing all **15 mainstream MCP clients** with bespoke vector icons, balanced iOS 27 Volumetric Liquid Glass UI layout, and rich heterogeneous presets (including OpenCode `opencode.json`, Zed `.zed/settings.json`, Gemini CLI `.gemini/settings.json`, Codex CLI `config.toml`, Claude Desktop, Antigravity, Cherry Studio, etc.).

## Hard Constraints
- **Scope**: ONLY edit files inside `apps/web/src/**`, `apps/web/tests/**`, and generated `apps/web/dist/**`. Do NOT modify `packages/core`, `packages/cli`, `packages/action`, `scripts/`, or root `package.json`.
- **Zero external CDN / fonts / `node:*` imports**, strict CSP (`connect-src 'none'`), all dynamic HTML/SVG strictly escaped, zero inline `style=` attributes in generated HTML.
- **Security & Hygiene**: Never include realistic credential strings, token prefixes, or strong-copyleft abbreviations in presets, code, or tests.

## Required Enhancements
1. **Bump `WEB_VERSION = "0.2.0"`** in `apps/web/src/index.ts`.
2. **Bespoke Client Icons & Brand Tints for All 15 Clients (`html.ts` & `styles.css`)**:
   - Add clean, distinct minimal SVG glyphs and refined color tints (readable in both Light Pearlescent & Dark Sapphire themes!) for all 8 new clients: `antigravity`, `gemini-cli`, `opencode`, `zed`, `roo-code`, `trae`, `kiro`, `cherry-studio` alongside the original 7.
3. **Luxurious 15-Client Convert Grid (`convert.ts` & `styles.css`)**:
   - Keep the Convert view's 15 target client pills ultra-clean, symmetrical, and scannable at `1440×900` (e.g. a crisp responsive CSS grid `repeat(auto-fill, minmax(148px, 1fr))` or compact 3×5 glass pill layout with subtle syntax/schema hint badges like `TOML`, `mcp[]`, `context` where helpful, zero awkward orphan wrapping!).
   - Display a subtle target-format metadata chip next to the output filename (e.g., `opencode.json · root: mcp`, `.zed/settings.json · root: context_servers`, `config.toml · TOML`, `~/.gemini/settings.json · httpUrl`) so users immediately see the schema difference when clicking between clients!
4. **Upgraded Presets Showcasing All Heterogeneous Formats (`state.ts`)**:
   - Upgrade the default preset `conflict` (`多端混用排错` / `Multi-Client Conflict`) OR add a 4th preset `"ecosystem"` (`跨生态 5 端混用` / `Cross-Ecosystem 5-Client`) — actually keep the 3 presets AND upgrade `conflict` (default) to include **4 heterogeneous real-world configs** right on boot:
     - `claude_desktop_config.json` (Claude Desktop, JSON `mcpServers`)
     - `opencode.json` (OpenCode, JSON `mcp` with `type: "local"`, `command: [...]`, `environment`, plus a remote server!)
     - `~/.codex/config.toml` (Codex CLI, TOML `[mcp_servers.*]`)
     - `~/.gemini/settings.json` (Gemini CLI, `httpUrl` + `trust: true` triggering `MP-SEC-003`!)
   - Plus add a 4th preset `zed_cherry` (`Zed + Antigravity + Cherry` / `Zed · Antigravity · Cherry`) showcasing Zed `context_servers` nested `command: { path, args, env }`, Antigravity `serverUrl`, and Cherry Studio `isActive: false` + `baseUrl`!
   - Keep `windows` (`Windows 排错与加固`) and `hardening` (`安全加固对比`, still demonstrating dramatic score jump e.g. `28 → 100`!).
5. **Tests (`apps/web/tests/`)**:
   - Update and expand unit + build tests to verify all 15 clients render valid icons/labels/conversion outputs, all 4 presets × 2 locales × 2 themes × 4 views pass markup & SVG XML & zero-inline-style checks, and `WEB_VERSION === "0.2.0"`.

## Verification
- `npm run -w @mcp-prism/web typecheck`
- `npm run -w @mcp-prism/web build`
- `npm run -w @mcp-prism/web test`
- Confirm 0 errors, all tests passing, and clean `apps/web/dist/` output.
