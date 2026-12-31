import { describe, expect, it } from "vitest";
import { analyzeMcp, convertMcpConfigs, formatAuditJson } from "../src/index.js";
import { singleVariable, variables } from "../src/security.js";
import type { ClientFormat, McpFileInput, UrlField } from "../src/types.js";
import { config, headerKey, placeholder } from "./fixtures.js";

const url = "https://example.org/mcp";
const roots = ["mcpServers", "mcp", "context_servers", "servers", "mcp_servers", "extensions"];
const endpoints: UrlField[] = ["url", "serverUrl", "httpUrl", "baseUrl", "uri"];
const clients: [ClientFormat, string, UrlField][] = [
  ["workbuddy", "mcpServers", "url"], ["qwen-code", "mcpServers", "httpUrl"], ["qoder", "mcpServers", "url"],
  ["comate", "mcpServers", "url"], ["kilo-code", "mcpServers", "url"], ["lm-studio", "mcpServers", "url"],
  ["jetbrains-ai", "mcpServers", "url"],
  ["claude-desktop", "mcpServers", "url"], ["claude-code", "mcpServers", "url"],
  ["codex-cli", "mcp_servers", "url"], ["cursor", "mcpServers", "url"], ["vscode", "servers", "url"],
  ["windsurf", "mcpServers", "serverUrl"], ["cline", "mcpServers", "url"],
  ["antigravity", "mcpServers", "serverUrl"], ["gemini-cli", "mcpServers", "httpUrl"],
  ["opencode", "mcp", "url"], ["zed", "context_servers", "url"], ["roo-code", "mcpServers", "url"],
  ["trae", "mcpServers", "url"], ["kiro", "mcpServers", "url"], ["cherry-studio", "mcpServers", "baseUrl"]
];

function json(root: string, fields: Record<string, unknown>, format?: ClientFormat): McpFileInput {
  return { path: "x.json", format, content: JSON.stringify({ [root]: { sample: fields } }, null, 2) };
}

function line(file: McpFileInput, text: string): number {
  return file.content.split("\n").findIndex(l => l.includes(JSON.stringify(text))) + 1;
}

describe("client compatibility", () => {
  it.each(clients)("%s checks all server roots and suggests the expected table", (format, expected) => {
    for (const root of roots) {
      const file = format === "codex-cli"
        ? { path: "config.toml", content: "\n[" + root + ".sample]\ncommand = 'tool'" }
        : json(root, { command: "tool" }, format);
      const report = analyzeMcp([file]);
      expect(report.workspace.servers).toHaveLength(1);
      const issues = report.findings.filter(f => f.ruleId === "MP-COMPAT-003");
      if (root === expected) expect(issues).toEqual([]);
      else expect(issues).toMatchObject([{
        client: format, location: { line: 2 },
        fixSnippet: format === "codex-cli" ? "[mcp_servers]" : JSON.stringify({ [expected]: {} })
      }]);
    }
  });

  it.each(clients)("%s checks all HTTP endpoint fields and keeps the original location", (format, root, expected) => {
    for (const key of endpoints) {
      const file = format === "codex-cli"
        ? { path: "config.toml", content: "[mcp_servers.sample]\n" + key + " = '" + url + "'" }
        : json(root, { type: "http", [key]: url }, format);
      const report = analyzeMcp([file]);
      expect(report.workspace.servers[0]).toMatchObject({ url, urlFieldUsed: key, transport: "http" });
      const issues = report.findings.filter(f => f.ruleId === "MP-COMPAT-004");
      if (key === expected || (format === "cherry-studio" && key === "url")) expect(issues).toEqual([]);
      else expect(issues).toMatchObject([{
        location: { line: format === "codex-cli" ? 2 : line(file, key) },
        fixSnippet: format === "codex-cli" ? 'url = "' + url + '"' : JSON.stringify({ [expected]: url })
      }]);
    }
  });

  it.each(clients)("%s uses the native disabled state for hygiene and overlap fixes", (format, root) => {
    const state = format === "cherry-studio" ? { isActive: false }
      : ["zed", "opencode", "codex-cli"].includes(format) ? { enabled: false } : { disabled: true };
    const file = json(root, { command: "tool", ...state }, format);
    const issue = analyzeMcp([file]).findings.find(f => f.ruleId === "MP-HYG-001");
    const fix = format === "codex-cli" ? "enabled = false" : JSON.stringify(state);
    expect(issue).toMatchObject({ location: { line: line(file, Object.keys(state)[0]!) }, fixSnippet: fix });
    const fs = { command: "filesystem" };
    const content = JSON.stringify({ [root]: { first: fs, second: fs } });
    const issues = analyzeMcp([{ ...file, content }]).findings.filter(f => f.ruleId === "MP-CONF-002");
    expect(issues.map(f => f.fixSnippet)).toEqual([fix, fix]);
  });

  it("uses url for Gemini SSE and reports an explicitly mismatched httpUrl", () => {
    const input = config({ a: { url }, b: { type: "sse", httpUrl: url } }, "gemini.json");
    const issues = analyzeMcp([input]).findings.filter(f => f.ruleId === "MP-COMPAT-004");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.serverName).toBe("b");
    expect(JSON.parse(issues[0]!.fixSnippet!)).toHaveProperty("url");
  });
});

