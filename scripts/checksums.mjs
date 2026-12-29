import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function writeChecksums(directory) {
  const names = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(zip|tar\.gz)$/.test(entry.name))
    .map(entry => entry.name)
    .sort();
  const sums = names.map(name => {
    if (/[\r\n\\]/.test(name)) throw new Error("Invalid checksum filename");
    const digest = createHash("sha256").update(readFileSync(join(directory, name))).digest("hex");
    return `${digest}  ${name}\n`;
  });
  const path = join(directory, "SHA256SUMS.txt");
  writeFileSync(path, sums.join(""));
  return path;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(writeChecksums(process.argv[2] ?? fileURLToPath(new URL("../dist/release/", import.meta.url))));
}
