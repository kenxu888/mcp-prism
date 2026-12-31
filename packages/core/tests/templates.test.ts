import { describe, expect, it } from "vitest";
import {
  analyzeMcp, buildFromTemplates, buildTemplateWorkspace, CLIENT_FORMATS, getTemplate, MCP_TEMPLATES
} from "../src/index.js";

const ids = ["filesystem", "github", "playwright", "context7", "fetch", "memory", "sqlite", "postgres"];

describe("template builder", () => {
  it("publishes eight localized, pinned stdio templates", () => {
    expect(MCP_TEMPLATES.map(t => t.id)).toEqual(ids);
    for (const template of MCP_TEMPLATES) {
      expect(getTemplate(template.id)).toEqual(template);
      expect(template.nameZh && template.descriptionZh && template.description).toBeTruthy();
      expect(template.transport).toBe("stdio");
      expect(template.capabilities.length).toBeGreaterThan(0);
    }
    const servers = buildTemplateWorkspace(ids).servers;
    expect(servers.map(s => s.args)).toEqual([
      ["-y", "@modelcontextprotocol/server-filesystem@2025.11.25", "./workspace"],
      ["-y", "@modelcontextprotocol/server-github@2025.4.8"],
      ["-y", "@playwright/mcp@0.0.41", "--headless"],
      ["-y", "@upstash/context7-mcp@1.0.21"],
      ["mcp-server-fetch==2025.4.7"],
      ["-y", "@modelcontextprotocol/server-memory@2025.11.25"],
      ["mcp-server-sqlite==2025.4.7", "--db-path", "./data/app.db"],
      ["-y", "@modelcontextprotocol/server-postgres@2025.4.8", "$" + "{POSTGRES_URL}"]
    ]);
    expect(servers.flatMap(s => s.env.map(e => e.interpolatedVars))).toEqual([
      ["GITHUB_PERSONAL_ACCESS_TOKEN"], ["POSTGRES_URL"]
    ]);
  });

  it("skips unknown IDs and deduplicates in selection order", () => {
    expect(getTemplate("constructor")).toBeUndefined();
    expect(buildTemplateWorkspace(["memory", "unknown", "fetch", "memory"]).servers.map(s => s.name))
      .toEqual(["memory", "fetch"]);
    expect(buildFromTemplates(["unknown"], "goose")).toMatchObject({ serverCount: 0, output: "extensions: {}\n" });
  });

  it("supports scoped paths and rejects broad or unsafe paths", () => {
    const options = { allowedDir: "D:\\my files", dbPath: "./local/test.db" };
    expect(buildTemplateWorkspace(["filesystem", "sqlite"], options).servers.map(s => s.args.at(-1)))
      .toEqual([options.allowedDir, options.dbPath]);
    for (const allowedDir of [" ", "/", "C:\\", "/home", "../..", "dir & echo"]) {
      expect(buildTemplateWorkspace(["filesystem"], { allowedDir }).servers[0]?.args.at(-1)).toBe("./workspace");
    }
  });

  it.each(CLIENT_FORMATS)("audits individual and combined templates for $id", ({ id, defaultPath, syntax }) => {
    for (const platform of ["windows", "posix", "auto"] as const) {
      for (const selection of [...ids.map(key => [key]), ids]) {
        const result = buildFromTemplates(selection, id, { platform });
        expect(result).toMatchObject({ serverCount: selection.length, syntax });
        const report = analyzeMcp([{ path: defaultPath, content: result.output, format: id }], { targetPlatform: platform });
        expect(report.workspace.diagnostics).toEqual([]);
        expect(report.summary).toMatchObject({ errorCount: 0, serverCount: selection.length });
        expect(report.findings.filter(f => /^MP-(SEC-00[123]|REL-001)$/.test(f.ruleId))).toEqual([]);
        for (const server of report.workspace.servers) {
          expect(server.usesWindowsCmdWrapper).toBe(platform === "windows");
          expect(server.packageRef).toMatchObject({ name: getTemplate(server.name)?.packageName, isUnpinned: false });
        }
      }
    }
  });
});

it.each(CLIENT_FORMATS)("uses native runtime references in $id arguments and environment", ({ id, defaultPath }) => {
  const prefix = id === "opencode" ? "{env:" : id === "cursor" || id === "vscode" ? "$" + "{env:" : "$" + "{";
  for (const platform of ["windows", "posix"] as const) {
    const { output } = buildFromTemplates(["postgres", "github"], id, { platform });
    const report = analyzeMcp([{ path: defaultPath, content: output }], { targetPlatform: platform });
    expect(report.summary).toMatchObject({ errorCount: 0, warningCount: 0, serverCount: 2 });
    expect(report.workspace.servers[0]?.args.at(-1)).toBe(prefix + "POSTGRES_URL}");
    for (const server of report.workspace.servers) {
      const key = server.name === "postgres" ? "POSTGRES_URL" : "GITHUB_PERSONAL_ACCESS_TOKEN";
      if (id === "codex-cli") expect(server.envVars).toEqual([key]);
      else expect(server.env).toMatchObject([{ key, value: prefix + key + "}" }]);
    }
  }
});