describe("native command shapes and source locations", () => {
  it("audits pasted array and nested commands together in a generic mcpServers file", () => {
    const file = config({
      vector: { command: ["npx", "server-filesystem", "/"], environment: { SERVICE_TOKEN: placeholder } },
      nested: { command: { path: "cmd", args: ["/c", "uvx", "demo==1.2.3"], env: { EMPTY: "" } } }
    }, "config.json");
    const report = analyzeMcp([file]);
    expect(report.workspace.servers).toMatchObject([
      {
        client: "claude-desktop", command: "npx", args: ["server-filesystem", "/"], riskLevel: "high",
        env: [{ key: "SERVICE_TOKEN", line: line(file, "SERVICE_TOKEN") }]
      },
      {
        client: "claude-desktop", command: "cmd", args: ["/c", "uvx", "demo==1.2.3"], usesWindowsCmdWrapper: true,
        env: [{ key: "EMPTY", line: line(file, "EMPTY") }]
      }
    ]);
    for (const [serverName, ruleId, value] of [
      ["vector", "MP-COMPAT-001", "npx"], ["vector", "MP-REL-001", "server-filesystem"],
      ["vector", "MP-SEC-004", "/"], ["vector", "MP-SEC-001", "SERVICE_TOKEN"],
      ["nested", "MP-COMPAT-002", "cmd"], ["nested", "MP-HYG-002", "EMPTY"]
    ] as const) {
      expect(report.findings).toContainEqual(expect.objectContaining({
        serverName, ruleId, location: { file: file.path, line: line(file, value) }
      }));
    }
    expect(report.findings.some(f => f.ruleId === "MP-REL-002")).toBe(false);
  });

  it("uses environment as a fallback for a flat command and gives env precedence", () => {
    const file = config({
      fallback: { command: "tool", environment: { EMPTY: "" } },
      explicit: { command: "tool", env: { LABEL: "blue" }, environment: { EMPTY: "" } }
    }, "config.json");
    const report = analyzeMcp([file]);
    expect(report.workspace.servers.map(s => s.env.map(e => e.key))).toEqual([["EMPTY"], ["LABEL"]]);
    expect(report.findings).toMatchObject([{ serverName: "fallback", ruleId: "MP-HYG-002" }]);
  });

  it.each(["opencode", "zed"] as const)("wraps and unwraps %s exactly once in fixes and conversion", format => {
    const open = format === "opencode";
    const root = open ? "mcp" : "context_servers";
    const args = ["-y", "tool@1.2.3", "two words"];
    const plain = open ? ["npx", ...args] : { path: "npx", args };
    const wrapped = open ? ["cmd", "/c", "npx", ...args] : { path: "cmd", args: ["/c", "npx", ...args] };
    const file = json(root, { command: plain });
    const win = analyzeMcp([file], { targetPlatform: "windows" });
    expect(win.findings).toMatchObject([{
      ruleId: "MP-COMPAT-001", location: { line: line(file, "npx") }, fixSnippet: JSON.stringify({ command: wrapped })
    }]);
    const windows = convertMcpConfigs([file], format, { platform: "windows" });
    expect(JSON.parse(windows.output)[root].sample.command).toEqual(wrapped);
    const input = { path: "x.json", content: windows.output };
    expect(convertMcpConfigs([input], format, { platform: "windows" }).output).toBe(windows.output);
    const posix = analyzeMcp([input], { targetPlatform: "posix" });
    expect(posix.workspace.servers[0]).toMatchObject({ usesWindowsCmdWrapper: true, packageRef: { name: "tool" } });
    expect(posix.findings).toMatchObject([{
      ruleId: "MP-COMPAT-002", location: { line: line(input, "cmd") }, fixSnippet: JSON.stringify({ command: plain })
    }]);
    const back = convertMcpConfigs([input], format, { platform: "posix" });
    expect(JSON.parse(back.output)[root].sample.command).toEqual(plain);
  });

  it.each(["opencode", "zed"] as const)("maps %s argument and environment diagnostics to the original lines", format => {
    const open = format === "opencode";
    const args = ["-y", "server-filesystem", "/"];
    const env = { SERVICE_TOKEN: placeholder, EMPTY: "" };
    const file = open
      ? json("mcp", { command: ["npx", ...args], environment: env })
      : json("context_servers", { command: { path: "npx", args, env } });
    const report = analyzeMcp([file]);
    const loc = report.workspace.servers[0]!.locations!;
    expect(loc.command?.line).toBe(line(file, "command"));
    expect(loc[open ? "command.0" : "command.path"]?.line).toBe(line(file, "npx"));
    args.forEach((arg, i) => {
      const original = open ? "command." + (i + 1) : "command.args." + i;
      expect(loc[original]?.line).toBe(line(file, arg));
      expect(loc["args." + i]).toEqual(loc[original]);
    });
    const finding = (id: string) => report.findings.find(f => f.ruleId === id)!;
    expect(finding("MP-REL-001").location.line).toBe(line(file, "server-filesystem"));
    expect(finding("MP-SEC-004").location.line).toBe(line(file, "/"));
    for (const [key, id] of [["SERVICE_TOKEN", "MP-SEC-001"], ["EMPTY", "MP-HYG-002"]] as const) {
      const original = (open ? "environment." : "command.env.") + key;
      expect(loc[original]?.line).toBe(line(file, key));
      expect(finding(id).location).toEqual(loc[original]);
      const fix = open ? { environment: { [key]: "{env:" + key + "}" } }
        : { command: { env: { [key]: "$" + "{" + key + "}" } } };
      expect(JSON.parse(finding(id).fixSnippet!)).toEqual(fix);
    }
    expect(formatAuditJson(report).includes(placeholder)).toBe(false);
  });
});

