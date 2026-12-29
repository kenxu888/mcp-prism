# Session 1 Spec — `@mcp-prism/core`

## Goal
Build the complete, zero-runtime-dependency, browser-compatible core engine in `packages/core/` for **mcp-prism**:
1. Line-aware **JSON/JSONC parser** (`src/jsonc-parser.ts`) and **TOML parser** (`src/toml-parser.ts`) covering real-world MCP configs across 7 AI clients.
2. **7-client normalizer & auto-detector** (`src/normalize.ts`): `claude-desktop`, `claude-code`, `codex-cli`, `cursor`, `vscode`, `windsurf`, `cline`.
3. **Bidirectional multi-client converter & merger** (`src/convert.ts`): converts any client format into any target client format (JSON or Codex TOML), with optional Windows `cmd /c` wrap / POSIX unwrap, safe secret-to-env-interpolation conversion, and transparent conversion notes.
4. **22-rule MCP security, cross-platform compatibility, reliability, conflict & hygiene audit engine** (`src/rules.ts`, `src/audit.ts`) with exact `file:line`, copyable fix snippets, `0-100` score, `A-F` grade, and 5 category subscores.
5. **3-layer Client → MCP Server → Capability topology graph builder** (`src/graph.ts`) with Mermaid export.
6. **MCP config diff engine** (`src/diff.ts`) with automatic `[REDACTED]` masking for sensitive env vars & headers.
7. **Deterministic bilingual (`en`/`zh`) formatters** (`src/formatter.ts`).

## Hard Constraints
- **Scope**: ONLY create/edit files inside `packages/core/src/**` and `packages/core/tests/**`. Do NOT modify root files or other workspace packages.
- **Zero runtime dependencies & browser compatibility**: `packages/core/src/**` MUST NOT import any third-party package and MUST NOT import any `node:*` builtin module. Pure ES2022 TypeScript only.
- **Strict TypeScript**: Pass `npm run -w @mcp-prism/core typecheck` (`strict: true`, `noUncheckedIndexedAccess: true`) and `npm run -w @mcp-prism/core build` using `.js` ESM relative import extensions.
- **Security & Hygiene**: Never write realistic credential strings, token prefixes, authorization header literal tokens, URL userinfo with realistic passwords, or strong-copyleft license names anywhere in source, comments, or tests. When testing `MP-SEC-001`/`MP-SEC-002`/`MP-SEC-006`, use plain ordinary words such as `demo-local-value` or `placeholder-val` (and for `MP-SEC-006`, construct test query params with ordinary words like `demo-val` and test userinfo via dynamic string join if needed).

## Public API & Module Design (`packages/core/src/`)

### 1. `types.ts` — Data Types
Export all public types cleanly:
- `Locale = "zh" | "en"`
- `Severity = "error" | "warning" | "info"`
- `AuditCategory = "security" | "compatibility" | "reliability" | "conflicts" | "hygiene"`
- `ClientFormat = "claude-desktop" | "claude-code" | "codex-cli" | "cursor" | "vscode" | "windsurf" | "cline"`
- `TransportKind = "stdio" | "http" | "sse" | "unknown"`
- `CapabilityDomain = "shell" | "filesystem" | "database" | "network" | "browser" | "git" | "cloud" | "memory" | "other"`
- `RiskLevel = "high" | "medium" | "low"`
- `TargetPlatform = "auto" | "windows" | "posix"`
- `McpFileInput`: `{ path: string; content: string; format?: ClientFormat }`
- `SourceLocation`: `{ file: string; line: number }`
- `ParseDiagnostic`: `{ severity: "error" | "warning"; message: string; file: string; line: number }`
- `McpEnvEntry`: `{ key: string; value?: string; hasValue: boolean; usesInterpolation: boolean; interpolatedVars: string[]; isSensitiveKey: boolean; file: string; line: number }`
- `McpHeaderEntry`: `{ key: string; value: string; usesInterpolation: boolean; isSensitiveHeader: boolean; file: string; line: number }`
- `PackageRef`: `{ manager: "npx" | "uvx" | "docker" | "python" | "node" | "other"; name: string; version?: string; isUnpinned: boolean; raw: string }`
- `NormalizedMcpServer`:
  - `id: string` (unique across workspace, e.g. `${client}:${name}` when multi-file or `name` when single)
  - `name: string`, `client: ClientFormat`, `file: string`, `line: number`
  - `transport: TransportKind`
  - `command?: string`, `args: string[]`, `cwd?: string`, `usesWindowsCmdWrapper: boolean`
  - `url?: string`, `urlFieldUsed?: "url" | "serverUrl"`, `headers: McpHeaderEntry[]`, `envHttpHeaders: Record<string, string>`, `bearerTokenEnvVar?: string`
  - `env: McpEnvEntry[]`, `envVars: string[]`, `envFile?: string`
  - `enabled: boolean`, `autoApprove: string[]`, `timeoutSec?: number`
  - `packageRef?: PackageRef`, `capabilities: CapabilityDomain[]`, `riskLevel: RiskLevel`
  - `locations?: Record<string, SourceLocation>`
