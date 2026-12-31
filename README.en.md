<div align="center">

# MCP Prism

**Zero-dependency 24-client MCP config converter (JSON / JSONC / TOML / YAML · 576 pairs), 8 official hardened MCP templates, 22-rule security & Windows `npx` auditor, and 3-layer permission topology workbench**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0-10b981.svg)](#architecture--local-testing)
[![Clients](https://img.shields.io/badge/MCP%20Clients-24%20%C2%B7%20576%20pairs-6366f1.svg)](#supported-24-mcp-client-formats)
[![Tests](https://img.shields.io/badge/Tests-943%20passed-2563eb.svg)](#architecture--local-testing)
[![Online Workbench](https://img.shields.io/badge/Live%20Workbench-GitHub%20Pages-4f46e5.svg)](https://kenxu888.github.io/mcp-prism/)

[简体中文](./README.md) · English · [Live Workbench](https://kenxu888.github.io/mcp-prism/) · [Win / Mac / Linux Releases](https://github.com/kenxu888/mcp-prism/releases/latest) · [Community · LINUX DO](https://linux.do/)

</div>

---

**MCP Prism** is a zero-runtime-dependency toolkit for developers working across **24 AI coding & desktop MCP clients** — including **Claude Desktop, Claude Code, Codex CLI (`config.toml`), Cursor, VS Code, Windsurf, Cline, Antigravity, Gemini CLI, OpenCode, Zed, Roo Code, Trae, Kiro, Cherry Studio, WorkBuddy / CodeBuddy, Qwen Code, Qoder / Lingma, Baidu Comate, Hermes / OpenClaw (`config.yaml`), Goose (`config.yaml`), Kilo Code, LM Studio, and JetBrains AI / Junie**. Run 100% locally in your browser, CLI, or GitHub Actions to perform **lossless 24×24 = 576-pair conversion across JSON, JSONC, TOML, and YAML**, generate ready-to-use configs from **8 pinned official MCP security templates**, run **22 security/compatibility/conflict rules**, visualize a **3-layer Client → Server → Capability prism topology**, and produce **redacted config diffs**.

> [!TIP]
> **100% Local & Offline**: The static workbench enforces strict CSP (`connect-src 'none'`) with zero external CDNs, fonts, or telemetry. Your MCP configs never leave your machine.

---

## Visual Preview (iOS 27 Volumetric Liquid Glass · Light Pearlescent & Dark Sapphire)

### 1. Light Pearlescent · Audit (4-Syntax Workspace · Goose YAML Highlighting · 3D Score Ring & Qwen `trust: true` Detection)
![MCP Prism Light Audit](docs/assets/screenshot-audit-light.png)

### 2. Light Pearlescent · 24-Client `4×6` Bento Conversion Grid (Client Group Filters & Goose YAML Output)
![MCP Prism 24-Client Convert](docs/assets/screenshot-convert-light.png)

### 3. Light Pearlescent · Template Builder (8 Official Hardened Templates · Zero Plaintext Secrets & Windows `cmd /c` · Live 100/100 Score)
![MCP Prism Template Builder](docs/assets/screenshot-templates-light.png)

### 4. Dark Sapphire · 3-Layer Permission Topology (7 Clients Across JSON/TOML/YAML → MCP Servers → Capabilities)
![MCP Prism Dark Topology](docs/assets/screenshot-topology-dark.png)

---

## Key Capabilities

- **Lossless 24-Client Conversion Across JSON, JSONC, TOML & YAML (576 Pairs)**
  - Built-in zero-dependency parsers & serializers for JSONC, TOML, and **YAML** (supporting multi-line block scalars `|` / `>` and exact source line tracking).
  - Handles heterogeneous root keys (`mcpServers`, `servers`, `[mcp_servers.<id>]`, OpenCode `mcp`, Zed `context_servers`, Hermes YAML `mcp_servers:`, Goose YAML `extensions:`), heterogeneous command & env shapes (OpenCode `command: string[]` + `environment`, Zed `command: { path, args, env }`, Goose `cmd` + `envs` + `env_keys` + `uri` + `streamable_http` while safely ignoring Goose `type: builtin` blocks), remote endpoint fields (`url` / `serverUrl` / `httpUrl` / `baseUrl` / `uri`), disabled toggles, and variable interpolation (`${VAR}` / `${env:VAR}` / `{env:VAR}` / `${input:...}`).
  - Automatic **Windows `cmd /c` wrapping** and **POSIX unwrapping**, plus plaintext secret redaction to client-native env placeholders.
- **8 Hardened Official MCP Templates (Web Template Builder + CLI `templates` / `init`)**
  - `filesystem`, `github`, `playwright`, `context7`, `fetch`, `memory`, `sqlite`, `postgres` — all version-pinned, least-privilege scoped, zero plaintext credentials, scoring **100/100 (Grade A, 0 errors)** across all 24 targets.
- **22 Security, Compatibility & Conflict Rules (0–100 Score, Grades A–F)**
  - Detects plaintext secrets, wildcard approvals (`trust: true` on Gemini/Qwen, `alwaysAllow: ["*"]` on Cline/Roo/Kilo, `autoApprove: ["*"]` on Windsurf/Kiro/Qoder), root filesystem exposure, privileged containers, missing Windows `cmd /c`, unpinned packages, and cross-client server conflicts — with client-tailored JSON/TOML/YAML fix snippets.

---

## Prebuilt Zero-Runtime Archives (Windows / macOS / Linux)

Download ready-to-run binaries (bundled with Node 26 SEA + `SHA256SUMS.txt`) from [GitHub Releases](https://github.com/kenxu888/mcp-prism/releases/latest):

| Platform | Archive | Node.js Required | Launch Workbench |
|---|---|---|---|
| **Windows (x64)** | `mcp-prism-win-x64.zip` | No (Node 26 embedded) | Double-click `Start-Workbench.bat` |
| **macOS Apple Silicon** | `mcp-prism-macos-arm64.tar.gz` | No (Node 26 embedded) | Double-click `Start-Workbench.command` |
| **macOS Intel (x64)** | `mcp-prism-macos-x64.tar.gz` | No (Node 26 embedded) | Double-click `Start-Workbench.command` |
| **Linux (x64)** | `mcp-prism-linux-x64.tar.gz` | No (Node 26 embedded) | Run `./start-workbench.sh` |
| **Portable (All OS)** | `mcp-prism-portable.zip` | Yes (Node.js 20+) | Platform launcher or `node mcp-prism.cjs` |

---

## Supported 24 MCP Client Formats

| # | Client | Syntax | Root Key | Notable Schema Details | Default Path |
|---:|---|---|---|---|---|
| 1 | **Claude Desktop** | JSON | `mcpServers` | Standard `command`/`args`/`env`/`url` | `claude_desktop_config.json` |
| 2 | **Claude Code** | JSON | `mcpServers` | `type: stdio\|http\|sse`, `url`, `headers` | `.mcp.json` |
| 3 | **Codex CLI** | TOML | `[mcp_servers.<id>]` | `env_vars`, `http_headers`, `enabled`, `tool_timeout_sec` | `~/.codex/config.toml` |
| 4 | **Cursor** | JSON / JSONC | `mcpServers` | `${env:VAR}`, `envFile`, `disabled` | `.cursor/mcp.json` |
| 5 | **VS Code** | JSON / JSONC | `servers` | `servers` root, `inputs` prompts, `${env:VAR}` | `.vscode/mcp.json` |
| 6 | **Windsurf** | JSON | `mcpServers` | `serverUrl`, `autoApprove`, `disabled` | `~/.codeium/windsurf/mcp_config.json` |
| 7 | **Cline** | JSON | `mcpServers` | `alwaysAllow`, `disabled`, `timeout` | `cline_mcp_settings.json` |
| 8 | **Antigravity** | JSON | `mcpServers` | `serverUrl` / `url`, `headers`, `disabled` | `~/.gemini/antigravity/mcp_config.json` |
| 9 | **Gemini CLI** | JSON | `mcpServers` | `httpUrl` (HTTP) / `url` (SSE), `trust` audited | `~/.gemini/settings.json` |
| 10 | **OpenCode** | JSON / JSONC | `mcp` | `type: local\|remote`, `command: string[]`, `environment`, `{env:VAR}` | `opencode.json` |
| 11 | **Zed** | JSON / JSONC | `context_servers` | Nested `command: { path, args, env }`, `source: "custom"`, `enabled` | `.zed/settings.json` |
| 12 | **Roo Code** | JSON | `mcpServers` | `alwaysAllow`, `disabled`, `timeout` | `.roo/mcp.json` |
| 13 | **Trae** | JSON | `mcpServers` | Standard stdio / HTTP / SSE, `disabled` | `.trae/mcp.json` |
| 14 | **Kiro** | JSON | `mcpServers` | `autoApprove`, `disabled` | `.kiro/settings/mcp.json` |
| 15 | **Cherry Studio** | JSON | `mcpServers` | `isActive`, `baseUrl`, `type: streamableHttp\|sse\|stdio` | `cherry_studio_mcp.json` |
| 16 | **WorkBuddy / CodeBuddy** | JSON | `mcpServers` | `type: stdio\|http\|sse`, `url`, `headers`, `disabled` | `.codebuddy/mcp.json` |
| 17 | **Qwen Code** | JSON | `mcpServers` | `httpUrl` (HTTP) / `url` (SSE), `trust` audited, `timeout` | `~/.qwen/settings.json` |
| 18 | **Qoder / Lingma** | JSON | `mcpServers` | `.qoder/mcp.json` & `.lingma/mcp.json`, `autoApprove`, `disabled` | `.qoder/mcp.json` |
| 19 | **Baidu Comate** | JSON | `mcpServers` | `type: stdio\|http\|sse`, `url`, `headers`, `disabled` | `.comate/mcp.json` |
| 20 | **Hermes / OpenClaw** | **YAML** | `mcp_servers:` | YAML block mapping, `enabled`, `timeout` | `~/.hermes/config.yaml` |
| 21 | **Goose (Block)** | **YAML** | `extensions:` | `cmd`, `envs`, `env_keys`, `uri`, `streamable_http`, skips `builtin` | `~/.config/goose/config.yaml` |
| 22 | **Kilo Code** | JSON | `mcpServers` | `alwaysAllow`, `disabled`, `timeout`, `type` | `.kilocode/mcp.json` |
| 23 | **LM Studio** | JSON | `mcpServers` | Standard `mcpServers` (`command`/`args`/`env`/`url`/`headers`) | `~/.lmstudio/mcp.json` |
| 24 | **JetBrains AI / Junie** | JSON | `mcpServers` | Standard `mcpServers`, `disabled` | `.junie/mcp/mcp.json` |

---

## CLI Quick Start

```bash
git clone https://github.com/kenxu888/mcp-prism.git
cd mcp-prism
npm ci && npm run build

# Launch local Liquid Glass workbench (auto-loads JSON / JSONC / TOML / YAML configs)
node packages/cli/dist/bin.js ui . --lang en

# List 8 official templates and generate hardened configs for any of the 24 clients
node packages/cli/dist/bin.js templates --lang en
node packages/cli/dist/bin.js init filesystem,context7,github,playwright --to hermes --platform windows --out config.yaml
node packages/cli/dist/bin.js init --all --to goose --dir ./src --db-path ./data/dev.db --out goose.yaml

# Audit & convert across JSON, TOML, and YAML
node packages/cli/dist/bin.js audit . --platform windows --lang en --mermaid
node packages/cli/dist/bin.js convert .mcp.json ~/.config/goose/config.yaml ~/.hermes/config.yaml --to codex-cli --out config.toml
```

---

## GitHub Action

```yaml
- uses: kenxu888/mcp-prism@v0.3.0
  with:
    platform: auto
    locale: en
    fail-on: error
    include-mermaid: "true"
    annotate: "true"
    comment-pr: "true"
    github-token: ${{ secrets.GITHUB_TOKEN }}
```

---

## Architecture & Local Testing

```bash
npm run build         # Compile all packages, static workbench & deterministic action.cjs
npm run typecheck     # Strict TypeScript check across all workspaces
npm test              # 903 unit tests (core 506, web 241, cli 116, action 40)
npm run test:release  # 40 cross-platform packaging & launcher tests (943 / 943 total)
npm run check:bundle  # Verify deterministic packages/action/dist/action.cjs
```

## Contributing, License & Community

- Contributions welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md)
- Licensed under the [MIT License](./LICENSE)
- Community Friend Link: **[LINUX DO](https://linux.do/)**
