import { describe, expect, it } from "vitest";
import { CLIENT_FORMATS, detectClientFormat, normalizeMcpWorkspace } from "../src/normalize.js";
import { config, headerKey, one, placeholder, withQuery } from "./fixtures.js";

const normalize = (fields: Record<string, unknown>, name?: string) =>
  normalizeMcpWorkspace([one(fields, name)]).servers[0]!;

describe("client detection", () => {
  it.each(CLIENT_FORMATS)("recognizes $id using its default path on Windows too", client => {
    const path = client.defaultPath.replaceAll("/", "\\");
    const content = client.syntax === "toml" ? "[mcp_servers.x]\ncommand='tool'" :
      JSON.stringify({ [client.rootKey]: { x: { command: "tool" } } });
    const workspace = normalizeMcpWorkspace([{ path, content }]);
    expect(workspace.files[0]).toMatchObject({ format: client.id, rootKey: client.rootKey, serverCount: 1 });
    expect(workspace.servers[0]).toMatchObject({ client: client.id, id: "x", transport: "stdio" });
  });

  it("uses field hints, prioritizes explicit overrides and preserves a misplaced root", () => {
    expect(detectClientFormat("x", { servers: {} }, "jsonc")).toBe("vscode");
    expect(detectClientFormat("x", { mcpServers: { a: { serverUrl: "" } } }, "json")).toBe("windsurf");
    expect(detectClientFormat("x", { mcpServers: { a: { alwaysAllow: [] } } }, "json")).toBe("cline");
    const workspace = normalizeMcpWorkspace([config({ a: { command: "tool" } }, "x.json", "vscode")]);
    expect(workspace.files[0]).toMatchObject({ format: "vscode", rootKey: "mcpServers" });
    expect(workspace.servers).toHaveLength(1);
  });

  it("retains diagnostics for bad files without losing other servers", () => {
    const result = normalizeMcpWorkspace([{ path: "x", content: "{" }, config({ a: null, b: { command: "tool" } })]);
    expect(result.diagnostics.map(d => d.line)).toEqual([1, 3]);
    expect(result.servers.at(-1)?.name).toBe("b");
  });
});

describe("normalization", () => {
  it("resolves a wrapped package without inferring shell access from the wrapper", () => {
    const item = normalize({ command: "cmd.exe", args: ["/C", "npx", "-y", "@tools/server-github@1.2.3"] });
    expect(item).toMatchObject({
      usesWindowsCmdWrapper: true, capabilities: ["git"], riskLevel: "low",
      packageRef: { manager: "npx", name: "@tools/server-github", version: "1.2.3", isUnpinned: false }
    });
  });

  it.each([
    ["uvx", ["--python", "3.12", "server-sqlite==1.2.3"], "database", false],
    ["npx", ["--yes", "@tools/playwright@latest"], "browser", true],
    ["docker", ["run", "-i", "--rm", "-v", "/a:/b", "tool:latest"], "cloud", true],
    ["docker", ["run", "example.org:5000/git:1.0"], "git", false],
    ["python3", ["-m", "server_memory"], "memory", false],
    ["node", ["fetch.js"], "network", false]
  ] as const)("recognizes %s packages and inferred capabilities (%#)", (command, args, domain, isUnpinned) => {
    const item = normalize({ command, args });
    expect(item.packageRef?.isUnpinned).toBe(isUnpinned);
    expect(item.capabilities).toContain(domain);
  });

  it("captures location, enabled state, timeout, approvals and environment metadata", () => {
    const value = "$" + "{env:HOME}/$LABEL";
    const item = normalize({ command: "tool", disabled: true, timeout: 20, alwaysAllow: ["read"],
      env: { DIR: value, EMPTY: "" }, envFile: "local" });
    expect(item).toMatchObject({ line: 3, enabled: false, timeoutSec: 20, autoApprove: ["read"], envFile: "local" });
    expect(item.env[0]).toMatchObject({ interpolatedVars: ["HOME", "LABEL"], usesInterpolation: true, line: 11 });
    expect(item.env[1]?.hasValue).toBe(false);
    expect(item.locations?.command?.line).toBe(4);
  });

  it.each([
    [{ command: "bash" }, "high"], [{ command: "tool", autoApprove: ["*"] }, "high"],
    [{ command: "tool", args: ["fs", "D:\\"] }, "high"],
    [{ command: "docker", args: ["run", "--privileged", "image"] }, "high"],
    [{ command: "tool", env: { SERVICE_TOKEN: placeholder } }, "high"],
    [{ serverUrl: "https://example.org/sse", headers: { [headerKey]: placeholder } }, "high"],
    [{ url: withQuery() }, "high"], [{ url: "https://example.org/mcp" }, "medium"],
    [{ command: "tool", args: ["filesystem", "/data"] }, "medium"], [{ command: "tool" }, "low"]
  ] as const)("computes risk (%#)", (fields, risk) => {
    expect(normalize(fields).riskLevel).toBe(risk);
  });

  it("tracks conflicts across clients and overlaps only among enabled servers", () => {
    const a = { command: "tool", args: ["fs", "/a"] };
    const result = normalizeMcpWorkspace([
      config({ x: a }, "a.json"), config({ x: a }, "b.json"),
      config({ x: { ...a, disabled: true, args: ["fs", "/b"] } }, ".cursor/mcp.json")
    ]);
    expect(result.serverConflicts[0]?.servers).toHaveLength(3);
    expect(result.capabilityOverlaps).toEqual([{
      domain: "filesystem", serverIds: ["claude-desktop:x", "claude-desktop:x#2"], serverNames: ["x", "x"]
    }]);
    expect(normalizeMcpWorkspace([config({ x: a }, "a"), config({ x: a }, "b")]).serverConflicts).toEqual([]);
  });
});