- `ServerConflict`: `{ name: string; servers: Array<{ id: string; client: ClientFormat; file: string; line: number; signature: string }>; reason: string }`
- `CapabilityOverlap`: `{ domain: CapabilityDomain; serverIds: string[]; serverNames: string[] }`
- `NormalizedMcpWorkspace`:
  - `files: Array<{ path: string; format: ClientFormat; syntax: "json" | "jsonc" | "toml"; hasJsoncFeatures: boolean; rootKey?: string; serverCount: number }>`
  - `servers: NormalizedMcpServer[]`
  - `serverConflicts: ServerConflict[]`
  - `capabilityOverlaps: CapabilityOverlap[]`
  - `diagnostics: ParseDiagnostic[]`
- `RuleDefinition` & `AuditFinding` (with `ruleId`, `severity`, `category`, `title`, `titleZh`, `message`, `messageZh`, `recommendation`, `recommendationZh`, `fixSnippet?`, `serverId?`, `serverName?`, `client?`, `location`)
- `CategoryScore`, `AuditSummary` (`score`, `grade`, `fileCount`, `clientCount`, `serverCount`, `enabledServerCount`, `highRiskCount`, `conflictCount`, `errorCount`, `warningCount`, `infoCount`, `categoryScores`)
- `TopologyNode`: `{ id: string; kind: "client" | "server" | "capability"; label: string; subtitle?: string; layer: 0 | 1 | 2; client?: ClientFormat; transport?: TransportKind; riskLevel?: RiskLevel; severity: Severity | "ok"; findingCount: number; hasConflict: boolean; domain?: CapabilityDomain }`
- `TopologyEdge`: `{ id: string; from: string; to: string; kind: "configures" | "grants"; label?: string; highRisk?: boolean }`
- `McpTopologyGraph`: `{ nodes: TopologyNode[]; edges: TopologyEdge[]; layerCount: number }`
- `ConversionNote`: `{ severity: "info" | "warning"; server?: string; message: string; messageZh: string }`
- `ConversionResult`: `{ target: ClientFormat; syntax: "json" | "toml"; output: string; serverCount: number; notes: ConversionNote[] }`
- `AnalysisReport`: `{ version: string; workspace: NormalizedMcpWorkspace; summary: AuditSummary; findings: AuditFinding[]; topology: McpTopologyGraph }`
- `AnalyzeOptions`: `{ ignoreRules?: string[]; minSeverity?: Severity; targetPlatform?: TargetPlatform }`
- `DiffReport`: `{ addedServers: string[]; removedServers: string[]; changedServers: Array<{ serverId: string; changes: Array<{ field: string; before?: string; after?: string }> }>; beforeScore: number; afterScore: number; scoreDelta: number; newFindings: AuditFinding[]; resolvedFindings: AuditFinding[]; newlyAddedHighRisk: string[] }`

