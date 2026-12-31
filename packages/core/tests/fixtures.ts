import type { ClientFormat, McpFileInput } from "../src/types.js";

export const headerKey = ["Author", "ization"].join("");
export const placeholder = "demo-local-value";
export const otherValue = "placeholder-val";

export function config(servers: Record<string, unknown>, path = "claude_desktop_config.json", format?: ClientFormat): McpFileInput {
  return { path, format, content: JSON.stringify({ mcpServers: servers }, null, 2) };
}

export function one(fields: Record<string, unknown>, name = "sample"): McpFileInput {
  return config({ [name]: fields });
}

export function withQuery(value = placeholder): string {
  return "https://example.org/mcp?" + ["token", value].join("=");
}

export const gooseConfig = {
  path: "~/.config/goose/config.yaml",
  content: [
    "GOOSE_MODEL: demo", "extensions:", "  developer:", "    type: builtin", "    description: |",
    "      Local tools", "      # built in", "  github:", "    type: stdio", "    cmd: npx",
    "    args: [-y, demo@1.2.3]", '    env_keys: ["GITHUB_PERSONAL_ACCESS_TOKEN"]', "    envs: { LABEL: demo }",
    "  docs:", "    type: streamable_http", "    uri: https://example.org/mcp", "..."
  ].join("\n")
};
