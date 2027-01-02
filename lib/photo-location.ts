/**
 * 사진 파일에서 촬영 위치만 지운다 (2027-01-02 — 공개 사진 160장의 원본에 GPS 좌표가 남아 있었다).
 *
 * 사진을 다시 압축하지 않고 위치가 적힌 바이트만 비운다: 화질·회전·색 정보가 그대로고, JPEG·WebP·HEIC 는 파일 크기도 같다.
 * 지우는 것: EXIF 의 GPS 묶음, XMP·IPTC 의 GPS·도시·주소. 형식: JPEG · PNG · WebP · HEIC/AVIF.
 * 브라우저(올리기·정리 화면)와 서버(캐러셀)가 함께 쓴다. 회귀 테스트 scripts/qa/test-photo-location.mjs
 */
export type PhotoKind = 'jpeg' | 'png' | 'webp' | 'heif' | 'other';
export interface StripResult {
  kind: PhotoKind;
  /** 위치를 지운 새 바이트. 지운 것이 없으면 받은 것 그대로. */
  bytes: Uint8Array<ArrayBuffer>;
  /** 좌표(GPS)를 지운 곳 수 */
  gps: number;
  /** 도시·주소 글자를 지운 곳 수 */
  places: number;
}

const ascii = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
const EXIF = ascii('Exif\0\0');
const ADOBE = ascii('http://ns.adobe.com/x');
const PHOTOSHOP = ascii('Photoshop 3.0\0');
const XMP_OPEN = ascii('<x:xmpmeta');
const XMP_CLOSE = ascii('</x:xmpmeta>');

const startsWith = (b: Uint8Array, at: number, want: Uint8Array) => want.every((v, i) => b[at + i] === v);
function find(b: Uint8Array, want: Uint8Array, from = 0): number {
  for (let i = b.indexOf(want[0], from); i !== -1; i = b.indexOf(want[0], i + 1)) if (startsWith(b, i, want)) return i;
  return -1;
}
const text = (b: Uint8Array, from: number, to: number) => {
  let s = '';
  for (let i = from; i < to; i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(to, i + 8192)));
  return s;
};

export function photoKind(b: Uint8Array): PhotoKind {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  if (startsWith(b, 0, ascii('\x89PNG\r\n\x1a\n'))) return 'png';
  if (startsWith(b, 0, ascii('RIFF')) && startsWith(b, 8, ascii('WEBP'))) return 'webp';
  if (startsWith(b, 4, ascii('ftyp'))) return 'heif';
  return 'other';
}

const isTiff = (b: Uint8Array, at: number) => startsWith(b, at, ascii('II*\0')) || startsWith(b, at, ascii('MM\0*'));
const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

/** EXIF(TIFF 구조) 안의 GPS 묶음을 비우고 목차에서 뺀다. 길이는 그대로. */
function stripTiff(b: Uint8Array, start: number, end: number): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const le = b[start] === 0x49;
  const u16 = (p: number) => v.getUint16(p, le);
  const u32 = (p: number) => v.getUint32(p, le);
  let found = 0;
  if (start + 8 > end || end > b.length) return 0;
  const seen = new Set<number>();
  for (let ifd = start + u32(start + 4); ifd > start && ifd + 2 <= end && !seen.has(ifd);) {
    seen.add(ifd);
    let n = u16(ifd);
    if (ifd + 2 + n * 12 + 4 > end) break;
    for (let i = 0; i < n;) {
      const entry = ifd + 2 + i * 12;
      if (u16(entry) !== 0x8825) { i++; continue; }
      const gps = start + u32(entry + 8);
      if (gps + 2 <= end) {
        const m = u16(gps);
        const size = 2 + m * 12 + 4;
        if (gps + size - 4 <= end) {
          for (let j = 0; j < m; j++) {
            const e = gps + 2 + j * 12;
            const len = (TYPE_SIZE[u16(e + 2)] ?? 1) * u32(e + 4);
            const at = start + u32(e + 8);
            if (len > 4 && at + len <= end) b.fill(0, at, at + len);
          }
          b.fill(0, gps, Math.min(end, gps + size));
        }
      }
      // 목차에서 GPS 항목을 빼고 뒤를 당긴다(다음 묶음 주소 4바이트 포함)
      const tail = ifd + 2 + n * 12 + 4;
      b.copyWithin(entry, entry + 12, tail);
      b.fill(0, tail - 12, tail);
      n--;
      v.setUint16(ifd, n, le);
      found++;
    }
    const next = u32(ifd + 2 + n * 12);
    if (!next) break;
    ifd = start + next;
  }
  return found;
}

