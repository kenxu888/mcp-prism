import { describe, expect, it } from "vitest";
import { analyzeMcp, diffMcpConfigs, diffReports } from "../src/index.js";
import { config, headerKey, one, otherValue, placeholder, withQuery } from "./fixtures.js";

describe("configuration diff", () => {
  it("preserves Codex header variable names while masking literal header changes", () => {
    const literalKey = ["Coo", "kie"].join("");
    const file = (name: string, value: string) => ({
      path: "config.toml",
      content: [
        "[mcp_servers.web]", "url = 'https://example.org/mcp'",
        "env_http_headers = { " + headerKey + " = '" + name + "' }",
        "http_headers = { " + literalKey + " = '" + value + "' }"
      ].join("\n")
    });
    const diff = diffMcpConfigs([file("OLD_LABEL", placeholder)], [file("NEW_LABEL", otherValue)]);
    const changes = diff.changedServers[0]!.changes;
    const variable = changes.find(c => c.field === "envHttpHeaders." + headerKey);
    expect(variable?.before).toBe("OLD_LABEL");
    expect(variable?.after).toBe("NEW_LABEL");
    expect(changes.find(c => c.field === "headers." + literalKey)?.after).toBe("[REDACTED]");
    expect(JSON.stringify(diff).includes(placeholder)).toBe(false);
    expect(JSON.stringify(diff).includes(otherValue)).toBe(false);
  });

  it("reports added, removed, modified, and newly high-risk servers", () => {
    const base = [config({ old: { command: "tool" }, x: { command: "node", args: ["a.js"] } })];
    const head = [config({ x: { command: "node", args: ["b.js"], autoApprove: ["*"] }, added: { command: "bash" } })];
    const diff = diffMcpConfigs(base, head);
    expect(diff.addedServers).toEqual(["added"]);
    expect(diff.removedServers).toEqual(["old"]);
    expect(diff.changedServers[0]?.changes.map(c => c.field)).toEqual(["args", "autoApprove"]);
    expect(diff.newlyAddedHighRisk).toEqual(["added", "x"]);
    expect(diff.newFindings.map(f => f.ruleId)).toEqual(["MP-SEC-003", "MP-SEC-008"]);
    expect(diff.afterScore - diff.beforeScore).toBe(diff.scoreDelta);
    expect(diff.scoreDelta).toBeLessThan(0);
    expect(diffReports(analyzeMcp(head), analyzeMcp(base)).resolvedFindings).toEqual(diff.newFindings);
  });

  it("compares real values before masking both sides", () => {
    const file = (value: string) => config({
      a: { command: "tool", env: { SERVICE_TOKEN: value } },
      b: { url: withQuery(value), headers: { [headerKey]: value } }
    }, ".cursor/mcp.json");
    const diff = diffMcpConfigs([file(placeholder)], [file(otherValue)]);
    const changes = diff.changedServers.flatMap(s => s.changes);
    expect(changes).toHaveLength(3);
    expect(changes.filter(c => c.field !== "url").every(c =>
      c.before === "[REDACTED]" && c.after === "[REDACTED]")).toBe(true);
    expect(JSON.stringify(diff).includes(placeholder)).toBe(false);
    expect(JSON.stringify(diff).includes(otherValue)).toBe(false);
    expect(diff.newFindings).toEqual([]);
    expect(diff.resolvedFindings).toEqual([]);
    expect(diffMcpConfigs([file(placeholder)], [file(placeholder)]).changedServers).toEqual([]);
  });

  it("leaves normal values visible, masking only the present side of added or removed fields", () => {
    const before = one({ command: "tool", env: { SERVICE_TOKEN: placeholder, A: "x" } });
    const after = one({ command: "tool", env: { A: "y", NEW_SECRET: otherValue } });
    const diff = diffMcpConfigs([before], [after]);
    expect(diff.changedServers[0]?.changes).toEqual([
      { field: "env.A", before: "x", after: "y" },
      { field: "env.NEW_SECRET", before: undefined, after: "[REDACTED]" },
      { field: "env.SERVICE_TOKEN", before: "[REDACTED]", after: undefined }
    ]);
    expect(diff.newFindings).toHaveLength(1);
    expect(diff.resolvedFindings).toHaveLength(1);
  });

  it("ignores formatting, line movement and environment key order", () => {
    const a = one({ command: "tool", env: { SERVICE_TOKEN: placeholder, LABEL: "test" } });
    const b = one({ env: { LABEL: "test", SERVICE_TOKEN: placeholder }, command: "tool" });
    const result = diffMcpConfigs([a], [{ ...b, content: "\n// comment\n" + b.content }]);
    expect(result).toMatchObject({ changedServers: [], scoreDelta: 0, newFindings: [], resolvedFindings: [] });
  });

  it("keeps identity when switching from a single file to multiple clients", () => {
    const first = one({ command: "bash" });
    const second = config({ sample: { command: "node" } }, ".cursor/mcp.json");
    const result = diffMcpConfigs([first], [first, second], { ignoreRules: ["MP-CONF-001"] });
    expect(result).toMatchObject({
      changedServers: [], addedServers: ["cursor:sample"], removedServers: [],
      newFindings: [], resolvedFindings: [], newlyAddedHighRisk: []
    });
  });

  it("counts multiple occurrences independently", () => {
    const a = one({ command: "tool", env: { ONE_SECRET: placeholder, TWO_SECRET: placeholder } });
    const b = one({ command: "tool", env: { TWO_SECRET: placeholder } });
    const diff = diffMcpConfigs([a], [b]);
    expect(diff.resolvedFindings).toHaveLength(1);
    expect(diff.resolvedFindings[0]?.fixSnippet).toContain("ONE_SECRET");
    expect(diff.newFindings).toHaveLength(0);
  });
});
