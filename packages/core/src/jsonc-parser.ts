import { isRecord, Scanner } from "./parser.js";
import type { ParseResult } from "./types.js";

class JsoncScanner extends Scanner {
  private space(): void {
    while (this.char) {
      if (/[ \t\n]/.test(this.char)) {
        this.advance();
      } else if (this.take("//")) {
        this.result.hasJsoncFeatures = true;
        this.skipLine();
      } else if (this.take("/*")) {
        const start = this.line;
        this.result.hasJsoncFeatures = true;
        while (!this.take("*/")) {
          if (!this.advance()) this.fail("Unclosed block comment", start);
        }
      } else break;
    }
  }

  private string(): string {
    const start = this.pos;
    this.expect('"');
    while (this.char && !this.take('"')) {
      if (this.take("\\")) {
        if (this.char === "\n") this.fail("Invalid escape");
      } else if (this.char === "\n") this.fail("Unclosed string");
      this.advance();
    }
    try {
      return JSON.parse(this.text.slice(start, this.pos));
    } catch {
      this.fail("Invalid JSON string");
    }
  }

  private value(path: string, depth: number): unknown {
    if (depth > 256) this.fail("Nesting limit exceeded");
    this.space();
    if (this.char === '"') return this.string();
    const object = this.take("{");
    if (object || this.take("[")) {
      const close = object ? "}" : "]";
      const record: Record<string, unknown> = Object.create(null);
      const array: unknown[] = [];
      this.space();
      while (!this.take(close)) {
        const line = this.line;
        const key = object ? this.string() : String(array.length);
        const child = depth ? path + "." + key : key;
        this.result.lineMap.set(child, line);
        if (object) {
          if (Object.hasOwn(record, key)) {
            this.result.diagnostics.push({ severity: "warning", file: this.file, line, message: "Duplicate object key" });
          }
          this.space();
          this.expect(":");
          record[key] = this.value(child, depth + 1);
        } else array.push(this.value(child, depth + 1));
        this.space();
        if (this.take(close)) break;
        this.expect(",");
        this.space();
        if (this.take(close)) {
          this.result.hasJsoncFeatures = true;
          break;
        }
      }
      return object ? record : array;
    }
    for (const literal of ["true", "false", "null"]) {
      if (this.take(literal)) return JSON.parse(literal);
    }
    const number = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
    number.lastIndex = this.pos;
    const match = number.exec(this.text);
    if (!match) this.fail("Expected a JSON value");
    this.pos = number.lastIndex;
    return Number(match[0]);
  }

  parse(): ParseResult {
    try {
      this.space();
      const start = this.line;
      const value = this.value("", 0);
      this.space();
      if (this.char) this.fail("Unexpected text after JSON value");
      if (!isRecord(value)) this.fail("Expected a configuration object", start);
      this.result.data = value;
    } catch (error) {
      this.report(error);
    }
    return this.result;
  }
}

export function parseJsonc(content: string, filePath = "<input>"): ParseResult {
  return new JsoncScanner(content, filePath).parse();
}
