import { vi } from "vitest";

function textarea(field: string) {
  const paint = { scrollTop: 0, scrollLeft: 0, innerHTML: "" };
  const gutter = { scrollTop: 0, textContent: "" };
  const hint = { hidden: true };
  const parts = { ".paint": paint, ".gutter": gutter, ".scroll-hint": hint };
  const box = { querySelector: (key: keyof typeof parts) => parts[key] };
  return {
    dataset: { field }, value: "", tagName: "TEXTAREA", closest: () => box,
    clientWidth: 240, clientHeight: 180, scrollWidth: 240, scrollTop: 0, scrollLeft: 0,
    setSelectionRange: vi.fn(), focus: vi.fn(), scrollIntoView: vi.fn(), paint, gutter, hint
  };
}

export function browserDom() {
  const events: Record<string, (event: any) => void> = {};
  const input = textarea("input"), output = textarea("output");
  const base = textarea("base"), head = textarea("head");
  const canvas = { scrollLeft: 0, scrollTop: 0, setPointerCapture: vi.fn() };
  const inspector = { scrollIntoView: vi.fn() };
  const panels = { "#template-preview": { innerHTML: "" }, "#files": { innerHTML: "" }, "#analysis": { innerHTML: "" }, "#studio-status": { innerHTML: "" },
    "#findings": { innerHTML: "" }, "#comparison": { innerHTML: "" } };
  const picker = { click: vi.fn() };
  const style = { setProperty: vi.fn() };
  class CSSStyleSheet {
    cssRules: { style: typeof style }[] = [];
    insertRule(selector: string, index: number) {
      this.cssRules.splice(index, 0, { style: selector.startsWith("#app ") ? style : { setProperty: vi.fn() } });
      return index;
    }
  }
  let markup = "";
  const root = {
    addEventListener(key: string, fn: typeof events[string]) { events[key] = fn; },
    get innerHTML() { return markup; },
    set innerHTML(value: string) {
      markup = value;
      for (const area of [input, output, head, base]) {
        const text = value.match(new RegExp('<textarea[^>]*data-field="' + area.dataset.field + '"[^>]*>\\n([\\s\\S]*?)</textarea>'));
        if (text) area.value = text[1]!.replaceAll("&quot;", '"').replaceAll("&#39;", "'")
          .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
      }
    },
    classList: { add: vi.fn(), remove: vi.fn() },
    querySelectorAll(key: string) {
      if (key === ".editor textarea") return markup.includes('data-view="diff"') ? [base, head] :
        markup.includes('data-view="convert"') ? [input, output] : [input];
      return [];
    },
    querySelector(key: string) {
      if (key === ".inspector") return markup.includes('class="lens inspector"') ? inspector : null;
      if (key === '[data-field="input"]') return input;
      if (key === "#picker") return picker;
      return panels[key as keyof typeof panels] ?? null;
    }
  };
  const link = { download: "", href: "", click: vi.fn() };
  const toast = { textContent: "" };
  const document = {
    adoptedStyleSheets: [] as CSSStyleSheet[],
    documentElement: { dataset: { theme: "" }, lang: "" },
    getElementById: (id: string) => id === "app" ? root : toast,
    createElement: () => link
  };
  const clipboard = { writeText: vi.fn(async (_: string) => {}) };
  const window = {
    addEventListener: vi.fn(), setTimeout, clearTimeout, prompt: vi.fn(), confirm: vi.fn(() => true),
    innerWidth: 1000, innerHeight: 800, matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 10)
  };
  const urls = {
    createObjectURL: vi.fn((_blob: Blob) => "blob:local"),
    revokeObjectURL: vi.fn()
  };
  class LocalURL extends URL {
    static createObjectURL = urls.createObjectURL;
    static revokeObjectURL = urls.revokeObjectURL;
  }
  function click(action: string, value = "") {
    const controls = root.innerHTML.match(/<(?:button|g)\b[^>]*data-action="[^"]+"[^>]*>/g) ?? [];
    if (!controls.some(c => c.includes(`data-action="${action}"`) && (!value || c.includes(`data-value="${value}"`)))) {
      throw new Error("Missing control " + action + " " + value);
    }
    const control = { dataset: { action, value }, closest: () => action === "node" ? canvas : null };
    events.click!({ target: { closest: () => control } });
  }
  const change = (field: string, value: string | boolean) =>
    events.change!({ target: { dataset: { field }, value, checked: Boolean(value) } });
  return {
    root, document, window, input, output, head, base, panels, events, canvas, inspector, picker, style, link, urls, clipboard, toast, click, change,
    globals: { document, window, navigator: { clipboard }, URL: LocalURL, CSSStyleSheet, getComputedStyle: () => ({ lineHeight: "23px" }) },
    copied: () => clipboard.writeText.mock.calls.at(-1)![0],
    download: () => urls.createObjectURL.mock.calls.at(-1)![0].text()
  };
}

// Exercise the shipped IIFE, including entry.js, via the DOM events used by the controller.
export async function browser(initial?: unknown) {
  const dom = browserDom();
  vi.resetModules();
  for (const [key, value] of Object.entries(dom.globals)) vi.stubGlobal(key, value);
  vi.stubGlobal("__MCP_PRISM_INITIAL__", initial);
  await vi.importActual("../dist/app.js");
  return dom;
}