### 2. `jsonc-parser.ts` & `toml-parser.ts` — Line-Aware Zero-Dep Parsers
- `parseJsonc(content: string, filePath?: string)`:
  - Strips `//` and `/* ... */` comments and trailing commas (outside strings!) while tracking `hasJsoncFeatures: boolean` and exact 1-based line numbers for every dotted object key path (`mcpServers.github`, `mcpServers.github.env.GITHUB_PAT`, `servers.fetch.url`, etc.).
  - Never throws uncaught exceptions on invalid JSON; returns structured `diagnostics` with accurate `line`.
- `parseToml(content: string, filePath?: string)`:
  - Handles real Codex CLI `config.toml`: `[table]`, `[mcp_servers.foo]`, `[mcp_servers."foo-bar".env]`, dotted keys (`a.b = 1`), inline tables (`env = { FOO = "bar" }`), single/multiline arrays, basic/literal/multiline strings, booleans, integers, floats, `#` comments, exact 1-based line map, and graceful diagnostics.

### 3. `normalize.ts` — 7-Client Detector & Normalizer
- `CLIENT_FORMATS`: metadata array describing all 7 clients (`id`, `label`, `labelZh`, `syntax`, `defaultPath`, `rootKey`).
- `detectClientFormat(path: string, parsed: Record<string, unknown>, syntax: "json" | "jsonc" | "toml"): ClientFormat`
- `normalizeMcpWorkspace(files: McpFileInput[]): NormalizedMcpWorkspace`
  - Supports `mcpServers` (Claude/Cursor/Windsurf/Cline), `servers` (VS Code), `[mcp_servers]` (Codex TOML), plus graceful detection of misplaced root keys (for `MP-COMPAT-003`).
  - Detects Windows `cmd /c` / `cmd.exe /c` wrappers and resolves underlying executable + package reference (`npx`, `uvx`, `docker`, etc.).
  - Infers `CapabilityDomain[]` from server name, package name, command, args, and URL (e.g., `filesystem`/`fs` -> `filesystem`, `shell`/`bash`/`terminal`/`exec`/`cmd` -> `shell`, `postgres`/`mysql`/`sqlite`/`mongo`/`redis` -> `database`, `playwright`/`puppeteer`/`chrome`/`browser` -> `browser`, `github`/`git`/`gitlab` -> `git`, `fetch`/`http`/`curl`/remote URL -> `network`, `aws`/`gcp`/`k8s`/`cloudflare`/`docker` -> `cloud`, `memory`/`knowledge` -> `memory`).
  - Computes `riskLevel`: `"high"` if `shell` capability, `autoApprove` includes `"*"`, root filesystem scope, `--privileged`/`docker.sock`, or plaintext sensitive secret; `"medium"` if `filesystem`, `database`, `cloud`, `browser`, or remote HTTP/SSE; else `"low"`.
  - Detects cross-file `serverConflicts` (same server name across different files/clients with diverging command/args/url/transport) and `capabilityOverlaps` (multiple enabled servers sharing high-risk domains `shell`, `filesystem`, `browser`, `database`).

### 4. `convert.ts` — Bidirectional Converter & Merger
- `convertMcpWorkspace(workspace: NormalizedMcpWorkspace, target: ClientFormat, options?: { platform?: TargetPlatform; redactSecrets?: boolean; includeDisabled?: boolean }): ConversionResult`
- `convertMcpConfigs(files: McpFileInput[], target: ClientFormat, options?: { platform?: TargetPlatform; redactSecrets?: boolean; includeDisabled?: boolean }): ConversionResult`
- Cleanly maps every field to the target client's exact schema:
  - `codex-cli`: valid formatted TOML with `[mcp_servers.<name>]`, `command`, `args`, `env_vars` / `[mcp_servers.<name>.env]`, `url`, `http_headers` / `env_http_headers`, `enabled = false` (if disabled), `tool_timeout_sec`!
  - `vscode`: `{ "servers": { ... }, "inputs"?: [...] }` with explicit `type: "stdio" | "http" | "sse"`, `url`, `headers`; when `redactSecrets: true`, converts sensitive plaintext values into `${input:mcp_<key>}` and populates `inputs` array!
  - `windsurf`: `{ "mcpServers": { ... } }` mapping remote URLs to `serverUrl`!
  - `claude-desktop`: `{ "mcpServers": { ... } }`, emitting a clear `ConversionNote` warning if a remote `http`/`sse` server is converted (optionally noting stdio bridge recommendation).
  - `claude-code`, `cursor`, `cline`: idiomatic `{ "mcpServers": { ... } }` with `type`/`url`/`headers`/`disabled`/`alwaysAllow`/`timeout` as supported.
  - Platform adaptation:
    - `platform: "windows"`: wraps bare `npx` / `uvx` / `pnpm` with `command: "cmd", args: ["/c", origCmd, ...origArgs]`.
    - `platform: "posix"`: unwraps `cmd` / `cmd.exe` + `/c` back to the inner executable + args!
