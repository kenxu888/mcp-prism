import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { onTestFinished } from "vitest";

export function testDirectory(): string {
  const parent = resolve("tests");
  const root = mkdtempSync(join(parent, "case-"));
  onTestFinished(() => {
    if (dirname(root) === parent) rmSync(root, { recursive: true, force: true });
  });
  return root;
}

export function writeConfig(root: string, path: string, content: string): void {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

export function clientWorkspace(): string {
  const root = testDirectory();
  writeConfig(root, "opencode.jsonc", '// local\n{"mcp":{"open":{"type":"local","command":["node","open.js"]}}}');
  writeConfig(root, ".zed/settings.json", JSON.stringify({
    context_servers: { editor: { source: "custom", command: { path: "node", args: ["editor.js"] } } }
  }));
  writeConfig(root, ".gemini/settings.json", JSON.stringify({
    mcpServers: { trusted: { command: "node", trust: true } }
  }, null, 2));
  writeConfig(root, ".vscode/settings.json", '{"editor.fontSize": 14}');
  writeConfig(root, ".codex/config.toml", 'model = "demo"');
  writeConfig(root, "settings.jsonc", '{"servers": true}');
  writeConfig(root, "dist/opencode.json", '{"mcp": {}}');
  writeConfig(root, "app/coverage/mcp_config.toml", "[mcp_servers.generated]");
  return root;
}
