import { parseArgs as parseNodeArgs } from "node:util";
import { CLIENT_FORMATS, getTemplate, MCP_TEMPLATES, type Locale } from "@mcp-prism/core";

const options = {
  format: { type: "string", short: "f" },
  lang: { type: "string" },
  locale: { type: "string" },
  platform: { type: "string" },
  "min-severity": { type: "string" },
  "fail-on": { type: "string" },
  ignore: { type: "string", multiple: true },
  mermaid: { type: "boolean" },
  stdin: { type: "boolean" },
  client: { type: "string" },
  out: { type: "string" },
  "no-color": { type: "boolean" },
  to: { type: "string" },
  all: { type: "boolean" },
  dir: { type: "string" },
  "db-path": { type: "string" },
  redact: { type: "boolean" },
  "no-disabled": { type: "boolean" },
  "fail-on-conflict": { type: "boolean" },
  base: { type: "string", multiple: true },
  head: { type: "string", multiple: true },
  "fail-on-regression": { type: "boolean" },
  host: { type: "string" },
  port: { type: "string" },
  "no-open": { type: "boolean" }
} as const;

type Option = keyof typeof options;
const input = ["platform", "stdin", "client", "out"] as const;
const conversion = [...input, "to", "redact", "no-disabled"] as const;
const allowed = {
  audit: [...input, "format", "min-severity", "fail-on", "ignore", "mermaid", "no-color"],
  convert: conversion,
  merge: [...conversion, "fail-on-conflict"],
  graph: [...input, "format", "ignore"],
  diff: ["base", "head", "format", "platform", "ignore", "fail-on-regression", "out"],
  templates: ["format", "out"],
  init: ["all", "to", "platform", "dir", "db-path", "out"],
  rules: ["format"],
  ui: ["host", "port", "no-open"]
} satisfies Record<string, readonly Option[]>;

const clients = CLIENT_FORMATS.map(c => c.id);
const severities = ["error", "warning", "info"] as const;
const reports = ["text", "markdown", "json"] as const;

function choice<T extends string>(name: string, value: string, choices: readonly T[]): T {
  const match = choices.find(item => item === value);
  if (match === undefined) throw new Error("Expected --" + name + " <" + choices.join("|") + ">");
  return match;
}

function list(values: string[]): string[] {
  return values.flatMap(value => value.split(",")).map(item => item.trim()).filter(Boolean);
}

export function parseArgs(argv: readonly string[]) {
  // Help and version must work even with incomplete or unknown options.
  const end = argv.indexOf("--");
  const flags = end < 0 ? argv : argv.slice(0, end);
  if (!argv.length || flags.includes("--help") || flags.includes("-h")) {
    const zh = flags.some((arg, i) => /^--(locale|lang)=zh$/.test(arg) ||
      ((arg === "--lang" || arg === "--locale") && flags[i + 1] === "zh"));
    return { command: "help", locale: zh ? "zh" : "en" } as const;
  }
  if (flags.includes("--version") || flags.includes("-v")) return { command: "version" } as const;

  const command = argv[0] as keyof typeof allowed;
  if (!Object.hasOwn(allowed, command)) throw new Error("Unknown command. Run mcp-prism --help.");
  const { values, tokens } = parseNodeArgs({ args: argv.slice(1), options, allowPositionals: true, tokens: true });
  const permitted: readonly Option[] = allowed[command];
  const paths: string[] = [];
  const baseInputs: string[] = [];
  const headInputs: string[] = [];
  let destination = paths;
  let locale: Locale = "en";
  for (const token of tokens) {
    if (token.kind === "positional") {
      if (command !== "init" && !token.value.trim()) throw new Error("Empty input path");
      destination.push(token.value);
    } else if (token.kind === "option") {
      if (token.name === "lang" || token.name === "locale") {
        locale = choice(token.name, token.value, ["en", "zh"]);
      } else if (!permitted.includes(token.name)) {
        throw new Error("--" + token.name + " is not supported by " + command);
      } else if (token.value !== undefined && !token.value.trim()) {
        throw new Error("Missing value for --" + token.name);
      } else if (token.name === "stdin") {
        paths.push("-");
      } else if (token.name === "base" || token.name === "head") {
        destination = token.name === "base" ? baseInputs : headInputs;
        destination.push(token.value);
      }
    }
  }

  const format = values.format ?? (command === "graph" ? "mermaid" : "text");
  const common = {
    locale, out: values.out,
    platform: choice("platform", values.platform ?? "auto", ["auto", "windows", "posix"] as const),
    ignoreRules: list(values.ignore ?? [])
  };
  const source = { ...common, paths, client: values.client ? choice("client", values.client, clients) : undefined };
  switch (command) {
    case "audit":
      return {
        ...source, command, format: choice("format", format, reports),
        minSeverity: choice("min-severity", values["min-severity"] ?? "info", severities),
        failOn: choice("fail-on", values["fail-on"] ?? "error", [...severities, "none"] as const),
        mermaid: !!values.mermaid, noColor: !!values["no-color"]
      } as const;
    case "convert":
    case "merge":
      if (!values.to) throw new Error(command + " requires --to <" + clients.join("|") + ">");
      return {
        ...source, command, to: choice("to", values.to, clients), redactSecrets: !!values.redact,
        includeDisabled: !values["no-disabled"], failOnConflict: !!values["fail-on-conflict"]
      } as const;
    case "graph":
      return { ...source, command, format: choice("format", format, ["mermaid", "json"] as const) } as const;
    case "diff": {
      const named = destination !== paths;
      const base = list(named ? baseInputs : paths.slice(0, 1));
      const head = list(named ? headInputs : paths.slice(1));
      if (paths.length !== (named ? 0 : 2) || !base.length || !head.length) {
        throw new Error("Use diff <base> <head> or diff --base <paths> --head <paths>");
      }
      return {
        ...common, command, base, head, format: choice("format", format, reports),
        failOnRegression: !!values["fail-on-regression"]
      } as const;
    }
    case "templates":
      if (paths.length) throw new Error("templates does not accept paths");
      return { command, locale, out: values.out, format: choice("format", format, ["text", "json"] as const) } as const;
    case "init": {
      const ids = list(paths);
      const allIds = MCP_TEMPLATES.map(template => template.id);
      const unknown = ids.find(id => !getTemplate(id));
      if (unknown || (!values.all && !ids.length)) {
        const reason = unknown ? "Unknown template: " + unknown : "init requires a template ID or --all";
        throw new Error(reason + ". Valid templates: " + allIds.join(", "));
      }
      return {
        ...common, command, templateIds: values.all ? allIds : ids,
        to: choice("to", values.to ?? "claude-code", clients), dir: values.dir, dbPath: values["db-path"]
      } as const;
    }
    case "rules":
      if (paths.length) throw new Error("rules does not accept paths");
      return { command, locale, format: choice("format", format, ["text", "json"] as const) } as const;
    case "ui": {
      const port = values.port;
      if (port !== undefined && (!/^\d+$/.test(port) || Number(port) > 65535)) {
        throw new Error("Expected --port from 0 to 65535");
      }
      return {
        command, paths, locale, host: values.host ?? "127.0.0.1",
        port: port === undefined ? undefined : Number(port), open: !values["no-open"]
      } as const;
    }
  }
}

