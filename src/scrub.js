/**
 * Lossless metadata removal for JPEG, PNG and WebP.
 *
 * Pixels are never decoded or re-encoded: metadata blocks are cut out of the file, so the
 * cleaned photo shows exactly the same image. Only the rotation flag is written back,
 * otherwise portrait photos would appear sideways.
 */
import { readExif, writeExif, text } from './exif.js';

const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/**
 * @param {Uint8Array} bytes - the original file
 * @returns {{ bytes: Uint8Array, type: 'jpeg'|'png'|'webp', removed: string[], found: object }}
 * @throws {Error} with a user-facing message for unsupported or broken files
 */
export function scrub(bytes) {
  const head = text(bytes.subarray(0, 12));
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { type: 'jpeg', ...scrubJpeg(bytes) };
  if (head.startsWith('\x89PNG')) return { type: 'png', ...scrubPng(bytes) };
  if (head.startsWith('RIFF') && head.endsWith('WEBP')) return { type: 'webp', ...scrubWebp(bytes) };
  if (head.slice(4, 8) === 'ftyp') throw new Error('HEIC photos are not supported. On iPhone, choose Settings › Camera › Formats › Most Compatible, or share the photo as JPEG.');
  throw new Error('This file is not a JPEG, PNG or WebP image.');
}

/**
 * Name of the metadata a JPEG segment carries, or undefined to keep it.
 * Kept: image data, JFIF (APP0), the ICC color profile (APP2) and Adobe color info (APP14).
 */
function jpegMetadata(marker, segment) {
  const id = text(segment.subarray(4, 8));
  if (marker === 0xe1) return id === 'Exif' ? 'EXIF' : 'XMP';
  if (marker === 0xe2 && id !== 'ICC_') return id === 'MPF\0' ? 'Hidden extra images' : 'Maker data';
  if (marker === 0xed) return 'IPTC';
  if (marker >= 0xe3 && marker <= 0xef && marker !== 0xee) return 'Maker data';
  if (marker === 0xfe) return 'Comment';
  return undefined;
}

/**
 * Insert a segment right after SOI and the JFIF header, where readers expect EXIF.
 * @param {Uint8Array} jpeg
 * @param {Uint8Array} segment
 */
export function insertSegment(jpeg, segment) {
  const at = jpeg[3] === 0xe0 ? 4 + ((jpeg[4] << 8) | jpeg[5]) : 2;
  return concat([jpeg.subarray(0, at), segment, jpeg.subarray(at)]);
}

function scrubJpeg(b) {
  const keep = [b.subarray(0, 2)];
  const removed = new Set();
  let found = {};
  let i = 2;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) throw new Error('This JPEG is damaged and cannot be cleaned safely.');
    const marker = b[i + 1];
    if (marker === 0xff) { i += 1; continue; } // fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { keep.push(b.subarray(i, i + 2)); i += 2; continue; } // markers without a length
    if (marker === 0xd9) { keep.push(b.subarray(i, i + 2)); break; } // end of image: anything appended after it is dropped
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
    if (end > b.length) throw new Error('This JPEG is truncated and cannot be cleaned safely.');
    const segment = b.subarray(i, end);
    const name = jpegMetadata(marker, segment);
    if (name) removed.add(name);
    else keep.push(segment);
    if (name === 'EXIF') found = readExif(segment.subarray(10));
    i = end;
    if (marker === 0xda) {
      // Compressed image data follows: copy it up to the next real marker (FF00 and restart markers are part of it).
      let j = i;
      while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0 && (b[j + 1] < 0xd0 || b[j + 1] > 0xd7))) j += 1;
      keep.push(b.subarray(i, j));
      i = j;
    }
  }
  const cleaned = concat(keep);
  const { orientation } = found;
  const rotated = orientation >= 2 && orientation <= 8;
  return { bytes: rotated ? insertSegment(cleaned, writeExif({ orientation })) : cleaned, removed: [...removed], found };
}

function scrubPng(b) {
  const names = { tEXt: 'Text', iTXt: 'Text', zTXt: 'Text', eXIf: 'EXIF', tIME: 'Timestamp' };
  const keep = [b.subarray(0, 8)];
  const removed = new Set();
  let found = {};
  for (let i = 8; i + 12 <= b.length;) {
    const length = new DataView(b.buffer, b.byteOffset + i, 4).getUint32(0);
    const type = text(b.subarray(i + 4, i + 8));
    const end = i + 12 + length;
    if (end > b.length) throw new Error('This PNG is truncated and cannot be cleaned safely.');
    if (names[type]) removed.add(names[type]);
    else keep.push(b.subarray(i, end));
    if (type === 'eXIf') found = readExif(b.subarray(i + 8, end - 4));
    i = end;
    if (type === 'IEND') break;
  }
  return { bytes: concat(keep), removed: [...removed], found };
}

function scrubWebp(b) {
  const keep = [];
  const removed = new Set();
  let found = {};
  for (let i = 12; i + 8 <= b.length;) {
    const type = text(b.subarray(i, i + 4));
    const size = new DataView(b.buffer, b.byteOffset + i + 4, 4).getUint32(0, true);
    const end = i + 8 + size + (size % 2);
    if (end > b.length + 1) throw new Error('This WebP is truncated and cannot be cleaned safely.');
    if (type === 'EXIF' || type === 'XMP ') removed.add(type.trim());
    else keep.push(b.subarray(i, end));
    if (type === 'EXIF') {
      const data = b.subarray(i + 8, i + 8 + size);
      found = readExif(text(data.subarray(0, 4)) === 'Exif' ? data.subarray(6) : data);
    }
    i = end;
  }
  const body = concat(keep);
  if (text(body.subarray(0, 4)) === 'VP8X') body[8] &= ~0x0c; // clear the "has EXIF" and "has XMP" flags
  const header = new Uint8Array(12);
  header.set(b.subarray(0, 12));
  new DataView(header.buffer).setUint32(4, body.length + 4, true); // RIFF size = "WEBP" + chunks
  return { bytes: concat([header, body]), removed: [...removed], found };
}
