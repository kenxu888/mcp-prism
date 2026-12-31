import { templateFile, templatePreview } from "./templates.js";
import {
  MCP_TEMPLATES, formatAuditJson, formatAuditMarkdown, formatDiffMarkdown, formatTopologyMermaid,
  type AuditCategory, type ClientFormat, type McpFileInput, type Severity, type TargetPlatform
} from "@mcp-prism/core";
import { renderFindings } from "./audit.js";
import { renderDiffResults } from "./diff.js";
import { highlight, editorSyntax, lineNumbers, t } from "./html.js";
import { renderApp, renderAnalysis, studioFiles, studioStatus } from "./index.js";
import {
  analyze, client, compare, convert, createState, isConfig, loadPreset, newConfig, presetFiles, targetName,
  type Preset, type Side, type View
} from "./state.js";
import { renderGraph } from "./topology.js";

function download(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mount(root: HTMLElement, initial?: unknown) {
  const state = createState(initial);
  let report = analyze(state);
  let timer: number | undefined;
  let toastTimer: number | undefined;
  let importSide: Side | undefined;
  let workspace: { files: McpFileInput[]; active: number; preloaded: boolean } | undefined;
  const query = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector);
  const replace = (selector: string, html: string) => {
    const el = query(selector);
    if (el) el.innerHTML = html;
  };
  const local = (zh: string, en: string) => t(state.locale, zh, en);
  const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Keep live measurements on stylesheet rules so DOM elements never acquire inline styles.
  const sheet = "adoptedStyleSheets" in document ? new CSSStyleSheet() : undefined;
  function rule(selector: string) {
    if (!sheet) return;
    const index = sheet.insertRule(selector + " {}", sheet.cssRules.length);
    return (sheet.cssRules[index] as CSSStyleRule).style;
  }
  const surface = rule("#app");
  const editors = new Map(["input", "output", "template-output", "base", "head"].map(id =>
    [id, rule(`[data-editor="${id}"]`)] as const));
  if (sheet) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  function syncEditor(area: HTMLTextAreaElement) {
    const box = area.closest(".editor")!;
    const paint = box.querySelector<HTMLElement>(".paint")!;
    const gutter = box.querySelector<HTMLElement>(".gutter")!;
    const layout = editors.get(area.dataset.field!);
    layout?.setProperty("--paint-width", area.clientWidth + "px");
    layout?.setProperty("--paint-height", area.clientHeight + "px");
    paint.scrollLeft = area.scrollLeft;
    gutter.scrollTop = paint.scrollTop = area.scrollTop;
    box.querySelector<HTMLElement>(".scroll-hint")!.hidden =
      area.scrollWidth <= area.clientWidth + area.scrollLeft + 2;
  }

  function updateEditor(area: HTMLTextAreaElement, syntax: ReturnType<typeof editorSyntax>) {
    const box = area.closest(".editor")!;
    box.querySelector(".paint")!.innerHTML = highlight(area.value, syntax) + "\n";
    box.querySelector(".gutter")!.textContent = lineNumbers(area.value);
    syncEditor(area);
  }

  function jumpToLine(area: HTMLTextAreaElement, line: number) {
    const lines = area.value.split("\n");
    const start = lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0);
    area.focus({ preventScroll: true });
    area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    area.scrollTop = Math.max(0, (line - 3) * parseFloat(getComputedStyle(area).lineHeight));
    area.scrollLeft = 0;
    syncEditor(area);
    area.scrollIntoView({ block: "nearest" });
  }

  function toast(message: string) {
    const element = document.getElementById("toast")!;
    element.textContent = message;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { element.textContent = ""; }, 2400);
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast(local("已复制到剪贴板", "Copied to clipboard"));
    } catch {
      toast(local("无法复制，请检查剪贴板权限", "Clipboard unavailable. Check browser permissions."));
    }
  }

  function syncAll() {
    root.querySelectorAll<HTMLTextAreaElement>(".editor textarea").forEach(syncEditor);
  }

  function showActiveTab() {
    const tab = query('.tabs [aria-pressed="true"]');
    if (tab) tab.parentElement!.scrollLeft = tab.offsetLeft - 8;
  }

  function render(preserve = true) {
    window.clearTimeout(timer);
    const scroll = new Map<string, [number, number]>();
    const focus = document.activeElement as HTMLElement | null;
    const focusAction = focus?.dataset?.action, focusValue = focus?.dataset?.value;
    if (preserve) {
      root.querySelectorAll<HTMLElement>(".canvas, .editor textarea").forEach(el => {
        scroll.set(el.dataset.field ?? "graph", [el.scrollLeft, el.scrollTop]);
      });
    }
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.lang = local("zh-CN", "en");
    document.title = "MCP Prism · " + local("配置工作台", "Workbench");
    if (state.view === "topology") surface?.setProperty("--graph-zoom", String(state.zoom / 100));
    report = analyze(state);
    root.innerHTML = renderApp(state, report);
    root.querySelectorAll<HTMLElement>(".canvas, .editor textarea").forEach(el => {
      const previous = scroll.get(el.dataset.field ?? "graph");
      if (previous) [el.scrollLeft, el.scrollTop] = previous;
    });
    showActiveTab();
    if (focusAction) {
      const next = Array.from(root.querySelectorAll<HTMLElement>("[data-action]"))
        .find(el => el.dataset.action === focusAction && el.dataset.value === focusValue);
      next?.focus({ preventScroll: true });
    }
    syncAll();
  }

  // Leave the active textarea in place to preserve native undo, selection and IME composition.
  function refresh() {
    if (state.view === "diff") {
      replace("#comparison", renderDiffResults(state.locale, compare(state)));
    } else {
      report = analyze(state);
      replace("#files", studioFiles(state, report));
      showActiveTab();
      replace("#studio-status", studioStatus(state, report));
      replace("#analysis", renderAnalysis(state, report));
    }
    syncAll();
  }

  function custom(preloaded = false) {
    state.preset = undefined;
    state.preloaded = preloaded;
    state.selected = undefined;
    const preset = query<HTMLSelectElement>('[data-field="preset"]');
    if (preset) preset.value = "";
  }

  function changePath(create: boolean) {
    const current = state.files[state.active]!;
    const path = window.prompt(local("配置文件路径", "Configuration path") + " (JSON / JSONC / TOML / YAML)", create ? ".mcp.json" : current.path)?.trim();
    if (!path) return;
    if (!isConfig(path) || state.files.some((f, i) => f.path === path && (create || i !== state.active))) {
      toast(local("请使用未重复的 JSON / JSONC / TOML / YAML 文件名", "Use a unique JSON / JSONC / TOML / YAML path"));
      return;
    }
    if (create) {
      state.active = state.files.push(newConfig(path)) - 1;
    } else if (current.path !== path) state.files[state.active] = { path, content: current.content };
    else return;
    custom();
    render(false);
  }

  function appendFile(file: McpFileInput) {
    const original = file.path;
    for (let n = 2; state.files.some(f => f.path === file.path); n++) file.path = n + "/" + original;
    state.files.push(file);
  }

  async function importFiles(list: FileList, side?: Side) {
    const valid = Array.from(list).filter(file => isConfig(file.name));
    if (!valid.length) return toast(local("请选择 JSON / JSONC / TOML / YAML", "Choose JSON / JSONC / TOML / YAML"));
    try {
      const files = await Promise.all(valid.map(async file => ({ path: file.name, content: await file.text() })));
      if (side) {
        state[side] = files[0]!;
        if (files.length > 1) state[side === "base" ? "head" : "base"] = files[1]!;
      } else {
        if (state.preset) state.files = [];
        state.active = state.files.length;
        files.forEach(appendFile);
        custom();
      }
      render(false);
    } catch {
      toast(local("无法读取所选文件", "Could not read the selected files"));
    }
  }

  function action(key: string, value: string) {
    const locale = state.locale;
    switch (key) {
      case "locale": state.locale = locale === "zh" ? "en" : "zh"; break;
      case "theme": state.theme = state.theme === "light" ? "dark" : "light"; break;
      case "view": state.view = value as View; break;
      case "file": state.active = Number(value); return render(false);
      case "import": {
        importSide = value === "base" || value === "head" ? value : undefined;
        return query<HTMLInputElement>("#picker")!.click();
      }
      case "add": return changePath(true);
      case "rename": return changePath(false);
      case "delete":
        if (!window.confirm(local("从工作区移除当前文件？", "Remove this file from the workspace?"))) return;
        state.files.splice(state.active, 1);
        if (!state.files.length) state.files.push(newConfig());
        state.active = Math.min(state.active, state.files.length - 1);
        custom();
        return render(false);
      case "group": state.group = value as typeof state.group; break;
      case "template":
        state.templates = state.templates.includes(value)
          ? state.templates.filter(id => id !== value) : [...state.templates, value];
        break;
      case "template-starter": state.templates = ["filesystem", "context7", "playwright"]; break;
      case "template-all": state.templates = MCP_TEMPLATES.map(item => item.id); break;
      case "template-clear": state.templates = []; break;
      case "template-copy": return copy(templateFile(state).content);
      case "template-download": return download(targetName(state.target), templateFile(state).content,
        "application/" + client(state.target).syntax);
      case "template-apply": {
        const file = templateFile(state);
        // A preset is a preview. Add to the user's saved workspace when one exists.
        if (state.preset) state.files = workspace?.files ?? [];
        workspace = undefined;
        const existing = state.files.findIndex(f => f.path === file.path && f.content === file.content && (!f.format || f.format === file.format));
        if (existing < 0) appendFile(file);
        state.active = existing < 0 ? state.files.length - 1 : existing;
        custom();
        Object.assign(state, { view: "audit", severity: "", category: "", search: "" });
        render(false);
        query(".studio")?.scrollIntoView({ block: "start" });
        return;
      }
      case "platform": state.platform = value as TargetPlatform; break;
      case "target": state.target = value as ClientFormat; break;
      case "jump": {
        const finding = report.findings[Number(value)];
        if (!finding) return;
        const idx = state.files.findIndex(f => f.path === finding.location.file);
        if (idx < 0) return;
        state.active = idx;
        render(false);
        return jumpToLine(query<HTMLTextAreaElement>('[data-field="input"]')!, finding.location.line);
      }
      case "fix": return copy(report.findings[Number(value)]!.fixSnippet!);
      case "audit-copy": return copy(formatAuditMarkdown(analyze(state), { locale }));
      case "audit-download": return download("mcp-prism-audit.json", formatAuditJson(analyze(state)), "application/json");
      case "output-copy": return copy(convert(state).output);
      case "output-download": return download(targetName(state.target), convert(state).output,
        "application/" + client(state.target).syntax);
      case "node": {
        state.selected = state.selected === value ? undefined : value;
        render();
        query(".inspector")?.scrollIntoView({
          block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth"
        });
        return;
      }
      case "clear-node": state.selected = undefined; break;
      case "zoom-in": state.zoom = Math.min(250, state.zoom + 25); break;
      case "zoom-out": state.zoom = Math.max(50, state.zoom - 25); break;
      case "reset": state.zoom = 100; return render(false);
      case "mermaid": return copy(formatTopologyMermaid(analyze(state).topology));
      case "svg": return download("mcp-prism-topology.svg", renderGraph(analyze(state).topology, state, true), "image/svg+xml");
      case "example": {
        const [base, head] = presetFiles("hardening");
        state.base = base!;
        state.head = head!;
        return render(false);
      }
      case "swap": [state.base, state.head] = [state.head, state.base]; return render(false);
      case "diff-copy": return copy(formatDiffMarkdown(compare(state), { locale }));
      default: return;
    }
    render();
  }

  let dragged = false;
  root.addEventListener("click", event => {
    const control = (event.target as Element).closest<HTMLElement>("[data-action]");
    if (!control || (dragged && control.closest(".canvas"))) return;
    void action(control.dataset.action!, control.dataset.value ?? "");
  });
  root.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const node = (event.target as Element).closest<HTMLElement>(".vertex");
    if (node) { event.preventDefault(); void action("node", node.dataset.value!); }
  });
  root.addEventListener("input", event => {
    const el = event.target as HTMLTextAreaElement;
    const key = el.dataset.field;
    if (key === "allowedDir" || key === "dbPath") {
      state[key] = el.value;
      replace("#template-preview", templatePreview(state));
      syncAll();
    } else if (key === "search") {
      state.search = el.value;
      replace("#findings", renderFindings(state, report));
    } else if (key === "input" || key === "base" || key === "head") {
      const file: McpFileInput = key === "input" ? state.files[state.active]! : state[key];
      file.content = el.value;
      if (key === "input") custom(state.preloaded);
      updateEditor(el, editorSyntax(file));
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 180);
    }
  });
  root.addEventListener("change", event => {
    const el = event.target as HTMLInputElement;
    const value = el.value;
    if (el.id === "picker" && el.files) {
      void importFiles(el.files, importSide);
      el.value = "";
      return;
    }
    switch (el.dataset.field) {
      case "preset":
        if (value) {
          if (!state.preset) workspace = { files: state.files, active: state.active, preloaded: state.preloaded };
          loadPreset(state, value as Preset);
        } else {
          state.files = workspace?.files ?? [newConfig()];
          state.active = workspace?.active ?? 0;
          custom(workspace?.preloaded);
          workspace = undefined;
        }
        return render(false);
      case "category":
      case "severity":
        if (el.dataset.field === "category") state.category = value as AuditCategory | "";
        else state.severity = value as Severity | "";
        return replace("#findings", renderFindings(state, report));
      case "includeDisabled": state.includeDisabled = el.checked; break;
      case "redact": state.redact = el.checked; break;
      case "base-file":
      case "head-file":
        if (!value) return;
        state[el.dataset.field === "base-file" ? "base" : "head"] = { ...state.files[Number(value)]! };
        return render(false);
      default: return;
    }
    render();
  });

  root.addEventListener("scroll", event => {
    const area = event.target as HTMLTextAreaElement;
    if (area.tagName === "TEXTAREA") syncEditor(area);
  }, true);
  window.addEventListener("resize", syncAll);
  root.addEventListener("dragover", event => {
    if (event.dataTransfer?.types.includes("Files")) {
      event.preventDefault();
      root.classList.add("dragging");
    }
  });
  root.addEventListener("dragleave", event => {
    if (!root.contains(event.relatedTarget as Node | null)) root.classList.remove("dragging");
  });
  root.addEventListener("drop", event => {
    root.classList.remove("dragging");
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    const side = (event.target as Element).closest<HTMLElement>("[data-side]")?.dataset.side as Side | undefined;
    void importFiles(event.dataTransfer.files, state.view === "diff" ? side ?? "base" : undefined);
  });

  let pan: { el: HTMLElement; left: number; top: number; x: number; y: number } | undefined;
  root.addEventListener("pointerdown", event => {
    dragged = false;
    const el = (event.target as Element).closest<HTMLElement>(".canvas");
    if (!el || event.button !== 0 || event.pointerType === "touch") return;
    pan = { el, left: el.scrollLeft, top: el.scrollTop, x: event.clientX, y: event.clientY };
  });
  let frame = 0;
  root.addEventListener("pointermove", event => {
    if (pan && event.buttons === 1) {
      const dx = event.clientX - pan.x, dy = event.clientY - pan.y;
      if (!dragged && Math.hypot(dx, dy) < 4) return;
      dragged = true;
      pan.el.setPointerCapture(event.pointerId);
      pan.el.scrollLeft = pan.left - dx;
      pan.el.scrollTop = pan.top - dy;
    } else if (!frame && event.pointerType !== "touch" && !prefersReducedMotion()) {
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        surface?.setProperty("--mx", 100 * event.clientX / window.innerWidth + "%");
        surface?.setProperty("--my", 100 * event.clientY / window.innerHeight + "%");
      });
    }
  });
  root.addEventListener("pointerup", () => { pan = undefined; });
  root.addEventListener("pointercancel", () => { pan = undefined; });

  render();
  return state;
}
