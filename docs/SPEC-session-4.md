# Session 4 Spec — `@mcp-prism/web` (iOS 27 Volumetric Liquid Glass Prism Workbench)

## Goal
Build an extraordinary, zero-backend, 100% browser-local static Web Workbench in `apps/web/` on top of `@mcp-prism/core`, crafted in an authentic **iOS 27 Volumetric Liquid Glass Prism (苹果立体液态玻璃棱镜高级感)** design system, ready for GitHub Pages (`apps/web/dist/`) AND local `mcp-prism ui` preloading.

## Hard Constraints
- **Scope**: ONLY create/edit files inside `apps/web/src/**`, `apps/web/tests/**`, and generated `apps/web/dist/**`. Do NOT modify `packages/core`, `packages/cli`, `packages/action`, `scripts/`, or root files.
- **Zero external runtime dependencies / CDN**: No external CSS/JS/font CDN links, strict CSP (`connect-src 'none'`), ZERO `node:*` imports in `apps/web/src/**`.
- **Security & Hygiene**: Escape ALL untrusted config/server/command/URL text rendered into HTML or SVG (zero XSS). Never write realistic credential strings, token prefixes, or strong-copyleft license abbreviations in presets, code, or tests (use plain placeholder words like `demo-local-value`).

## Frozen Local Preload Contract (Shared with CLI & Release Bundle)
On boot, check `globalThis.__MCP_PRISM_INITIAL__`:
```ts
interface PreloadedMcpWorkspace {
  files?: Array<{ path: string; content: string; format?: ClientFormat }>;
}
```
If present with a valid non-empty `files` array, boot with those preloaded files (`preset = undefined`, `active = 0`). Otherwise boot normally with the default built-in preset (keeping GitHub Pages static behavior 100% unchanged).

## Visual Design Mandate — iOS 27 Volumetric Liquid Glass Prism
Craft the same Apple-grade volumetric optical aesthetic (with Prism refractive accent identity!):
1. **Dual Optical Themes (`Light Pearlescent Prism Glass` Default + `Dark Sapphire Prism Glass` Toggle)**:
   - Animated translucent optical aurora backdrop orbs + subtle prism refraction ribbons behind frosted glass panels (`backdrop-filter: blur(28px) saturate(195%)`, `-webkit-backdrop-filter`).
   - Volumetric multi-stop translucent fills (`--pane`, `--lens`), dual-rim 3D specular bevels (`inset 0 1.5px 0 rgba(255,255,255,0.92)`), layered ambient elevation shadows, lightweight pointer-reactive specular sheen (`--mx`, `--my`), and `prefers-reduced-motion` support.
   - Custom inline SVG volumetric **Prism** emblem in the floating top navigation bar!
   - Crisp high-contrast ink in BOTH Light and Dark modes, clean single-chevron custom `<select>` styling (`-webkit-appearance: none; appearance: none;` + `select::picker-icon { display: none; }` with exact vertical centering — NO double native dropdown arrow!), responsive from `1440px+` desktop down to mobile.