describe("approval and interpolation safety", () => {
  it("does not let unrelated schema fields hide a sensitive value in a flat client", () => {
    const file = config({ x: { command: "tool", env: { SERVICE_TOKEN: placeholder }, environment: {}, isActive: false } });
    const report = analyzeMcp([file]);
    expect(report.summary.enabledServerCount).toBe(1);
    expect(report.findings.map(f => f.ruleId)).toEqual(["MP-SEC-001"]);
  });

  it("reports Gemini trust on its own line and proposes disabling it", () => {
    const file = config({ x: { command: "tool", trust: true }, y: { command: "tool", trust: false } }, "gemini.json");
    const report = analyzeMcp([file]);
    expect(report.workspace.servers[0]).toMatchObject({ autoApprove: ["*"], riskLevel: "high" });
    expect(report.workspace.servers[0]?.locations?.trust?.line).toBe(line(file, "trust"));
    expect(report.workspace.servers[1]?.autoApprove).toEqual([]);
    expect(report.findings).toMatchObject([{
      ruleId: "MP-SEC-003", serverName: "x", location: { line: line(file, "trust") }, fixSnippet: '{"trust":false}'
    }]);
  });

  it.each(["$" + "{LABEL}", "$" + "{env:LABEL}", "{env:LABEL}"])("recognizes interpolation in OpenCode (%#)", value => {
    expect(variables(value + "/{env:DIR}/" + value)).toEqual(["LABEL", "DIR"]);
    expect(singleVariable(value)).toBe("LABEL");
    const data = { mcp: {
      local: { type: "local", command: ["node"], environment: { SERVICE_TOKEN: value } },
      web: { type: "remote", url, headers: { [headerKey]: value } }
    } };
    const file = { path: "opencode.json", content: JSON.stringify(data) };
    expect(analyzeMcp([file]).findings).toEqual([]);
    const output = JSON.parse(convertMcpConfigs([file], "opencode", { redactSecrets: true }).output);
    expect(output.mcp.local.environment.SERVICE_TOKEN).toBe("{env:LABEL}");
    expect(output.mcp.web.headers[headerKey]).toBe("{env:LABEL}");
  });

  it("keeps literal fallbacks and mixed plaintext visible to the security rules", () => {
    const value = "{env:LABEL:-" + placeholder + "}";
    const file = json("mcp", { command: ["node"], environment: { SERVICE_TOKEN: value } });
    const web = json("mcp", { url, headers: { [headerKey]: placeholder + "{env:LABEL}" } });
    expect(analyzeMcp([file]).findings[0]?.ruleId).toBe("MP-SEC-001");
    const issue = analyzeMcp([web]).findings[0]!;
    expect(issue.ruleId).toBe("MP-SEC-002");
    expect(JSON.parse(issue.fixSnippet!).headers[headerKey]).toBe("{env:MCP_HEADER}");
  });

  it.each(["cursor", "vscode"] as const)("uses host environment references for %s fixes", format => {
    const file = json(format === "vscode" ? "servers" : "mcpServers", {
      command: "tool", env: { SERVICE_TOKEN: placeholder }
    }, format);
    const fix = analyzeMcp([file]).findings[0]!.fixSnippet!;
    expect(JSON.parse(fix).env.SERVICE_TOKEN).toBe("$" + "{env:SERVICE_TOKEN}");
  });
});

