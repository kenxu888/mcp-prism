// Parse the template subset strictly. Inside SVG every attribute needs a quoted
// value, names are case-sensitive and there are no HTML void elements.
export function validateMarkup(source: string) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]|\]\]>|&(?!(?:amp|lt|gt|quot|apos|#39);)/u.test(source)) {
    throw new Error("Invalid XML character or entity");
  }
  const tag = /<(\/?)([a-zA-Z][\w.-]*)((?:\s+[a-zA-Z][\w-]*(?:="[^"<]*")?)*)\s*(\/?)>/y;
  const stack: string[] = [];
  const ids = new Set<string>();
  let count = 0;
  for (let i = source.indexOf("<"); i !== -1; i = source.indexOf("<", tag.lastIndex)) {
    tag.lastIndex = i;
    const match = tag.exec(source);
    if (!match) throw new Error("Malformed tag at " + i);
    const [, closing, name, attrs, empty] = match;
    if (closing) {
      if (attrs || empty || stack.pop() !== name) throw new Error("Unmatched closing tag " + name);
      continue;
    }
    if (/^(script|style|iframe|foreignObject)$/i.test(name!)) throw new Error("Unsafe tag " + name);
    const svg = name === "svg" || stack.includes("svg");
    const keys = new Set<string>();
    for (const attr of attrs!.matchAll(/\s+([a-zA-Z][\w-]*)(?:="([^"<]*)")?/g)) {
      const key = attr[1]!, value = attr[2];
      if (keys.has(key) || /^(style$|on)/i.test(key)) throw new Error("Unsafe or duplicate attribute " + key);
      if (value === undefined && (svg || !/^(hidden|readonly|multiple|checked|selected)$/.test(key))) {
        throw new Error("Missing attribute value for " + key);
      }
      if (key === "id") {
        if (ids.has(value!)) throw new Error("Duplicate id " + value);
        ids.add(value!);
      }
      keys.add(key);
    }
    if (name === "svg") {
      if (!keys.has("viewBox")) throw new Error("Missing SVG viewBox");
      count++;
    }
    if (!empty && (svg || name !== "input")) stack.push(name!);
  }
  if (stack.length) throw new Error("Unclosed tags " + stack.join(", "));
  for (const ref of source.matchAll(/url\(#([^)]+)\)/g)) {
    if (!ids.has(ref[1]!)) throw new Error("Unresolved SVG reference " + ref[1]);
  }
  return count;
}
