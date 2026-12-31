import type { AnalysisReport, Locale, McpTopologyGraph, TopologyNode } from "@mcp-prism/core";
import { button, esc, icon, t } from "./html.js";
import { client, type State } from "./state.js";

function xml(text: string) {
  return esc(text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, "\ufffd"));
}

function headings(l: Locale) {
  return [t(l, "AI 客户端", "AI Clients"), t(l, "MCP 服务器", "MCP Servers"), t(l, "能力域", "Capabilities")];
}

function short(name: string) {
  let width = 0, label = "";
  for (const c of name) {
    width += c.codePointAt(0)! > 255 ? 2 : 1;
    if (width > 22) return label + "…";
    label += c;
  }
  return label;
}

// Highlight complete paths through the selected server or adjacent servers.
function selection(graph: McpTopologyGraph, id?: string) {
  const node = graph.nodes.find(n => n.id === id);
  const servers = new Set<string>();
  if (node?.layer === 1) servers.add(node.id);
  const visible = new Set<string>();
  if (node) {
    visible.add(node.id);
    for (const e of graph.edges) {
      if (e.from === node.id && node.layer === 0) servers.add(e.to);
      if (e.to === node.id && node.layer === 2) servers.add(e.from);
    }
  }
  const lit = (from: string, to: string) => !node || servers.has(from) || servers.has(to);
  for (const { from, to } of graph.edges) {
    if (lit(from, to)) { visible.add(from); visible.add(to); }
  }
  return { node, lit, visible };
}

function subtitle(n: TopologyNode, l: Locale) {
  const count = n.findingCount + t(l, " 项诊断", " findings");
  if (n.kind !== "server") return count;
  const risk = n.riskLevel === "high" ? t(l, "高风险", "High risk") :
    n.riskLevel === "medium" ? t(l, "中风险", "Medium risk") : t(l, "低风险", "Low risk");
  return n.transport + " · " + risk;
}

