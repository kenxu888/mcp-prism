import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { InputError } from "../src/inputs.js";
import { discoverConfigPaths, readConfigFiles, resolveWorkspacePath, runAction } from "../src/action.js";

function workspace(): string {
  const parent = join(process.cwd(), "tests", ".tmp");
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(join(parent, "workspace-"));
  mkdirSync(join(root, ".vscode"));
  writeFileSync(join(root, ".vscode", "mcp.json"), JSON.stringify({ servers: {
    local: { command: "node", args: ["server.js"], env: { SAMPLE_VALUE: "demo-local-value" } }
  } }));
  return root;
}

function emptyWorkspace(): string {
  const parent = join(process.cwd(), "tests", ".tmp");
  mkdirSync(parent, { recursive: true });
  return mkdtempSync(join(parent, "case-"));
}

function writeVscodeConfig(root: string, content: Record<string, unknown>): void {
  mkdirSync(join(root, ".vscode"), { recursive: true });
  writeFileSync(join(root, ".vscode", "mcp.json"), JSON.stringify({ servers: content }));
}

async function runWithServer(server: Record<string, unknown>, failOn: string): Promise<{ root: string; passed: boolean | string }> {
  const root = emptyWorkspace();
  writeVscodeConfig(root, { local: server });
  const result = await runAction({ GITHUB_WORKSPACE: root, "INPUT_FAIL-ON": failOn, "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" });
  return { root, passed: result.outputs.passed };
}

describe("action workflow", () => {
  it("discovers, audits and writes redacted reports", async () => {
    const root = workspace();
    const result = await runAction({ GITHUB_WORKSPACE: root, INPUT_FAIL_ON: "none", INPUT_ANNOTATE: "false", INPUT_WRITE_SUMMARY: "false" });
    expect(discoverConfigPaths(root)).toHaveLength(1);
    expect(result.report.summary.serverCount).toBe(1);
    expect(readFileSync(result.jsonPath, "utf8")).toContain("local");
    rmSync(root, { recursive: true, force: true });
  });

  it("rejects missing and outside paths", () => {
    const root = workspace();
    expect(() => resolveWorkspacePath("missing.json", root, root)).toThrow(InputError);
    expect(() => resolveWorkspacePath("..", root, root)).toThrow(InputError);
    expect(() => readConfigFiles(["missing.json"], root, root)).toThrow(InputError);
    rmSync(root, { recursive: true, force: true });
  });

  it("limits default discovery to working-directory", async () => {
    const root = emptyWorkspace();
    writeVscodeConfig(root, { root: { command: "node", args: ["root.js"] } });
    const nested = join(root, "nested");
    writeVscodeConfig(nested, { nested: { command: "node", args: ["nested.js"] } });
    const result = await runAction({ GITHUB_WORKSPACE: root, "INPUT_WORKING-DIRECTORY": "nested",
      "INPUT_FAIL-ON": "none", "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" });
    expect(result.report.workspace.files.map(file => file.path)).toEqual(["nested/.vscode/mcp.json"]);
    expect(result.report.summary.serverCount).toBe(1);
    rmSync(root, { recursive: true, force: true });
  });

  it("filters ordinary config.toml while retaining Codex and MCP-content TOML", () => {
    const root = emptyWorkspace();
    mkdirSync(join(root, ".cargo"), { recursive: true });
    writeFileSync(join(root, ".cargo", "config.toml"), "[build]\ntarget = 'demo'\n");
    writeFileSync(join(root, "config.toml"), "[tool]\nname = 'demo'\n");
    mkdirSync(join(root, ".codex"), { recursive: true });
    writeFileSync(join(root, ".codex", "config.toml"), "[mcp_servers.local]\ncommand = 'node'\n");
    writeFileSync(join(root, "custom.toml"), "[mcp_servers.other]\ncommand = 'node'\n");
    const paths = discoverConfigPaths(root).map(path => path.replaceAll("\\", "/"));
    expect(paths.some(path => path.endsWith(".cargo/config.toml"))).toBe(false);
    expect(paths.some(path => path.endsWith("/config.toml") && !path.endsWith("/.codex/config.toml"))).toBe(false);
    expect(paths.some(path => path.endsWith("/.codex/config.toml"))).toBe(true);
    expect(paths.some(path => path.endsWith("/custom.toml"))).toBe(true);
    rmSync(root, { recursive: true, force: true });
  });

  it("rejects a symlink resolving outside the workspace", () => {
    const root = emptyWorkspace();
    const outside = emptyWorkspace();
    const target = join(outside, "outside.json");
    writeFileSync(target, "{}");
    const link = join(root, "linked.json");
    try {
      symlinkSync(target, link, "file");
      expect(() => resolveWorkspacePath("linked.json", root, root)).toThrow(InputError);
    } catch (error) {
      if (!(error instanceof InputError)) expect(String(error)).toMatch(/EPERM|operation not permitted|privilege/i);
    }
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  it("applies all four fail-on policies", async () => {
    const info = await runWithServer({ url: "https://example.org/mcp", disabled: true }, "error");
    expect(info.passed).toBe(true);
    rmSync(info.root, { recursive: true, force: true });
    const warning = await runWithServer({ command: "bash", args: ["server.sh"] }, "warning");
    expect(warning.passed).toBe(false);
    rmSync(warning.root, { recursive: true, force: true });
    const error = await runWithServer({ command: "node", env: { SERVICE_TOKEN: "plain-value" } }, "info");
    expect(error.passed).toBe(false);
    rmSync(error.root, { recursive: true, force: true });
    const none = await runWithServer({ command: "node", env: { SERVICE_TOKEN: "plain-value" } }, "none");
    expect(none.passed).toBe(true);
    rmSync(none.root, { recursive: true, force: true });
  });

  it("renders the requested Chinese locale", async () => {
    const root = emptyWorkspace();
    const result = await runAction({ GITHUB_WORKSPACE: root, "INPUT_LOCALE": "zh", "INPUT_FAIL-ON": "none",
      "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" });
    expect(result.inputs.locale).toBe("zh");
    expect(result.markdown).not.toBe((await runAction({ GITHUB_WORKSPACE: root, "INPUT_LOCALE": "en", "INPUT_FAIL-ON": "none",
      "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" })).markdown);
    rmSync(root, { recursive: true, force: true });
  });
});
