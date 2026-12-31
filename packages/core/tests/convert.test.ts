import { describe, expect, it } from "vitest";
import { convertMcpConfigs, convertMcpWorkspace, mergeMcpConfigs } from "../src/convert.js";
import { CLIENT_FORMATS, normalizeMcpWorkspace } from "../src/normalize.js";
import { parseYaml } from "../src/yaml-parser.js";
import { parseToml } from "../src/toml-parser.js";
import { config, gooseConfig, headerKey, one, otherValue, placeholder, withQuery } from "./fixtures.js";

const local = { command: "node", args: ["my tool.js", 'say "hello"', "a\nb"], cwd: "D:\\data", env: { LABEL: "x" } };
const remote = { url: "https://example.org/mcp", headers: { "X-Label": "test" } };
const codex = {
  path: "config.toml",
  content: [
    "[mcp_servers.tools]", "command = 'tool'", "enabled = false", "env_vars = ['LABEL']",
    "tool_timeout_sec = 45", "[mcp_servers.web]", "url = 'https://example.org/mcp'",
    "http_headers = { Accept = 'text/plain' }", "env_http_headers = { 'X-Label' = 'LABEL' }"
  ].join("\n")
};

describe("conversion", () => {
  it.each(CLIENT_FORMATS)("round-trips $id through every target format", source => {
    const data = config({ 'tool.x "a"': local, web: remote });
    const content = convertMcpConfigs([data], source.id).output;
    const input = { path: source.defaultPath, content };
    for (const target of CLIENT_FORMATS) {
      const output = convertMcpConfigs([input], target.id);
      const workspace = normalizeMcpWorkspace([{ path: target.defaultPath, content: output.output }]);
      expect(workspace.files[0]).toMatchObject({ format: target.id, syntax: target.syntax, serverCount: 2 });
      expect(workspace.diagnostics).toEqual([]);
      expect(workspace.servers[0]).toMatchObject({
        name: 'tool.x "a"', command: "node", args: local.args, cwd: local.cwd, env: [{ key: "LABEL", value: "x" }]
      });
      expect(workspace.servers[1]).toMatchObject({
        url: remote.url, transport: "http", headers: [{ key: "X-Label", value: "test" }]
      });
    }
  });

  it("retains Codex environment forwarding, tables, timeout and disabled state", () => {
    const result = convertMcpConfigs([codex], "codex-cli");
    expect(parseToml(result.output).data).toEqual(parseToml(codex.content).data);
    expect(convertMcpConfigs([codex], "cursor", { includeDisabled: false }).serverCount).toBe(1);
    const json = JSON.parse(convertMcpConfigs([codex], "cline").output);
    expect(json.mcpServers.tools).toMatchObject({ env: { LABEL: "$" + "{LABEL}" }, disabled: true, timeout: 45 });
    expect(json.mcpServers.web.headers["X-Label"]).toBe("$" + "{LABEL}");
  });

  it("uses the target's URL field and warns about remote desktop support", () => {
    const source = [one(remote)];
    expect(JSON.parse(convertMcpConfigs(source, "windsurf").output).mcpServers.sample.serverUrl).toBe(remote.url);
    expect(convertMcpConfigs(source, "claude-desktop").notes[0]).toMatchObject({ severity: "warning", server: "sample" });
    expect(JSON.parse(convertMcpConfigs(source, "vscode").output).servers.sample.type).toBe("http");
    expect(JSON.parse(convertMcpConfigs([one({ ...remote, type: "sse" })], "vscode").output).servers.sample.type).toBe("sse");
  });

  it("maps Cline approvals and timeout", () => {
    const source = one({ ...local, autoApprove: ["read"], timeout: 12 });
    expect(JSON.parse(convertMcpConfigs([source], "cline").output).mcpServers.sample)
      .toMatchObject({ alwaysAllow: ["read"], timeout: 12 });
    expect(convertMcpConfigs([source], "codex-cli").output).toContain("tool_timeout_sec = 12");
  });

  it.each(["npx", "uvx", "pnpm", "pnpx", "npm", "yarn"])("adapts %s for Windows without mutating the workspace", command => {
    const workspace = normalizeMcpWorkspace([one({ command, args: ["tool"] })]);
    const result = convertMcpWorkspace(workspace, "vscode", { platform: "windows" });
    expect(JSON.parse(result.output).servers.sample).toEqual({ type: "stdio", command: "cmd", args: ["/c", command, "tool"] });
    expect(workspace.servers[0]?.command).toBe(command);
    for (const wrapper of ["cmd", "cmd.exe"]) {
      const file = one({ command: wrapper, args: ["/c", command, "tool"] });
      const back = convertMcpConfigs([file], "cursor", { platform: "posix" });
      expect(JSON.parse(back.output).mcpServers.sample).toEqual({ command, args: ["tool"] });
    }
  });

  it("generates VS Code prompts for sensitive fields and leaves other values intact", () => {
    const files = [config({
      a: { command: "tool", env: { SERVICE_TOKEN: placeholder, LABEL: "hello" } },
      b: { ...remote, headers: { [headerKey]: otherValue } }
    })];
    const result = convertMcpConfigs(files, "vscode", { redactSecrets: true });
    const { servers, inputs } = JSON.parse(result.output);
    expect(servers.a.env).toEqual({ SERVICE_TOKEN: "$" + "{input:mcp_SERVICE_TOKEN}", LABEL: "hello" });
    expect(inputs).toHaveLength(2);
    expect(inputs.every((i: {password: boolean}) => i.password)).toBe(true);
    expect(result.output.includes(otherValue)).toBe(false);
    expect(result.notes.every(n => n.messageZh && n.message)).toBe(true);
  });

  it("reserves existing VS Code inputs and isolates same-key prompts across servers", () => {
    const entry = (value: string) => ({ command: "tool", env: { SERVICE_TOKEN: value } });
    const source = config({
      a: entry(placeholder), b: entry(otherValue), c: entry("$" + "{input:mcp_SERVICE_TOKEN}")
    });
    const { servers, inputs } = JSON.parse(convertMcpConfigs([source], "vscode", { redactSecrets: true }).output);
    expect(inputs).toHaveLength(3);
    expect(new Set([servers.a.env.SERVICE_TOKEN, servers.b.env.SERVICE_TOKEN, servers.c.env.SERVICE_TOKEN]).size).toBe(3);
    expect(servers.c.env.SERVICE_TOKEN).toBe("$" + "{input:mcp_SERVICE_TOKEN}");
  });

  it("round-trips forwarded Codex variables and the dedicated request header setting", () => {
    const key = ["be", "arer", "_token_env_var"].join("");
    const source = { ...codex, content: codex.content + "\n" + key + " = 'SERVICE_TOKEN'" };
    const asJson = convertMcpConfigs([source], "vscode", { redactSecrets: true });
    const data = JSON.parse(asJson.output);
    expect(data.inputs).toBeUndefined();
    expect(data.servers.tools.env.LABEL).toBe("$" + "{env:LABEL}");
    expect(data.servers.web.headers[headerKey].endsWith("$" + "{env:SERVICE_TOKEN}")).toBe(true);
    const back = convertMcpConfigs([{ path: ".vscode/mcp.json", content: asJson.output }], "codex-cli");
    const workspace = normalizeMcpWorkspace([{ path: "config.toml", content: back.output }]);
    expect(workspace.servers[0]?.envVars).toEqual(["LABEL"]);
    expect(workspace.servers[1]?.envHttpHeaders).toEqual({ "X-Label": "LABEL" });
    expect(workspace.servers[1]?.bearerTokenEnvVar).toBe("SERVICE_TOKEN");
  });

  it("keeps independent environment references when adapting client syntax", () => {
    const source = one({ command: "tool", env: { SERVICE_TOKEN: "$" + "{SERVICE_TOKEN}" } });
    const vscode = JSON.parse(convertMcpConfigs([source], "vscode", { redactSecrets: true }).output);
    expect(vscode.inputs).toBeUndefined();
    expect(vscode.servers.sample.env.SERVICE_TOKEN).toBe("$" + "{env:SERVICE_TOKEN}");
  });

  it.each(CLIENT_FORMATS)("removes plaintext from $id conversion and notes", target => {
    const result = convertMcpConfigs([config({
      a: { command: "tool", env: { SERVICE_TOKEN: placeholder } },
      b: { url: withQuery(), headers: { [headerKey]: otherValue } }
    })], target.id, { redactSecrets: true });
    expect(JSON.stringify(result).includes(placeholder)).toBe(false);
    expect(JSON.stringify(result).includes(otherValue)).toBe(false);
    if (target.id === "codex-cli") {
      expect(result.output).toContain("env_vars");
      expect(result.output).toContain("env_http_headers");
    }
  });

  it("deduplicates equal servers, warns and takes the final conflicting definition", () => {
    const first = config({ x: local }, "a.json");
    const second = config({ x: local }, "b.json");
    expect(mergeMcpConfigs([first, second], "cursor")).toMatchObject({ serverCount: 1, notes: [] });
    const result = mergeMcpConfigs([first, config({ x: remote }, "b.json")], "cursor");
    expect(result.serverCount).toBe(1);
    expect(result.notes[0]?.severity).toBe("warning");
    expect(JSON.parse(result.output).mcpServers.x.url).toBe(remote.url);
  });
});

