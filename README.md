<div align="center">

# MCP Prism

**零运行时依赖的 24 大 AI 客户端 MCP 配置互转（JSON / JSONC / TOML / YAML · 576 组全通）、8 官方安全模板快建、22 项安全体检与 3 层权限拓扑工作台**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0-10b981.svg)](#架构设计与本地测试)
[![Clients](https://img.shields.io/badge/MCP%20Clients-24%20%C2%B7%20576%20pairs-6366f1.svg)](#支持的-24-大主流-ai-客户端格式)
[![Tests](https://img.shields.io/badge/Tests-943%20passed-2563eb.svg)](#架构设计与本地测试)
[![Online Workbench](https://img.shields.io/badge/Live%20Workbench-GitHub%20Pages-4f46e5.svg)](https://kenxu888.github.io/mcp-prism/)

简体中文 · [English](./README.en.md) · [在线工作台](https://kenxu888.github.io/mcp-prism/) · [Win / Mac / Linux 下载包](https://github.com/kenxu888/mcp-prism/releases/latest) · [社区交流 · LINUX DO](https://linux.do/)

</div>

---

**MCP Prism** 面向同时使用 **Claude Desktop、Claude Code、Codex CLI (`config.toml`)、Cursor、VS Code、Windsurf、Cline、Antigravity、Gemini CLI、OpenCode、Zed、Roo Code、Trae、Kiro、Cherry Studio、WorkBuddy / CodeBuddy、Qwen Code、Qoder / 通义灵码、文心快码 Comate、Hermes / OpenClaw (`config.yaml`)、Goose (`config.yaml`)、Kilo Code、LM Studio、JetBrains AI / Junie** 等 **24 大主流 AI 客户端** 的开发者。无需上传配置、不依赖任何第三方运行时包，即可在浏览器、本地命令行或 GitHub Actions 中完成 **24 大客户端 JSON / JSONC / TOML / YAML 四语法无损双向互转（24×24 = 576 组全链路校验）**、**8 大官方安全 MCP 模板一键快建**、**22 项安全/Windows `npx` 兼容性/跨端冲突体检**、**3 层棱镜权限拓扑可视化** 与 **安全脱敏 Diff 对比**。

> [!TIP]
> **100% 本地运算，隐私零上传**：Web 工作台采用严格 CSP（`connect-src 'none'`），无任何外部 CDN、字体或分析埋点，所有 JSON / JSONC / TOML / YAML 配置解析与脱敏审计完全在本地完成。

---

## 界面预览（iOS 27 立体液态玻璃棱镜双主题）

### 1. 浅色珠光 · 体检诊断（四语法工作区 · Goose YAML 高亮 · 3D 评分环与 Qwen `trust: true` 检测）
![MCP Prism 浅色珠光体检诊断](docs/assets/screenshot-audit-light.png)

### 2. 浅色珠光 · 24 大客户端 `4×6` Bento 互转栅格（含「国内主力 / 异构语法」分组 · Goose YAML 实时输出）
![MCP Prism 24 大客户端互转](docs/assets/screenshot-convert-light.png)

### 3. 浅色珠光 · 模板快建（8 大官方安全 MCP 模板 · 零明文占位符 + Windows `cmd /c` 自动适配 · 100 分实时评分）
![MCP Prism 8 官方安全模板快建](docs/assets/screenshot-templates-light.png)

### 4. 深色蓝宝石 · 3 层权限拓扑（四语法 7 端 → MCP 服务器 → 能力域交互检视与高风险红橙路径）
![MCP Prism 深色蓝宝石权限拓扑](docs/assets/screenshot-topology-dark.png)

---

## 核心特性

- **24 大主流 MCP 客户端 JSON / JSONC / TOML / YAML 四语法无损双向互转（576 组全通）**
  - 原生内置零依赖 JSONC（保留注释容错）、TOML 与 **YAML（含多行块标量 `|` / `>` 与精确行号追踪）** 解析/序列化器。
  - 自动处理异构根键（`mcpServers` / `servers` / `[mcp_servers.<id>]` / OpenCode `mcp` / Zed `context_servers` / Hermes YAML `mcp_servers:` / Goose YAML `extensions:`）、异构命令结构（OpenCode `command: [cmd, ...args]` + `environment`、Zed `command: { path, args, env }`、Goose `cmd` + `envs` + `env_keys` + `uri` + `type: streamable_http` 并自动跳过 Goose 内置 `type: builtin` 项）、远程端点字段（`url` / `serverUrl` / `httpUrl` / `baseUrl` / `uri`）、禁用状态（`disabled` / `enabled` / Cherry Studio `isActive`）与变量插值语法（`${VAR}` / `${env:VAR}` / OpenCode `{env:VAR}` / VS Code `${input:...}`）。
  - **Windows / POSIX 命令自动适配**：一键为 Windows 补齐 `cmd /c npx ...` 包装（含 OpenCode 数组、Zed 嵌套对象与 Goose YAML `cmd`），或面向 macOS / Linux 自动解包 `cmd /c`。
  - **明文敏感值自动转环境变量**：导出配置时自动将硬编码敏感环境变量转换为目标客户端对应的安全占位符。
- **8 大高频官方 MCP 安全模板快建（Web 视图 + CLI `templates` / `init`）**
  - 内置 `Filesystem`、`GitHub`、`Playwright`、`Context7`、`Fetch`、`Memory`、`SQLite`、`PostgreSQL` 八大高频官方 MCP 模板。
  - 默认全部锁定精确包版本、限定安全工作目录（绝不放开 `/` 根目录）、敏感凭据强制使用目标客户端原生环境变量占位符，一键生成即达 **100 分 · A · 0 错误**，支持一键复制、下载或直接导入当前工作区继续排查与拓扑可视化。
- **22 项安全、兼容性与冲突诊断引擎（0–100 分 / A–F 等级）**
  - 覆盖 5 大维度：安全性（Security）、跨端兼容性（Compatibility）、可靠性（Reliability）、多端冲突（Conflicts）、规范卫生（Hygiene）。
  - 精准检测 Gemini / Qwen `trust: true`、Cline / Roo / Kilo `alwaysAllow: ["*"]`、Qoder / Windsurf / Kiro `autoApprove: ["*"]`、过大文件系统范围、特权容器与同名冲突，直达源行号并提供按客户端语法（JSON / TOML / YAML）定制的一键可复制修复片段。
- **3 层立体棱镜权限拓扑（Topology）与安全脱敏 Diff**
  - 自动构建 **AI 客户端 → MCP 服务器 → 能力域** 三层有向拓扑图，脉冲高亮高风险路径与冲突光晕，支持缩放平移及导出 Mermaid / 独立 SVG；Diff 对比所有敏感值自动脱敏为 `[REDACTED]`。

---

## 下载开箱即用压缩包（无需安装开发环境）

前往 [GitHub Releases](https://github.com/kenxu888/mcp-prism/releases/latest) 下载对应系统的压缩包，**完整解压后双击启动脚本** 即可在浏览器中打开本地工作台（自动预加载同目录全部 24 端 JSON / TOML / YAML 配置）：

| 系统 / 架构 | 下载包 | 是否需预装 Node.js | 启动工作台方式 |
|---|---|---|---|
| **Windows (x64)** | `mcp-prism-win-x64.zip` | ❌ 无需（已内置 Node 26） | 双击 `Start-Workbench.bat` |
| **macOS (Apple Silicon)** | `mcp-prism-macos-arm64.tar.gz` | ❌ 无需（已内置 Node 26） | 双击 `Start-Workbench.command` |
| **macOS (Intel x64)** | `mcp-prism-macos-x64.tar.gz` | ❌ 无需（已内置 Node 26） | 双击 `Start-Workbench.command` |
| **Linux (x64)** | `mcp-prism-linux-x64.tar.gz` | ❌ 无需（已内置 Node 26） | 运行 `./start-workbench.sh` |
| **通用便携包（全平台）** | `mcp-prism-portable.zip` | ✅ 需 Node.js 20+ | 对应系统启动脚本或 `node mcp-prism.cjs` |

> [!NOTE]
> 所有发布包均附带 `SHA256SUMS.txt` 校验文件。若 macOS 拦截首次运行的未公证开源二进制，请先核验校验和并在解压目录终端执行：
> ```bash
> xattr -dr com.apple.quarantine .
> ```

---

## 支持的 24 大主流 AI 客户端格式

| # | 客户端 | 语法 | 根键 / 表结构 | 特色字段与异构结构 | 默认路径 |
|---:|---|---|---|---|---|
| 1 | **Claude Desktop** | JSON | `mcpServers` | 标准 `command`/`args`/`env`/`url` | `claude_desktop_config.json` |
| 2 | **Claude Code** | JSON | `mcpServers` | `type: stdio\|http\|sse`、`url`、`headers` | `.mcp.json` |
| 3 | **Codex CLI** | TOML | `[mcp_servers.<id>]` | `env_vars`、`http_headers`、`enabled`、`tool_timeout_sec` | `~/.codex/config.toml` |
| 4 | **Cursor** | JSON / JSONC | `mcpServers` | `${env:VAR}`、`envFile`、`disabled` | `.cursor/mcp.json` |
| 5 | **VS Code** | JSON / JSONC | `servers` | `servers` 根键、`inputs` 密码提示、`${env:VAR}` | `.vscode/mcp.json` |
| 6 | **Windsurf** | JSON | `mcpServers` | 远程端点 `serverUrl`、`autoApprove`、`disabled` | `~/.codeium/windsurf/mcp_config.json` |
| 7 | **Cline** | JSON | `mcpServers` | `alwaysAllow`、`disabled`、`timeout` | `cline_mcp_settings.json` |
| 8 | **Antigravity** | JSON | `mcpServers` | 远程端点 `serverUrl` / `url`、`headers`、`disabled` | `~/.gemini/antigravity/mcp_config.json` |
| 9 | **Gemini CLI** | JSON | `mcpServers` | `httpUrl`（HTTP）/ `url`（SSE）、`trust` 安全审计 | `~/.gemini/settings.json` |
| 10 | **OpenCode** | JSON / JSONC | `mcp` | `type: local\|remote`、`command: string[]`、`environment`、`{env:VAR}` | `opencode.json` |
| 11 | **Zed** | JSON / JSONC | `context_servers` | 嵌套 `command: { path, args, env }`、`source: "custom"`、`enabled` | `.zed/settings.json` |
| 12 | **Roo Code** | JSON | `mcpServers` | `alwaysAllow`、`disabled`、`timeout` | `.roo/mcp.json` |
| 13 | **Trae** | JSON | `mcpServers` | 标准 stdio / HTTP / SSE、`disabled` | `.trae/mcp.json` |
| 14 | **Kiro** | JSON | `mcpServers` | `autoApprove`、`disabled` | `.kiro/settings/mcp.json` |
| 15 | **Cherry Studio** | JSON | `mcpServers` | `isActive`、`baseUrl`、`type: streamableHttp\|sse\|stdio` | `cherry_studio_mcp.json` |
| 16 | **WorkBuddy / CodeBuddy** | JSON | `mcpServers` | `type: stdio\|http\|sse`、`url`、`headers`、`disabled` | `.codebuddy/mcp.json` |
| 17 | **Qwen Code（通义千问）** | JSON | `mcpServers` | `httpUrl`（HTTP）/ `url`（SSE）、`trust` 安全审计、`timeout` | `~/.qwen/settings.json` |
| 18 | **Qoder / 通义灵码** | JSON | `mcpServers` | 兼容 `.qoder/mcp.json` 与 `.lingma/mcp.json`、`autoApprove`、`disabled` | `.qoder/mcp.json` |
| 19 | **文心快码 Comate** | JSON | `mcpServers` | `type: stdio\|http\|sse`、`url`、`headers`、`disabled` | `.comate/mcp.json` |
| 20 | **Hermes / OpenClaw** | **YAML** | `mcp_servers:` | YAML 块结构、`command`/`args`/`env`/`url`/`headers`/`enabled`/`timeout` | `~/.hermes/config.yaml` |
| 21 | **Goose（Block）** | **YAML** | `extensions:` | 异构 `cmd`/`envs`/`env_keys`/`uri`/`type: streamable_http`、自动跳过 `builtin` | `~/.config/goose/config.yaml` |
| 22 | **Kilo Code** | JSON | `mcpServers` | `alwaysAllow`、`disabled`、`timeout`、`type` | `.kilocode/mcp.json` |
| 23 | **LM Studio** | JSON | `mcpServers` | 标准本地大模型 MCP `command`/`args`/`env`/`url`/`headers` | `~/.lmstudio/mcp.json` |
| 24 | **JetBrains AI / Junie** | JSON | `mcpServers` | 标准 `mcpServers`、`command`/`args`/`env`/`url`/`disabled` | `.junie/mcp/mcp.json` |

---

## 8 大内置官方安全 MCP 模板

| 模板 ID | 名称 | 锁定包版本 | 能力域 | 环境变量占位 / 安全默认 |
|---|---|---|---|---|
| `filesystem` | 文件系统 | `@modelcontextprotocol/server-filesystem@2025.11.25` | `filesystem` | 限定目录 `./workspace`（可自定义，防误配 `/`） |
| `github` | GitHub 仓库 | `@modelcontextprotocol/server-github@2025.4.8` | `git`, `network` | `GITHUB_PERSONAL_ACCESS_TOKEN` 环境变量占位 |
| `playwright` | Playwright 浏览器 | `@playwright/mcp@0.0.41` | `browser` | 默认 `--headless` 无头模式 |
| `context7` | Context7 文档 | `@upstash/context7-mcp@1.0.21` | `network` | 零凭据最新库文档检索 |
| `fetch` | 网页抓取 | `mcp-server-fetch==2025.4.7` (`uvx`) | `network` | 锁定 `uvx` 版本 |
| `memory` | 知识图谱记忆 | `@modelcontextprotocol/server-memory@2025.11.25` | `memory` | 纯本地记忆图谱 |
| `sqlite` | SQLite 数据库 | `mcp-server-sqlite==2025.4.7` (`uvx`) | `database` | 默认 `./data/app.db`（可自定义） |
| `postgres` | PostgreSQL 数据库 | `@modelcontextprotocol/server-postgres@2025.4.8` | `database` | `POSTGRES_URL` 环境变量占位 |

---

## 本地运行与命令行（CLI）

```bash
# 克隆并构建全部 workspace
git clone https://github.com/kenxu888/mcp-prism.git
cd mcp-prism
npm ci
npm run build

# 1. 启动本地液态玻璃工作台（自动预加载当前目录全部 24 端 JSON / TOML / YAML 配置）
node packages/cli/dist/bin.js ui . --lang zh

# 2. 查看 8 个官方安全模板，并一键为任意 24 端生成现成配置
node packages/cli/dist/bin.js templates --lang zh
node packages/cli/dist/bin.js init filesystem,context7,github,playwright --to hermes --platform windows --out config.yaml
node packages/cli/dist/bin.js init --all --to goose --dir ./src --db-path ./data/dev.db --out goose.yaml

# 3. 体检当前目录全部 24 端 MCP 配置（支持 --platform windows|posix|auto）
node packages/cli/dist/bin.js audit . --platform windows --lang zh --mermaid

# 4. 将 Claude / Goose YAML / Hermes YAML / WorkBuddy 多份配置合并转换为 Codex CLI config.toml
node packages/cli/dist/bin.js convert .mcp.json ~/.config/goose/config.yaml ~/.hermes/config.yaml --to codex-cli --out config.toml

# 5. 对比加固前后两份配置（若评分回归或新增高风险返回退出码 2）
node packages/cli/dist/bin.js diff base/.mcp.json head/.mcp.json --fail-on-regression

# 6. 导出 3 层权限拓扑 Mermaid 图 & 查看 22 条内置规则
node packages/cli/dist/bin.js graph . --format mermaid
node packages/cli/dist/bin.js rules --lang zh
```

---

## GitHub Action 集成

在仓库 `.github/workflows/mcp-audit.yml` 中加入以下配置，即可在每次 Push / PR 自动扫描 24 端 JSON / JSONC / TOML / YAML 配置文件并输出 Job Summary、代码行内注解与幂等 PR 评论：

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
      - name: Audit MCP configurations
        uses: kenxu888/mcp-prism@v0.3.0
        with:
          platform: auto
          locale: zh
          fail-on: error
          include-mermaid: "true"
          annotate: "true"
          comment-pr: "true"
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

---

## 22 项内置审计规则一览

| 规则 ID | 级别 | 维度 | 说明 |
|---|---|---|---|
| `MP-SEC-001` | error | security | 环境变量含敏感明文 |
| `MP-SEC-002` | error | security | 请求头含敏感明文 |
| `MP-SEC-003` | error | security | 自动批准所有工具（如 `autoApprove: ["*"]`、`alwaysAllow: ["*"]`、Gemini / Qwen `trust: true`） |
| `MP-SEC-004` | error | security | 文件系统访问范围过大（根目录 / 系统目录 / 用户主目录） |
| `MP-SEC-005` | error | security | 容器拥有特权访问（`--privileged` / Docker socket 等） |
| `MP-SEC-006` | error | security | 远程网址含内嵌凭据或敏感查询参数 |
| `MP-SEC-007` | warning | security | 远程端点未使用 HTTPS 加密 |
| `MP-SEC-008` | warning | security | 服务器具备直接执行命令行指令能力 |
| `MP-COMPAT-001` | warning | compatibility | Windows 下 `npx` / `npm` / `yarn` / `pnpx` 缺少 `cmd /c` 包装 |
| `MP-COMPAT-002` | warning | compatibility | POSIX 平台包含仅适用于 Windows 的 `cmd /c` 包装 |
| `MP-COMPAT-003` | error | compatibility | 客户端与服务器根键不匹配（如 VS Code 误用 `mcpServers`、OpenCode 非 `mcp`、Zed 非 `context_servers`、Goose 非 `extensions`） |
| `MP-COMPAT-004` | warning | compatibility | 远程端点字段不匹配（如 Windsurf/Antigravity `serverUrl`、Gemini/Qwen `httpUrl`、Cherry `baseUrl`、Goose `uri`） |
| `MP-COMPAT-005` | warning | compatibility | 桌面端远程传输兼容性提醒 |
| `MP-REL-001` | warning | reliability | `npx` / `uvx` / Docker 包未锁定版本号 |
| `MP-REL-002` | error | reliability | 传输配置缺失或同时混用 `command` 与 `url` |
| `MP-REL-003` | error | reliability | 远程端点 URL 语法无效 |
| `MP-REL-004` | warning | reliability | 超时时间配置无效（非正数或过大） |
| `MP-REL-005` | error | reliability | 配置文件语法或结构无效 |
| `MP-CONF-001` | warning | conflicts | 多份配置中存在同名服务器定义冲突 |
| `MP-CONF-002` | info | conflicts | 多个服务器存在同类能力重叠 |
| `MP-HYG-001` | info | hygiene | 包含已禁用的服务器条目（`disabled: true` / `enabled: false` / `isActive: false`） |
| `MP-HYG-002` | info | hygiene | 环境变量值为空字符串 |

---

## 架构设计与本地测试

```text
mcp-prism/
├── packages/core/       # 零依赖引擎：JSONC/TOML/YAML 解析、24 端 576 组互转、8 官方模板、22 条规则、拓扑图、Diff
├── packages/cli/        # 零依赖 CLI（9 个子命令，含 templates/init）+ 本地 ui 预加载静态服务器
├── packages/action/     # 零依赖 GitHub Action 与确定性单文件 action.cjs 产物
├── apps/web/            # iOS 27 立体液态玻璃棱镜静态工作台（24 端 4×6 栅格、模板快建、浅/深双主题）
└── scripts/             # 零依赖单文件打包、纯 Node ZIP/tar.gz 与 Node 26 SEA 发布构建器
```

```bash
npm run build         # 编译全部包并生成静态工作台与 action.cjs
npm run typecheck     # 全量严格 TypeScript 检查
npm test              # 运行核心、CLI、Action 与 Web 全部单元测试（903 项）
npm run test:release  # 运行跨平台打包、归档与启动器测试（40 项，合计 943 / 943 全绿）
npm run check:bundle  # 校验 packages/action/dist/action.cjs 确定性一致
```

---

## 参与贡献与许可协议

欢迎通过 Issue 与 Pull Request 一起完善更多 MCP 客户端适配与审计规则，详见 [CONTRIBUTING.md](./CONTRIBUTING.md)。本项目采用 [MIT License](./LICENSE) 开源。

---

## 友情链接

- **LINUX DO**：[https://linux.do/](https://linux.do/) — 新的理想型开源与技术社区，欢迎交流探讨！
