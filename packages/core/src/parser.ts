import type { ParseResult } from "./types.js";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export class ParseError extends Error {
  constructor(message: string, readonly line: number) {
    super(message);
  }
}

export class Scanner {
  readonly text: string;
  readonly result: ParseResult = {
    data: Object.create(null), lineMap: new Map(), diagnostics: [], hasJsoncFeatures: false
  };
  pos = 0;
  line = 1;

  constructor(content: string, readonly file: string) {
    this.text = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  }

  get char(): string {
    return this.text[this.pos] ?? "";
  }

  advance(): string {
    const ch = this.char;
    if (ch === "\n") this.line++;
    if (ch) this.pos++;
    return ch;
  }

  take(token: string): boolean {
    if (!this.text.startsWith(token, this.pos)) return false;
    for (let i = 0; i < token.length; i++) this.advance();
    return true;
  }

  expect(token: string): void {
    if (!this.take(token)) this.fail("Expected " + token);
  }

  fail(message: string, line = this.line): never {
    throw new ParseError(message, line);
  }

  report(error: unknown): void {
    const known = error instanceof ParseError;
    this.result.diagnostics.push({
      severity: "error", file: this.file, line: known ? error.line : this.line,
      message: known ? error.message : "Invalid configuration"
    });
  }

  skipLine(): void {
    while (this.char && this.char !== "\n") this.advance();
  }
}