2. **Floating Glass Navigation Dock (4 Interactive Views)**:
   - **View 1: `体检诊断 / Audit` (Default)**:
     - Sculpted **3D SVG Liquid Health Score Ring** (`0–100` + Grade `A–F`), 5 glass category progress capsules (`Security`, `Compatibility`, `Reliability`, `Conflicts`, `Hygiene`), 4 KPI stat cards (`Clients`, `Servers`, `High Risk`, `Conflicts`), target-platform segmented pill (`Auto / Windows / POSIX`).
     - Severity & category filters, keyword search, **Copy Markdown** / **Download JSON** buttons, and finding cards with click-to-jump `file:line`, localized explanation, and expandable **1-Click Copy Fix Snippet**!
   - **View 2: `多端互转 / Convert & Merge` (Flagship Killer Feature!)**:
     - Left/top target client pill selector across all **7 AI clients** (`Claude Desktop`, `Claude Code`, `Codex CLI (TOML)`, `Cursor`, `VS Code`, `Windsurf`, `Cline`)!
     - Interactive option toggles: **Target OS (`Auto` / `Windows cmd /c` / `POSIX Unwrap`)**, **Auto-Redact Secrets (`明文转环境变量`)**, **Include Disabled (`保留禁用项`)**.
     - Live syntax-highlighted output preview (JSON or Codex TOML) with **1-Click Copy Output** & **Download Target File** (auto-naming `config.toml`, `.mcp.json`, `claude_desktop_config.json`, etc.!), plus transparent **Conversion Notes** glass cards!
   - **View 3: `权限拓扑 / Topology` (Interactive 3-Layer Prism SVG Graph)**:
     - Deterministically renders `report.topology` as a crisp **3-column Prism SVG Graph**: **Layer 0 AI Clients → Layer 1 MCP Servers → Layer 2 Capability Domains** (`shell`, `filesystem`, `database`, `browser`, `git`, `network`, `cloud`, `memory`)!
     - High-risk `shell`/privileged paths highlighted with glowing ruby-amber curves, conflicting servers with pulsing crimson halos, bright readable dimmed opacity (`0.62` for unselected nodes, `0.42` for unselected edges) so Dark Liquid Glass stays razor sharp!
     - Interactive Zoom (`- / 100% / +`), pan, **Click any Client/Server/Capability node** to open a rich glass Inspector card, plus **Copy Mermaid** & **Download Self-Contained SVG**!
   - **View 4: `配置对比 / Diff`**:
     - Dual Base vs Head syntax-highlighted editors + **Load Hardening Example** & **Swap** buttons, Score Delta hero banner, Newly Added High-Risk alert card, Added/Removed/Changed Servers (with automatic `[REDACTED]` masking), and New vs Resolved Findings + **Copy Diff Markdown**!
3. **Left Column — Multi-Client Studio**:
   - **3 Built-in Realistic Bilingual Presets** (zero realistic secret strings!):
     1. `多端混用排错 (Multi-Client Conflict)` — 3 real files simultaneously (`claude_desktop_config.json`, `.cursor/mcp.json`, `~/.codex/config.toml`) showcasing cross-client duplicate conflict, Windows bare `npx`, unpinned packages, root filesystem risk, and rich 3-layer Prism topology!
     2. `Windows 排错与加固 (Windows Fix)` — `.vscode/mcp.json` + `.mcp.json` demonstrating `npx` without `cmd /c`, plaintext env placeholder (`demo-local-value`), HTTP endpoint, and instant one-click conversion to Codex TOML / Windsurf!
     3. `安全加固对比 (Hardening Diff)` — Base (insecure, score F/D) vs Hardened Head (score A/100) for instant Diff demonstration!
   - Multi-file capsule tabs (with auto-detected client badge), add/rename/delete/drag-and-drop `.json`/`.jsonc`/`.toml` files, syntax-highlighted JSON/TOML editor with line numbers and horizontal-scroll hint, and instant debounced analysis!
4. **Glass Footer**:
   - `100% 浏览器本地分析，配置永不上传` privacy badge
   - GitHub link (`https://github.com/kenxu888/mcp-prism`)
   - **LINUX DO 社区友链** (`https://linux.do/`)

## Verification
Write thorough Vitest tests in `apps/web/tests/`:
- `render.test.ts` (all 3 presets, Audit/Convert/Topology/Diff renderers, XSS escaping, `zh`/`en` switching, dimmed node opacity `0.62`)
- `build.test.ts` (verifies `apps/web/dist/{index.html,styles.css,app.js,.nojekyll}`, `/["']node:[a-z]|\brequire\(/i` check, Light & Dark Liquid Glass CSS tokens, mocked browser controller tests for all 4 views + 7-client Convert + `globalThis.__MCP_PRISM_INITIAL__` preloading + LINUX DO link!)

All commands must pass:
- `npm run -w @mcp-prism/web typecheck`
- `npm run -w @mcp-prism/web build`
- `npm run -w @mcp-prism/web test`
