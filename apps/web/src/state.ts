import { CLIENT_FORMATS, analyzeMcp, convertMcpWorkspace, detectClientFormat, diffMcpConfigs } from "@mcp-prism/core";
import type {
  AuditCategory, ClientFormat, Locale, McpFileInput, Severity, TargetPlatform
} from "@mcp-prism/core";

export type View = "audit" | "convert" | "templates" | "topology" | "diff";
export type Side = "base" | "head";
export type Preset = "conflict" | "windows" | "hardening" | "zed_cherry" | "quad_syntax";
export type Localized = Record<Locale, string>;
export const presets: Record<Preset, Localized> = {
  conflict: { zh: "多端混用排错", en: "Multi-Client Conflict" },
  windows: { zh: "Windows 排错与加固", en: "Windows Fix" },
  hardening: { zh: "安全加固对比", en: "Hardening Diff" },
  quad_syntax: { zh: "24 端四语法混用 (JSON/TOML/YAML)", en: "4-Syntax Mix (JSON/TOML/YAML)" },
  zed_cherry: { zh: "Zed + Antigravity + Cherry", en: "Zed · Antigravity · Cherry" }
};
export const views: Record<View, Localized> = {
  audit: { zh: "体检诊断", en: "Audit" },
  convert: { zh: "多端互转", en: "Convert" },
  templates: { zh: "模板快建", en: "Templates" },
  topology: { zh: "权限拓扑", en: "Topology" },
  diff: { zh: "配置对比", en: "Diff" }
};
export const client = (id: ClientFormat) => CLIENT_FORMATS.find(c => c.id === id)!;
export const basename = (path: string) => path.split(/[\\/]/).at(-1)!;
export const isConfig = (path: string) => /\.(?:jsonc?|toml|ya?ml)$/i.test(path);
export const targetName = (target: ClientFormat) => basename(client(target).defaultPath);

function json(path: string, servers: Record<string, unknown>): McpFileInput {
  const root = client(detectClientFormat(path, {}, "json")).rootKey;
  return { path, content: JSON.stringify({ [root]: servers }, null, 2) };
}

export function newConfig(path = ".mcp.json"): McpFileInput {
  if (/\.ya?ml$/i.test(path)) return { path, content: /goose/i.test(path) ? "extensions:\n" : "mcp_servers:\n" };
  return /\.toml$/i.test(path) ? { path, content: "[mcp_servers]\n" } : json(path, {});
}

export function presetFiles(preset: Preset): McpFileInput[] {
  switch (preset) {
    case "conflict": return [
      json("claude_desktop_config.json", {
        filesystem: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/"] },
        "git-tools": { command: "python", args: ["git_server.py"] },
        memory: { command: "node", args: ["./memory.js"] }
      }),
      json("opencode.json", {
        filesystem: { type: "local", command: ["node", "./filesystem.js", "./docs"], environment: { LOG_LEVEL: "info" } },
        "cloud-search": { type: "remote", url: "https://example.org/search/mcp" },
        browser: { type: "local", command: ["node", "./playwright.js"] }
      }),
      { path: "~/.codex/config.toml", content: `[mcp_servers.sqlite]
command = "python"
args = ["sqlite.py", "./catalog.db"]

[mcp_servers.shell]
command = "node"
args = ["./terminal.js"]` },
      json("~/.gemini/settings.json", {
        research: { httpUrl: "https://example.org/research/mcp", trust: true }
      })
    ];
    case "quad_syntax": return [
      json(".mcp.json", { filesystem: { command: "node", args: ["./files.js", "./workspace"] } }),
      { path: "~/.codex/config.toml", content: `[mcp_servers.sqlite]
command = "uvx"
args = ["mcp-server-sqlite==2025.4.7", "--db-path", "./data/app.db"]` },
      { path: "~/.config/goose/config.yaml", content: `extensions:
  developer:
    type: builtin
    enabled: true
  github:
    type: stdio
    cmd: node
    args:
      - "./github.js"
    envs:
      GITHUB_TOKEN: "\${GITHUB_TOKEN}"
  docs:
    type: streamable_http
    uri: "https://example.org/docs/mcp"` },
      { path: "~/.hermes/config.yaml", content: `mcp_servers:
  # Local browser
  playwright:
    command: npx
    args:
      - "-y"
      - "@playwright/mcp@0.0.41"
      - "--headless"` },
      json(".codebuddy/mcp.json", { memory: { type: "stdio", command: "node", args: ["./memory.js"] } }),
      json("~/.qwen/settings.json", { research: { httpUrl: "https://example.org/research/mcp", trust: true } }),
      { path: "opencode.jsonc", content: `{
  // Local search
  "mcp": { "search": { "type": "local", "command": ["node", "./search.js"] } }
}` }
    ];
    case "windows": return [
      json(".vscode/mcp.json", {
        filesystem: { type: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "./docs"] },
        "git-tools": { type: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-github"],
          env: { DEMO_SECRET: "demo-local-value" } }
      }),
      json(".mcp.json", {
        search: { type: "http", url: "http://example.org/mcp" },
        memory: { command: "cmd", args: ["/c", "npx", "-y", "@modelcontextprotocol/server-memory"], disabled: true }
      })
    ];
    case "hardening": return [
      json("base/.mcp.json", {
        files: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/"],
          env: { DEMO_SECRET: "demo-local-value" }, autoApprove: ["*"] },
        shell: { command: "node", args: ["terminal.js"] }
      }),
      json("head/.mcp.json", {
        files: { command: "node", args: ["./files.js", "./docs"], env: { DEMO_SECRET: "${DEMO_SECRET}" } },
        memory: { command: "node", args: ["./memory.js"] }
      })
    ];
    case "zed_cherry": return [
      json(".zed/settings.json", {
        notes: { source: "custom", command: { path: "node", args: ["./notes.js", "./docs"], env: { LANG: "en_US.UTF-8" } } }
      }),
      json("~/.gemini/antigravity/mcp_config.json", {
        search: { serverUrl: "https://example.org/search/mcp" }
      }),
      json("cherry_studio_mcp.json", {
        archive: { type: "streamableHttp", isActive: false, baseUrl: "https://example.org/archive/mcp" }
      })
    ];
  }
}