describe("native audit fixes", () => {
  it.each([["extensions", "cmd", "envs", "uri"], ["mcp_servers", "command", "env", "url"]])(
    "preserves source lines and field names for %s", (root, command, env, urlKey) => {
      const content = [
        root + ":", "  tool:", "    " + command + ": npx", "    args:", "      - demo",
        "    " + env + ":", "      SERVICE_TOKEN: " + placeholder, "  web:", "    " + urlKey + ": relative"
      ].join("\n");
      const report = analyzeMcp([{ path: "config.yaml", content }], { targetPlatform: "windows" });
      const issue = (id: string) => report.findings.find(f => f.ruleId === id);
      expect(issue("MP-COMPAT-001")).toMatchObject({ location: { line: 3 },
        fixSnippet: command + ': cmd\nargs: ["/c", "npx", "demo"]' });
      expect(issue("MP-REL-001")?.location.line).toBe(5);
      expect(issue("MP-SEC-001")?.location.line).toBe(7);
      expect(issue("MP-SEC-001")?.fixSnippet).toContain(env + ":\n  SERVICE_TOKEN:");
      expect(issue("MP-REL-003")).toMatchObject({ location: { line: 9 }, fixSnippet: urlKey + ': "' + url + '"' });
      expect(formatAuditJson(report)).not.toContain(placeholder);
    }
  );

  it.each([["qwen-code", "trust"], ["qoder", "autoApprove"], ["kilo-code", "alwaysAllow"]] as const)(
    "removes wildcard approvals for %s", (format, key) => {
      const file = json("mcpServers", { command: "tool", [key]: key === "trust" ? true : ["*"] }, format);
      expect(analyzeMcp([file]).findings).toMatchObject([{
        ruleId: "MP-SEC-003", location: { line: line(file, key) },
        fixSnippet: JSON.stringify({ [key]: key === "trust" ? false : [] })
      }]);
    }
  );
});
