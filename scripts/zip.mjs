import * as zlib from "node:zlib";

const table = new Uint32Array(256);
for (let i = 0; i < table.length; i++) {
  let value = i;
  for (let bit = 0; bit < 8; bit++) {
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  table[i] = value;
}

// Node 20 does not expose zlib.crc32.
export function crc32Fallback(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = (crc >>> 8) ^ table[(crc ^ byte) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

export const crc32 = zlib.crc32 ?? crc32Fallback;

export function archiveFiles(entries) {
  const names = new Set();
  return entries.map(({ name, data, executable }) => {
    // Use only relative slash-separated paths, including when extracting on Windows.
    if (typeof name !== "string" || /[\\:\x00-\x1f]/.test(name) ||
        name.split("/").some(part => !part || /[. ]$/.test(part))) {
      throw new Error("Unsafe archive path: " + name);
    }
    if (names.has(name)) throw new Error("Duplicate archive path: " + name);
    names.add(name);
    const mode = executable || /\.(?:sh|command)$/.test(name) ? 0o100755 : 0o100644;
    return { name, mode, data: Buffer.isBuffer(data) ? data : Buffer.from(data) };
  });
}

export function createZip(entries) {
  if (entries.length >= 0xffff) throw new Error("Too many entries for ZIP32");
  const local = [];
  const central = [];
  let offset = 0;
  let centralSize = 0;
  for (const file of archiveFiles(entries)) {
    const name = Buffer.from(file.name);
    if (name.length > 0xffff || file.data.length >= 0xffffffff) throw new Error("ZIP32 entry too large");
    const compressed = zlib.deflateRawSync(file.data, { level: 6 });
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6); // UTF-8 names
    header.writeUInt16LE(8, 8); // raw DEFLATE
    header.writeUInt16LE(0x21, 12); // 1980-01-01, 00:00:00
    header.writeUInt32LE(crc32(file.data), 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(file.data.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, compressed);

    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt16LE(0x0314, 4); // made by Unix
    header.copy(record, 6, 4);
    record.writeUInt32LE(file.mode * 0x10000, 38);
    record.writeUInt32LE(offset, 42);
    central.push(record, name);
    offset += header.length + name.length + compressed.length;
    centralSize += record.length + name.length;
    if (offset + centralSize >= 0xffffffff) throw new Error("Archive too large for ZIP32");
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}
