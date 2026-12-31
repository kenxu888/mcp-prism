import { isRecord, Scanner } from "./parser.js";
import type { ParseResult } from "./types.js";

type Table = Record<string, unknown>;

function scalar(value: string): unknown {
  if (/^(null|~)$/i.test(value)) return null;
  if (/^(true|false)$/i.test(value)) return value.toLowerCase() === "true";
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return Number(value);
  return value;
}

class YamlScanner extends Scanner {
  private indent = 0;

  private space(): void {
    while (/[ \t]/.test(this.char)) this.advance();
  }

  // Leave the cursor on the first token of the next non-comment line.
  private next(): void {
    do {
      const start = this.pos;
      while (this.take(" ")) continue;
      this.indent = this.pos - start;
      if (this.char === "\t") this.fail("Tabs in indentation");
      if (this.take("#")) this.skipLine();
    } while (this.take("\n"));
  }

  private endLine(): void {
    this.space();
    if (this.take("#")) this.skipLine();
    if (this.char && !this.take("\n")) this.fail("Unexpected text after YAML value");
    this.next();
  }

  private quoted(): string {
    const start = this.pos;
    const quote = this.advance();
    let value = "";
    while (this.char && this.char !== "\n") {
      if (this.take(quote)) {
        if (quote === "'") {
          if (!this.take("'")) return value;
          value += "'";
          continue;
        }
        try {
          return JSON.parse(this.text.slice(start, this.pos));
        } catch {
          this.fail("Invalid YAML escape");
        }
      }
      if (quote === '"' && this.take("\\") && (!this.char || this.char === "\n")) break;
      value += this.advance();
    }
    this.fail("Unclosed YAML string");
  }

