/**
 * Minimal EXIF (TIFF) reader and writer.
 * The reader never throws: a malformed or hostile file simply yields fewer findings.
 */

const SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }; // bytes per value, by TIFF type
export const text = (bytes) => String.fromCharCode(...bytes);

/**
 * Read what a photo reveals from its TIFF block (the part after "Exif\0\0").
 * @param {Uint8Array} tiff
 * @returns {{ location?: { lat: number, lon: number }, date?: string, device?: string,
 *   software?: string, lens?: string, serial?: string, orientation?: number }}
 */
export function readExif(tiff) {
  try {
    const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
    const le = view.getUint16(0) === 0x4949; // "II" = little-endian, "MM" = big-endian
    const u16 = (at) => view.getUint16(at, le);
    const u32 = (at) => view.getUint32(at, le);

    const dir = (offset) => {
      const tags = new Map();
      for (let i = 0, n = u16(offset); i < n; i++) {
        const entry = offset + 2 + i * 12;
        const type = u16(entry + 2);
        const count = u32(entry + 4);
        tags.set(u16(entry), { type, count, at: (SIZES[type] ?? 1) * count > 4 ? u32(entry + 8) : entry + 8 });
      }
      return tags;
    };
    const read = (tags, tag) => {
      const t = tags.get(tag);
      if (t?.type === 2) return text(tiff.subarray(t.at, t.at + Math.min(t.count, 128))).replace(/\0[\s\S]*$/, '').trim() || undefined;
      if (t?.type === 3) return u16(t.at);
      if (t?.type === 4) return u32(t.at);
      if (t?.type === 5) return [0, 1, 2].slice(0, t.count).map((k) => u32(t.at + 8 * k) / u32(t.at + 8 * k + 4));
      return undefined;
    };

    const main = dir(u32(4));
    const sub = main.has(0x8769) ? dir(read(main, 0x8769)) : new Map();
    const gps = main.has(0x8825) ? dir(read(main, 0x8825)) : new Map();
    const coordinate = (refTag, valueTag) => {
      const [d, m = 0, s = 0] = read(gps, valueTag) ?? [];
      const value = d + m / 60 + s / 3600;
      if (!Number.isFinite(value)) return undefined;
      return /[SW]/.test(read(gps, refTag) ?? '') ? -value : value;
    };
    const lat = coordinate(1, 2);
    const lon = coordinate(3, 4);
    const make = read(main, 0x010f);
    const model = read(main, 0x0110);

    return {
      location: lat !== undefined && lon !== undefined ? { lat, lon } : undefined,
      date: read(sub, 0x9003) ?? read(main, 0x0132),
      device: model?.startsWith(make ?? '\0') ? model : [make, model].filter(Boolean).join(' ') || undefined,
      software: read(main, 0x0131),
      lens: read(sub, 0xa434),
      serial: read(sub, 0xa431),
      orientation: read(main, 0x0112),
      make, // kept separately so the "location only" option can write them back
      model,
    };
  } catch {
    return {}; // out-of-range offsets in a corrupted block: report nothing, never crash
  }
}

/**
 * Build a JPEG APP1 segment holding only the given fields (big-endian TIFF).
 * Used to keep a photo's rotation after cleaning, and to create the sample photo.
 * @param {{ orientation?: number, make?: string, model?: string, date?: string,
 *   location?: { lat: number, lon: number } }} fields
 * @returns {Uint8Array}
 */
export function writeExif({ orientation, make, model, date, location }) {
  const u16 = (n) => [n >> 8, n & 255];
  const u32 = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const ascii = (s) => [...s].map((c) => c.charCodeAt(0) & 127).concat(0);
  const dms = (deg) => [[Math.floor(deg), 1], [Math.floor((deg % 1) * 60), 1], [Math.round((((deg % 1) * 60) % 1) * 6000), 100]];

  // Each entry: tag, type, raw value bytes. Values over 4 bytes go to a data area after the directory.
  const ifd = (entries, start) => {
    let dataAt = start + 2 + entries.length * 12 + 4;
    const head = [...u16(entries.length)];
    const data = [];
    for (const [tag, type, raw] of entries) {
      const count = type === 5 ? raw.length / 8 : type === 3 || type === 4 ? 1 : raw.length;
      head.push(...u16(tag), ...u16(type), ...u32(count));
      if (raw.length <= 4) {
        head.push(...raw, ...Array(4 - raw.length).fill(0)); // small values live inside the entry
        continue;
      }
      const padded = raw.length % 2 ? [...raw, 0] : raw; // TIFF values start on even offsets
      head.push(...u32(dataAt));
      data.push(...padded);
      dataAt += padded.length;
    }
    return [...head, 0, 0, 0, 0, ...data];
  };

  const rational = (deg) => dms(Math.abs(deg)).flatMap(([n, d]) => [...u32(n), ...u32(d)]);
  // The capture date goes in the Exif sub-directory (DateTimeOriginal), where photo apps look for it.
  const exif = date && [[0x9003, 2, ascii(date)]];
  const gps = location && [
    [1, 2, ascii(location.lat < 0 ? 'S' : 'N')], [2, 5, rational(location.lat)],
    [3, 2, ascii(location.lon < 0 ? 'W' : 'E')], [4, 5, rational(location.lon)],
  ];
  const main = (at) => [
    make && [0x010f, 2, ascii(make)],
    model && [0x0110, 2, ascii(model)],
    orientation && [0x0112, 3, u16(orientation)],
    exif && [0x8769, 4, u32(at.exif)],
    gps && [0x8825, 4, u32(at.gps)],
  ].filter(Boolean);

  // Directory sizes don't depend on pointer values: measure first, then write with real offsets.
  const at = { exif: 0, gps: 0 };
  at.exif = 8 + ifd(main(at), 8).length;
  at.gps = at.exif + (exif ? ifd(exif, at.exif).length : 0);
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, ...ifd(main(at), 8), ...(exif ? ifd(exif, at.exif) : []), ...(gps ? ifd(gps, at.gps) : [])];
  const payload = [...ascii('Exif'), 0, ...tiff];
  return new Uint8Array([0xff, 0xe1, ...u16(payload.length + 2), ...payload]);
}
