<div align="center">

# MCP Prism

**Zero-Runtime-Dependency MCP Multi-Client Config Converter, 22-Rule Security Auditor & 3-Layer Permission Topology Workbench**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0-10b981.svg)](#architecture--testing)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933.svg)](#cli-usage)
[![Online Workbench](https://img.shields.io/badge/Live%20Workbench-GitHub%20Pages-4f46e5.svg)](https://kenxu888.github.io/mcp-prism/)

[简体中文](./README.md) · English · [Live Workbench](https://kenxu888.github.io/mcp-prism/) · [Community · LINUX DO](https://linux.do/)

</div>

---

**MCP Prism** is built for developers juggling MCP server configurations across **Claude Desktop**, **Claude Code**, **Codex CLI (`config.toml`)**, **Cursor**, **VS Code**, **Windsurf**, and **Cline**. With zero third-party runtime dependencies and 100% local execution, it delivers **7-client bidirectional conversion & merging**, a **22-rule security & Windows `npx` compatibility auditor**, a **3-layer interactive permission topology visualizer**, and a **redaction-safe config diff engine** across browser, CLI, native desktop archives, and GitHub Actions.

> [!TIP]
> **100% Local Processing**: The Web Workbench enforces a strict CSP (`connect-src 'none'`) with zero external CDNs, fonts, or telemetry. Your MCP configs never leave your machine.

---

## Visual Preview (iOS 27 Volumetric Liquid Glass Prism · Light & Dark)

### Pearlescent Light · Audit Dashboard (3D Health Ring, 5 Dimensions & One-Click Fix Snippets)
![MCP Prism Light Audit View](docs/assets/screenshot-audit-light.png)

### Pearlescent Light · 7-Client Bidirectional Converter (JSON / JSONC ↔ Codex CLI TOML)
![MCP Prism Light Convert View](docs/assets/screenshot-convert-light.png)

### Sapphire Dark · 3-Layer Permission Topology (Client → MCP Server → Capability)
![MCP Prism Dark Topology View](docs/assets/screenshot-topology-dark.png)

---

## Key Capabilities

- **Bidirectional Conversion & Merging Across 7 MCP Clients**
  - Built-in zero-dependency JSONC and TOML parser/serializer.
  - Handles root keys (`mcpServers`, `servers`, `[mcp_servers.<id>]`), remote endpoint fields (`url`, `serverUrl`), header maps, and enabled/disabled semantics automatically.
  - **Cross-OS Wrapper Adaptation**: Automatically wraps `npx` / `npm` / `yarn` / `pnpx` with `cmd /c` for Windows or unwraps it cleanly for macOS/Linux.
  - **Automatic Secret Env Placeholders**: Converts hardcoded sensitive environment values into `${VAR_NAME}` placeholders on export.
- **22-Rule Audit Engine (0–100 Score, Grades A–F)**
  - Evaluates **Security**, **Compatibility**, **Reliability**, **Conflicts**, and **Hygiene** with exact file/line jump targets and copyable fix snippets.
- **Interactive 3-Layer Permission Topology**
  - Maps **AI Clients → MCP Servers → Capability Domains** (`filesystem`, `shell`, `git`, `database`, `browser`, `network`, `cloud`, `memory`), highlighting high-risk paths and conflicting server definitions, with Mermaid and standalone SVG export.
- **Redaction-Safe Diff Engine**
  - Compares baseline vs. updated configs for score delta, added/removed/changed servers, new/resolved findings, and newly introduced high-risk servers—masking sensitive values as `[REDACTED]`.

---

## Standalone Downloads (No Dev Environment Required)

Download the archive for your platform from [GitHub Releases](https://github.com/kenxu888/mcp-prism/releases/latest), extract the full folder, and launch the local Liquid Glass Workbench (which automatically preloads MCP configs from the directory):

| Platform / Arch | Archive | Node.js Required | Launch Local Workbench |
|---|---|---|---|
| **Windows (x64)** | `mcp-prism-win-x64.zip` | No (Node 26 embedded) | Double-click `Start-Workbench.bat` |
| **macOS (Apple Silicon)** | `mcp-prism-macos-arm64.tar.gz` | No (Node 26 embedded) | Double-click `Start-Workbench.command` |
| **macOS (Intel x64)** | `mcp-prism-macos-x64.tar.gz` | No (Node 26 embedded) | Double-click `Start-Workbench.command` |
| **Linux (x64)** | `mcp-prism-linux-x64.tar.gz` | No (Node 26 embedded) | Run `./start-workbench.sh` |
| **Portable (All OS)** | `mcp-prism-portable.zip` | Yes (Node.js 20+) | OS launcher or `node mcp-prism.cjs` |

> [!NOTE]
> Every release ships with `SHA256SUMS.txt`. On macOS, after verifying the download checksum, remove the quarantine attribute in the extracted folder if Gatekeeper blocks the unsigned open-source binary:
> ```bash
> xattr -dr com.apple.quarantine .
> ```

---

## CLI Usage

```bash
git clone https://github.com/kenxu888/mcp-prism.git
cd mcp-prism
npm ci && npm run build

# Open the local Liquid Glass Workbench preloaded with MCP configs from the current directory
node packages/cli/dist/bin.js ui .

# Audit MCP configs with Windows npx checks and Mermaid topology output
node packages/cli/dist/bin.js audit . --platform windows --mermaid

# Merge and convert multiple client configs into Codex CLI TOML (with auto secret redaction)
node packages/cli/dist/bin.js convert claude_desktop_config.json .cursor/mcp.json --to codex-cli --out config.toml

# Compare two configs and exit with code 2 on score regression or newly added high-risk servers
node packages/cli/dist/bin.js diff base/.mcp.json head/.mcp.json --fail-on-regression

# Export 3-layer permission topology as Mermaid or JSON
node packages/cli/dist/bin.js graph . --format mermaid

# Print all 22 audit rules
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
      - uses: kenxu888/mcp-prism@v0.1.0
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
├── packages/core/       # Zero-dep engine: JSONC/TOML, 7-client converter, 22 rules, topology, diff & formatters
├── packages/cli/        # Zero-dep CLI (7 commands) + local ui preloading HTTP server
├── packages/action/     # Zero-dep GitHub Action + deterministic dist/action.cjs bundle
├── apps/web/            # iOS 27 Volumetric Liquid Glass Prism static workbench
└── scripts/             # Zero-dep standalone bundler, pure Node ZIP/tar.gz & Node 26 SEA packager
```

```bash
npm run build
npm run typecheck
npm test
npm run test:release
```

---

## Contributing & License

Contributions are welcome—see [CONTRIBUTING.md](./CONTRIBUTING.md). Licensed under the [MIT License](./LICENSE).

---

## Friendly Links

- **LINUX DO**: [https://linux.do/](https://linux.do/) — Open-source & developer community.
