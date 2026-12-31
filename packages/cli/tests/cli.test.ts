import { CLIENT_FORMATS, MCP_TEMPLATES, parseYaml, RULE_CATALOG } from "@mcp-prism/core";
import { describe, expect, it } from "vitest";
import { CLI_VERSION } from "../src/index.js";
import { clean, invalid, portable, run, workspace } from "./support.js";

describe("global commands and errors", () => {
  it("prints localized help, version and the full rule catalog without reading input", async () => {
    expect((await run(["convert", "--help", "--lang", "zh"])).stdout).toContain("本地工作台");
    expect(await run(["--version", "--bad"])).toEqual({ code: 0, stdout: CLI_VERSION + "\n", stderr: "" });
    const result = await run(["rules", "-f", "json"]);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(RULE_CATALOG);
    expect(RULE_CATALOG).toHaveLength(22);
    for (const locale of ["zh", "en"]) {
      const { stdout } = await run(["rules", "--locale", locale]);
      for (const rule of RULE_CATALOG) {
        expect(stdout).toContain(rule.ruleId);
        expect(stdout).toContain(locale === "zh" ? rule.titleZh : rule.title);
      }
    }
  });

  it("reports usage and I/O failures only on stderr", async () => {
    const { cwd, write } = workspace();
    write("file", clean);
    for (const args of [["merge"], ["audit", "missing"], ["graph"], ["audit", "file", "--out", "file/x"],
      ["audit", "-"], ["other"], ["ui", "--port", "bad"]]) {
      const result = await run(args, { cwd });
      expect(result).toMatchObject({ code: 1, stdout: "" });
      expect(result.stderr).toMatch(/^mcp-prism: .+/);
    }
  });
});

describe("templates and init", () => {
  it.each(["en", "zh"])("lists localized template metadata in %s", async lang => {
    const { code, stdout } = await run(["templates", "--format", "text", "--lang", lang]);
    expect(code).toBe(0);
    for (const t of MCP_TEMPLATES) {
      for (const value of [t.id, lang === "zh" ? t.nameZh : t.name, lang === "zh" ? t.descriptionZh : t.description,
        t.packageName, t.pinnedVersion, ...t.capabilities, ...t.requiredEnvVars]) expect(stdout).toContain(value);
      for (const field of t.configurableFields ?? []) {
        expect(stdout).toContain(field.key);
        expect(stdout).toContain(field.defaultValue);
      }
    }
  });

  it("writes the complete bilingual JSON catalog", async () => {
    const { cwd, read } = workspace();
    expect(await run(["templates", "-fjson", "--out", "catalog.json"], { cwd })).toEqual({
      code: 0, stdout: "", stderr: ""
    });
    expect(MCP_TEMPLATES).toHaveLength(8);
    expect(JSON.parse(read("catalog.json"))).toEqual(MCP_TEMPLATES);
  });

  it("defaults to Claude Code and accepts mixed separators and custom paths", async () => {
    const result = await run(["init", "filesystem,github,context7", "sqlite", "--dir", "./src",
      "--db-path", "./data/test.db"]);
    expect(result.code).toBe(0);
    const servers = JSON.parse(result.stdout).mcpServers;
    expect(Object.keys(servers).sort()).toEqual(["context7", "filesystem", "github", "sqlite"]);
    expect(servers.filesystem.type).toBe("stdio");
    expect(servers.filesystem.args).toContain("./src");
    expect(servers.sqlite.args.slice(-2)).toEqual(["--db-path", "./data/test.db"]);
    expect(servers.github.env.GITHUB_PERSONAL_ACCESS_TOKEN).toBe("${GITHUB_PERSONAL_ACCESS_TOKEN}");
  });

  it("generates all eight servers", async () => {
    const result = await run(["init", "--all"]);
    expect(result.code).toBe(0);
    expect(Object.keys(JSON.parse(result.stdout).mcpServers).sort()).toEqual(MCP_TEMPLATES.map(t => t.serverName).sort());
  });

  it("writes Codex TOML and renders native Hermes and Windows Goose YAML", async () => {
    const { cwd, read } = workspace();
    const args = ["init", "memory", "--to"];
    expect(await run([...args, "codex-cli", "--out", "sub/config.toml"], { cwd })).toMatchObject({ code: 0, stdout: "" });
    expect(read("sub/config.toml")).toContain("[mcp_servers.memory]");
    const hermes = await run([...args, "hermes"]);
    expect(parseYaml(hermes.stdout).data).toMatchObject({ mcp_servers: { memory: { command: "npx" } } });
    const goose = await run([...args, "goose", "--platform", "windows"]);
    expect(parseYaml(goose.stdout).data).toMatchObject({
      extensions: { memory: { cmd: "cmd", args: expect.arrayContaining(["/c", "npx"]) } }
    });
  });

  it("rejects missing and unknown IDs before writing output", async () => {
    for (const ids of [[], ["filesystem,unknown"], ["--all", "unknown"]]) {
      const result = await run(["init", ...ids]);
      expect(result).toMatchObject({ code: 1, stdout: "" });
      for (const t of MCP_TEMPLATES) expect(result.stderr).toContain(t.id);
      if (ids.length) expect(result.stderr).toContain("unknown");
    }
  });
});

