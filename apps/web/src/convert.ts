import { CLIENT_FORMATS, type AnalysisReport, type ClientFormat, type ClientMetadata } from "@mcp-prism/core";
import { button, clientIcon, editor, esc, icon, platformControl, t } from "./html.js";
import { client, convert, type State } from "./state.js";

function schemaHint({ id, rootKey }: ClientMetadata) {
  switch (id) {
    case "codex-cli": return "TOML · " + rootKey;
    case "opencode": return "root: " + rootKey + " · command[]";
    case "windsurf":
    case "antigravity": return "serverUrl";
    case "workbuddy":
    case "comate": return "root: mcpServers · type";
    case "qoder": return "autoApprove";
    case "kilo-code": return "alwaysAllow";
    case "hermes": return "YAML · mcp_servers";
    case "goose": return "YAML · extensions · cmd/envs/uri";
    case "lm-studio":
    case "jetbrains-ai": return "root: mcpServers · command/args";
    case "qwen-code":
    case "gemini-cli": return "httpUrl · trust";
    case "cherry-studio": return "baseUrl · isActive";
    default: return "root: " + rootKey;
  }
}

const groups: Record<State["group"], ClientFormat[]> = {
  all: CLIENT_FORMATS.map(c => c.id),
  cn: ["workbuddy", "qwen-code", "qoder", "comate", "trae", "cherry-studio", "hermes"],
  alt: ["codex-cli", "hermes", "goose", "opencode", "zed"],
  global: ["claude-desktop", "claude-code", "cursor", "vscode", "windsurf", "cline", "antigravity",
    "gemini-cli", "roo-code", "kiro", "kilo-code", "jetbrains-ai"]
};

export function targetPicker(state: State) {
  const { locale: l, group, target } = state;
  const labels = {
    all: t(l, "全部", "All"), cn: t(l, "国内主力", "CN Popular"),
    alt: t(l, "异构语法", "TOML / YAML / Alt"), global: t(l, "国际 IDE / CLI", "Global IDE / CLI")
  };
  return `<div class="actions groups">${(Object.keys(groups) as State["group"][]).map(key =>
    `<button class="small-btn${group === key ? " primary" : ""}" data-action="group" data-value="${key}" aria-pressed="${group === key}">${labels[key]} (${groups[key].length})</button>`).join("")}</div>
    <div class="targets" role="group" aria-label="${t(l, "目标客户端", "Target client")}">
      ${CLIENT_FORMATS.filter(c => groups[group].includes(c.id)).map(c => `<button class="target" data-action="target" data-value="${esc(c.id)}" aria-pressed="${c.id === target}">
        ${clientIcon(c.id)}${esc(c.label)}</button>`).join("")}
    </div>
    <div class="row system"><b>${t(l, "目标系统", "Target OS")}</b>${platformControl(state, true)}</div>`;
}

function toggle(field: string, label: string, checked: boolean) {
  return `<label class="toggle"><input type="checkbox" data-field="${field}" ${checked ? "checked" : ""}><span></span>${label}</label>`;
}

export function renderConvert(state: State, report: AnalysisReport) {
  const { target, locale: l } = state;
  const result = convert(state, report);
  const metadata = client(target);
  const path = metadata.defaultPath;
  return `<section class="glass panel conversion">
    <div class="row header"><h2>${icon("convert")}${t(l, "多端互转与合并", "Convert &amp; Merge")}<span class="count">${CLIENT_FORMATS.length}</span></h2>
      <small>${report.workspace.files.length} ${t(l, "份配置", "files")} → ${result.serverCount} ${t(l, "个服务器", "servers")}</small></div>
    ${targetPicker(state)}
    <div class="options">${toggle("redact", t(l, "明文转环境变量", "Auto-redact secrets"), state.redact)}
      ${toggle("includeDisabled", t(l, "保留禁用项", "Include disabled"), state.includeDisabled)}</div>
    ${state.redact ? "" : `<p class="warning">${t(l, "导出可能包含明文敏感值。", "Output may contain plaintext secrets.")}</p>`}
    <div class="row output-header">
      <div class="output-format"><b>${icon("file")}${esc(path)}</b><code class="badge schema">${esc(schemaHint(metadata))}</code></div>
      <div class="actions">${button("output-copy", "copy", t(l, "复制结果", "Copy output"), "primary small-btn")}
      ${button("output-download", "download", t(l, "下载文件", "Download file"), "small-btn")}</div></div>
    ${editor({ path, content: result.output }, "output", l)}
  </section>
  <section class="glass panel notes">
    <h2>${icon("list")}${t(l, "转换说明", "Conversion notes")}<span class="count">${result.notes.length}</span></h2>
    <div class="cards">${result.notes.map(note => `<article class="lens ${note.severity}"><b>${icon(note.severity === "warning" ? "warning" : "sparkle")}${esc(note.server ?? path)}</b>
      <p>${esc(t(l, note.messageZh, note.message))}</p></article>`).join("") || `<p class="empty">${icon("check")}${t(l, "无需额外调整", "No additional steps")}</p>`}</div>
  </section>`;
}