export interface PreloadedMcpWorkspace {
  files?: McpFileInput[];
}

function validFile(value: unknown): value is McpFileInput {
  if (!value || typeof value !== "object") return false;
  const { path, content, format } = value as Partial<McpFileInput>;
  return typeof path === "string" && !!path.trim() && typeof content === "string" &&
    (format === undefined || CLIENT_FORMATS.some(c => c.id === format));
}

export interface State {
  locale: Locale;
  theme: "light" | "dark";
  view: View;
  files: McpFileInput[];
  preloaded: boolean;
  preset?: Preset;
  active: number;
  platform: TargetPlatform;
  severity: Severity | "";
  category: AuditCategory | "";
  search: string;
  target: ClientFormat;
  group: "all" | "cn" | "alt" | "global";
  templates: string[];
  allowedDir: string;
  dbPath: string;
  redact: boolean;
  includeDisabled: boolean;
  selected?: string;
  zoom: number;
  base: McpFileInput;
  head: McpFileInput;
}

export function createState(initial?: unknown): State {
  const input = (initial as PreloadedMcpWorkspace | undefined)?.files;
  const loaded = Array.isArray(input) && input.length > 0 && Array.from(input).every(validFile);
  const files = loaded ? input.map(({ path, content, format }) => ({ path, content, format })) : presetFiles("conflict");
  const [base, head] = loaded ? files : presetFiles("hardening");
  return {
    locale: "zh", theme: "light", view: "audit", files, preloaded: loaded, preset: loaded ? undefined : "conflict", active: 0,
    platform: "auto", severity: "", category: "", search: "", target: "codex-cli",
    group: "all", templates: ["filesystem", "context7", "github"], allowedDir: "./workspace", dbPath: "./data/app.db",
    redact: true, includeDisabled: true, zoom: 100, base: { ...base! }, head: { ...(head ?? base!) }
  };
}

export function loadPreset(state: State, preset: Preset) {
  const files = presetFiles(preset);
  Object.assign(state, { preset, files, preloaded: false, active: 0, selected: undefined, zoom: 100, severity: "", category: "", search: "" });
  if (preset === "hardening") {
    state.base = { ...files[0]! };
    state.head = { ...files[1]! };
    state.view = "diff";
  } else if (state.view === "diff") state.view = "audit";
}

export function analyze(state: State) {
  return analyzeMcp(state.files, { targetPlatform: state.platform });
}

export function convert(state: State, report = analyze(state)) {
  return convertMcpWorkspace(report.workspace, state.target, {
    platform: state.platform, redactSecrets: state.redact, includeDisabled: state.includeDisabled
  });
}

export function compare(state: State) {
  return diffMcpConfigs([state.base], [state.head], { targetPlatform: state.platform });
}
