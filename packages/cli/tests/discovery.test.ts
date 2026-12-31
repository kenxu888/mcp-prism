import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CLIENT_FORMATS, normalizeMcpWorkspace } from "@mcp-prism/core";
import { expect, it, vi } from "vitest";
import { discoverFiles } from "../src/discovery.js";
import { clean, workspace } from "./support.js";

it("discovers only supported names, in stable order, with relative portable paths", async () => {
  const { cwd, write } = workspace();
  const names = [".mcp.json", ".mcp.jsonc", ".vscode/mcp.json", "cherry_studio_mcp.json",
    "claude_desktop_config.json", "cline_mcp_settings.json", "config.toml", "mcp.json", "mcp.jsonc",
    "mcp_config.json", "opencode.json", "opencode.jsonc"];
  for (const name of [...names].reverse()) write(name, name === "config.toml" ? "[mcp_servers.demo]" : clean);
  for (const dir of [".git", "node_modules", "dist", "coverage"]) write("inner/" + dir + "/mcp.json", clean);
  write("nested/config.toml", "other = true");
  write("nested/random.json", clean);
  write("nested/mcp.json.bak", clean);
  const files = await discoverFiles([], { cwd });
  expect(files.map(f => f.path)).toEqual(names);
  expect(files[0]).toEqual({ path: ".mcp.json", content: clean });
});

