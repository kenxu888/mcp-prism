import type { ClientFormat, Locale, McpFileInput } from "@mcp-prism/core";
import type { State } from "./state.js";

const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function esc(text: string): string {
  return text.replace(/[&<>"']/g, ch => entities[ch]!);
}

export const t = (locale: Locale, zh: string, en: string) => locale === "zh" ? zh : en;

const paths = {
  templates: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7",
  audit: "M2 12h5l3-8 4 16 3-8h5",
  convert: "M3 7h17l-4-4m5 14H4l4 4M20 7l-4 4M4 17l4-4",
  topology: "M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4m-6 4v-4h12v4",
  diff: "M8 3H4v14l4 4M4 17l-2 2M16 21h4V7l-4-4m4 4 2-2M9 10h6m-6 4h6",
  moon: "M21 14A9.5 9.5 0 0 1 10 3a9.5 9.5 0 1 0 11 11Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  language: "M3 5h12M9 2v3m4 0Q11 14 3 17M5 8q2 5 7 7m0 6 5-12 5 12m-8-4h6",
  lock: "M7 10V7a5 5 0 0 1 10 0v3m-12 0h14v11H5zM12 14v3",
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  plus: "M12 5v14M5 12h14", minus: "M5 12h14", down: "M6 9l6 6 6-6", right: "M9 6l6 6-6 6",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  download: "M12 3v13m-5-5 5 5 5-5M4 15v5h16v-5",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2",
  file: "M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h4",
  edit: "M4 16 17 3l4 4-13 13-5 1zM14 6l4 4",
  trash: "M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 5v6m4-6v6",
  code: "M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
  shield: "M12 2 3.5 5.5C4 15 6 19 12 22c6-3 8-7 8.5-16.5zM8.5 12l2 2 5-5",
  client: "M3 4h18v13H3zM12 17v3m-4 0h8",
  server: "M3 3h18v7H3zM3 14h18v7H3zM7 6.5h1m-1 11h1",
  warning: "M12 3 1.5 21h21zM12 9v5m0 3v.2",
  conflict: "M3 6h3c6 0 5 12 12 12h3l-3-3m0 6 3-3M3 18h3q2 0 4-3m4-6q2-3 4-3h3l-3-3m0 6 3-3",
  sparkle: "M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6",
  list: "M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1",
  check: "M4 12l5 5L20 6", scroll: "m6 8-4 4 4 4m12-8 4 4-4 4M2 12h20",
  link: "M7 17 18 6M7 6h11v11",
  pin: "M12 21s7-7 7-12A7 7 0 0 0 5 9c0 5 7 12 7 12ZM14 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  cube: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10",
  terminal: "M4 5l7 7-7 7m9 0h7",
  cross: "M6 6l12 12M6 18 18 6"
};
export type Icon = keyof typeof paths;
function glyph(path: string): string {
  return `<svg class="icon" aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

export function icon(name: Icon): string {
  return glyph(paths[name]);
}

export function emblem(): string {
  return `<svg viewBox="0 0 64 64" class="emblem" aria-hidden="true">
    <defs>
      <linearGradient id="ice" x1="0" x2=".8" y2="1"><stop stop-color="#fdffff"/><stop offset=".32" stop-color="#71feff"/><stop offset=".78" stop-color="#088eff"/><stop offset="1" stop-color="#4258ee"/></linearGradient>
      <linearGradient id="violet" x2="1" y2=".8"><stop stop-color="#d9ffff"/><stop offset=".35" stop-color="#808aff"/><stop offset=".72" stop-color="#6845fa"/><stop offset="1" stop-color="#d082ff"/></linearGradient>
      <linearGradient id="glint" x1=".25" x2=".7" y2="1"><stop stop-color="white"/><stop offset=".45" stop-color="#ecfcff" stop-opacity=".3"/><stop offset=".72" stop-color="#91f5ff"/><stop offset="1" stop-color="#3395ff" stop-opacity=".1"/></linearGradient>
    </defs>
    <g stroke-linejoin="round" stroke="#f4ffff" stroke-opacity=".8" stroke-width=".9">
      <path d="M29 5Q32 1 35 5L62 47Q64 51 59 53L34 62Q32 63 29 62L4 53Q0 51 2 47Z" fill="url(#violet)"/>
      <path d="M32 4 3 50l29-9Z" fill="url(#ice)"/>
      <path d="M3 50 32 41l29 9-29 12Z" fill="url(#violet)"/>
      <path d="M32 4v37l29 9Z" fill="url(#violet)"/>
      <path d="m32 4-9 36L4 50l28 5 28-5-19-10Z" fill="url(#glint)"/>
      <path d="m32 24-9 16 9 5 9-5Z" fill="#f3ffff" fill-opacity=".7"/>
    </g>
  </svg>`;
}

const clientGlyphs: Record<ClientFormat, string> = {
  workbuddy: "M3 8h18v12H3zM8 8V4h8v4M3 12q9 5 18 0M12 13v3",
  "qwen-code": "M12 2l4 6h6l-4 6 2 6-8-3-8 3 2-6-4-6h6zM9 10h6l-3 5z",
  qoder: "M20 11a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM12 13l9 8M7 11l4-4 4 4",
  comate: "M20 7a9 9 0 1 0 0 10M16 10l-4 5-4-5",
  hermes: "M3 4l9 5 9-5-3 9-6 7-6-7zM5 9l7 4 7-4M12 9v11",
  goose: "M2 13q11 5 11-3V6a4 4 0 0 1 8 0l2 2h-5v5q0 8-8 8-6 0-8-8ZM17 6h.2",
  "kilo-code": "M4 3v18M19 3l-9 9 9 9M9 4v4m0 8v4",
  "lm-studio": "M2 10v4m4-8v12m4-15v18m4-14v10m4-12v14m4-9v4",
  "jetbrains-ai": "M3 3h18v18H3zM6 17h7M11 7v4a2 2 0 0 1-4 0M16 7v5m-2-3h4",
  "claude-desktop": paths.sun,
  "claude-code": paths.terminal,
  "codex-cli": paths.code,
  cursor: paths.cube,
  vscode: "M3 7l3-2 11 10V3l4 2v14l-4 2L3 7Zm0 10 3 2 11-10V3L3 17Z",
  windsurf: "M2 7v7a4 4 0 0 0 8 0v-4a4 4 0 0 1 8 0v7M6 7v7m8-4v7a4 4 0 0 0 8 0V7",
  cline: "M4 7h16v12H4zM12 7V3m-2 0h4M8 12v2m8-2v2M2 11v4m20-4v4",
  antigravity: "M2 17C8 17 8 4 12 4s4 13 10 13M8 20q4-4 8 0",
  "gemini-cli": "M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z",
  opencode: "M3 3h18v18H3zM8 8h8v8H8zM8 13h8",
  zed: "M3 8V3h15L6 15h7M21 16v5H6L18 9h-7",
  "roo-code": "M3 20q5 0 8-9L8 3l6 5 3-5 1 6 4 3-6 1-2 5 3 3H9l2-4",
  trae: "M3 4h18v5h-6v9l-3 3-3-3V9H3zM12 9v6",
  kiro: "M4 20V11a8 8 0 0 1 16 0v9l-4-3-4 4-4-4zM9 10v2m6-2v2",
  "cherry-studio": "M9 17a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM22 17a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM6 13.5Q12 10 13 3q-1 7 5 10.5M13 3q6-1 8 4-6 1-8-4Z"
};

export function clientIcon(id: ClientFormat) {
  return `<span class="client-mark ${esc(id)}">${glyph(clientGlyphs[id])}</span>`;
}

export function button(action: string, name: Icon, label: string, type = "tool", value = "") {
  return `<button type="button" class="${type}" data-action="${action}" data-value="${esc(value)}" title="${esc(label)}" aria-label="${esc(label)}">${icon(name)}${type.includes("tool") ? "" : `<span>${esc(label)}</span>`}</button>`;
}

export function select(field: string, label: string, selected: string, options: [string, string][], prefix?: Icon): string {
  return `<label class="select ${prefix ? "prefixed" : ""}">${prefix ? icon(prefix) : ""}
    <select data-field="${field}" aria-label="${esc(label)}">${options.map(([value, text]) =>
      `<option value="${esc(value)}"${selected === value ? " selected" : ""}>${esc(text)}</option>`).join("")}</select></label>`;
}

export function platformControl({ locale: l, platform }: State, verbose = false): string {
  const labels = { auto: t(l, "自动", "Auto"), windows: verbose ? "Windows cmd /c" : "Windows",
    posix: verbose ? t(l, "POSIX 解包", "POSIX Unwrap") : "POSIX" };
  return `<div class="segments" role="group" aria-label="${t(l, "目标系统", "Target OS")}">${Object.entries(labels).map(([key, text]) =>
    `<button data-action="platform" data-value="${key}" aria-pressed="${key === platform}">${text}</button>`).join("")}</div>`;
}

// Tokenize the original input once. Only escaped slices ever enter the overlay.
type Syntax = "json" | "toml" | "yaml";

function highlightYaml(source: string) {
  const tokens = /"(?:\\[^\n]|[^"\\\n])*"|'(?:''|[^'\n])*'|#[^\n]*|-(?=\s|$)|[^\s:,\[\]]+(?=:(?:\s|$))|[^\s,\[\]]+/gm;
  let html = "", offset = 0;
  for (const match of source.matchAll(tokens)) {
    const word = match[0], start = match.index!;
    html += esc(source.slice(offset, start));
    offset = start + word.length;
    if (word === ":") { html += word; continue; }
    const kind = word.startsWith("#") ? "comment" : word === "-" ? "marker" :
      source[offset] === ":" ? "key" : /^(?:true|false|null|[-+]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/i.test(word) ? "literal" : "string";
    const escaped = esc(word);
    const text = kind === "string" ? escaped.replace(/\$\{[\w.-]+\}|\{env:[\w.-]+\}/g,
      '<span class="tok-variable">$&</span>') : escaped;
    html += `<span class="tok-${kind}">${text}</span>`;
  }
  return html + esc(source.slice(offset));
}

export function highlight(source: string, syntax: Syntax | boolean): string {
  if (syntax === "yaml") return highlightYaml(source);
  const toml = syntax === true || syntax === "toml";
  const tokens = /"(?:\\[^\n]|[^"\\\n])*"|'[^'\n]*'|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))|#[^\n]*|^[ \t]*\[[\w.-]+\]|[\w.-]+/gm;
  let html = "", offset = 0;
  for (const match of source.matchAll(tokens)) {
    const word = match[0], start = match.index!;
    html += esc(source.slice(offset, start));
    offset = start + word.length;
    const kind = /^[#/]/.test(word) ? "comment" :
      /^[ \t]*[:=]/.test(source.slice(offset, offset + 100)) || (toml && word.trimStart().startsWith("[")) ? "key" :
      /^["']/.test(word) ? "string" : /^(?:true|false|null|-?\d[\d.eE+-]*)$/.test(word) ? "literal" : "";
    html += kind ? `<span class="tok-${kind}">${esc(word)}</span>` : esc(word);
  }
  return html + esc(source.slice(offset));
}

export function lineNumbers(content: string): string {
  return Array.from({ length: content.split("\n").length }, (_, i) => i + 1).join("\n");
}

export function isToml(file: McpFileInput): boolean {
  return /\.toml$/i.test(file.path) || (!/\.jsonc?$/i.test(file.path) &&
    (file.format === "codex-cli" || /^\s*(?:#|\[|mcp_servers\.)/.test(file.content)));
}

export function editorSyntax(file: McpFileInput): Syntax {
  if (/\.ya?ml$/i.test(file.path) || (!/\.(?:jsonc?|toml)$/i.test(file.path) &&
    (file.format === "goose" || file.format === "hermes" || /^\s*(?:extensions|mcp_servers):/m.test(file.content)))) return "yaml";
  return isToml(file) ? "toml" : "json";
}

export function editor(file: McpFileInput, id: "input" | "base" | "head" | "output" | "template-output", locale: Locale): string {
  const source = file.content.replace(/\r\n?/g, "\n");
  const label = id === "input" ? t(locale, "配置编辑器", "Configuration editor") :
    id === "template-output" ? t(locale, "模板配置", "Template output") :
    id === "output" ? t(locale, "转换结果", "Conversion output") : id === "base" ? "Base" : "Head";
  return `<div class="editor" data-editor="${id}">
    <pre class="gutter" aria-hidden="true">${lineNumbers(source)}</pre>
    <pre class="paint" aria-hidden="true">\n${highlight(source, editorSyntax(file))}\n</pre>
    <textarea wrap="off" data-field="${id}" aria-label="${label}" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off"${id.endsWith("output") ? " readonly" : ""}>\n${esc(source)}</textarea>
    <span class="scroll-hint" hidden>${icon("scroll")}${t(locale, "横向滚动", "Scroll sideways")}</span>
  </div>`;
}
