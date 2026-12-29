import { isRecord, Scanner } from "./parser.js";
import type { ParseResult } from "./types.js";

type Table = Record<string, unknown>;
const escapes: Record<string, string> = {
  b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\"
};

class TomlScanner extends Scanner {
  private readonly declared = new WeakSet<Table>();
  private readonly sealed = new WeakSet<Table>();
  private readonly tableArrays = new WeakSet<unknown[]>();
  private table = this.result.data;
  private path: string[] = [];

  private space(multiline = false): void {
    while (this.char) {
      if (/[ \t]/.test(this.char)) this.advance();
      else if (multiline && this.take("#")) this.skipLine();
      else if (multiline && this.take("\n")) continue;
      else break;
    }
  }

  private string(allowMultiline: boolean): string {
    const start = this.line;
    const quote = this.advance();
    const multi = allowMultiline && this.take(quote + quote);
    if (multi) this.take("\n");
    let result = "";
    while (this.char) {
      if (this.take(multi ? quote.repeat(3) : quote)) {
        if (multi && this.take(quote)) {
          result += quote;
          if (this.take(quote)) result += quote;
        }
        return result;
      }
      if (!multi && this.char === "\n") break;
      if (/[\x00-\x08\x0b-\x1f\x7f]/.test(this.char)) this.fail("Control character in string");
      if (quote === '"' && this.take("\\")) {
        if (multi && /[ \t\n]/.test(this.char)) {
          this.space();
          this.expect("\n");
          while (/[ \t\n]/.test(this.char)) this.advance();
          continue;
        }
        const code = this.char;
        if (code === "u" || code === "U") {
          this.advance();
          const length = code === "u" ? 4 : 8;
          const hex = this.text.slice(this.pos, this.pos + length);
          const point = parseInt(hex, 16);
          if (hex.length !== length || !/^[a-fA-F0-9]+$/.test(hex) ||
              point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) {
            this.fail("Invalid Unicode escape");
          }
          this.pos += length;
          result += String.fromCodePoint(point);
        } else {
          if (!Object.hasOwn(escapes, code)) this.fail("Invalid escape");
          result += escapes[code];
          this.advance();
        }
      } else result += this.advance();
    }
    this.fail("Unclosed TOML string", start);
  }

  private keys(): string[] {
    const keys: string[] = [];
    do {
      this.space();
      if (this.char === '"' || this.char === "'") keys.push(this.string(false));
      else {
        const start = this.pos;
        while (/[a-zA-Z0-9_-]/.test(this.char)) this.advance();
        if (this.pos === start) this.fail("Expected TOML key");
        keys.push(this.text.slice(start, this.pos));
      }
      this.space();
    } while (this.take("."));
    return keys;
  }

  // Record implicit parent tables too, so a dotted assignment locates its server.
  private descend(table: Table, path: string[], keys: string[], line: number): Table {
    for (const key of keys) {
      path.push(key);
      if (!Object.hasOwn(table, key)) {
        table[key] = Object.create(null);
        this.result.lineMap.set(path.join("."), line);
      }
      let next = table[key];
      if (Array.isArray(next) && this.tableArrays.has(next)) {
        path.push(String(next.length - 1));
        next = next.at(-1);
      }
      if (!isRecord(next) || this.sealed.has(next)) this.fail("Cannot extend this value", line);
      table = next;
    }
    return table;
  }

  private header(): void {
    const array = this.take("[");
    const keys = this.keys();
    this.expect(array ? "]]" : "]");
    const path: string[] = [];
    let table: Table;
    if (array) {
      const key = keys.pop()!;
      const parent = this.descend(this.result.data, path, keys, this.line);
      path.push(key);
      if (!Object.hasOwn(parent, key)) {
        parent[key] = [];
        this.tableArrays.add(parent[key] as unknown[]);
        this.result.lineMap.set(path.join("."), this.line);
      }
      const entries = parent[key];
      if (!Array.isArray(entries) || !this.tableArrays.has(entries)) this.fail("Invalid array of tables");
      table = Object.create(null);
      path.push(String(entries.length));
      entries.push(table);
    } else {
      table = this.descend(this.result.data, path, keys, this.line);
      if (this.declared.has(table)) this.fail("Duplicate TOML table");
    }
    this.declared.add(table);
    this.result.lineMap.set(path.join("."), this.line);
    this.table = table;
    this.path = path;
  }

  private assign(table: Table, prefix: string[], depth: number): void {
    const line = this.line;
    const keys = this.keys();
    this.expect("=");
    this.space();
    const path = [...prefix];
    const key = keys.pop()!;
    const target = this.descend(table, path, keys, line);
    if (Object.hasOwn(target, key)) this.fail("Duplicate TOML key", line);
    path.push(key);
    target[key] = this.value(path, depth);
    this.result.lineMap.set(path.join("."), line);
  }

  private value(path: string[], depth: number): unknown {
    if (depth > 256) this.fail("Nesting limit exceeded");
    if (this.char === '"' || this.char === "'") return this.string(true);
    if (this.take("[")) {
      const array: unknown[] = [];
      this.space(true);
      while (!this.take("]")) {
        const child = [...path, String(array.length)];
        this.result.lineMap.set(child.join("."), this.line);
        array.push(this.value(child, depth + 1));
        this.space(true);
        if (this.take("]")) break;
        this.expect(",");
        this.space(true);
      }
      return array;
    }
    if (this.take("{")) {
      const table: Table = Object.create(null);
      this.space();
      if (!this.take("}")) {
        do {
          this.assign(table, path, depth + 1);
          this.space();
        } while (this.take(","));
        this.expect("}");
      }
      this.sealed.add(table);
      return table;
    }
    const start = this.pos;
    while (this.char && !/[\s,#\]}]/.test(this.char)) this.advance();
    const raw = this.text.slice(start, this.pos);
    if (raw === "true" || raw === "false") return raw === "true";
    if (/^[+-]?(?:0|[1-9](?:_?\d)*)(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?$/.test(raw) ||
        /^0(?:x[\da-fA-F](?:_?[\da-fA-F])*|o[0-7](?:_?[0-7])*|b[01](?:_?[01])*)$/.test(raw)) {
      return Number(raw.replaceAll("_", ""));
    }
    if (/^[+-]?(inf|nan)$/.test(raw)) return Number(raw.replace("inf", "Infinity"));
    this.fail("Expected a TOML value");
  }

  parse(): ParseResult {
    this.space(true);
    while (this.char) {
      try {
        if (this.take("[")) this.header();
        else this.assign(this.table, this.path, 0);
        this.space();
        if (this.take("#")) this.skipLine();
        if (this.char && !this.take("\n")) this.fail("Unexpected text after statement");
      } catch (error) {
        this.report(error);
        this.skipLine();
      }
      this.space(true);
    }
    return this.result;
  }
}

export function parseToml(content: string, filePath = "<input>"): ParseResult {
  return new TomlScanner(content, filePath).parse();
}