it("finds every client's default path and preserves the client inferred by core", async () => {
  const { cwd, write } = workspace();
  const expected = CLIENT_FORMATS.map(({ id, defaultPath, rootKey, syntax }) => {
    const path = defaultPath.replace(/^~\//, "");
    write(path, syntax === "toml" ? "[mcp_servers]" : syntax === "yaml" ? rootKey + ": {}" : JSON.stringify({ [rootKey]: {} }));
    return { path, format: id };
  });
  const { files } = normalizeMcpWorkspace(await discoverFiles([], { cwd }));
  expect(files).toHaveLength(24);
  expect(files.map(({ path, format }) => ({ path, format }))).toEqual(expect.arrayContaining(expected));
});

it("discovers client aliases and filters generic YAML by root mapping", async () => {
  const { cwd, write } = workspace();
  const aliases = [".lingma/mcp.json", "codebuddy_mcp.json", "lingma_mcp.json"];
  for (const path of aliases) write(path, clean);
  const dedicated = ["goose.yaml", "goose.yml", "hermes.yaml", "hermes.yml"];
  for (const path of dedicated) write(path, "other: true");
  write("config.yml", "extensions:\n  demo:\n    cmd: node");
  write("broken/config.yaml", "mcp_servers:\n  invalid line");
  write("ci/config.yaml", "jobs:\n  extensions: {}");
  write("other/config.yml", "# mcp_servers: {}\nextensions: false");
  const files = await discoverFiles([], { cwd });
  expect(files.map(f => f.path)).toEqual([...aliases, ...dedicated, "config.yml", "broken/config.yaml"].sort());
});

it("only admits shared settings and TOML files with MCP keys at the root", async () => {
  const { cwd, write } = workspace();
  write(".gemini/settings.json", clean);
  write(".zed/settings.json", '{"context_servers" : {}}');
  write("editor/settings.jsonc", '// comment\n{ "servers" : {}, }');
  write("settings.json", '{"theme": "dark"}');
  write("nested/settings.json", '{"extension": {"servers": {}}}');
  write("comments/settings.jsonc", '// "mcpServers": {}\n{}');
  write("other/settings.json", '{"mcp": {}}');
  write(".codex/config.toml", '# [mcp_servers.demo]\nname = "mcp_servers"');
  const files = await discoverFiles([], { cwd });
  expect(files.map(file => file.path)).toEqual([
    ".gemini/settings.json", ".zed/settings.json", "editor/settings.jsonc"
  ]);
});

it("discovers dedicated Codex TOML files even when a server table is missing", async () => {
  const { cwd, write } = workspace();
  write("codex.toml", "[mcp_servers.demo]\ncommand = 'node'");
  write("nested/mcp_config.toml", "enabled = true");
  write("config.toml", "enabled = true");
  const { files } = normalizeMcpWorkspace(await discoverFiles([], { cwd }));
  expect(files).toMatchObject([
    { path: "codex.toml", format: "codex-cli", serverCount: 1 },
    { path: "nested/mcp_config.toml", format: "codex-cli", serverCount: 0 }
  ]);
});

it("ignores non-object settings tables, including duplicate keys with warnings only", async () => {
  const { cwd, write } = workspace();
  write("settings.json", '{"servers": ["https://example.org"]}');
  write("editor/settings.jsonc", '// preferences\n{"servers": true,}');
  write(".gemini/settings.json", '{"mcpServers": null}');
  write(".zed/settings.json", '{"context_servers": "local"}');
  write("duplicate/settings.json", '{"servers": {}, "servers": 1}');
  write("other/settings.json", '{"mcp": false}');
  expect(await discoverFiles([], { cwd, allowEmpty: true })).toEqual([]);
});

it("keeps an object table alongside unrelated values and reports malformed settings", async () => {
  const { cwd, write } = workspace();
  write("mixed/settings.json", '{"servers": false, "mcpServers": {}}');
  write("broken/settings.jsonc", '{"context_servers": {');
  write("other/settings.json", '{"extension": {"servers": ');
  const { files, diagnostics } = normalizeMcpWorkspace(await discoverFiles([], { cwd }));
  expect(files.map(file => file.path)).toEqual(["broken/settings.jsonc", "mixed/settings.json"]);
  expect(diagnostics).toContainEqual(expect.objectContaining({ file: "broken/settings.jsonc", severity: "error" }));
});

it("includes depth six and stops before depth seven", async () => {
  const { cwd, write } = workspace();
  const six = "a/b/c/d/e/f";
  write(six + "/mcp.json", clean);
  write(six + "/g/mcp.json", clean);
  expect(await discoverFiles(["."], { cwd })).toEqual([{ path: six + "/mcp.json", content: clean }]);
});

it("accepts explicit arbitrary files and TOML, deduplicating overlaps without reordering", async () => {
  const { cwd, write } = workspace();
  const file = write("input.data", clean);
  write("config.toml", "other = true");
  write("mcp.json", clean);
  const files = await discoverFiles([file, "config.toml", ".", "./mcp.json", "input.data"], { cwd, client: "cursor" });
  expect(files.map(f => f.path)).toEqual(["input.data", "config.toml", "mcp.json"]);
  expect(files.every(f => f.format === "cursor")).toBe(true);
});

it("folds case only on Windows and keeps the first spelling of a path", async () => {
  const { cwd, write } = workspace();
  write("mcp.json", clean);
  if (process.platform !== "win32") write("MCP.JSON", clean);
  for (const paths of [["MCP.JSON", "mcp.json"], ["mcp.json", "MCP.JSON"]]) {
    const files = await discoverFiles(paths, { cwd });
    expect(files.map(file => file.path)).toEqual(process.platform === "win32" ? paths.slice(0, 1) : paths);
  }
});

it("reads stdin once at its first position even with both aliases", async () => {
  const { cwd, write } = workspace();
  write("one", clean);
  write("two", clean);
  const readStdin = vi.fn(async () => "[]");
  const files = await discoverFiles(["one", "-", "two", "-"], { cwd, readStdin });
  expect(files.map(f => f.path)).toEqual(["one", "<stdin>", "two"]);
  expect(files[1]?.content).toBe("[]");
  expect(readStdin).toHaveBeenCalledOnce();
});

it("distinguishes an empty implicit search from failed or empty explicit inputs", async () => {
  const { cwd, write } = workspace();
  mkdirSync(join(cwd, "empty"));
  expect(await discoverFiles([], { cwd, allowEmpty: true })).toEqual([]);
  await expect(discoverFiles([], { cwd })).rejects.toThrow(/No MCP/);
  await expect(discoverFiles(["missing"], { cwd })).rejects.toMatchObject({ code: "ENOENT" });
  write("mcp.json", clean);
  await expect(discoverFiles([".", "empty"], { cwd })).rejects.toThrow(/empty/);
});