describe("native client conversion", () => {
  it("converts Hermes to Windows Goose and back", () => {
    const content = [
      "mcp_servers:", "  local:", "    command: npx", "    args: [-y, demo@1.2.3]",
      "    env: { LABEL: demo }", "    enabled: false", "    timeout: 12",
      "  web: { url: https://example.org/mcp, headers: { Accept: text/plain } }"
    ].join("\n");
    const win = convertMcpConfigs([{ path: "input.yaml", content }], "goose", { platform: "windows" });
    expect(parseYaml(win.output).data).toEqual({ extensions: {
      local: { type: "stdio", cmd: "cmd", args: ["/c", "npx", "-y", "demo@1.2.3"],
        envs: { LABEL: "demo" }, enabled: false, timeout: 12 },
      web: { type: "streamable_http", uri: remote.url, headers: { Accept: "text/plain" }, enabled: true }
    } });
    const back = convertMcpConfigs([{ path: "out.yml", content: win.output }], "hermes", { platform: "posix" });
    expect(parseYaml(back.output).data).toEqual(parseYaml(content).data);
  });

  it("translates approval keys, timeout and Qwen endpoint fields", () => {
    const source = config({ x: { command: "tool", trust: true, timeout: 10 }, web: { httpUrl: remote.url },
      events: { url: remote.url } }, ".qwen/settings.json");
    for (const id of ["qoder", "kilo-code"] as const) {
      const output = JSON.parse(convertMcpConfigs([source], id).output).mcpServers;
      expect(output.x).toMatchObject({ [id === "qoder" ? "autoApprove" : "alwaysAllow"]: ["*"], timeout: 10 });
    }
    expect(JSON.parse(convertMcpConfigs([source], "qwen-code").output)).toEqual(JSON.parse(source.content));
  });
});

it.each(["codex-cli", "claude-code", "hermes", "workbuddy", "cursor", "opencode"] as const)(
  "forwards Goose environment keys to %s", target => {
    const result = convertMcpConfigs([gooseConfig], target);
    const path = CLIENT_FORMATS.find(c => c.id === target)!.defaultPath;
    const workspace = normalizeMcpWorkspace([{ path, content: result.output }]);
    expect(workspace.diagnostics).toEqual([]);
    expect(workspace.servers).toMatchObject([
      { command: "npx", args: ["-y", "demo@1.2.3"] }, { url: remote.url, transport: "http" }
    ]);
    const server = workspace.servers[0]!;
    const key = "GITHUB_PERSONAL_ACCESS_TOKEN";
    expect(server.env).toContainEqual(expect.objectContaining({ key: "LABEL", value: "demo" }));
    if (target === "codex-cli") expect(server.envVars).toEqual([key]);
    else {
      const prefix = target === "opencode" ? "{env:" : target === "cursor" ? "$" + "{env:" : "$" + "{";
      expect(server.env.find(e => e.key === key)?.value).toBe(prefix + key + "}");
    }
  }
);
