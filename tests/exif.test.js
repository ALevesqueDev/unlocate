import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readExif, writeExif } from '../src/exif.js';

const tiffOf = (segment) => segment.subarray(10); // skip FF E1, length and "Exif\0\0"
const near = (a, b) => Math.abs(a - b) < 1e-4;

test('writes and reads back every field', () => {
  const found = readExif(tiffOf(writeExif({ make: 'Canon', model: 'EOS R5', date: '2025:01:02 03:04:05', orientation: 8, location: { lat: 45.5017, lon: -73.5673 } })));
  assert.equal(found.device, 'Canon EOS R5');
  assert.equal(found.date, '2025:01:02 03:04:05');
  assert.equal(found.orientation, 8);
  assert.ok(near(found.location.lat, 45.5017) && near(found.location.lon, -73.5673), JSON.stringify(found.location));
});

test('southern and western coordinates are negative', () => {
  const { location } = readExif(tiffOf(writeExif({ location: { lat: -33.8568, lon: -151.2153 } })));
  assert.ok(near(location.lat, -33.8568) && near(location.lon, -151.2153));
});

test('does not repeat the brand when the model already contains it', () => {
  assert.equal(readExif(tiffOf(writeExif({ make: 'Canon', model: 'Canon EOS R5' }))).device, 'Canon EOS R5');
});

test('reads little-endian files', () => {
  // "II", 42, IFD at 8, one entry: Orientation (0x0112), SHORT, 1, value 3
  const tiff = Uint8Array.from([0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(readExif(tiff).orientation, 3);
});

test('returns nothing, without throwing, for garbage', () => {
  for (const bytes of [[], [1, 2, 3], Array(64).fill(255)]) assert.deepEqual(readExif(Uint8Array.from(bytes)), {});
});

test('a segment with only the rotation is 36 bytes and holds no other data', () => {
  const segment = writeExif({ orientation: 6 });
  assert.equal(segment.length, 36);
  assert.deepEqual(Object.entries(readExif(tiffOf(segment))).filter(([, v]) => v !== undefined), [['orientation', 6]]);
});
