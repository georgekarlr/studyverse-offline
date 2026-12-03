import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { extractFilesFromTarGz } from './tarParser.ts';

function writeOctal(buf: Buffer, offset: number, length: number, value: number) {
  const str = value.toString(8).padStart(length - 1, '0') + '\0';
  buf.write(str, offset, length, 'ascii');
}

function makeTarEntry(name: string, content: string): Buffer {
  const data = Buffer.from(content, 'utf8');
  const header = Buffer.alloc(512, 0);
  header.write(name, 0, Math.min(100, Buffer.byteLength(name)), 'utf8');
  writeOctal(header, 100, 8, 0o644);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, data.length);
  writeOctal(header, 136, 12, Math.floor(Date.now() / 1000));
  header.fill(0x20, 148, 156);
  header[156] = '0'.charCodeAt(0);
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');

  let checksum = 0;
  for (let i = 0; i < 512; i++) checksum += header[i];
  const chkStr = checksum.toString(8).padStart(6, '0') + '\0 ';
  header.write(chkStr, 148, 8, 'ascii');

  const padLen = (512 - (data.length % 512)) % 512;
  return Buffer.concat([header, data, Buffer.alloc(padLen, 0)]);
}

test('extractFilesFromTarGz extracts allowed multi-game files and skips traversal and ignored directories', () => {
  const tar = Buffer.concat([
    makeTarEntry('owner-repo-abc1234/games/car/src/main.js', 'export function renderGame() {}'),
    makeTarEntry('owner-repo-abc1234/games/boat/src/Game.jsx', 'export default function Game() {}'),
    makeTarEntry('owner-repo-abc1234/node_modules/pkg/index.js', 'ignored'),
    makeTarEntry('owner-repo-abc1234/.git/config', 'ignored'),
    makeTarEntry('owner-repo-abc1234/../../etc/passwd.js', 'traversal'),
    Buffer.alloc(1024, 0),
  ]);

  const gz = gzipSync(tar);
  const files = extractFilesFromTarGz(gz);

  assert.equal(files.length, 2);
  assert.deepEqual(
    files.map((f) => f.path),
    ['games/car/src/main.js', 'games/boat/src/Game.jsx']
  );
});
