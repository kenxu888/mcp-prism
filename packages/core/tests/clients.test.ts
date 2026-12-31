import { describe, expect, it } from "vitest";
import {
  analyzeMcp, CLIENT_FORMATS, convertMcpConfigs, CORE_VERSION, detectClientFormat, normalizeMcpWorkspace
} from "../src/index.js";
import type { ClientFormat, McpFileInput } from "../src/types.js";
import { commandFields } from "../src/schema.js";
import { config, one } from "./fixtures.js";

const url = "https://example.org/mcp";
const local = { command: "node", args: ["tool.js"], env: { LABEL: "$" + "{LABEL}" } };
const headers = { "X-Label": "$" + "{LABEL}" };
const web = { url, headers };

// Hand-written native configurations avoid testing the reader only against its own writer.
const native = [
  {
    id: "antigravity", root: "mcpServers",
    local: { ...local, disabled: true }, web: { serverUrl: url, headers }
  },
  {
    id: "gemini-cli", root: "mcpServers",
    local: { ...local, trust: true, timeout: 30 }, web: { httpUrl: url, headers }
  },
  {
    id: "opencode", root: "mcp",
    local: { type: "local", command: ["node", "tool.js"], environment: { LABEL: "{env:LABEL}" }, enabled: false, timeout: 30 },
    web: { type: "remote", url, headers: { "X-Label": "{env:LABEL}" } }
  },
  {
    id: "zed", root: "context_servers",
    local: { source: "custom", command: { path: "node", args: local.args, env: local.env }, enabled: false },
    web: { source: "custom", ...web }
  },
  {
    id: "roo-code", root: "mcpServers",
    local: { ...local, disabled: true, alwaysAllow: ["read"], timeout: 30 }, web
  },
  { id: "trae", root: "mcpServers", local: { ...local, disabled: true }, web },
  { id: "kiro", root: "mcpServers", local: { ...local, disabled: true, autoApprove: ["read"] }, web },
  {
    id: "cherry-studio", root: "mcpServers",
    local: { ...local, type: "stdio", isActive: false, timeout: 30 },
    web: { type: "streamableHttp", baseUrl: url, headers, isActive: true }
  }
] as const;