export type CliArgs = ReturnType<typeof parseArgs>;

export function help(locale: Locale): string {
  const zh = locale === "zh";
  const clientRows: string[] = [];
  for (let i = 0; i < clients.length; i += 5) {
    clientRows.push("  " + clients.slice(i, i + 5).join(", "));
  }
  return [
    (zh ? "用法" : "Usage") + "  mcp-prism <command> [paths...] [options]",
    "",
    "  audit [paths...]          " + (zh ? "审计配置" : "Audit configurations"),
    "    -f, --format text|markdown|json  --min-severity error|warning|info",
    "    --fail-on error|warning|info|none  --ignore <ids>  --mermaid  --no-color",
    "  convert [paths...] --to <client>  " + (zh ? "转换配置" : "Convert configurations"),
    "    --redact  --no-disabled",
    "  merge [paths...] --to <client>    " + (zh ? "合并配置" : "Merge configurations"),
    "    --redact  --no-disabled  --fail-on-conflict",
    "  graph [paths...]         -f, --format mermaid|json",
    "  diff <base> <head>       " + (zh ? "比较配置" : "Compare configurations"),
    "  diff --base <paths> --head <paths>",
    "    -f, --format text|markdown|json  --ignore <ids>  --fail-on-regression",
    "  templates [--format text|json]  " + (zh ? "列出官方安全模板" : "List official security templates"),
    "  init <template...> | init --all  " + (zh ? "从模板生成配置（空格或逗号分隔）" : "Generate config from space- or comma-separated IDs"),
    "    --to <client> (" + (zh ? "默认" : "default") + " claude-code)  --dir <path>  --db-path <path>",
    "    --platform auto|windows|posix",
    "  rules                    -f, --format text|json",
    "  ui [paths...]            " + (zh ? "启动本地工作台" : "Start the local workbench"),
    "    --host <host>  --port <port>  --no-open",
    "",
    (zh ? "输入" : "Input") + "  --stdin / -  --client <client>  --platform auto|windows|posix",
    (zh ? "客户端" : "Clients") + " (" + clients.length + ")  --client / --to",
    ...clientRows,
    (zh ? "选项" : "Options") + "  --out <file>  --lang, --locale en|zh  -h, --help  -v, --version",
    zh ? "退出码  0 成功，1 参数或读写错误，2 策略未通过" : "Exit codes  0 success, 1 usage or I/O error, 2 policy failure",
    ""
  ].join("\n");
}
