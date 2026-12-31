import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLIENT_FORMATS } from "@mcp-prism/core";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { clientWorkspace, testDirectory, writeConfig } from "./support.js";
import { InputError } from "../src/inputs.js";
import { discoverConfigPaths, readConfigFiles, resolveWorkspacePath, runAction } from "../src/action.js";

function workspace(): string {
  const root = testDirectory();
  writeVscodeConfig(root, {
    local: { command: "node", args: ["server.js"], env: { SAMPLE_VALUE: "demo-local-value" } }
  });
  return root;
}

function writeVscodeConfig(root: string, content: Record<string, unknown>): void {
  writeConfig(root, ".vscode/mcp.json", JSON.stringify({ servers: content }));
}

async function runWithServer(server: Record<string, unknown>, failOn: string): Promise<boolean | string> {
  const root = testDirectory();
  writeVscodeConfig(root, { local: server });
  const result = await runAction({ GITHUB_WORKSPACE: root, "INPUT_FAIL-ON": failOn, "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" });
  return result.outputs.passed;
}

describe("action workflow", () => {
  it("discovers and identifies all 24 default client paths in one workspace", async () => {
    const root = testDirectory();
    for (const { defaultPath, rootKey, syntax } of CLIENT_FORMATS) {
      writeConfig(root, defaultPath.replace(/^~\//, ""), syntax === "toml" ? "[mcp_servers]"
        : syntax === "yaml" ? `${rootKey}: {}` : JSON.stringify({ [rootKey]: {} }));
    }
    const { report } = await runAction({ GITHUB_WORKSPACE: root, INPUT_ANNOTATE: "false" });
    expect(report.summary).toMatchObject({ fileCount: 24, clientCount: 24 });
    expect(report.workspace.files.map(file => file.format).sort()).toEqual(CLIENT_FORMATS.map(c => c.id).sort());
  });

  it("audits Hermes, Goose, WorkBuddy and trusted Qwen servers while skipping unrelated YAML", async () => {
    const root = testDirectory();
    writeConfig(root, "one/config.yaml", "mcp_servers:\n  local:\n    command: node");
    writeConfig(root, "two/config.yaml", "extensions:\n  tools:\n    type: stdio\n    cmd: node");
    writeConfig(root, ".codebuddy/mcp.json", '{"mcpServers":{"buddy":{"command":"node"}}}');
    writeConfig(root, ".qwen/settings.json", '{"mcpServers":{"trusted":{"command":"node","trust":true}}}');
    writeConfig(root, "config.yaml", "app: demo");
    writeConfig(root, ".github/config.yml", "# mcp_servers:\napp:\n  extensions: {}");
    writeConfig(root, "workflow.yml", "extensions: {}");
    const { report, outputs } = await runAction({ GITHUB_WORKSPACE: root, INPUT_ANNOTATE: "false" });
    expect(report.summary).toMatchObject({ fileCount: 4, serverCount: 4 });
    expect(report.workspace.servers.map(server => server.client).sort()).toEqual(["goose", "hermes", "qwen-code", "workbuddy"]);
    expect(report.findings).toContainEqual(expect.objectContaining({
      ruleId: "MP-SEC-003", location: expect.objectContaining({ file: ".qwen/settings.json" })
    }));
    expect(outputs.passed).toBe(false);
  });

  it("ignores generic YAML configs with extension lists or scalars", () => {
    const root = testDirectory();
    writeConfig(root, "config.yaml", 'extensions: [".ts"]');
    writeConfig(root, "config.yml", "extensions: none");
    expect(discoverConfigPaths(root)).toEqual([]);
  });

  it.each(["mcp_servers", "extensions"])("audits malformed YAML under %s", async key => {
    const root = testDirectory();
    writeConfig(root, "config.yaml", `${key}:\n  broken: [`);
    const { report } = await runAction({ GITHUB_WORKSPACE: root, INPUT_ANNOTATE: "false" });
    expect(report.workspace.diagnostics).toContainEqual(expect.objectContaining({
      file: "config.yaml", severity: "error", line: 2
    }));
  });

  it("discovers dedicated client aliases even without server tables", () => {
    const root = testDirectory();
    const paths = [".lingma/mcp.json", "codebuddy_mcp.json", "goose.yaml", "goose.yml", "hermes.yaml", "hermes.yml", "lingma_mcp.json"];
    for (const path of paths) writeConfig(root, path, "{}");
    expect(readConfigFiles([], root, root).map(file => file.path)).toEqual(paths);
  });

  it("audits OpenCode and Zed and annotates Gemini trust on its source line", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    onTestFinished(() => { log.mockRestore(); });
    const { report, outputs } = await runAction({ GITHUB_WORKSPACE: clientWorkspace() });
    expect(report.summary).toMatchObject({ fileCount: 3, clientCount: 3, serverCount: 3, errorCount: 1 });
    expect(report.workspace.servers).toEqual(expect.arrayContaining([
      expect.objectContaining({ client: "opencode", command: "node", args: ["open.js"] }),
      expect.objectContaining({ client: "zed", command: "node", args: ["editor.js"] }),
      expect.objectContaining({ client: "gemini-cli", autoApprove: ["*"] })
    ]));
    expect(outputs.passed).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("::error file=.gemini/settings.json,line=5,title=MP-SEC-003"));
  });

  it("checks shared filenames for real root keys and still discovers exported configs", () => {
    const root = testDirectory();
    writeConfig(root, "settings.json", '{"fontSize": 12}');
    writeConfig(root, ".gemini/settings.json", '{"description": "mcpServers"}');
    writeConfig(root, ".zed/settings.jsonc", '// "context_servers": {}\n{}');
    writeConfig(root, "nested/settings.json", '{"extension": {"servers": {}}}');
    writeConfig(root, ".codex/config.toml", '# [mcp_servers.example]\nname = "mcp_servers"');
    writeConfig(root, "editor/settings.jsonc", '// local\n{"servers" : {},}');
    writeConfig(root, "export.json", '{"mcp" : {}}');
    writeConfig(root, "custom.jsonc", '{"context_servers": {}}');
    writeConfig(root, "opencode.json", "{}");
    writeConfig(root, "cherry_studio_mcp.json", "{}");
    expect(readConfigFiles(["."], root, root).map(file => file.path)).toEqual([
      "cherry_studio_mcp.json", "custom.jsonc", "editor/settings.jsonc", "export.json", "opencode.json"
    ]);
  });

  it("skips build and coverage directories at any depth while retaining dedicated TOML inputs", () => {
    const root = testDirectory();
    writeConfig(root, "dist/mcp.json", '{"mcpServers": {}}');
    writeConfig(root, "app/coverage/codex.toml", "[mcp_servers.demo]");
    writeConfig(root, "app/DIST/export.json", '{"mcp": {}}');
    writeConfig(root, "app/codex.toml", "[mcp_servers.demo]");
    writeConfig(root, "mcp_config.toml", "enabled = true");
    expect(readConfigFiles([], root, root).map(file => file.path)).toEqual(["app/codex.toml", "mcp_config.toml"]);
  });

  it("rejects non-object tables in settings and JSON exports, including warning-only duplicates", () => {
    const root = testDirectory();
    writeConfig(root, "settings.json", '{"servers": ["https://example.org"]}');
    writeConfig(root, "editor/settings.jsonc", '// preferences\n{"servers": true,}');
    writeConfig(root, ".gemini/settings.json", '{"mcpServers": null}');
    writeConfig(root, ".zed/settings.json", '{"context_servers": "local"}');
    writeConfig(root, "duplicate/settings.json", '{"servers": {}, "servers": 1}');
    writeConfig(root, "other/settings.json", '{"mcp": false}');
    writeConfig(root, "export.json", '{"mcp": true}');
    expect(discoverConfigPaths(root)).toEqual([]);
  });

  it("audits malformed root tables and retains any valid settings table", async () => {
    const root = testDirectory();
    writeConfig(root, "mixed/settings.json", '{"servers": false, "mcpServers": {}}');
    writeConfig(root, "broken/settings.jsonc", '{"servers": {');
    writeConfig(root, "nested/settings.json", '{"extension": {"servers": ');
    const { report } = await runAction({ GITHUB_WORKSPACE: root, INPUT_ANNOTATE: "false" });
    expect(report.workspace.files.map(file => file.path)).toEqual(["broken/settings.jsonc", "mixed/settings.json"]);
    expect(report.workspace.diagnostics).toContainEqual(expect.objectContaining({
      file: "broken/settings.jsonc", severity: "error"
    }));
  });

  it("discovers, audits and writes redacted reports", async () => {
    const root = workspace();
    const result = await runAction({ GITHUB_WORKSPACE: root, INPUT_FAIL_ON: "none", INPUT_ANNOTATE: "false", INPUT_WRITE_SUMMARY: "false" });
    expect(discoverConfigPaths(root)).toHaveLength(1);
    expect(result.report.summary.serverCount).toBe(1);
    expect(readFileSync(result.jsonPath, "utf8")).toContain("local");
  });

  it("rejects missing and outside paths", () => {
    const root = workspace();
    expect(() => resolveWorkspacePath("missing.json", root, root)).toThrow(InputError);
    expect(() => resolveWorkspacePath("..", root, root)).toThrow(InputError);
    expect(() => readConfigFiles(["missing.json"], root, root)).toThrow(InputError);
  });

  it("limits default discovery to working-directory", async () => {
    const root = testDirectory();
    writeVscodeConfig(root, { root: { command: "node", args: ["root.js"] } });
    const nested = join(root, "nested");
    writeVscodeConfig(nested, { nested: { command: "node", args: ["nested.js"] } });
    const result = await runAction({ GITHUB_WORKSPACE: root, "INPUT_WORKING-DIRECTORY": "nested",
      "INPUT_FAIL-ON": "none", "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" });
    expect(result.report.workspace.files.map(file => file.path)).toEqual(["nested/.vscode/mcp.json"]);
    expect(result.report.summary.serverCount).toBe(1);
  });

  it("filters ordinary config.toml while retaining Codex and MCP-content TOML", () => {
    const root = testDirectory();
    writeConfig(root, ".cargo/config.toml", "[build]\ntarget = 'demo'\n");
    writeConfig(root, "config.toml", "[tool]\nname = 'demo'\n");
    writeConfig(root, ".codex/config.toml", "[mcp_servers.local]\ncommand = 'node'\n");
    writeConfig(root, "custom.toml", "[mcp_servers.other]\ncommand = 'node'\n");
    const paths = discoverConfigPaths(root).map(path => path.replaceAll("\\", "/"));
    expect(paths.some(path => path.endsWith(".cargo/config.toml"))).toBe(false);
    expect(paths.some(path => path.endsWith("/config.toml") && !path.endsWith("/.codex/config.toml"))).toBe(false);
    expect(paths.some(path => path.endsWith("/.codex/config.toml"))).toBe(true);
    expect(paths.some(path => path.endsWith("/custom.toml"))).toBe(true);
  });

  it("rejects a symlink resolving outside the workspace", () => {
    const root = testDirectory();
    const outside = testDirectory();
    const target = join(outside, "outside.json");
    writeFileSync(target, "{}");
    const link = join(root, "linked.json");
    try {
      symlinkSync(target, link, "file");
      expect(() => resolveWorkspacePath("linked.json", root, root)).toThrow(InputError);
    } catch (error) {
      if (!(error instanceof InputError)) expect(String(error)).toMatch(/EPERM|operation not permitted|privilege/i);
    }
  });

  it("applies all four fail-on policies", async () => {
    const info = await runWithServer({ url: "https://example.org/mcp", disabled: true }, "error");
    expect(info).toBe(true);
    const warning = await runWithServer({ command: "bash", args: ["server.sh"] }, "warning");
    expect(warning).toBe(false);
    const field = ["SERVICE", "TOKEN"].join("_");
    const server = { command: "node", env: { [field]: ["local", "example"].join(" ") } };
    expect(await runWithServer(server, "error")).toBe(false);
    expect(await runWithServer(server, "none")).toBe(true);
  });

  it("renders the requested Chinese locale", async () => {
    const root = testDirectory();
    const result = await runAction({ GITHUB_WORKSPACE: root, "INPUT_LOCALE": "zh", "INPUT_FAIL-ON": "none",
      "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" });
    expect(result.inputs.locale).toBe("zh");
    expect(result.markdown).not.toBe((await runAction({ GITHUB_WORKSPACE: root, "INPUT_LOCALE": "en", "INPUT_FAIL-ON": "none",
      "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" })).markdown);
  });
});
