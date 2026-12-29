import { gunzipSync, inflateRawSync } from "node:zlib";
import { expect } from "vitest";
import { crc32Fallback } from "../zip.mjs";

type Entry = { mode: number; data: Buffer };

// Read the actual central directory, local header and payload independently.
export function unpackZip(zip: Buffer) {
  const files = new Map<string, Entry>();
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  let cursor = zip.readUInt32LE(end + 16);
  expect(cursor + zip.readUInt32LE(end + 12)).toBe(end);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    expect(zip.readUInt32LE(cursor)).toBe(0x02014b50);
    expect(zip[cursor + 5]).toBe(3);
    expect(zip.readUInt16LE(cursor + 8)).toBe(0x800);
    expect(zip.readUInt16LE(cursor + 10)).toBe(8);
    const mode = zip.readUInt32LE(cursor + 38) >>> 16;
    const local = zip.readUInt32LE(cursor + 42);
    expect(zip.readUInt32LE(local)).toBe(0x04034b50);
    expect(zip.subarray(local + 4, local + 30)).toEqual(zip.subarray(cursor + 6, cursor + 32));
    const length = zip.readUInt16LE(cursor + 28);
    const name = zip.toString("utf8", cursor + 46, cursor + 46 + length);
    expect(zip.toString("utf8", local + 30, local + 30 + length)).toBe(name);
    const start = local + 30 + length;
    const data = inflateRawSync(zip.subarray(start, start + zip.readUInt32LE(cursor + 20)));
    expect(data.length).toBe(zip.readUInt32LE(cursor + 24));
    expect(crc32Fallback(data)).toBe(zip.readUInt32LE(cursor + 16));
    files.set(name, { mode, data });
    cursor += 46 + length;
  }
  expect(cursor).toBe(end);
  return files;
}

export function unpackTarGz(bytes: Buffer) {
  const tar = gunzipSync(bytes);
  const files = new Map<string, Entry>();
  let offset = 0;
  while (tar[offset]) {
    const header = tar.subarray(offset, offset + 512);
    const number = (start: number, length: number) => parseInt(header.toString("ascii", start, start + length), 8);
    expect(header.toString("ascii", 257, 263)).toBe("ustar\0");
    const sum = number(148, 8);
    header.fill(32, 148, 156);
    expect(header.reduce((total, byte) => total + byte, 0)).toBe(sum);
    const name = header.toString("utf8", 0, header.indexOf(0));
    const size = number(124, 12);
    offset += 512;
    files.set(name, { mode: number(100, 8), data: tar.subarray(offset, offset + size) });
    offset += 512 * Math.ceil(size / 512);
  }
  expect(tar.subarray(offset).equals(Buffer.alloc(1024))).toBe(true);
  return files;
}
