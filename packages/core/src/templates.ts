import { convertMcpWorkspace } from "./convert.js";
import { normalizeMcpWorkspace } from "./normalize.js";
import { hasPrivilegedArgs, rootArgument, variableReference } from "./security.js";
import type {
  ClientFormat, ConversionResult, McpTemplateDefinition, NormalizedMcpWorkspace, TemplateBuildOptions
} from "./types.js";

export const MCP_TEMPLATES: readonly McpTemplateDefinition[] = [
  {
    id: "filesystem", serverName: "filesystem", name: "Filesystem", nameZh: "文件系统",
    description: "Read and edit files in a dedicated directory.", descriptionZh: "在指定目录中读取和编辑文件。",
    category: "filesystem", transport: "stdio", packageName: "@modelcontextprotocol/server-filesystem",
    pinnedVersion: "2025.11.25", capabilities: ["filesystem"], riskLevel: "medium", requiredEnvVars: [],
    configurableFields: [{ key: "allowedDir", label: "Allowed directory", labelZh: "允许访问的目录", defaultValue: "./workspace" }]
  },
  {
    id: "github", serverName: "github", name: "GitHub", nameZh: "GitHub 仓库",
    description: "Work with repositories using a scoped token.", descriptionZh: "使用限定权限的令牌操作仓库。",
    category: "developer", transport: "stdio", packageName: "@modelcontextprotocol/server-github",
    pinnedVersion: "2025.4.8", capabilities: ["git", "network"], riskLevel: "medium",
    requiredEnvVars: ["GITHUB_PERSONAL_ACCESS_TOKEN"]
  },
  {
    id: "playwright", serverName: "playwright", name: "Playwright Browser", nameZh: "Playwright 浏览器",
    description: "Automate a headless browser.", descriptionZh: "自动操作无头浏览器。",
    category: "browser", transport: "stdio", packageName: "@playwright/mcp",
    pinnedVersion: "0.0.41", capabilities: ["browser"], riskLevel: "medium", requiredEnvVars: []
  },
  {
    id: "context7", serverName: "context7", name: "Context7 Docs", nameZh: "Context7 文档",
    description: "Look up library documentation.", descriptionZh: "查询开发库文档。",
    category: "docs", transport: "stdio", packageName: "@upstash/context7-mcp",
    pinnedVersion: "1.0.21", capabilities: ["network"], riskLevel: "low", requiredEnvVars: []
  },
  {
    id: "fetch", serverName: "fetch", name: "Fetch Web", nameZh: "网页抓取",
    description: "Retrieve web content from reviewed URLs.", descriptionZh: "从已核实的网址获取网页内容。",
    category: "web", transport: "stdio", packageName: "mcp-server-fetch",
    pinnedVersion: "2025.4.7", capabilities: ["network"], riskLevel: "medium", requiredEnvVars: []
  },
  {
    id: "memory", serverName: "memory", name: "Knowledge Graph Memory", nameZh: "知识图谱记忆",
    description: "Store and query a local knowledge graph.", descriptionZh: "存储和查询本地知识图谱。",
    category: "memory", transport: "stdio", packageName: "@modelcontextprotocol/server-memory",
    pinnedVersion: "2025.11.25", capabilities: ["memory"], riskLevel: "low", requiredEnvVars: []
  },
  {
    id: "sqlite", serverName: "sqlite", name: "SQLite", nameZh: "SQLite 数据库",
    description: "Work with a local database file.", descriptionZh: "操作本地数据库文件。",
    category: "database", transport: "stdio", packageName: "mcp-server-sqlite",
    pinnedVersion: "2025.4.7", capabilities: ["database"], riskLevel: "medium", requiredEnvVars: [],
    configurableFields: [{ key: "dbPath", label: "Database file", labelZh: "数据库文件", defaultValue: "./data/app.db" }]
  },
  {
    id: "postgres", serverName: "postgres", name: "PostgreSQL", nameZh: "PostgreSQL 数据库",
    description: "Connect using a runtime database URL.", descriptionZh: "通过运行时提供的数据库地址连接。",
    category: "database", transport: "stdio", packageName: "@modelcontextprotocol/server-postgres",
    pinnedVersion: "2025.4.8", capabilities: ["database"], riskLevel: "medium", requiredEnvVars: ["POSTGRES_URL"]
  }
];

export function getTemplate(id: string): McpTemplateDefinition | undefined {
  return MCP_TEMPLATES.find(template => template.id === id);
}

function safePath(value: string | undefined, fallback: string): string {
  const path = value?.trim();
  if (!path || rootArgument(path.replace(/(?:[\\/]\.)+[\\/]*$/, "/")) ||
      hasPrivilegedArgs([path]) || /[&|<>^%!"\x00-\x1f]|^-/.test(path) ||
      /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(path)) return fallback;
  return path;
}

export function buildTemplateWorkspace(
  templateIds: readonly string[], options: TemplateBuildOptions = {}
): NormalizedMcpWorkspace {
  const mcpServers: Record<string, unknown> = Object.create(null);
  for (const id of new Set(templateIds)) {
    const template = getTemplate(id);
    if (!template) continue;
    const { packageName, pinnedVersion, requiredEnvVars, serverName } = template;
    const python = id === "fetch" || id === "sqlite";
    const runner = python ? "uvx" : "npx";
    const args = python ? [packageName + "==" + pinnedVersion] : ["-y", packageName + "@" + pinnedVersion];
    if (id === "playwright") args.push("--headless");
    if (id === "postgres") args.push(variableReference("POSTGRES_URL", "claude-desktop"));
    for (const field of template.configurableFields ?? []) {
      if (field.key === "dbPath") args.push("--db-path");
      args.push(safePath(options[field.key], field.defaultValue));
    }
    const env = Object.fromEntries(requiredEnvVars.map(key => [key, variableReference(key, "claude-desktop")]));
    const windows = options.platform === "windows";
    mcpServers[serverName] = {
      command: windows ? "cmd" : runner, args: windows ? ["/c", runner, ...args] : args, env
    };
  }
  return normalizeMcpWorkspace([{ path: "templates.json", format: "claude-desktop", content: JSON.stringify({ mcpServers }) }]);
}

export function buildFromTemplates(
  templateIds: readonly string[], target: ClientFormat, options: TemplateBuildOptions = {}
): ConversionResult {
  return convertMcpWorkspace(buildTemplateWorkspace(templateIds, options), target, options);
}
