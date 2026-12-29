import { readFile, readdir, stat } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import type { ClientFormat, McpFileInput } from "@mcp-prism/core";

const names = new Set([
  "mcp.json", "mcp.jsonc", ".mcp.json", "claude_desktop_config.json",
  "mcp_config.json", "cline_mcp_settings.json", "config.toml"
]);
const skip = new Set([".git", "node_modules", "dist", "coverage"]);

interface DiscoveryOptions {
  cwd: string;
  client?: ClientFormat;
  readStdin?: () => Promise<string>;
  allowEmpty?: boolean;
}

export async function discoverFiles(paths: readonly string[], options: DiscoveryOptions): Promise<McpFileInput[]> {
  const { cwd, client, readStdin } = options;
  const files = new Map<string, McpFileInput>();

  function add(key: string, path: string, content: string) {
    const file: McpFileInput = { path, content };
    if (client) file.format = client;
    files.set(key, file);
  }

  async function load(file: string, checkToml = false): Promise<boolean> {
    const key = process.platform === "win32" ? file.toLowerCase() : file;
    if (files.has(key)) return true;
    const content = await readFile(file, "utf8");
    if (checkToml && !content.includes("mcp_servers")) return false;
    add(key, relative(cwd, file).split(sep).join("/"), content);
    return true;
  }

  async function walk(dir: string, depth: number): Promise<boolean> {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    let found = false;
    for (const entry of entries) {
      const name = entry.name.toLowerCase();
      const file = join(dir, entry.name);
      // Dirent checks also avoid following links and directory cycles.
      if (entry.isDirectory() && depth < 6 && !skip.has(name)) {
        if (await walk(file, depth + 1)) found = true;
      } else if (entry.isFile() && names.has(name)) {
        if (await load(file, name === "config.toml")) found = true;
      }
    }
    return found;
  }

  for (const input of paths.length ? paths : ["."]) {
    if (input === "-" && readStdin) {
      if (!files.has("-")) add("-", "<stdin>", await readStdin());
      continue;
    }
    const path = resolve(cwd, input);
    const info = await stat(path);
    if (info.isFile()) {
      await load(path);
    } else if (!info.isDirectory()) {
      throw new Error("Expected a file or directory: " + input);
    } else if (!await walk(path, 0) && !options.allowEmpty) {
      throw new Error("No MCP configurations found in " + input);
    }
  }
  return [...files.values()];
}