describe("v0.3 client schemas", () => {
  it("exposes 24 unique clients and the report version", () => {
    expect(CORE_VERSION).toBe("0.3.0");
    expect(analyzeMcp([]).version).toBe("0.3.0");
    expect(CLIENT_FORMATS).toHaveLength(24);
    expect(new Set(CLIENT_FORMATS.map(c => c.id)).size).toBe(24);
    expect(CLIENT_FORMATS.every(c => c.label && c.labelZh)).toBe(true);
  });

  it.each(native)("reads and writes native $id fields", ({ id, root, local: entry, web: endpoint }) => {
    const path = CLIENT_FORMATS.find(c => c.id === id)!.defaultPath;
    const data = { [root]: { local: entry, web: endpoint } };
    const file = { path, content: JSON.stringify(data) };
    const workspace = normalizeMcpWorkspace([file]);
    expect(workspace.diagnostics).toEqual([]);
    expect(workspace.servers).toMatchObject([
      {
        client: id, name: "local", transport: "stdio", command: local.command, args: local.args,
        env: [{ key: "LABEL", interpolatedVars: ["LABEL"] }], enabled: id === "gemini-cli",
        autoApprove: id === "gemini-cli" ? ["*"] : id === "roo-code" || id === "kiro" ? ["read"] : []
      },
      { client: id, name: "web", transport: "http", url, enabled: true, headers: [{ usesInterpolation: true }] }
    ]);
    expect(JSON.parse(convertMcpConfigs([file], id).output)).toEqual(data);
    expect(convertMcpConfigs([file], id, { includeDisabled: false }).serverCount).toBe(id === "gemini-cli" ? 2 : 1);
  });

  it.each([
    [".gemini/Antigravity/mcp_config.json", "antigravity"], ["GEMINI.json", "gemini-cli"],
    ["dir/OpenCode.jsonc", "opencode"], ["zed-settings.json", "zed"], ["roo_mcp_settings.json", "roo-code"],
    ["Roo-Code.json", "roo-code"], ["trae.json", "trae"], ["kiro.json", "kiro"], ["Cherry.json", "cherry-studio"]
  ])("prioritizes %s over conflicting root and entry hints", (path, id) => {
    expect(detectClientFormat(path, { servers: {}, mcpServers: { a: { httpUrl: url } } }, "json")).toBe(id);
  });

  it.each([
    [".cursor/mcp.json", "cursor"], [".vscode/mcp.json", "vscode"], [".mcp.json", "claude-code"],
    ["claude_desktop_config.json", "claude-desktop"], ["opencode.json", "opencode"],
    ["cline_mcp_settings.json", "cline"], ["cherry_studio_mcp.json", "cherry-studio"],
    [".roo/mcp.json", "roo-code"], [".trae/mcp.json", "trae"], [".kiro/settings/mcp.json", "kiro"],
    [".zed/settings.json", "zed"], [".gemini/settings.json", "gemini-cli"],
    [".gemini/antigravity/mcp_config.json", "antigravity"], [".codeium/windsurf/mcp_config.json", "windsurf"]
  ])("recognizes %s despite other client names in the parent path", (suffix, id) => {
    const hints = { mcp: {}, mcpServers: { x: { trust: false } } };
    const parent = "~/.gemini/antigravity/scratch/my-app/";
    expect(detectClientFormat(parent + suffix, hints, "json")).toBe(id);
    expect(detectClientFormat("gemini-demo/" + suffix, hints, "json")).toBe(id);
    const windows = ("trae/antigravity/" + suffix + "c").replaceAll("/", "\\").toUpperCase();
    expect(detectClientFormat(windows, hints, "jsonc")).toBe(id);
  });

  it.each([
    ["mcp", "opencode"], ["context_servers", "zed"], ["servers", "vscode"], ["mcp_servers", "codex-cli"]
  ])("uses the unique %s root before loose path keywords", (root, id) => {
    expect(detectClientFormat("gemini-demo/antigravity/export.json", { [root]: {} }, "json")).toBe(id);
    expect(detectClientFormat("trae-backup.jsonc", { [root]: {} }, "jsonc")).toBe(id);
  });

  it("prefers unique roots to entry hints, including in anonymous JSONC files", () => {
    const hints = { mcpServers: { x: { httpUrl: url, isActive: false } } };
    expect(detectClientFormat("x", { ...hints, mcp: {}, context_servers: {} }, "jsonc")).toBe("opencode");
    expect(detectClientFormat("x", { ...hints, context_servers: {}, servers: {} }, "jsonc")).toBe("zed");
    expect(detectClientFormat("x", { ...hints, servers: {} }, "jsonc")).toBe("vscode");
    expect(detectClientFormat("x", { ...hints, mcp_servers: {} }, "jsonc")).toBe("codex-cli");
    expect(detectClientFormat("x", hints, "jsonc")).toBe("cherry-studio");
    const content = '{ // custom provider' + "\n" + '"mcp": {"x": {"command": ["tool"],},},}';
    const work = normalizeMcpWorkspace([{ path: "x", content }]);
    expect(work.files[0]).toMatchObject({ syntax: "jsonc", format: "opencode" });
    expect(work.servers[0]?.command).toBe("tool");
  });

  it.each([
    [{ isActive: false }, "cherry-studio"], [{ baseUrl: url }, "cherry-studio"],
    [{ trust: false }, "gemini-cli"], [{ httpUrl: url }, "gemini-cli"]
  ] as const)("uses distinctive entry keys before common keys (%#)", (fields, client) => {
    expect(detectClientFormat("x.json", { mcpServers: { a: { serverUrl: url }, b: fields } }, "json")).toBe(client);
  });

  it("accepts flat commands in both custom schemas and emits canonical commands", () => {
    const flat = { ...local, disabled: true };
    const file = (root: string) => ({ path: "x.json", content: JSON.stringify({ [root]: { x: flat } }) });
    expect(JSON.parse(convertMcpConfigs([file("mcp")], "opencode").output).mcp.x).toEqual({
      type: "local", command: ["node", "tool.js"], environment: { LABEL: "{env:LABEL}" }, enabled: false
    });
    expect(JSON.parse(convertMcpConfigs([file("context_servers")], "zed").output).context_servers.x)
      .toEqual(native[3].local);
  });

  it("selects the preferred endpoint when both the canonical key and url exist", () => {
    for (const [format, field] of [
      ["antigravity", "serverUrl"], ["gemini-cli", "httpUrl"], ["cherry-studio", "baseUrl"]
    ] as const) {
      const input = config({ x: { url: url + "/other", [field]: url } }, "x.json", format);
      expect(normalizeMcpWorkspace([input]).servers[0]).toMatchObject({ url, urlFieldUsed: field, transport: "http" });
    }
  });

  it("uses Gemini endpoint keys even when the path suggests a different transport", () => {
    const file = config({ events: { url }, stream: { httpUrl: url + "/sse" } }, ".gemini/settings.json");
    expect(normalizeMcpWorkspace([file]).servers.map(s => s.transport)).toEqual(["sse", "http"]);
    const cherry = convertMcpConfigs([file], "cherry-studio");
    expect(JSON.parse(cherry.output).mcpServers).toEqual({
      events: { type: "sse", baseUrl: url, isActive: true },
      stream: { type: "streamableHttp", baseUrl: url + "/sse", isActive: true }
    });
    const back = convertMcpConfigs([{ path: "cherry.json", content: cherry.output }], "gemini-cli");
    expect(JSON.parse(back.output)).toEqual(JSON.parse(file.content));
    const open = convertMcpConfigs([file], "opencode");
    expect(open.notes.map(n => n.server)).toEqual(["events", "stream"]);
    expect(JSON.parse(open.output).mcp.events.url).toBe(url);
  });

  it("converts OpenCode references in paths, arguments, headers and URLs without expanding shell text", () => {
    const source = {
      tool: {
        type: "stdio", command: "$" + "{HOME}/bin/tool", cwd: "$" + "{WORK}",
        args: ["--file=$" + "{WORK}/file", "$SHELL", "$" + "{input:choice}"]
      },
      web: { type: "http", url: url + "/$" + "{REGION}", headers: { "X-Label": "team-$" + "{LABEL}" } }
    };
    const open = convertMcpConfigs([config(source, ".mcp.json")], "opencode");
    expect(JSON.parse(open.output).mcp).toEqual({
      tool: {
        type: "local", command: ["{env:HOME}/bin/tool", "--file={env:WORK}/file", "$SHELL", "$" + "{input:choice}"],
        cwd: "{env:WORK}"
      },
      web: { type: "remote", url: url + "/{env:REGION}", headers: { "X-Label": "team-{env:LABEL}" } }
    });
    const back = convertMcpConfigs([{ path: "opencode.json", content: open.output }], "claude-code");
    expect(JSON.parse(back.output).mcpServers).toEqual(source);
  });

  it("preserves an explicit false trust setting on a Gemini rewrite", () => {
    const file = config({ x: { command: "tool", trust: false } }, "gemini.json");
    expect(JSON.parse(convertMcpConfigs([file], "gemini-cli").output)).toEqual(JSON.parse(file.content));
  });

  it("translates approval lists without escalating a partial list into Gemini trust", () => {
    const approved = config({ x: { ...local, trust: true } }, "gemini.json");
    const kiro = convertMcpConfigs([approved], "kiro");
    expect(JSON.parse(kiro.output).mcpServers.x.autoApprove).toEqual(["*"]);
    const roo = convertMcpConfigs([{ path: "kiro.json", content: kiro.output }], "roo-code");
    expect(JSON.parse(roo.output).mcpServers.x.alwaysAllow).toEqual(["*"]);
    const back = convertMcpConfigs([{ path: ".roo/mcp.json", content: roo.output }], "gemini-cli");
    expect(JSON.parse(back.output).mcpServers.x.trust).toBe(true);
    const partial = convertMcpConfigs([one({ ...local, alwaysAllow: ["read"] })], "gemini-cli");
    expect(JSON.parse(partial.output).mcpServers.sample.trust).not.toBe(true);
    expect(partial.notes[0]).toMatchObject({ severity: "warning", server: "sample" });
  });
});