export function renderGraph(graph: McpTopologyGraph, state: State, standalone = false) {
  const { locale: l, zoom } = state;
  const dark = state.theme === "dark";
  const ink = dark ? "#f2f6ff" : "#10284e", muted = dark ? "#c1d1ed" : "#455c82";
  const colors = dark ? ["#71caff", "#b6a0ff", "#52e0cc"] : ["#147cea", "#7651ec", "#009a89"];
  const hot = dark ? "#ff708e" : "#df3458";
  const layers = [0, 1, 2].map(i => graph.nodes.filter(n => n.layer === i));
  const rows = Math.max(4, ...layers.map(group => group.length));
  const rowsHeight = rows * 66;
  const height = 72 + rowsHeight;
  const pos = new Map<string, { x: number; y: number; node: TopologyNode }>();
  layers.forEach((group, i) => group.forEach((node, row) => {
    const y = 48 + rowsHeight * (row + .5) / group.length;
    pos.set(node.id, { x: 116 + i * 304, y: Math.round(y), node });
  }));
  const { node, lit, visible } = selection(graph, standalone ? undefined : state.selected);
  const edges = graph.edges.map(edge => {
    const a = pos.get(edge.from)!, b = pos.get(edge.to)!;
    const risk = edge.highRisk || a.node.riskLevel === "high" || b.node.riskLevel === "high";
    const path = `M${a.x + 95} ${a.y}C${a.x + 160} ${a.y} ${b.x - 160} ${b.y} ${b.x - 95} ${b.y}`;
    return `<g class="edge" opacity="${lit(edge.from, edge.to) ? 1 : 0.42}" stroke="${risk ? "url(#danger)" : "url(#flow)"}" fill="none">
      ${risk ? `<path d="${path}" stroke-width="8" opacity=".38" filter="url(#glow)"/>` : ""}
      <path d="${path}" stroke-width="${risk ? 3.6 : 2.3}"/>
      <path d="M${b.x - 104} ${b.y - 4}l7 4-7 4" stroke="${risk ? "#ff9054" : colors[b.node.layer]}" stroke-width="2"/>
    </g>`;
  }).join("");
  const nodes = graph.nodes.map(n => {
    const { x, y } = pos.get(n.id)!;
    const selected = node === n;
    const conflict = n.layer === 1 && n.hasConflict;
    const color = conflict || n.riskLevel === "high" || n.domain === "shell" ? hot : colors[n.layer];
    const action = standalone ? "" : `role="button" tabindex="0" aria-pressed="${selected}" aria-label="${xml(n.label)}" data-action="node" data-value="${xml(n.id)}"`;
    return `<g class="vertex" ${action} transform="translate(${x} ${y})" opacity="${node && !visible.has(n.id) ? 0.62 : 1}">
      <title>${xml(n.label)}</title>
      ${conflict ? `<rect class="halo" x="-98" y="-29" width="196" height="58" rx="19" fill="none" stroke="${hot}" stroke-width="5" filter="url(#glow)"/>` : ""}
      <rect x="-95" y="-26" width="190" height="52" rx="16" fill="url(#prismNode)" stroke="${color}" stroke-opacity="${selected || conflict ? 1 : .52}" stroke-width="${selected ? 3 : 1.3}"/>
      <path d="M-89 -13q2 -10 15 -10H74q13 0 15 10" stroke="#fff" opacity=".55" fill="none"/>
      <path d="M-76 -10l10 16h-20Z" fill="${color}"/><path d="M-76 -10v12l10 4Z" fill="#fff" opacity=".55"/>
      <text x="-57" y="-4" font-size="${n.label.length > 16 ? 13 : 15}" font-weight="650" fill="${ink}">${xml(short(n.label))}</text>
      <text x="-57" y="14" font-size="12" fill="${muted}">${xml(subtitle(n, l))}</text>
    </g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" class="graph" viewBox="0 0 840 ${height}" width="${standalone ? "840" : zoom + "%"}" ${standalone ? `height="${height}"` : ""}
    ${!standalone && rows <= 9 ? 'data-fit="true"' : ""} font-family="system-ui, sans-serif" aria-label="${t(l, "权限拓扑", "Topology")}">
    <defs>
      <linearGradient id="danger" gradientUnits="userSpaceOnUse" x1="210" x2="630"><stop stop-color="${hot}"/><stop offset=".27" stop-color="#ff9d45"/><stop offset=".72" stop-color="${hot}"/><stop offset="1" stop-color="#ff9d45"/></linearGradient>
      <linearGradient id="flow" gradientUnits="userSpaceOnUse" x1="210" x2="630"><stop stop-color="${colors[0]}"/><stop offset=".5" stop-color="${colors[1]}"/><stop offset="1" stop-color="${colors[2]}"/></linearGradient>
      <linearGradient id="prismNode" x2=".4" y2="1"><stop stop-color="${dark ? "#344e7f" : "#ffffff"}"/><stop offset="1" stop-color="${dark ? "#152348" : "#e3ecff"}"/></linearGradient>
      <filter id="glow" x="-30%" y="-50%" width="160%" height="200%"><feGaussianBlur stdDeviation="3.2"/></filter>
    </defs>
    ${standalone ? `<rect width="840" height="${height}" fill="${dark ? "#081637" : "#f2f7ff"}"/>` : ""}
    ${headings(l).map((title, i) => `<text x="${116 + 304 * i}" y="32" text-anchor="middle" font-size="16" font-weight="700" fill="${ink}">${title}</text>`).join("")}
    ${edges}${nodes}
  </svg>`;
}

function inspector(state: State, report: AnalysisReport) {
  const l = state.locale;
  const { nodes, edges } = report.topology;
  const selected = nodes.find(n => n.id === state.selected);
  if (!selected) return `<p class="empty">${icon("pin")}${t(l, "选择节点查看详情，拖动平移画布", "Select a node to inspect it. Drag to pan.")}</p>`;
  const related = new Set(edges.flatMap(e => e.from === selected.id ? [e.to] : e.to === selected.id ? [e.from] : []));
  const server = report.workspace.servers.find(s => "server:" + s.id === selected.id);
  return `<article class="lens inspector">
    <div class="row"><small>${headings(l)[selected.layer]}</small>
      ${button("clear-node", "cross", t(l, "关闭详情", "Close inspector"))}</div>
    <h3>${esc(selected.label)}</h3>
    <p>${esc(subtitle(selected, l))} ${selected.kind === "server" ? " · " + selected.findingCount + t(l, " 项诊断", " findings") : ""}
      ${selected.hasConflict ? `<b class="error"> · ${t(l, "配置冲突", "Conflict")}</b>` : ""}</p>
    ${server ? `<p>${esc(client(server.client).label)} · ${esc(server.file)}:${server.line} · ${server.enabled ? t(l, "启用", "Enabled") : t(l, "禁用", "Disabled")}</p>` : ""}
    <div class="targets">${nodes.filter(n => related.has(n.id)).map(n =>
      button("node", n.kind === "client" ? "client" : n.kind === "server" ? "server" : "cube", n.label, "small-btn", n.id)).join("")}</div>
  </article>`;
}

export function renderTopology(state: State, report: AnalysisReport) {
  const l = state.locale;
  return `<section class="glass panel">
    <div class="row header"><h2>${icon("topology")}${t(l, "权限拓扑", "Topology")}</h2>
      <div class="actions">${button("mermaid", "copy", t(l, "复制 Mermaid", "Copy Mermaid"), "small-btn")}
      ${button("svg", "download", t(l, "下载 SVG", "Download SVG"), "small-btn")}</div>
    </div>
    <div class="row graph-controls">
      <div class="legend"><span>${t(l, "高风险路径", "High risk")}</span><span>${t(l, "配置冲突", "Conflict")}</span></div>
      <div class="segments">${button("zoom-out", "minus", t(l, "缩小", "Zoom out"))}
      <button data-action="reset" title="${t(l, "重置", "Reset")}">${state.zoom}%</button>
      ${button("zoom-in", "plus", t(l, "放大", "Zoom in"))}</div>
    </div>
    <div class="canvas" tabindex="0">${renderGraph(report.topology, state)}</div>
    ${inspector(state, report)}
  </section>`;
}
