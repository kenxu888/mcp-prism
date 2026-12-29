import { describe, expect, it } from "vitest";
import { analyzeMcp } from "../src/audit.js";
import { buildTopologyGraph, formatTopologyMermaid } from "../src/graph.js";
import { config, one } from "./fixtures.js";

describe("topology", () => {
  it("connects distinct clients and servers to shared capabilities", () => {
    const report = analyzeMcp([
      config({ x: { command: "bash" } }, ".mcp.json"),
      config({ x: { command: "sh" }, git: { command: "tool" } }, ".cursor/mcp.json")
    ]);
    const graph = buildTopologyGraph(report.workspace, report.findings);
    expect(graph).toEqual(report.topology);
    expect(graph.layerCount).toBe(3);
    expect(graph.nodes.map(n => n.layer)).toEqual([0, 0, 1, 1, 1, 2, 2]);
    expect(graph.nodes.filter(n => n.kind === "server" && n.hasConflict)).toHaveLength(2);
    expect(graph.nodes.find(n => n.id === "server:cursor:x")).toMatchObject({ severity: "warning", riskLevel: "high" });
    expect(graph.edges).toContainEqual(expect.objectContaining({
      kind: "configures", from: "client:cursor", to: "server:cursor:x"
    }));
    expect(graph.edges.filter(e => e.to === "cap:shell" && e.highRisk)).toHaveLength(2);
    expect(graph.edges.find(e => e.to === "cap:git")?.highRisk).toBe(false);
  });

  it("marks all grants from a high risk server and counts its findings", () => {
    const { topology } = analyzeMcp([one({ command: "tool", autoApprove: ["*"] }, "git-memory")]);
    expect(topology.nodes.find(n => n.id === "server:git-memory")).toMatchObject({ severity: "error", findingCount: 1 });
    expect(topology.edges.filter(e => e.highRisk)).toHaveLength(2);
  });

  it("escapes untrusted Mermaid labels and never uses raw IDs in syntax", () => {
    const { topology } = analyzeMcp([one({ command: "tool" }, 'x"]\nclick a <b> %%')]);
    const text = formatTopologyMermaid(topology);
    expect(text).toMatch(/^flowchart LR\n/);
    expect(text).toContain("#34;");
    expect(text).not.toContain("\nclick");
    expect(text).not.toContain("<b>");
    expect(text).toContain("n0 --> n1");
    expect(text).toBe(formatTopologyMermaid(topology));
  });

  it("handles an empty workspace", () => {
    expect(analyzeMcp([]).topology).toEqual({ nodes: [], edges: [], layerCount: 3 });
  });
});