const PLACE = 'photoshop:(?:City|State|Country)|Iptc4xmpCore:(?:Location|CountryCode)|Iptc4xmpExt:Location\\w+';
const xmpPattern = (names: string) =>
  new RegExp(`<(${names})(?=[\\s/>])[^>]*?(?:/>|>[\\s\\S]*?</\\1\\s*>)|(?:${names})\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'g');

/** XMP(글로 적힌 정보) 안의 위치 항목을 같은 길이의 빈칸으로 바꾼다. */
function stripXmp(b: Uint8Array, from: number, to: number, hit: { gps: number; places: number }) {
  const s = text(b, from, to);
  for (const [key, names] of [['gps', 'exif:GPS\\w+'], ['places', PLACE]] as const) {
    for (const m of s.matchAll(xmpPattern(names))) {
      const at = from + m.index;
      if (b[at] === 0x20) continue;
      b.fill(0x20, at, at + m[0].length);
      hit[key]++;
    }
  }
}

/** IPTC(보도사진 정보) 의 도시·주소·나라 칸을 빈칸으로. seg = 'Photoshop 3.0\0' 뒤부터 */
function stripIptc(b: Uint8Array, from: number, to: number): number {
  let found = 0;
  for (let p = from; p + 12 <= to && startsWith(b, p, ascii('8BIM'));) {
    const id = (b[p + 4] << 8) | b[p + 5];
    const name = b[p + 6] + 1;
    const sizeAt = p + 6 + name + (name % 2);
    const size = ((b[sizeAt] << 24) | (b[sizeAt + 1] << 16) | (b[sizeAt + 2] << 8) | b[sizeAt + 3]) >>> 0;
    const data = sizeAt + 4;
    const stop = Math.min(to, data + size);
    if (id === 0x0404) {
      for (let q = data; q + 5 <= stop && b[q] === 0x1c;) {
        const len = (b[q + 3] << 8) | b[q + 4];
        if (len > 0x7fff) break;
        const value = b.subarray(q + 5, Math.min(stop, q + 5 + len));
        if (b[q + 1] === 2 && [90, 92, 95, 100, 101].includes(b[q + 2]) && value.some(c => c !== 0x20)) { value.fill(0x20); found++; }
        q += 5 + len;
      }
    }
    p = data + size + (size % 2);
  }
  return found;
}

/** 파일 어디에 있든(아이폰 사진은 뒤에 작은 사진이 더 붙는다) EXIF·XMP·IPTC 를 찾아 비운다. 길이는 그대로. */
function stripInPlace(b: Uint8Array, hit: { gps: number; places: number }, jpeg: boolean) {
  for (let i = find(b, EXIF); i !== -1; i = find(b, EXIF, i + 6)) {
    if (!isTiff(b, i + 6)) continue;
    const end = jpeg && b[i - 4] === 0xff ? i - 2 + ((b[i - 2] << 8) | b[i - 1]) : b.length;
    hit.gps += stripTiff(b, i + 6, Math.min(end, b.length));
  }
  for (let i = find(b, XMP_OPEN); i !== -1; i = find(b, XMP_OPEN, i + 1)) {
    const close = find(b, XMP_CLOSE, i);
    stripXmp(b, i, close === -1 ? b.length : close, hit);
    if (close === -1) break;
  }
  if (!jpeg) return;
  const segmentEnd = (i: number) => Math.min(b.length, i - 2 + ((b[i - 2] << 8) | b[i - 1]));
  for (let i = find(b, ADOBE); i !== -1; i = find(b, ADOBE, i + 1))
    if (b[i - 4] === 0xff && b[i - 3] === 0xe1) stripXmp(b, i, segmentEnd(i), hit);
  for (let i = find(b, PHOTOSHOP); i !== -1; i = find(b, PHOTOSHOP, i + 1))
    if (b[i - 4] === 0xff && b[i - 3] === 0xed) hit.places += stripIptc(b, i + PHOTOSHOP.length, segmentEnd(i));
}

let crcTable: Uint32Array | null = null;
function crc32(b: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  let c = 0xffffffff;
  for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** PNG 는 조각마다 검사값(CRC)이 있어 고친 조각만 다시 계산한다. 압축돼 안을 못 고치는 정보 조각은 통째로 뺀다. */
function stripPng(b: Uint8Array<ArrayBuffer>, hit: { gps: number; places: number }): Uint8Array<ArrayBuffer> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const drop: [number, number][] = [];
  for (let p = 8; p + 12 <= b.length;) {
    const len = v.getUint32(p);
    const type = text(b, p + 4, p + 8);
    const data = p + 8, end = data + len;
    if (end + 4 > b.length) break;
    const before = hit.gps + hit.places;
    if (type === 'eXIf' && isTiff(b, data)) hit.gps += stripTiff(b, data, end);
    if (type === 'iTXt' || type === 'zTXt' || type === 'tEXt') {
      const key = text(b, data, Math.min(end, data + 80)).split('\0')[0];
      const packed = type === 'zTXt' || (type === 'iTXt' && b[data + key.length + 1] === 1);
      if (/^Raw profile type (exif|APP1|xmp|iptc)$/i.test(key) || (key === 'XML:com.adobe.xmp' && packed)) { drop.push([p, end + 4]); hit.gps++; }
      else if (key === 'XML:com.adobe.xmp') stripXmp(b, data, end, hit);
    }
    if (hit.gps + hit.places > before) v.setUint32(end, crc32(b.subarray(p + 4, end)));
    p = end + 4;
  }
  if (!drop.length) return b;
  const out = new Uint8Array(b.length - drop.reduce((s, [a, z]) => s + z - a, 0));
  let from = 0, to = 0;
  for (const [a, z] of [...drop, [b.length, b.length]]) { out.set(b.subarray(from, a), to); to += a - from; from = z; }
  return out;
}

export function stripPhotoLocation(input: Uint8Array): StripResult {
  const kind = photoKind(input);
  const copy = new Uint8Array(input);
  if (kind === 'other') return { kind, bytes: copy, gps: 0, places: 0 };
  const hit = { gps: 0, places: 0 };
  let bytes = copy;
  if (kind === 'png') bytes = stripPng(copy, hit);
  else {
    if (kind === 'webp') {
      const v = new DataView(copy.buffer);
      for (let p = 12; p + 8 <= copy.length;) {
        const len = v.getUint32(p + 4, true);
        if (text(copy, p, p + 4) === 'EXIF' && isTiff(copy, p + 8)) hit.gps += stripTiff(copy, p + 8, Math.min(copy.length, p + 8 + len));
        p += 8 + len + (len % 2);
      }
    }
    stripInPlace(copy, hit, kind === 'jpeg');
  }
  return { kind, bytes, ...hit };
}