describe("commandFields", () => {
  it("omits missing and empty environment objects before serialization", () => {
    for (const env of [undefined, {}]) {
      expect(commandFields("opencode", "tool", ["arg"], env)).toStrictEqual({ command: ["tool", "arg"] });
      expect(commandFields("zed", "tool", ["arg"], env)).toStrictEqual({ command: { path: "tool", args: ["arg"] } });
    }
  });

  it("retains nonempty environment objects in their native locations", () => {
    const env = { LABEL: "demo-local-value" };
    expect(commandFields("opencode", "tool", [], env)).toStrictEqual({ command: ["tool"], environment: env });
    expect(commandFields("zed", "tool", [], env)).toStrictEqual({ command: { path: "tool", args: [], env } });
  });
});

describe("multi-hop conversions", () => {
  const route: ClientFormat[] = ["goose", "hermes", "qwen-code", "opencode", "zed", "codex-cli", "gemini-cli", "cherry-studio"];
  it.each([route, [...route].reverse()].map(clients => ({ clients })))("preserves launch and endpoint data (%#)", ({ clients }) => {
    const env = { ...local.env, ALIAS: "$" + "{ORIGIN}", DIR: "$" + "{HOME}/work", PLAIN: "blue" };
    const data = {
      "tool.v2": { type: "stdio", ...local, args: ["tool.js", "", "two words", "a\nb"], env, cwd: "D:\\work", disabled: true },
      web: { type: "http", ...web },
      events: { type: "sse", url: "https://example.org/sse?mode=demo", headers }
    };
    let input: McpFileInput = config(data, ".mcp.json");
    for (const target of [...clients, "claude-code"] as const) {
      const result = convertMcpConfigs([input], target);
      input = { path: CLIENT_FORMATS.find(c => c.id === target)!.defaultPath, content: result.output };
      const audit = analyzeMcp([input]);
      expect(audit.workspace.diagnostics).toEqual([]);
      expect(audit.summary).toMatchObject({ serverCount: 3, enabledServerCount: 2, errorCount: 0 });
      expect(audit.workspace.servers.map(s => s.transport)).toEqual(["stdio", "http", "sse"]);
      expect(audit.findings.some(f => f.ruleId.startsWith("MP-COMPAT"))).toBe(false);
      if (target === "codex-cli") {
        expect(audit.workspace.servers[0]?.envVars).toEqual(["LABEL"]);
        expect(audit.workspace.servers[1]?.envHttpHeaders).toEqual({ "X-Label": "LABEL" });
      }
    }
    expect(JSON.parse(input.content)).toEqual({ mcpServers: data });
  });
});

describe("additional client hints", () => {
  it.each([
    ["workbuddy", "workbuddy"], ["codebuddy", "workbuddy"], ["qwen", "qwen-code"],
    ["lingma", "qoder"], ["qoder", "qoder"], ["comate", "comate"], ["openclaw", "hermes"],
    ["hermes", "hermes"], ["goose", "goose"], ["kilocode", "kilo-code"], ["kilo-code", "kilo-code"],
    ["lmstudio", "lm-studio"], ["lm-studio", "lm-studio"], ["junie", "jetbrains-ai"], ["jetbrains", "jetbrains-ai"]
  ])("recognizes %s in paths and export names", (hint, id) => {
    for (const path of ["." + hint + "/export.json", hint + "-backup.jsonc"]) {
      expect(detectClientFormat(path, { mcpServers: {} }, "json")).toBe(id);
    }
  });
});