  private plainKey(flow: boolean): void {
    while (this.char && !/[\n#{}\[\]]/.test(this.char) && !(flow && this.char === ",")) {
      if (this.char === ":" && (/\s|^$/.test(this.text[this.pos + 1] ?? "") ||
          (flow && /[{\["']/.test(this.text[this.pos + 1] ?? "")))) break;
      this.advance();
    }
  }

  private key(table: Table, flow: boolean): string {
    let key: string;
    if (/['"]/.test(this.char)) key = this.quoted();
    else {
      const start = this.pos;
      this.plainKey(flow);
      key = this.text.slice(start, this.pos).trim();
      if (!key) this.fail("Expected YAML key");
    }
    this.space();
    this.expect(":");
    if (Object.hasOwn(table, key)) this.fail("Duplicate YAML key");
    this.space();
    return key;
  }

  private flowSpace(): void {
    this.space();
    if (this.take("#")) this.skipLine();
    if (this.take("\n")) this.next();
  }

  private value(path: string, depth: number, flow = false): unknown {
    if (depth > 256) this.fail("Nesting limit exceeded");
    if (/['"]/.test(this.char)) return this.quoted();
    const mapping = this.take("{");
    if (mapping || this.take("[")) {
      const start = this.line;
      const table: Table = Object.create(null);
      const items: unknown[] = [];
      const close = mapping ? "}" : "]";
      this.flowSpace();
      while (!this.take(close)) {
        if (!this.char) this.fail("Unclosed YAML collection", start);
        const line = this.line;
        const key = mapping ? this.key(table, true) : String(items.length);
        const child = path ? path + "." + key : key;
        this.result.lineMap.set(child, line);
        this.flowSpace();
        const value = this.value(child, depth + 1, true);
        if (mapping) table[key] = value;
        else items.push(value);
        this.flowSpace();
        if (this.take(close)) break;
        if (!this.char) this.fail("Unclosed YAML collection", start);
        this.expect(",");
        this.flowSpace();
      }
      return mapping ? table : items;
    }
    const start = this.pos;
    while (this.char && this.char !== "\n") {
      if (flow && this.take("${")) {
        while (this.char && !/[}\n]/.test(this.char)) this.advance();
        this.expect("}");
        continue;
      }
      if (flow && /[,\]}]/.test(this.char)) break;
      if (this.char === "#" && /\s/.test(this.text[this.pos - 1] ?? "")) break;
      if (this.char === ":" && /\s/.test(this.text[this.pos + 1] ?? "")) this.fail("Unexpected mapping");
      this.advance();
    }
    const raw = this.text.slice(start, this.pos).trim();
    if (!raw || /^[\]}]/.test(raw)) this.fail("Expected YAML value");
    return scalar(raw);
  }

  private documentEnd(): boolean {
    return this.indent === 0 && this.text.startsWith("...", this.pos) && /\s|^$/.test(this.text[this.pos + 3] ?? "");
  }

  private blockScalar(parent: number): string {
    const folded = this.advance() === ">";
    const chomp = this.take("-") ? "strip" : this.take("+") ? "keep" : "clip";
    this.space();
    if (this.take("#")) this.skipLine();
    if (this.char) this.expect("\n");

    // Read raw lines here: comments and extra indentation are scalar content.
    let margin: number | undefined;
    let result = "";
    let breaks = 0;
    let previousIndented = false;
    while (this.char) {
      const start = this.pos;
      while (this.take(" ")) continue;
      const spaces = this.pos - start;
      if (this.take("\n")) {
        breaks++;
        continue;
      }
      if (!this.char) break;
      if (spaces <= parent) {
        this.pos = start;
        break;
      }
      margin ??= spaces;
      if (spaces < margin) this.fail("Invalid block scalar indentation");
      const indented = spaces > margin;
      if (folded && result && !previousIndented && !indented) {
        result += breaks === 1 ? " " : "\n".repeat(breaks - 1);
      } else result += "\n".repeat(breaks);
      this.skipLine();
      result += this.text.slice(start + margin, this.pos);
      previousIndented = indented;
      breaks = this.take("\n") ? 1 : 0;
    }
    this.next();
    if (chomp === "keep") return result + "\n".repeat(breaks);
    return chomp === "clip" && result && breaks ? result + "\n" : result;
  }

  private dash(): boolean {
    return this.char === "-" && /\s|^$/.test(this.text[this.pos + 1] ?? "");
  }

  private block(path: string, depth: number, indentless = false): unknown {
    if (depth > 256) this.fail("Nesting limit exceeded");
    const indent = this.indent;
    const sequence = this.dash();
    const table: Table = Object.create(null);
    const items: unknown[] = [];
    while (this.char && this.indent >= indent && !this.documentEnd()) {
      if (this.indent !== indent) this.fail("Unexpected indentation");
      if (indentless && !this.dash()) break;
      if (this.dash() !== sequence) this.fail("Mixed mapping and sequence");
      const start = this.pos;
      const key = sequence ? String(items.length) : this.key(table, false);
      const child = path ? path + "." + key : key;
      this.result.lineMap.set(child, this.line);
      if (sequence) {
        this.expect("-");
        this.space();
      }
      let value: unknown;
      if (!this.char || /[#\n]/.test(this.char)) {
        this.endLine();
        // YAML permits a sequence at the same indentation as its parent key.
        const sameLevel = !sequence && this.indent === indent && this.dash();
        value = this.char && (this.indent > indent || sameLevel) ? this.block(child, depth + 1, sameLevel) : null;
      } else if (this.char === "|" || this.char === ">") {
        value = this.blockScalar(indent);
      } else if (sequence && this.startsMapping()) {
        this.indent = indent + this.pos - start;
        value = this.block(child, depth + 1);
      } else {
        value = this.value(child, depth + 1);
        this.endLine();
      }
      if (sequence) items.push(value);
      else table[key] = value;
    }
    return sequence ? items : table;
  }

  private startsMapping(): boolean {
    const start = this.pos;
    if (/['"]/.test(this.char)) {
      this.quoted();
      this.space();
    } else {
      this.plainKey(false);
    }
    const mapping = this.char === ":" && /\s|^$/.test(this.text[this.pos + 1] ?? "");
    this.pos = start;
    return mapping;
  }

  parse(): ParseResult {
    try {
      this.next();
      if (this.take("---")) this.endLine();
      const flow = this.char === "{";
      const data = flow ? this.value("", 0) : this.block("", 0);
      if (flow) this.endLine();
      if (this.documentEnd()) {
        this.expect("...");
        this.endLine();
      }
      if (this.char) this.fail("Unexpected indentation");
      if (!isRecord(data)) this.fail("Expected a YAML mapping", 1);
      this.result.data = data;
    } catch (error) {
      this.report(error);
    }
    return this.result;
  }
}

export function parseYaml(content: string, file = "<memory>"): ParseResult {
  return new YamlScanner(content, file).parse();
}

function yamlString(value: string): string {
  return /^[a-z_][\w./-]*$/i.test(value) && !/^(true|false|null|yes|no|on|off|y|n)$/i.test(value)
    ? value : JSON.stringify(value);
}

export function yamlFields(fields: Table, indent = ""): string {
  return Object.entries(fields).map(([key, value]) => {
    const prefix = indent + yamlString(key) + ":";
    if (isRecord(value) && Object.keys(value).length) return prefix + "\n" + yamlFields(value, indent + "  ");
    const text = typeof value === "string" ? yamlString(value)
      : Array.isArray(value) ? "[" + value.map(v => JSON.stringify(v)).join(", ") + "]" : JSON.stringify(value);
    return prefix + " " + text;
  }).join("\n");
}

export function serializeYaml(rootKey: string, servers: Map<string, Table>): string {
  return yamlFields({ [rootKey]: Object.fromEntries(servers) }) + "\n";
}
