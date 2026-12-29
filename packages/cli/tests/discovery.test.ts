import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { discoverFiles } from "../src/discovery.js";
import { clean, workspace } from "./support.js";

it("discovers only supported names, in stable order, with relative portable paths", async () => {
  const { cwd, write } = workspace();
  const names = [".mcp.json", ".vscode/mcp.json", "claude_desktop_config.json", "cline_mcp_settings.json",
    "config.toml", "mcp.json", "mcp.jsonc", "mcp_config.json"];
  for (const name of [...names].reverse()) write(name, name === "config.toml" ? "[mcp_servers.demo]" : clean);
  for (const dir of [".git", "node_modules", "dist", "coverage"]) write("inner/" + dir + "/mcp.json", clean);
  write("nested/config.toml", "other = true");
  write("nested/random.json", clean);
  write("nested/mcp.json.bak", clean);
  const files = await discoverFiles([], { cwd });
  expect(files.map(f => f.path)).toEqual(names);
  expect(files[0]).toEqual({ path: ".mcp.json", content: clean });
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
