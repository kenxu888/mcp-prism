import type { CapabilityDomain, NormalizedMcpServer, PackageRef, RiskLevel } from "./types.js";
import { hasPrivilegedArgs, hasRootScope, isPlain, sanitizeUrl } from "./security.js";

export function executable(command?: string): string {
  return command?.split(/[\\/]/).at(-1)?.toLowerCase().replace(/\.(cmd|exe|bat)$/i, "") ?? "";
}

export function unwrap(command: string | undefined, args: string[]) {
  if (executable(command) === "cmd" && args[0]?.toLowerCase() === "/c" && args[1]) {
    return { command: args[1], args: args.slice(2), wrapped: true };
  }
  return { command, args, wrapped: false };
}

export function needsWrapper(command?: string): boolean {
  return /^(npx|uvx|pnpm|pnpx|npm|yarn)$/i.test(command ?? "");
}

function packageArg(manager: string, args: string[]): string | undefined {
  const options = manager === "docker"
    ? /^(?:-v|-e|-p|-w|-u|--volume|--env|--env-file|--mount|--name|--network|--platform|--user|--workdir|--entrypoint)$/
    : /^(?:--registry|--cache|--loglevel|--index-url|--python|--with|--index|-c)$/;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (options.test(arg)) { i++; continue; }
    if (/^(?:-p|--package|--from)$/.test(arg)) return args[i + 1];
    if (/^--(?:package|from)=/.test(arg)) return arg.slice(arg.indexOf("=") + 1);
    if (arg.startsWith("-") || (manager === "docker" && arg === "run")) continue;
    return arg;
  }
}

export function packageReference(command: string | undefined, args: string[]): PackageRef | undefined {
  const cmd = executable(command);
  const manager = cmd === "python3" ? "python" : cmd;
  if (manager !== "npx" && manager !== "uvx" && manager !== "docker" &&
      manager !== "node" && manager !== "python") return undefined;
  const raw = packageArg(manager, args);
  if (!raw) return undefined;
  if (manager === "node" || manager === "python") return { manager, name: raw, raw, isUnpinned: false };

  let split = raw.lastIndexOf("@");
  let separator = 1;
  if (manager === "docker" && split < 0) {
    const colon = raw.lastIndexOf(":");
    if (colon > raw.lastIndexOf("/")) split = colon;
  } else if (manager === "uvx" && raw.includes("==")) {
    split = raw.indexOf("==");
    separator = 2;
  }
  const name = split > 0 ? raw.slice(0, split) : raw;
  const version = split > 0 ? raw.slice(split + separator) : undefined;
  const pinned = manager === "docker"
    ? !!version && !/^(latest|main|nightly|stable|edge)$/i.test(version)
    : /^v?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(version ?? "");
  return { manager, name, version, raw, isUnpinned: !pinned };
}

const patterns: [CapabilityDomain, RegExp][] = [
  ["shell", /\b(shell|bash|zsh|sh|powershell|pwsh|terminal|exec|execute|cmd|command)\b/],
  ["filesystem", /\b(filesystem|file-system|fs|files?|directory|disk)\b/],
  ["database", /\b(postgres(?:ql)?|mysql|sqlite3?|mongodb|mongo|redis|database|sql|db|supabase)\b/],
  ["network", /\b(fetch|https?|curl|network|web|httpx)\b/],
  ["browser", /\b(playwright|puppeteer|chrome|chromium|browser|selenium)\b/],
  ["git", /\b(github|git|gitlab|bitbucket)\b/],
  ["cloud", /\b(aws|gcp|k8s|kubernetes|cloudflare|docker|azure|cloud)\b/],
  ["memory", /\b(memory|knowledge|knowledgebase)\b/]
];

function keywords(parts: (string | undefined)[]): string {
  return parts.join(" ").replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", "-").toLowerCase();
}

export function capabilities(server: NormalizedMcpServer): CapabilityDomain[] {
  const { command, args } = unwrap(server.command, server.args);
  const pkg = server.packageRef;
  // A script's parent directories and ordinary arguments are not shell identities.
  const packageName = pkg?.manager === "node" || pkg?.manager === "python"
    ? pkg.name.split(/[\\/]/).at(-1) : pkg?.name;
  const identity = keywords([server.name, packageName, executable(command)]);
  const text = keywords([identity, ...args, server.url && sanitizeUrl(server.url).split(/[?#]/)[0]]);
  const domains = patterns.filter(([domain, pattern]) => pattern.test(domain === "shell" ? identity : text))
    .map(([domain]) => domain);
  if (server.url && !domains.includes("network")) domains.push("network");
  return domains.length ? domains : ["other"];
}

export function risk(server: NormalizedMcpServer): RiskLevel {
  if (server.capabilities.includes("shell") || server.autoApprove.includes("*") || hasRootScope(server) ||
      hasPrivilegedArgs(server.args) || server.env.some(e => e.isSensitiveKey && isPlain(e.value)) ||
      server.headers.some(h => h.isSensitiveHeader && isPlain(h.value)) ||
      (server.url && sanitizeUrl(server.url) !== server.url)) return "high";
  if (server.transport === "http" || server.transport === "sse" ||
      server.capabilities.some(d => ["filesystem", "database", "cloud", "browser"].includes(d))) return "medium";
  return "low";
}