describe("audit", () => {
  it("uses the current directory by default, parsing JSONC and TOML", async () => {
    const { cwd, write } = workspace();
    write("mcp.jsonc", "// local\n" + clean);
    write("nested/config.toml", '[mcp_servers.book]\ncommand = "node"');
    const { stdout, code } = await run(["audit", "--format=json"], { cwd });
    expect(code).toBe(0);
    const { workspace: data, summary } = JSON.parse(stdout);
    expect(data.files).toMatchObject([{ syntax: "jsonc" }, { syntax: "toml", format: "codex-cli" }]);
    expect(summary).toMatchObject({ fileCount: 2, serverCount: 2 });
  });

  it("uses the full summary for thresholds even if every warning is hidden", async () => {
    const args = ["audit", "--stdin", "--platform", "windows", "--min-severity", "error", "-f", "json"];
    const result = await run([...args, "--fail-on", "warning"], { stdin: portable });
    expect(result.code).toBe(2);
    expect(JSON.parse(result.stdout)).toMatchObject({ findings: [], summary: { warningCount: 1 } });
    expect((await run(args, { stdin: portable })).code).toBe(0);
    expect((await run([...args, "--platform=posix", "--fail-on=warning"], { stdin: portable })).code).toBe(0);
  });

  it("fails on errors by default, handles invalid syntax, and supports none and info", async () => {
    const audit = (stdin: string, ...args: string[]) => run(["audit", "-", ...args], { stdin });
    expect((await audit(invalid)).code).toBe(2);
    expect((await audit("{")).stdout).toContain("MP-REL-005");
    expect((await audit(invalid, "--fail-on=none")).code).toBe(0);
    const disabled = JSON.stringify({ mcpServers: { demo: { command: "node", disabled: true } } });
    expect((await audit(disabled, "--fail-on=info")).code).toBe(2);
    expect((await audit(disabled, "--fail-on=warning")).code).toBe(0);
  });

  it("honors client override and ignores repeated and comma-separated rule IDs", async () => {
    const args = ["audit", "-", "-fjson", "--client", "vscode"];
    const { stdout, code } = await run(args, { stdin: invalid });
    expect(code).toBe(2);
    expect(JSON.parse(stdout).workspace.files[0].format).toBe("vscode");
    const skipped = await run([...args, "--ignore=MP-REL-002,MP-REL-001", "--ignore", "MP-COMPAT-003"],
      { stdin: invalid });
    expect(skipped.code).toBe(0);
    expect(JSON.parse(skipped.stdout).findings).toEqual([]);
  });

  it("writes localized Markdown with optional topology to a new directory", async () => {
    const { cwd, read } = workspace();
    const args = ["audit", "-", "-f", "markdown", "--lang=zh"];
    expect((await run(args, { stdin: clean })).stdout).not.toContain("flowchart LR");
    const report = await run([...args, "--mermaid", "--out", "reports/audit.md"], { cwd, stdin: clean });
    expect(report).toEqual({ code: 0, stdout: "", stderr: "" });
    expect(read("reports/audit.md")).toMatch(/# MCP 审计报告[\s\S]+mermaid\nflowchart LR/);
  });

  it("appends Mermaid to text and keeps JSON machine readable", async () => {
    const args = ["audit", "-", "--mermaid"];
    expect((await run(args, { stdin: clean })).stdout).toContain("\nflowchart LR");
    const result = await run([...args, "-fjson"], { stdin: clean });
    expect(JSON.parse(result.stdout).topology.nodes).toHaveLength(3);
  });

  it("colors TTY findings only, treating empty NO_COLOR as unset", async () => {
    const { cwd, read } = workspace();
    const args = ["audit", "-"];
    const io = { cwd, stdin: invalid, isTTY: true, env: { NO_COLOR: "" } };
    expect((await run(args, io)).stdout).toContain("\x1b[");
    expect((await run(args, { ...io, env: { NO_COLOR: "0" } })).stdout).not.toContain("\x1b[");
    expect((await run(args, { ...io, isTTY: false })).stdout).not.toContain("\x1b[");
    expect((await run([...args, "--no-color"], io)).stdout).not.toContain("\x1b[");
    await run([...args, "--out", "audit.txt"], io);
    expect(read("audit.txt")).not.toContain("\x1b[");
  });
});

describe("conversion and merging", () => {
  it.each(CLIENT_FORMATS)("targets $id using the client root and syntax", async ({ id, syntax, rootKey }) => {
    const result = await run(["convert", "-", "--to", id], { stdin: clean });
    expect(result).toMatchObject({ code: 0, stderr: "" });
    if (syntax === "toml") expect(result.stdout).toContain("[mcp_servers.demo]");
    else if (syntax === "yaml") expect(parseYaml(result.stdout).data).toMatchObject({
      [rootKey]: { demo: { [id === "goose" ? "cmd" : "command"]: "node", args: ["demo.js"] } }
    });
    else if (id === "opencode") expect(JSON.parse(result.stdout).mcp.demo).toEqual({
      type: "local", command: ["node", "demo.js"]
    });
    else if (id === "zed") expect(JSON.parse(result.stdout).context_servers.demo).toEqual({
      source: "custom", command: { path: "node", args: ["demo.js"] }
    });
    else expect(JSON.parse(result.stdout)[rootKey].demo).toMatchObject({ command: "node", args: ["demo.js"] });
  });

  it("keeps audit JSON masked and converts sensitive inputs to interpolations with localized notes", async () => {
    const field = ["PASS", "WORD"].join("");
    const value = ["plain", "example"].join(" ");
    const stdin = JSON.stringify({ mcpServers: { demo: { command: "node", env: { [field]: value } } } });
    const report = await run(["audit", "-", "-fjson"], { stdin });
    expect(report.code).toBe(2);
    expect(report.stdout.includes(value)).toBe(false);
    const output = await run(["convert", "--stdin", "--redact", "--locale=zh", "--to=cursor"], { stdin });
    expect(output.code).toBe(0);
    expect(output.stdout.includes(value)).toBe(false);
    expect(JSON.parse(output.stdout).mcpServers.demo.env[field]).toContain("{env:");
    expect(output.stderr).toContain("运行时");
  });

  it("parses TOML on stdin, adapts Windows commands and removes disabled servers", async () => {
    const stdin = '[mcp_servers.demo]\ncommand = "npx"\nargs = ["demo"]\n[mcp_servers.old]\nenabled = false\ncommand = "node"';
    const { stdout } = await run(["convert", "-", "--client=codex-cli", "--to=vscode", "--platform", "windows",
      "--no-disabled"], { stdin });
    expect(JSON.parse(stdout).servers).toEqual({ demo: { type: "stdio", command: "cmd", args: ["/c", "npx", "demo"] } });
  });

  it("preserves input order, reports conflicts and writes merged output even on policy failure", async () => {
    const { cwd, write, read } = workspace();
    write("before.json", clean);
    const args = ["merge", "before.json", "--stdin", "--to", "cursor"];
    const result = await run([...args, "--fail-on-conflict", "--out", "sub/merged.json"], { cwd, stdin: portable });
    expect(result).toMatchObject({ code: 2, stdout: "" });
    expect(result.stderr).toContain("Conflicting definitions");
    expect(JSON.parse(read("sub/merged.json")).mcpServers.demo.command).toBe("npx");
    expect((await run(args, { cwd, stdin: portable })).code).toBe(0);
    expect((await run([...args, "--fail-on-conflict"], { cwd, stdin: clean })).code).toBe(0);
  });
});

describe("graph and diff", () => {
  it("renders a Mermaid flowchart by default and raw topology as JSON", async () => {
    const { cwd, read, write } = workspace();
    write("mcp.json", invalid);
    const chart = await run(["graph"], { cwd });
    expect(chart.code).toBe(0);
    expect(chart.stdout).toMatch(/^flowchart LR\n[\s\S]*demo/);
    expect((await run(["graph", "-fjson", "--out", "data/topology.json"], { cwd })).stdout).toBe("");
    const graph = JSON.parse(read("data/topology.json"));
    expect(graph.nodes).toContainEqual(expect.objectContaining({ label: "demo", severity: "error" }));
    expect(graph.edges[0].kind).toBe("configures");
    expect(graph).not.toHaveProperty("workspace");
  });

  it("gates a score decrease only when requested, respecting platform, ignores and locale", async () => {
    const { cwd, write } = workspace();
    write("base.json", clean);
    write("head.json", portable);
    const args = ["diff", "base.json", "head.json", "--platform=windows", "--lang=zh"];
    const diff = await run(args, { cwd });
    expect(diff.code).toBe(0);
    expect(diff.stdout).toContain("MCP 配置差异");
    args.push("--fail-on-regression");
    expect((await run(args, { cwd })).code).toBe(2);
    expect((await run([...args, "--ignore=MP-COMPAT-001"], { cwd })).code).toBe(0);
    expect((await run([...args, "--platform=posix"], { cwd })).code).toBe(0);
  });

  it("detects new errors even at an unchanged score", async () => {
    const { cwd, write } = workspace();
    write("base", invalid);
    write("head", invalid.replace("demo", "added"));
    const result = await run(["diff", "base", "head", "-fjson", "--fail-on-regression"], { cwd });
    expect(JSON.parse(result.stdout)).toMatchObject({
      scoreDelta: 0, newFindings: [{ severity: "error" }], newlyAddedHighRisk: []
    });
    expect(result.code).toBe(2);
  });

  it("gates newly high risk independently from findings for multiple named paths", async () => {
    const { cwd, read, write } = workspace();
    write("one", clean);
    write("two", JSON.stringify({ mcpServers: {} }));
    write("new", JSON.stringify({ mcpServers: { extra: { command: "node", autoApprove: ["*"] } } }));
    const args = ["diff", "--base", "one,two", "--head=one", "--head=new", "--ignore=MP-SEC-003", "--fail-on-regression"];
    const diff = await run([...args, "-fjson"], { cwd });
    expect(diff.code).toBe(2);
    const data = JSON.parse(diff.stdout);
    expect(data).toMatchObject({ scoreDelta: 0, newFindings: [] });
    expect(data.newlyAddedHighRisk).toHaveLength(1);
    const markdown = await run([...args, "--format=markdown", "--out=reports/diff.md"], { cwd });
    expect(markdown.stdout).toBe("");
    expect(read("reports/diff.md")).toContain("# MCP configuration diff");
  });
});
