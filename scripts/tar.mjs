import { gzipSync } from "node:zlib";
import { archiveFiles } from "./zip.mjs";

// The release contains only regular files with short paths. Write fixed ustar
// headers so ownership, timestamps and permissions are independent of the host.
export function createTarGz(entries) {
  const blocks = [];
  for (const { name, data, mode } of archiveFiles(entries)) {
    if (Buffer.byteLength(name) > 100 || data.length >= 8 ** 11) throw new Error("Entry too large for ustar");
    const header = Buffer.alloc(512);
    const octal = (offset, width, value) => header.write(value.toString(8).padStart(width - 1, "0"), offset);
    header.write(name);
    octal(100, 8, mode & 0o777);
    octal(108, 8, 0);
    octal(116, 8, 0);
    octal(124, 12, data.length);
    octal(136, 12, 0);
    header.fill(0x20, 148, 156);
    header.write("0", 156);
    header.write("ustar", 257);
    header.write("00", 263);
    const sum = header.reduce((total, byte) => total + byte, 0);
    octal(148, 7, sum);
    header[154] = 0;
    blocks.push(header, data, Buffer.alloc((512 - data.length % 512) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(blocks), { level: 6 });
}
