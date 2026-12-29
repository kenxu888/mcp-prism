import type { AuditFinding, DiffReport, Locale } from "@mcp-prism/core";
import { button, editor, esc, icon, select, t } from "./html.js";
import { compare, type Side, type State } from "./state.js";

function source(state: State, side: Side) {
  const file = state[side];
  const l = state.locale;
  const name = side === "base" ? "Base" : "Head";
  return `<section class="glass panel side" data-side="${side}">
    <div class="row header">
      <h2>${name}<small>${t(l, side === "base" ? "基准" : "变更", "")}</small></h2>
      ${select(side + "-file", t(l, "从工作区载入", "Load from workspace"), "", [
        ["", t(l, "从工作区载入", "Load from workspace")],
        ...state.files.map((f, i): [string, string] => [String(i), f.path])
      ], "layers")}
      ${button("import", "upload", t(l, "导入文件", "Import file"), "tool", side)}
    </div>
    <div class="file-row">${icon("file")}<code>${esc(file.path)}</code></div>
    ${editor(file, side, l)}
  </section>`;
}

function list(title: string, items: string[], color: string) {
  return `<article class="lens ${color}"><h3>${title}<span class="count">${items.length}</span></h3>
    ${items.length ? `<ul>${items.map(item => `<li>${esc(item)}</li>`).join("")}</ul>` : "—"}</article>`;
}

function findingNames(findings: AuditFinding[], l: Locale) {
  return findings.map(f => [f.ruleId, f.serverName, t(l, f.titleZh, f.title)].filter(Boolean).join(" · "));
}

export function renderDiffResults(l: Locale, diff: DiffReport) {
  const { scoreDelta, beforeScore, afterScore, changedServers, newlyAddedHighRisk } = diff;
  const tone = scoreDelta > 0 ? "good" : scoreDelta < 0 ? "error" : "info";
  return `<section class="glass panel">
    <div class="row delta">
      <div><small>${t(l, "评分变化", "Score delta")}</small>
      <strong class="${tone}">${scoreDelta > 0 ? "+" : ""}${scoreDelta}</strong></div>
      <b>${beforeScore} → ${afterScore}</b>
      <div class="risk ${newlyAddedHighRisk.length ? "error" : "good"}" role="status">
        ${icon(newlyAddedHighRisk.length ? "warning" : "shield")}
        ${t(l, "新增高风险", "Newly added high risk")} · ${newlyAddedHighRisk.length}
        ${newlyAddedHighRisk.length ? `<b>${esc(newlyAddedHighRisk.join(", "))}</b>` : ""}</div>
    </div>
    <div class="cards">
      ${list(t(l, "新增服务器", "Added servers"), diff.addedServers, "good")}
      ${list(t(l, "移除服务器", "Removed servers"), diff.removedServers, "warning")}
      <article class="lens changes"><h3>${t(l, "变更服务器", "Changed servers")}<span class="count">${changedServers.length}</span></h3>
      ${changedServers.map(server => `<h4>${esc(server.serverId)}</h4>
        ${server.changes.map(change => `<div class="change"><code>${esc(change.field)}</code>
          <del>${esc(change.before ?? "—")}</del>→<ins>${esc(change.after ?? "—")}</ins></div>`).join("")}`).join("") || "—"}</article>
    </div>
    <div class="cards">
      ${list(t(l, "新增问题", "New findings"), findingNames(diff.newFindings, l), "error")}
      ${list(t(l, "已解决问题", "Resolved findings"), findingNames(diff.resolvedFindings, l), "good")}
    </div>
  </section>`;
}

export function renderDiff(state: State) {
  const l = state.locale;
  return `<div class="glass panel diff-header row">
    <h2>${icon("diff")}${t(l, "配置对比", "Diff")}</h2>
    <div class="actions">
      ${button("example", "sparkle", t(l, "载入加固示例", "Load hardening example"), "small-btn")}
      ${button("swap", "convert", t(l, "交换", "Swap"), "small-btn")}
      ${button("diff-copy", "copy", t(l, "复制对比 Markdown", "Copy diff Markdown"), "small-btn primary")}
    </div></div>
    <div class="sides">${source(state, "base")}${source(state, "head")}</div>
    <div id="comparison">${renderDiffResults(l, compare(state))}</div>`;
}
