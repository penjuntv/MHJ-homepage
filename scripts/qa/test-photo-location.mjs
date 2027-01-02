#!/usr/bin/env node
// 사진 위치 정보 지우기 (2027-01) — lib/photo-location.ts
// 실행: node --experimental-strip-types scripts/qa/test-photo-location.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { stripPhotoLocation as strip } from '../../lib/photo-location.ts';

const cat = (...p) => Buffer.concat(p.map(x => (typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x))));
/** 회전값(6) + GPS(위도 숫자 3쌍) + 촬영 소프트웨어가 든 EXIF */
function tiff(le) {
  const b = Buffer.alloc(120);
  const w16 = (v, p) => (le ? b.writeUInt16LE(v, p) : b.writeUInt16BE(v, p));
  const w32 = (v, p) => (le ? b.writeUInt32LE(v, p) : b.writeUInt32BE(v, p));
  b.write(le ? 'II' : 'MM', 0); w16(42, 2); w32(8, 4);
  w16(3, 8);
  const entry = (p, tag, type, n, val) => { w16(tag, p); w16(type, p + 2); w32(n, p + 4); if (type === 3) w16(val, p + 8); else w32(val, p + 8); };
  entry(10, 0x0112, 3, 1, 6); entry(22, 0x8825, 4, 1, 50); entry(34, 0xa001, 3, 1, 1); w32(0, 46);
  w16(1, 50); entry(52, 2, 5, 3, 80); w32(0, 64);
  [36, 1, 43, 1, 1234, 100].forEach((v, i) => w32(v, 80 + i * 4));
  return b;
}
const seg = (m, body) => cat([0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255], body);
const exif = le => seg(0xe1, cat('Exif\0\0', tiff(le)));
const XMP = '<x:xmpmeta><r exif:GPSLatitude="36,43.5S" photoshop:City="Auckland" tiff:Make="Apple"><exif:GPSAltitude>12/1</exif:GPSAltitude><Iptc4xmpExt:LocationCreated><a>Home</a></Iptc4xmpExt:LocationCreated></r></x:xmpmeta>';
const xmp = seg(0xe1, cat('http://ns.adobe.com/xap/1.0/\0', XMP));
const iptc = (() => { const d = cat([0x1c, 2, 90, 0, 8], 'Auckland', [0x1c, 2, 80, 0, 5], 'PeNnY'); return seg(0xed, cat('Photoshop 3.0\0', '8BIM', [4, 4, 0, 0, 0, 0, 0, d.length], d)); })();
const PIX = cat([0xff, 0xda, 0, 2], 'PIXELS', [0xff, 0xd9]);
const str = b => Buffer.from(b).toString('latin1');

for (const le of [true, false]) test(`JPEG EXIF ${le ? 'II' : 'MM'}: 좌표만 지우고 회전·나머지·길이는 그대로`, () => {
  const src = cat([0xff, 0xd8], exif(le), PIX);
  const r = strip(src);
  assert.equal(r.gps, 1); assert.equal(r.bytes.length, src.length);
  const t = Buffer.from(r.bytes).subarray(12, 132), u16 = p => (le ? t.readUInt16LE(p) : t.readUInt16BE(p));
  assert.deepEqual([u16(8), u16(10), u16(18), u16(22), u16(30)], [2, 0x112, 6, 0xa001, 1]);
  assert.ok(t.subarray(50, 104).every(x => x === 0), 'GPS 바이트가 남음');
  assert.ok(str(r.bytes).endsWith(str(PIX)));
});
test('XMP·IPTC 의 위치는 지우고 다른 정보는 남긴다', () => {
  const src = cat([0xff, 0xd8], xmp, iptc, PIX), r = strip(src), s = str(r.bytes);
  assert.equal(r.bytes.length, src.length);
  assert.doesNotMatch(s, /36,43|Auckland|12\/1|Home|GPS/);
  assert.match(s, /tiff:Make="Apple"/); assert.match(s, /PeNnY/); assert.match(s, /PIXELS/);
});
test('뒤에 붙은 두 번째 사진의 좌표도 지운다(아이폰 MPF)', () => {
  const one = cat([0xff, 0xd8], exif(false), PIX);
  assert.equal(strip(cat(one, one)).gps, 2);
});
test('WebP·HEIC·PNG', () => {
  const t = tiff(true), le32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  assert.equal(strip(cat('RIFF', le32(0), 'WEBP', 'EXIF', le32(t.length), t)).gps, 1);
  assert.equal(strip(cat([0, 0, 0, 24], 'ftypheic', Buffer.alloc(12), [0, 0, 0, 6], 'Exif\0\0', t, XMP)).gps, 3);
  const py = `import sys,zlib,struct
c=lambda k,d:struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d))
b=sys.stdin.buffer.read()
sys.stdout.buffer.write(b'\\x89PNG\\r\\n\\x1a\\n'+c(b'eXIf',b[:120])+c(b'iTXt',b'XML:com.adobe.xmp\\0\\0\\0\\0\\0'+b[120:])+c(b'zTXt',b'Raw profile type exif\\0\\0xx')+c(b'IEND',b''))`;
  const png = execFileSync('python3', ['-c', py], { input: cat(t, XMP) });
  const r = strip(png), out = Buffer.from(r.bytes);
  assert.equal(r.gps, 4); assert.doesNotMatch(str(out), /GPS|Auckland|Raw profile/);
  const check = `import sys,zlib,struct
b=sys.stdin.buffer.read();p=8
while p<len(b):
  n=struct.unpack('>I',b[p:p+4])[0];assert zlib.crc32(b[p+4:p+8+n])==struct.unpack('>I',b[p+8+n:p+12+n])[0];p+=12+n`;
  execFileSync('python3', ['-c', check], { input: out });
});
test('두 번 돌려도 더 지울 것이 없고, 사진이 아니거나 깨진 파일에도 멈추지 않는다', () => {
  const r = strip(strip(cat([0xff, 0xd8], exif(true), xmp, iptc, PIX)).bytes);
  assert.deepEqual([r.gps, r.places], [0, 0]);
  const pdf = cat('%PDF-1.4'); assert.deepEqual(Buffer.from(strip(pdf).bytes), pdf);
  const src = cat([0xff, 0xd8], exif(true), xmp, iptc, PIX);
  for (let i = 0; i < src.length; i += 3) strip(src.subarray(0, i));
});
test('관리자 화면은 uploadImage 로만 올린다(위치를 지우지 않는 올리기 재발 방지)', () => {
  const ok = ['lib/upload-image.ts', 'lib/photo-cleanup.ts', 'app/api/magazine/capture/route.ts'];
  const bad = ['app', 'components', 'lib'].flatMap(d => readdirSync(d, { recursive: true }).map(f => `${d}/${f}`))
    .filter(f => /\.tsx?$/.test(f) && !ok.includes(f) && /from\(['"]images['"]\)\s*\.upload\(/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(bad, []);
});
