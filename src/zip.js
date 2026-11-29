/**
 * Minimal ZIP writer ("stored", no compression: photos are already compressed).
 * Lets "Download all" produce one file instead of a burst of downloads.
 */

const TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

/** CRC-32, the checksum ZIP stores for every file. */
export function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

const le = (value, size) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 255); // little-endian bytes

/**
 * @param {{ name: string, bytes: Uint8Array }[]} files
 * @returns {Uint8Array} a valid .zip archive
 */
export function zip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const path = new TextEncoder().encode(name);
    // version 2.0, UTF-8 names, stored, date 1980-01-01, crc, sizes, name length, no extra field
    const fields = [...le(20, 2), ...le(0x0800, 2), ...le(0, 2), ...le(0, 2), ...le(0x21, 2), ...le(crc32(bytes), 4), ...le(bytes.length, 4), ...le(bytes.length, 4), ...le(path.length, 2), ...le(0, 2)];
    const local = Uint8Array.from([...le(0x04034b50, 4), ...fields, ...path]);
    // central entry: "made by", the same fields, then comment length, disk, internal and external attributes (10 bytes)
    directory.push(...le(0x02014b50, 4), ...le(20, 2), ...fields, ...le(0, 10), ...le(offset, 4), ...path);
    parts.push(local, bytes);
    offset += local.length + bytes.length;
  }
  const end = [...le(0x06054b50, 4), ...le(0, 4), ...le(files.length, 2), ...le(files.length, 2), ...le(directory.length, 4), ...le(offset, 4), ...le(0, 2)];
  const out = new Uint8Array(offset + directory.length + end.length);
  let at = 0;
  for (const part of [...parts, Uint8Array.from(directory), Uint8Array.from(end)]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
