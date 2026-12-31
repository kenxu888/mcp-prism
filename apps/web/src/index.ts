import { renderTemplates } from "./templates.js";
import type { AnalysisReport, Locale } from "@mcp-prism/core";
import { renderAudit } from "./audit.js";
import { renderConvert } from "./convert.js";
import { renderDiff } from "./diff.js";
import { button, clientIcon, editor, emblem, esc, icon, select, t } from "./html.js";
import { analyze, client, presets, views, type State, type View } from "./state.js";
import { renderTopology } from "./topology.js";

export const WEB_VERSION = "0.3.0";
export * from "./state.js";
export { renderAudit, renderConvert, renderTemplates, renderTopology, renderDiff };
export { renderGraph } from "./topology.js";
export { renderDiffResults } from "./diff.js";

function masthead({ locale: l, view, theme }: State) {
  const dark = theme === "dark";
  const other = dark ? t(l, "浅色模式", "Light mode") : t(l, "深色模式", "Dark mode");
  return `<header class="masthead">
    <h1>${emblem()}MCP <span>Prism</span></h1>
    <nav class="glass dock" aria-label="${t(l, "视图", "Views")}">
      ${(Object.keys(views) as View[]).map(key =>
        `<button data-action="view" data-value="${key}" aria-pressed="${view === key}">${icon(key)}${views[key][l]}</button>`).join("")}
    </nav>
    <div class="preferences">
      <span class="status"><i></i>${t(l, "本地运行", "Local only")}</span>
      ${button("locale", "language", t(l, "EN", "中文"), "small-btn lens")}
      ${button("theme", dark ? "sun" : "moon", other, "tool lens")}
    </div>
  </header>`;
}

export function studioFiles(state: State, report: AnalysisReport) {
  const { locale: l, files, active } = state;
  return `<div class="tabs" role="group" aria-label="${t(l, "配置文件", "Configuration files")}">
      ${report.workspace.files.map(({ format, path }, i) =>
        `<button data-action="file" data-value="${i}" title="${esc(path)}" aria-pressed="${i === active}">
        ${clientIcon(format)}${esc(client(format).label)}</button>`).join("")}
    </div>
    <div class="file-row">${icon("file")}<code title="${esc(files[active]!.path)}">${esc(files[active]!.path)}</code>
    ${button("rename", "edit", t(l, "重命名", "Rename"))}
    ${button("delete", "trash", t(l, "删除文件", "Delete file"))}</div>`;
}

export function studioStatus(state: State, report: AnalysisReport) {
  const { locale: l, active, files } = state;
  const current = report.workspace.files[active]!;
  const diagnostic = report.workspace.diagnostics.find(d => d.file === current.path);
  return `<span>${current.syntax.toUpperCase()} · ${files[active]!.content.split("\n").length} ${t(l, "行", "lines")}</span>
    ${diagnostic ? `<span class="warning" title="${esc(diagnostic.message)}">${icon("warning")}${t(l, "检查第", "Check line")} ${diagnostic.line}${t(l, " 行", "")}</span>` :
      `<span class="good">${icon("check")}${t(l, "实时分析", "Live analysis")}</span>`}`;
}

function studio(state: State, report: AnalysisReport) {
  const { locale: l, preset, active, files } = state;
  const workspaceLabel = state.preloaded
    ? t(l, `本地已加载 · ${files.length} 份配置`, `Local preloaded · ${files.length} files`)
    : t(l, "自定义配置", "Custom workspace");
  return `<aside class="glass panel studio">
    <div class="row header"><h2>${icon("layers")}${t(l, "配置工作区", "Workspace")}<span class="count">${files.length}</span></h2>
      <div class="actions">${button("import", "upload", t(l, "导入", "Import"), "small-btn")}
        ${button("add", "plus", t(l, "新建文件", "New file"), "tool primary")}</div>
    </div>
    ${select("preset", t(l, "载入示例", "Load preset"), preset ?? "", [
      ["", workspaceLabel],
      ...Object.entries(presets).map(([key, name]): [string, string] =>
        [key, t(l, "示例", "Preset") + " · " + name[l]])
    ], "sparkle")}
    <div id="files">${studioFiles(state, report)}</div>
    ${editor(files[active]!, "input", l)}
    <div class="row" id="studio-status">${studioStatus(state, report)}</div>
    <button class="drop" data-action="import">${icon("upload")}${t(l, "拖入或选择", "Drop or choose")} JSON / JSONC / TOML / YAML ${t(l, "文件", "files")}</button>
  </aside>`;
}

export function renderAnalysis(state: State, report: AnalysisReport) {
  switch (state.view) {
    case "audit": return renderAudit(state, report);
    case "convert": return renderConvert(state, report);
    case "templates": return renderTemplates(state);
    case "topology": return renderTopology(state, report);
    case "diff": return renderDiff(state);
  }
}

function footer(l: Locale) {
  return `<footer class="glass">
    <span>${icon("lock")}${t(l, "100% 浏览器本地分析，配置永不上传", "100% local analysis in your browser. Configs are never uploaded.")}</span>
    <div><a href="https://github.com/kenxu888/mcp-prism" target="_blank" rel="noopener noreferrer">GitHub ${icon("link")}</a>
    <a href="https://linux.do/" target="_blank" rel="noopener noreferrer">LINUX DO ${icon("link")}</a></div>
  </footer>`;
}

export function renderApp(state: State, report = analyze(state)) {
  const standalone = state.view === "diff" || state.view === "templates";
  return `${masthead(state)}
    <main class="${standalone ? "comparison" : "workspace"}" data-view="${state.view}">
      ${standalone ? renderAnalysis(state, report) : `${studio(state, report)}<div id="analysis">${renderAnalysis(state, report)}</div>`}
    </main>
    <input id="picker" type="file" multiple hidden accept=".json,.jsonc,.toml,.yaml,.yml">
    ${footer(state.locale)}`;
}
