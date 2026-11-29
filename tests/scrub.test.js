import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrub } from '../src/scrub.js';
import { readExif } from '../src/exif.js';
import { JPEG, PARIS, ascii, indexOf, phoneJpeg, phonePng, phoneWebp } from './fixtures.js';

const near = (a, b) => Math.abs(a - b) < 1e-4;
const contains = (bytes, s) => indexOf(bytes, typeof s === 'string' ? ascii(s) : s) >= 0;

test('JPEG: reports what the photo reveals', () => {
  const { found, type } = scrub(phoneJpeg());
  assert.equal(type, 'jpeg');
  assert.ok(near(found.location.lat, PARIS.lat) && near(found.location.lon, PARIS.lon));
  assert.equal(found.device, 'Apple iPhone 15 Pro');
  assert.equal(found.date, '2026:06:21 19:42:07');
});

test('JPEG: removes EXIF, XMP, comments and the hidden extra images', () => {
  const { bytes, removed } = scrub(phoneJpeg());
  assert.deepEqual(removed.sort(), ['Comment', 'EXIF', 'Hidden extra images', 'XMP']);
  for (const leak of ['GPSLatitude', 'Elm Street', 'iPhone', 'Apple', 'MPF']) assert.equal(contains(bytes, leak), false, leak);
  assert.equal(indexOf(bytes.subarray(2), [0xff, 0xd8]), -1, 'the image appended after the end must be gone');
});

test('JPEG: keeps the picture bit for bit, with its color profile', () => {
  const { bytes } = scrub(phoneJpeg());
  for (const part of [JPEG.app0, JPEG.icc, JPEG.adobe, JPEG.dqt, JPEG.sos, JPEG.scan]) assert.ok(contains(bytes, part));
  assert.deepEqual([...bytes.subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual([...bytes.subarray(-2)], [0xff, 0xd9]);
});

test('JPEG: keeps every scan of a progressive image', () => {
  const { bytes } = scrub(phoneJpeg({ progressive: true }));
  assert.ok(contains(bytes, [...JPEG.scan, ...JPEG.dht, ...JPEG.sos, ...JPEG.scan]));
});

test('JPEG: keeps the rotation, and nothing else, so portraits stay upright', () => {
  const { bytes } = scrub(phoneJpeg({ orientation: 6 }));
  const again = scrub(bytes);
  assert.equal(again.found.orientation, 6);
  assert.equal(again.found.location, undefined);
  assert.equal(again.found.device, undefined);
});

test('JPEG: an upright photo gets no EXIF at all', () => {
  const { bytes } = scrub(phoneJpeg({ orientation: 1 }));
  assert.equal(contains(bytes, 'Exif'), false);
});

test('option "location": drops GPS, keeps date and camera model where photo apps read them', () => {
  const { bytes, kept } = scrub(phoneJpeg(), { mode: 'location' });
  const after = scrub(bytes).found;
  assert.deepEqual(kept.sort(), ['date', 'make', 'model']);
  assert.equal(after.location, undefined);
  assert.equal(after.date, '2026:06:21 19:42:07');
  assert.equal(after.device, 'Apple iPhone 15 Pro');
  assert.equal(after.orientation, 6);
  assert.equal(contains(bytes, 'GPSLatitude'), false, 'the XMP copy of the location is gone too');
});

test('option "blur": rounds the location to about 1 km', () => {
  const after = scrub(scrub(phoneJpeg(), { mode: 'blur' }).bytes).found;
  assert.ok(near(after.location.lat, 48.86) && near(after.location.lon, 2.29), JSON.stringify(after.location));
});

test('options never bring back a serial number, lens or software name', () => {
  const after = scrub(scrub(phoneJpeg(), { mode: 'location' }).bytes).found;
  assert.equal(after.serial ?? after.lens ?? after.software, undefined);
});

test('JPEG: cleaning twice changes nothing more', () => {
  const once = scrub(phoneJpeg()).bytes;
  assert.deepEqual(scrub(once).bytes, once);
});

test('PNG: removes text, EXIF and timestamp chunks, keeps the image chunks in order', () => {
  const { bytes, removed, found } = scrub(phonePng());
  assert.deepEqual(removed.sort(), ['EXIF', 'Text', 'Timestamp']);
  assert.ok(near(found.location.lat, PARIS.lat));
  const order = ['IHDR', 'IDAT', 'IEND'].map((t) => indexOf(bytes, ascii(t)));
  assert.ok(order.every((at, k) => at > 0 && (k === 0 || at > order[k - 1])));
  for (const leak of ['Jane Doe', 'eXIf', 'tIME']) assert.equal(contains(bytes, leak), false, leak);
});

test('WebP: removes EXIF and XMP, clears their flags and fixes the file size', () => {
  const { bytes, removed, found } = scrub(phoneWebp());
  assert.deepEqual(removed.sort(), ['EXIF', 'XMP']);
  assert.ok(near(found.location.lon, PARIS.lon));
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  assert.equal(view.getUint32(4, true), bytes.length - 8);
  assert.equal(bytes[20], 0x10, 'only the alpha flag remains');
  assert.ok(contains(bytes, 'VP8L'));
  assert.equal(contains(bytes, 'xmpmeta'), false);
});

test('explains unsupported files clearly', () => {
  assert.throws(() => scrub(Uint8Array.from([0, 0, 0, 24, ...ascii('ftypheic')])), /HEIC/);
  assert.throws(() => scrub(Uint8Array.from(ascii('%PDF-1.7'))), /not a JPEG, PNG or WebP/);
  assert.throws(() => scrub(new Uint8Array(0)), /not a JPEG, PNG or WebP/);
});

test('fuzzing: 3,000 corrupted files never crash, hang or leak a raw error', () => {
  let seed = 42;
  const random = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648) % n);
  const samples = [phoneJpeg(), phonePng(), phoneWebp()];
  const start = performance.now();
  for (let k = 0; k < 3000; k++) {
    const file = samples[k % 3].slice(0, 2 + random(samples[k % 3].length));
    for (let flips = random(6); flips--;) file[random(file.length)] = random(256);
    try {
      scrub(file);
    } catch (error) {
      assert.match(error.message, /JPEG|PNG|WebP|HEIC/, `unexpected error: ${error.message}`);
    }
  }
  assert.ok(performance.now() - start < 3000, 'no slow or endless loop');
});

test('the EXIF reader survives hostile offsets', () => {
  const tiff = Uint8Array.from([0x4d, 0x4d, 0, 42, 0xff, 0xff, 0xff, 0xf0]);
  assert.deepEqual(readExif(tiff), {});
});
