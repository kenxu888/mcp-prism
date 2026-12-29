import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { text } from "node:stream/consumers";

export interface CliIO {
  cwd?: string;
  stdin?: string | (() => string | Promise<string>);
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  isTTY?: boolean;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  openBrowser?: (url: string) => void | Promise<void>;
}

export function createIO(io: CliIO) {
  const cwd = io.cwd ?? process.cwd();
  const stdout = io.stdout ?? ((value: string) => process.stdout.write(value));
  const stderr = io.stderr ?? ((value: string) => process.stderr.write(value));
  const stdin = io.stdin;
  return {
    cwd, stdout, stderr, signal: io.signal, openBrowser: io.openBrowser,
    color: !!(io.isTTY ?? process.stdout.isTTY) && !(io.env ?? process.env).NO_COLOR,
    readStdin: async () => typeof stdin === "function" ? stdin() : stdin ?? text(process.stdin),
    async output(value: string, out?: string) {
      if (!out) {
        stdout(value);
        return;
      }
      const file = resolve(cwd, out);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, value, "utf8");
    }
  };
}

export type RuntimeIO = ReturnType<typeof createIO>;
