import { MCP_TEMPLATES, analyzeMcp, buildFromTemplates } from "@mcp-prism/core";
import { targetPicker } from "./convert.js";
import { button, editor, esc, icon, t } from "./html.js";
import { client, type State } from "./state.js";

export function templateFile({ templates, target, platform, allowedDir, dbPath }: State) {
  const { output } = buildFromTemplates(templates, target, { platform, allowedDir, dbPath });
  return { path: client(target).defaultPath, format: target, content: output };
}

export function templatePreview(state: State) {
  const { locale: l, target, platform } = state;
  if (!state.templates.length) return `<p class="empty">${t(l, "请选择模板", "Select a template to preview")}</p>`;
  const file = templateFile(state);
  const { score, grade, errorCount } = analyzeMcp([file], { targetPlatform: platform }).summary;
  return `<div class="row output-header">
    <div class="output-format"><b>${icon("file")}${esc(file.path)}</b>
      <code class="badge schema">${client(target).syntax.toUpperCase()}</code>
      <span role="status" class="badge template-score ${errorCount ? "error" : "good"}">${icon("shield")}
        ${score}${t(l, " 分", "/100")} · ${grade} · ${errorCount} ${t(l, "错误", "errors")}</span>
    </div>
    <div class="actions">
      ${button("template-copy", "copy", t(l, "复制配置", "Copy config"), "small-btn")}
      ${button("template-download", "download", t(l, "下载文件", "Download file"), "small-btn")}
      ${button("template-apply", "plus", t(l, "导入工作区", "Add to workspace"), "primary small-btn")}
    </div></div>
    ${editor(file, "template-output", l)}`;
}

export function renderTemplates(state: State) {
  const { locale: l, templates } = state;
  const field = (key: "allowedDir" | "dbPath", label: string) =>
    `<label>${label}<input class="search" data-field="${key}" value="${esc(state[key])}"></label>`;
  return `<section class="glass panel">
    <div class="row header"><h2>${icon("templates")}${t(l, "模板快建", "Template Builder")}
      <span class="count">${templates.length} / ${MCP_TEMPLATES.length}</span></h2>
      <div class="actions">
        ${button("template-starter", "sparkle", t(l, "推荐新手 3 件套", "Starter trio"), "small-btn")}
        ${button("template-all", "check", t(l, "全选 (8)", "Select all (8)"), "small-btn")}
        ${button("template-clear", "cross", t(l, "清空", "Clear"), "small-btn")}
      </div></div>
    <div class="template-grid">${MCP_TEMPLATES.map(item => {
      const active = templates.includes(item.id);
      return `<button class="lens template-card" data-action="template" data-value="${esc(item.id)}" aria-pressed="${active}">
        <strong class="row">${esc(t(l, item.nameZh, item.name))}${icon(active ? "check" : "plus")}</strong>
        <span>${esc(t(l, item.descriptionZh, item.description))}</span>
        <code>${esc(item.packageName)}${item.id === "sqlite" || item.id === "fetch" ? "==" : "@"}${esc(item.pinnedVersion)}</code>
        <span class="actions">${item.capabilities.map(c => `<span class="badge">${esc(c)}</span>`).join("")}
          ${item.requiredEnvVars.map(v => `<span class="badge schema">ENV: ${esc(v)}</span>`).join("")}</span>
      </button>`;
    }).join("")}</div>
    <div class="actions parameters">
      ${templates.includes("filesystem") ? field("allowedDir", t(l, "允许访问的目录", "Allowed directory")) : ""}
      ${templates.includes("sqlite") ? field("dbPath", t(l, "SQLite 数据库路径", "SQLite database path")) : ""}
    </div>
  </section>
  <div class="builder">
    <section class="glass panel conversion">${targetPicker(state)}</section>
    <section class="glass panel" id="template-preview">${templatePreview(state)}</section>
  </div>`;
}
