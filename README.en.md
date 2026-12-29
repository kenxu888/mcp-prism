<div align="center">

# MCP Prism

**Zero-Runtime-Dependency 15-Client MCP Config Converter, 22-Rule Security Auditor & 3-Layer Permission Topology Workbench**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0-10b981.svg)](#architecture--testing)
[![Clients](https://img.shields.io/badge/MCP%20Clients-15-6366f1.svg)](#supported-15-ai-clients)
[![Online Workbench](https://img.shields.io/badge/Live%20Workbench-GitHub%20Pages-4f46e5.svg)](https://kenxu888.github.io/mcp-prism/)

[简体中文](./README.md) · English · [Live Workbench](https://kenxu888.github.io/mcp-prism/) · [Community · LINUX DO](https://linux.do/)

</div>

---

**MCP Prism** is built for developers managing MCP server configurations across **15 mainstream AI clients**: **Claude Desktop, Claude Code, Codex CLI (`config.toml`), Cursor, VS Code, Windsurf, Cline, Antigravity, Gemini CLI, OpenCode, Zed, Roo Code, Trae, Kiro, and Cherry Studio**. With zero third-party runtime dependencies and 100% local execution, it delivers **lossless 15-client bidirectional conversion (225 verified client pairs)**, a **22-rule security & Windows `npx` compatibility auditor**, a **3-layer interactive permission topology visualizer**, and a **redaction-safe config diff engine** across browser, CLI, native desktop archives, and GitHub Actions.

> [!TIP]
> **100% Local Processing**: The Web Workbench enforces a strict CSP (`connect-src 'none'`) with zero external CDNs, fonts, or telemetry. Your MCP configs never leave your machine.

---

## Visual Preview (iOS 27 Volumetric Liquid Glass Prism · Light & Dark)

### Pearlescent Light · Audit Dashboard (3D Health Ring, 5 Dimensions & Client-Aware Fixes)
![MCP Prism Light Audit View](docs/assets/screenshot-audit-light.png)

### Pearlescent Light · 15-Client Bidirectional Converter (`5×3` Liquid Glass Grid · OpenCode / Zed / Codex TOML)
![MCP Prism Light Convert View](docs/assets/screenshot-convert-light.png)

### Sapphire Dark · 3-Layer Permission Topology (Client → MCP Server → Capability)
![MCP Prism Dark Topology View](docs/assets/screenshot-topology-dark.png)

---

## Supported 15 AI Clients

| # | Client | Syntax | Root Key | Notable Schema Features | Default Path |
|---:|---|---|---|---|---|
| 1 | **Claude Desktop** | JSON | `mcpServers` | Standard `command`/`args`/`env`/`url` | `claude_desktop_config.json` |
| 2 | **Claude Code** | JSON | `mcpServers` | `type: stdio\|http\|sse`, `url`, `headers` | `.mcp.json` |
| 3 | **Codex CLI** | TOML | `[mcp_servers.<id>]` | `env_vars`, `http_headers`, `enabled`, `tool_timeout_sec` | `~/.codex/config.toml` |
| 4 | **Cursor** | JSON / JSONC | `mcpServers` | `${env:VAR}`, `envFile`, `disabled` | `.cursor/mcp.json` |
| 5 | **VS Code** | JSON / JSONC | `servers` | `servers` root key, `inputs` prompts, `${env:VAR}` | `.vscode/mcp.json` |
| 6 | **Windsurf** | JSON | `mcpServers` | Remote `serverUrl`, `autoApprove`, `disabled` | `~/.codeium/windsurf/mcp_config.json` |
| 7 | **Cline** | JSON | `mcpServers` | `alwaysAllow`, `disabled`, `timeout` | `cline_mcp_settings.json` |
| 8 | **Antigravity** | JSON | `mcpServers` | Remote `serverUrl` / `url`, `headers`, `disabled` | `~/.gemini/antigravity/mcp_config.json` |
| 9 | **Gemini CLI** | JSON | `mcpServers` | `httpUrl` (HTTP) / `url` (SSE), `trust: true` (audited by `MP-SEC-003`) | `~/.gemini/settings.json` |
| 10 | **OpenCode** | JSON / JSONC | `mcp` | `type: local\|remote`, `command: string[]`, `environment`, `{env:VAR}` | `opencode.json` |
| 11 | **Zed** | JSON / JSONC | `context_servers` | Nested `command: { path, args, env }`, `source: "custom"`, `enabled` | `.zed/settings.json` |
| 12 | **Roo Code** | JSON | `mcpServers` | `alwaysAllow`, `disabled`, `timeout` | `.roo/mcp.json` |
| 13 | **Trae** | JSON | `mcpServers` | Standard stdio / HTTP / SSE, `disabled` | `.trae/mcp.json` |
| 14 | **Kiro** | JSON | `mcpServers` | `autoApprove`, `disabled` | `.kiro/settings/mcp.json` |
| 15 | **Cherry Studio** | JSON | `mcpServers` | `isActive`, `baseUrl`, `type: streamableHttp\|sse\|stdio` | `cherry_studio_mcp.json` |

---

## Standalone Downloads (No Dev Environment Required)

Download the archive for your platform from [GitHub Releases](https://github.com/kenxu888/mcp-prism/releases/latest), extract the full folder, and launch the local Liquid Glass Workbench (automatically preloading MCP configs from the directory):

| Platform / Arch | Archive | Node.js Required | Launch Local Workbench |
|---|---|---|---|
| **Windows (x64)** | `mcp-prism-win-x64.zip` | No (Node 26 embedded) | Double-click `Start-Workbench.bat` |
| **macOS (Apple Silicon)** | `mcp-prism-macos-arm64.tar.gz` | No (Node 26 embedded) | Double-click `Start-Workbench.command` |
| **macOS (Intel x64)** | `mcp-prism-macos-x64.tar.gz` | No (Node 26 embedded) | Double-click `Start-Workbench.command` |
| **Linux (x64)** | `mcp-prism-linux-x64.tar.gz` | No (Node 26 embedded) | Run `./start-workbench.sh` |
| **Portable (All OS)** | `mcp-prism-portable.zip` | Yes (Node.js 20+) | OS launcher or `node mcp-prism.cjs` |

> [!NOTE]
> Every release ships with `SHA256SUMS.txt`. On macOS, after verifying the checksum, remove the quarantine attribute in the extracted folder if Gatekeeper blocks the unsigned open-source binary:
> ```bash
> xattr -dr com.apple.quarantine .
> ```

---

## CLI Usage

```bash
git clone https://github.com/kenxu888/mcp-prism.git
cd mcp-prism
npm ci && npm run build

# Launch the local Liquid Glass Workbench preloaded with MCP configs from the current directory
node packages/cli/dist/bin.js ui .

# Audit all discovered configs across 15 clients with Windows npx checks
node packages/cli/dist/bin.js audit . --platform windows --mermaid

# Merge heterogeneous configs (Claude, OpenCode, Zed, Gemini) into Codex CLI TOML
node packages/cli/dist/bin.js convert claude_desktop_config.json opencode.json .zed/settings.json --to codex-cli --out config.toml

# Convert into OpenCode format (root: mcp, command[], environment, {env:VAR})
node packages/cli/dist/bin.js convert .mcp.json --to opencode --redact --out opencode.json

# Compare two configs and fail with exit code 2 on regression or newly added high-risk servers
node packages/cli/dist/bin.js diff base/.mcp.json head/.mcp.json --fail-on-regression

# Export 3-layer permission topology or list all 22 audit rules
node packages/cli/dist/bin.js graph . --format mermaid
node packages/cli/dist/bin.js rules
```

---

## GitHub Action

```yaml
name: MCP Config Audit

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read
  pull-requests: write

jobs:
  mcp-prism:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: kenxu888/mcp-prism@v0.2.0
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

## Architecture & Testing

```text
mcp-prism/
├── packages/core/       # Zero-dep engine: JSONC/TOML, 15-client converter, 22 rules, topology, diff & formatters
├── packages/cli/        # Zero-dep CLI (7 commands) + local ui preloading HTTP server
├── packages/action/     # Zero-dep GitHub Action + deterministic dist/action.cjs bundle
├── apps/web/            # iOS 27 Volumetric Liquid Glass Prism workbench (15 bespoke client icons)
└── scripts/             # Zero-dep standalone bundler, pure Node ZIP/tar.gz & Node 26 SEA packager
```

```bash
npm run build
npm run typecheck
npm test              # 633 unit & integration tests across core, CLI, Action, and Web
npm run test:release  # 40 cross-platform packaging tests (673 total passing)
```

---

## Contributing & License

Contributions are welcome—see [CONTRIBUTING.md](./CONTRIBUTING.md). Licensed under the [MIT License](./LICENSE).

---

## Friendly Links

- **LINUX DO**: [https://linux.do/](https://linux.do/) — Open-source & developer community.
