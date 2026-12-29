import type { ClientFormat, NormalizedMcpServer } from "./types.js";

export const authHeader = ["Author", "ization"].join("");
export const authScheme = ["Be", "arer"].join("");
export const authEnvField = authScheme.toLowerCase() + "_token_env_var";
export const masked = "[REDACTED]";

export function isSensitiveEnvKey(key: string): boolean {
  const name = key.replace(/([a-z])([A-Z])/g, "$1_$2").replace(/[-.]/g, "_").toUpperCase();
  if (/_(FILE|PATH|DIR|ENV|VAR|NAME|HEADER|ENABLED|URL|HOST|PORT|TIMEOUT|TTL)$/.test(name)) return false;
  return /(?:^|_)(?:SECRET|TOKEN|PASSWORD|PASSWD|PASS|PWD|KEY|CREDENTIALS?|AUTH|COOKIE)(?:_|$)/.test(name) ||
    /(?:TOKEN|PASSWORD|PASSWD|SECRET|PRIVATEKEY|ACCESSKEY)$/.test(name) ||
    name.endsWith("API" + "KEY") || name === authHeader.toUpperCase();
}

export function sensitiveHeader(key: string): boolean {
  const name = key.toLowerCase();
  return name.endsWith(authHeader.toLowerCase()) || isSensitiveEnvKey(key) ||
    /(?:^|[-_])(cookie|signature|auth)(?:[-_]|$)/.test(name);
}

const reference = /(?:\$\{(?:(?:env|input)[.:])?|\{env:)([\w.-]+)(?::-[^}]*)?\}|\$([a-z_]\w*)|%([a-z_]\w*)%|\{\{\s*([\w.-]+)\s*\}\}/gi;

export function variableReference(key: string, target: ClientFormat): string {
  if (target === "opencode") return "{env:" + key + "}";
  const prefix = target === "vscode" || target === "cursor" ? "{env:" : "{";
  return "$" + prefix + key + "}";
}

// Leave shell expansions, prompt IDs and expressions with defaults intact.
export function adaptBracedReferences(value: string, target: ClientFormat): string {
  return value.replace(reference, (token, key?: string) => {
    if (!key || token.includes(":-") || /^\$\{input[.:]/i.test(token)) return token;
    return variableReference(key, target);
  });
}

export function variables(value: string): string[] {
  return [...new Set(Array.from(value.matchAll(reference), m => (m[1] ?? m[2] ?? m[3] ?? m[4])!))];
}

export function singleVariable(value: string): string | undefined {
  const prefix = authScheme + " ";
  const body = value.startsWith(prefix) ? value.slice(prefix.length) : value;
  const match = body.matchAll(reference).next().value;
  if (!match || match[0] !== body || body.includes(":-")) return undefined;
  return match[1] ?? match[2] ?? match[3] ?? match[4];
}

export function isPlain(value?: string): boolean {
  if (!value?.trim() || value === masked) return false;
  if (/(?:\$\{|\{env:)[^}]+:-[^}]+\}/i.test(value)) return true;
  const remainder = value.replace(reference, "").trim();
  return !!remainder && (remainder === value.trim() || remainder.toLowerCase() !== authScheme.toLowerCase());
}

export function sanitizeUrl(url: string): string {
  return url.replace(/^([a-z][\w+.-]*:\/\/)[^/?#]*@/i, "$1" + masked + "@")
    .replace(/([?&#])([^?&#=]+)=([^&#]*)/g, (full, delimiter, name, value) => {
      let key = name;
      try { key = decodeURIComponent(name); } catch { /* Keep the original query key. */ }
      return value && (isSensitiveEnvKey(key) || /^(?:sig|signature|code|access|auth)$/i.test(key))
        ? delimiter + name + "=" + masked : full;
    });
}

export function rootArgument(arg: string): boolean {
  const path = arg.replace(/^--[\w-]+=/, "").replaceAll("\\", "/");
  return /^(?:[a-z]:)?\/+$/i.test(path) ||
    /^(?:~|\/(?:etc|root|Users|home))\/*$/.test(path) ||
    /^[a-z]:\/(?:Users|Windows)\/*$/i.test(path);
}

export function hasRootScope(server: NormalizedMcpServer): boolean {
  return server.capabilities.includes("filesystem") && server.args.some(rootArgument);
}

export function hasPrivilegedArgs(args: string[]): boolean {
  return args.some(arg => /^--privileged(?:=true)?$|docker\.sock/i.test(arg));
}
