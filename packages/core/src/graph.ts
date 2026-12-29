import { clientInfo } from "./normalize.js";
import { severityRank } from "./rules.js";
import type { AuditFinding, McpTopologyGraph, NormalizedMcpWorkspace, TopologyNode } from "./types.js";

function attach(node: TopologyNode, finding: AuditFinding): void {
  node.findingCount++;
  if (severityRank[finding.severity] > severityRank[node.severity]) node.severity = finding.severity;
}

export function buildTopologyGraph(workspace: NormalizedMcpWorkspace, findings: AuditFinding[] = []): McpTopologyGraph {
  const clients = new Map<string, TopologyNode>();
  const servers: TopologyNode[] = [];
  const domains = new Map<string, TopologyNode>();
  const edges: McpTopologyGraph["edges"] = [];
  const conflicts = new Set(workspace.serverConflicts.flatMap(c => c.servers.map(s => s.id)));
  const initial = { severity: "ok", findingCount: 0, hasConflict: false } as const;
  for (const { format } of workspace.files) {
    clients.set(format, {
      ...initial, kind: "client", layer: 0, id: "client:" + format,
      label: clientInfo(format).label, client: format
    });
  }
  const byServer = new Map<string, AuditFinding[]>();
  for (const finding of findings) {
    const client = finding.client ?? workspace.files.find(f => f.path === finding.location.file)?.format;
    const parent = client && clients.get(client);
    if (parent) attach(parent, finding);
    if (finding.serverId !== undefined) {
      const list = byServer.get(finding.serverId) ?? [];
      list.push(finding);
      byServer.set(finding.serverId, list);
    }
  }
  for (const s of workspace.servers) {
    const parent = clients.get(s.client)!;
    const node: TopologyNode = {
      ...initial, kind: "server", layer: 1, id: "server:" + s.id, label: s.name, subtitle: s.transport,
      client: s.client, transport: s.transport, riskLevel: s.riskLevel, hasConflict: conflicts.has(s.id)
    };
    if (node.hasConflict) parent.hasConflict = true;
    const issues = byServer.get(s.id) ?? [];
    for (const issue of issues) attach(node, issue);
    servers.push(node);
    edges.push({ id: "configures:" + s.id, from: parent.id, to: node.id, kind: "configures" });
    for (const domain of s.capabilities) {
      let cap = domains.get(domain);
      if (!cap) {
        cap = { ...initial, kind: "capability", layer: 2, id: "cap:" + domain, label: domain, domain };
        domains.set(domain, cap);
      }
      for (const issue of issues) attach(cap, issue);
      edges.push({
        id: "grants:" + s.id + ":" + domain, from: node.id, to: cap.id,
        kind: "grants", highRisk: domain === "shell" || s.riskLevel === "high"
      });
    }
  }
  return { nodes: [...clients.values(), ...servers, ...domains.values()], edges, layerCount: 3 };
}

// Only generated identifiers enter Mermaid syntax. Labels use Mermaid decimal entities.
export function formatTopologyMermaid(graph: McpTopologyGraph): string {
  const lines = ["flowchart LR"];
  const ids = new Map<string, string>();
  graph.nodes.forEach((node, index) => {
    const id = "n" + index;
    ids.set(node.id, id);
    const label = node.label.replace(/[\u0000-\u001f]/g, " ")
      .replace(/["<#>&%\x60\\\[\]{}]/g, ch => "#" + ch.charCodeAt(0) + ";");
    lines.push("  " + id + '["' + label + '"]');
  });
  for (const edge of graph.edges) {
    const from = ids.get(edge.from);
    const to = ids.get(edge.to);
    if (from && to) lines.push("  " + from + (edge.highRisk ? " ==> " : " --> ") + to);
  }
  return lines.join("\n") + "\n";
}
