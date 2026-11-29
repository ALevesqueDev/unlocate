/**
 * Synthetic image files that reproduce real-world metadata, built byte by byte.
 * They are not decodable pictures; they exercise every structure the cleaner must handle.
 */
import { writeExif } from '../src/exif.js';

export const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
export const PARIS = { lat: 48.8584, lon: 2.2945 };
export const SECRET = { make: 'Apple', model: 'iPhone 15 Pro', date: '2026:06:21 19:42:07', location: PARIS };

const seg = (marker, payload) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 255, ...payload];

export const JPEG = {
  app0: seg(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]),
  xmp: seg(0xe1, ascii('http://ns.adobe.com/xap/1.0/\0<rdf>exif:GPSLatitude 48,51N</rdf>')),
  icc: seg(0xe2, [...ascii('ICC_PROFILE\0'), 1, 1, 7, 7, 7]),
  mpf: seg(0xe2, [...ascii('MPF\0'), 0, 0]),
  adobe: seg(0xee, [...ascii('Adobe'), 0, 100, 0, 0, 0, 0, 1]),
  comment: seg(0xfe, ascii('shot at 12 Elm Street')),
  dqt: seg(0xdb, [0, ...Array(64).fill(1)]),
  dht: seg(0xc4, [0, ...Array(16).fill(0)]),
  sos: seg(0xda, [1, 1, 0, 0, 63, 0]),
  scan: [0x12, 0xff, 0x00, 0x34, 0xff, 0xd3, 0x56], // stuffed FF00 and a restart marker: image data, not markers
};

/** A phone-like JPEG: EXIF + XMP + MPF, and a second image (with its own GPS) appended after the end. */
export function phoneJpeg({ orientation = 6, progressive = false } = {}) {
  const exif = [...writeExif({ ...SECRET, orientation })];
  const scans = progressive ? [...JPEG.sos, ...JPEG.scan, ...JPEG.dht, ...JPEG.sos, ...JPEG.scan] : [...JPEG.sos, ...JPEG.scan];
  const hidden = [0xff, 0xd8, ...exif, 0xff, 0xd9];
  return Uint8Array.from([0xff, 0xd8, ...JPEG.app0, ...exif, ...JPEG.xmp, ...JPEG.icc, ...JPEG.mpf, ...JPEG.adobe, ...JPEG.comment, ...JPEG.dqt, ...scans, 0xff, 0xd9, ...hidden]);
}

const chunk = (type, data) => [(data.length >>> 24) & 255, (data.length >> 16) & 255, (data.length >> 8) & 255, data.length & 255, ...ascii(type), ...data, 0, 0, 0, 0];

export function phonePng() {
  const tiff = [...writeExif(SECRET)].slice(10); // drop the JPEG segment header and "Exif\0\0"
  return Uint8Array.from([
    0x89, ...ascii('PNG\r\n\x1a\n'),
    ...chunk('IHDR', Array(13).fill(1)),
    ...chunk('tEXt', ascii('Author\0Jane Doe')),
    ...chunk('eXIf', tiff),
    ...chunk('IDAT', [9, 9, 9]),
    ...chunk('tIME', [7, 234, 6, 21, 19, 42, 7]),
    ...chunk('IEND', []),
  ]);
}

const riff = (type, data) => {
  const size = [data.length & 255, (data.length >> 8) & 255, (data.length >> 16) & 255, (data.length >>> 24) & 255];
  return [...ascii(type), ...size, ...data, ...(data.length % 2 ? [0] : [])];
};

export function phoneWebp() {
  const exif = [...writeExif(SECRET)].slice(4); // keep "Exif\0\0", as many encoders do
  const body = [
    ...riff('VP8X', [0x1c, 0, 0, 0, 9, 0, 0, 9, 0, 0]), // flags: alpha + EXIF + XMP
    ...riff('VP8L', [1, 2, 3, 4, 5]),
    ...riff('EXIF', exif),
    ...riff('XMP ', ascii('<x:xmpmeta>gps</x:xmpmeta>')), // odd length: tests the padding byte
  ];
  const size = body.length + 4;
  return Uint8Array.from([...ascii('RIFF'), size & 255, (size >> 8) & 255, (size >> 16) & 255, size >>> 24, ...ascii('WEBP'), ...body]);
}

/** Index of `needle` inside `haystack`, or -1. */
export function indexOf(haystack, needle) {
  outer: for (let i = 0; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}