- `mergeMcpConfigs(files: McpFileInput[], target: ClientFormat, options?): ConversionResult` (deduplicates identical servers, last-wins on conflict while emitting clear `ConversionNote` warnings).

### 5. `rules.ts` & `audit.ts` — 22-Rule Audit Engine & Scorer
Implement all 22 deterministic rules (`MP-SEC-001`..`008`, `MP-COMPAT-001`..`005`, `MP-REL-001`..`005`, `MP-CONF-001`..`002`, `MP-HYG-001`..`002`) with bilingual `en`/`zh` strings and actionable `fixSnippet`s:
- `isSensitiveEnvKey(key: string): boolean` — matches sensitive secret/token/password/key patterns while allowing safe suffixes `_FILE`, `_PATH`, `_DIR`, `_ENV`, `_VAR`, `_NAME`, `_HEADER`, `_ENABLED`, `_URL`, `_HOST`, `_PORT`, `_TIMEOUT`, `_TTL`.
- Deterministic finding sorting: `severity desc → ruleId → file → line → serverId`.
- Weighted `0-100` score & grade (`A >= 90`, `B >= 80`, `C >= 70`, `D >= 55`, `F < 55`) with capped per-rule penalties and 5 category subscores.
- `CORE_VERSION = "0.1.0"`, `RULE_CATALOG`, `analyzeMcp(files, options?)`.

### 6. `graph.ts` — 3-Layer Prism Topology Graph & Mermaid Exporter
- `buildTopologyGraph(workspace, findings): McpTopologyGraph`
  - Layer 0: Client nodes (`client:<format>`)
  - Layer 1: MCP Server nodes (`server:<id>`)
  - Layer 2: Capability domain nodes (`cap:<domain>`)
  - Edges: `client -> server` (`kind: "configures"`), `server -> capability` (`kind: "grants"`, `highRisk: true` for `shell` or high-risk server)
- `formatTopologyMermaid(graph): string` (valid escaped `flowchart LR`).

### 7. `diff.ts` & `formatter.ts` — Diff & Report Formatters
- `diffMcpConfigs(baseFiles, headFiles, options?)` & `diffReports(base, head)`: masks all sensitive env/header values as `[REDACTED]` on both sides!
- `formatAuditText`, `formatAuditMarkdown`, `formatAuditJson` (masking sensitive env/header values in serialized JSON!), `formatDiffText`, `formatDiffMarkdown`, `formatTopologyMermaid`.

### 8. `index.ts` — Barrel Exports
Re-export all public types, constants, parsers, normalizers, converters, audit engine, graph builder, diff engine, and formatters.

## Verification Requirements
Write comprehensive Vitest tests under `packages/core/tests/`:
- `jsonc-parser.test.ts` & `toml-parser.test.ts`
- `normalize.test.ts` (all 7 client formats, auto-detection, Windows `cmd /c` unwrap, capability & risk inference, server conflicts)
- `convert.test.ts` (round-trip conversions across all 7 formats including JSON ↔ Codex TOML, `vscode` `servers`/`inputs`, `windsurf` `serverUrl`, Windows wrap / POSIX unwrap, secret redaction)
- `audit.test.ts` (all 22 rules tested positive + negative, deterministic sort, scoring/grading, hardened config scoring A/95+)
- `graph.test.ts`, `diff.test.ts`, `formatter.test.ts`

All commands must pass:
- `npm run -w @mcp-prism/core typecheck`
- `npm run -w @mcp-prism/core build`
- `npm run -w @mcp-prism/core test`
