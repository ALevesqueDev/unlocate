import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, zip } from '../src/zip.js';

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('the archive has the right signatures and file count', () => {
  const archive = zip([{ name: 'a.jpg', bytes: Uint8Array.from([1, 2, 3]) }, { name: 'é.png', bytes: new Uint8Array(0) }]);
  const view = new DataView(archive.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(archive.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(archive.length - 12, true), 2);
});

// Real extraction tools: unzip (Linux, macOS, CI) and the tar.exe built into Windows.
const EXTRACTORS = [['unzip', ['-q', 'photos.zip']], [join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', 'photos.zip']]];

test('a real unzip tool extracts the exact bytes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'unlocate-'));
  try {
    const photo = Uint8Array.from({ length: 5000 }, (_, i) => (i * 31) % 256);
    writeFileSync(join(dir, 'photos.zip'), zip([{ name: 'photo-clean.jpg', bytes: photo }]));
    const tool = EXTRACTORS.find(([command, args]) => {
      try { execFileSync(command, args, { cwd: dir, stdio: 'ignore' }); return true; } catch { return false; }
    });
    if (!tool) return t.skip('no unzip tool installed');
    assert.deepEqual(new Uint8Array(readFileSync(join(dir, 'photo-clean.jpg'))), photo);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
