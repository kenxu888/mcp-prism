import { spawnSync } from "node:child_process";
import { closeSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { CLI_VERSION } from "../src/index.js";
import { clean, invalid, workspace } from "./support.js";

const bin = resolve("dist/bin.js");

function invoke(args: string[], input = "") {
  const { cwd } = workspace();
  const options = { cwd, windowsHide: true, timeout: 10000, encoding: "utf8" as const };
  const command = [bin, ...args];
  const child = spawnSync(process.execPath, command, { ...options, input, stdio: "pipe" });
  if (process.platform === "win32" && (child.error as NodeJS.ErrnoException | undefined)?.code === "EPERM") {
    // Some Windows sandboxes disallow anonymous pipes. Keep all three streams separate.
    const paths = ["input", "output", "errors"].map(name => join(cwd, name));
    writeFileSync(paths[0]!, input);
    const stdio: number[] = [];
    try {
      for (const path of paths) stdio.push(openSync(path, stdio.length ? "w" : "r"));
      const result = spawnSync(process.execPath, command, { ...options, stdio });
      if (result.error) throw result.error;
      return { status: result.status, stdout: readFileSync(paths[1]!, "utf8"), stderr: readFileSync(paths[2]!, "utf8") };
    } finally {
      for (const fd of stdio) closeSync(fd);
    }
  }
  if (child.error) throw child.error;
  return { status: child.status, stdout: child.stdout, stderr: child.stderr };
}

it("runs the compiled entry point with early version and help flags", () => {
  expect(CLI_VERSION).toBe("0.2.0");
  expect(invoke(["convert", "--version"])).toEqual({ status: 0, stdout: CLI_VERSION + "\n", stderr: "" });
  expect(invoke(["ui", "--port", "--help"]).stdout).toContain("mcp-prism");
});

it.each([
  ["opencode", "mcp", "url"],
  ["zed", "context_servers", "url"],
  ["gemini-cli", "mcpServers", "httpUrl"],
  ["antigravity", "mcpServers", "serverUrl"],
  ["cherry-studio", "mcpServers", "baseUrl"],
  ["roo-code", "mcpServers", "url"],
  ["trae", "mcpServers", "url"],
  ["kiro", "mcpServers", "url"]
])("converts a remote server to %s with its native URL field", (id, root, field) => {
  const url = "https://example.org/mcp";
  const input = JSON.stringify({ mcpServers: { demo: { type: "http", url } } });
  const result = invoke(["convert", "--stdin", "--client", "claude-code", "--to", id], input);
  expect(result).toMatchObject({ status: 0, stderr: "" });
  expect(JSON.parse(result.stdout)[root].demo[field]).toBe(url);
});

it("delivers JSON to stdout without progress messages", () => {
  const result = invoke(["rules", "--format", "json"]);
  expect(result).toMatchObject({ status: 0, stderr: "" });
  expect(JSON.parse(result.stdout)).toHaveLength(22);
});

it("reads actual stdin and propagates policy exit codes", () => {
  const result = invoke(["audit", "-", "-f", "json"], invalid);
  expect(result).toMatchObject({ status: 2, stderr: "" });
  expect(JSON.parse(result.stdout).summary.errorCount).toBe(1);
  const converted = invoke(["convert", "--stdin", "--to", "codex-cli"], clean);
  expect(converted).toMatchObject({ status: 0, stderr: "" });
  expect(converted.stdout).toContain("[mcp_servers.demo]");
});

it("propagates usage errors without polluting stdout", () => {
  const result = invoke(["merge"]);
  expect(result).toMatchObject({ status: 1, stdout: "" });
  expect(result.stderr).toContain("--to");
});
