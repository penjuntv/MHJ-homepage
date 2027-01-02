import type { SupabaseClient } from '@supabase/supabase-js';
import { stripPhotoLocation } from './photo-location';

/** 이미 올린 사진의 촬영 위치 지우기(2027-01-02). 원본은 비공개 보관함에 먼저 복사한다 — docs/sql/photo_originals_2027-01-02.sql */
export const BACKUP_BUCKET = 'photo-originals';
/** 위치 정보는 파일 앞쪽에 있다(운영 사진 358장 실측: 모두 앞 256KB 안) — 찾을 때는 앞부분만 받는다. */
export const HEAD_BYTES = 262144;

export interface StoredPhoto { path: string; type: string }

export async function listPhotos(db: SupabaseClient, prefix = ''): Promise<StoredPhoto[]> {
  const out: StoredPhoto[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.storage.from('images').list(prefix, { limit: 1000, offset });
    if (error) throw new Error(error.message);
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (!item.id) out.push(...(await listPhotos(db, path)));
      else if (item.metadata?.mimetype !== 'application/pdf') out.push({ path, type: item.metadata?.mimetype ?? '' });
    }
    if (data.length < 1000) return out;
  }
}

export const hasLocation = (head: Uint8Array) => { const r = stripPhotoLocation(head); return r.gps + r.places > 0; };

/** 공개 주소에서 받는다. headOnly 면 앞부분만. CDN(중간 저장소)은 주소 뒤에 무엇을 붙여도 한동안 옛 사본을 줄 수 있다(2027-01-02 실측). */
export async function fetchPhoto(db: SupabaseClient, path: string, headOnly = false): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(db.storage.from('images').getPublicUrl(path).data.publicUrl, {
    cache: 'no-store',
    ...(headOnly ? { headers: { Range: `bytes=0-${HEAD_BYTES - 1}` } } : {}),
  });
  if (!res.ok) throw new Error(`사진을 받지 못했습니다 (응답 ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

const digest = async (b: Uint8Array<ArrayBuffer>) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b.slice(0, HEAD_BYTES))), x => x.toString(16)).join();

/** 바꾼 사진의 앞부분 지문 — 마지막에 공개 주소가 새 파일을 주는지 대조한다. */
export interface Cleaned { path: string; print: string }

/** 한 장: 받기 → 비공개 백업 → 위치 지운 파일로 바꾸기. 백업이 안 되면 바꾸지 않는다. 실패하면 던진다. */
export async function cleanPhoto(db: SupabaseClient, { path, type }: StoredPhoto): Promise<Cleaned> {
  const images = db.storage.from('images');
  const r = stripPhotoLocation(await fetchPhoto(db, path));
  const copied = await images.copy(path, path, { destinationBucket: BACKUP_BUCKET });
  // 이미 백업이 있으면(중간에 끊겼다 다시 할 때) 그 첫 백업이 원본이다 — 덮어쓰지 않는다.
  if (copied.error && !/exists|duplicate/i.test(copied.error.message)) throw new Error(`백업 실패, 사진은 그대로입니다 (${copied.error.message})`);
  const put = await images.upload(path, new Blob([r.bytes], { type }), { upsert: true, cacheControl: '3600' });
  if (put.error) throw new Error(`바꾸지 못했습니다 (${put.error.message})`);
  return { path, print: await digest(r.bytes) };
}

/** 공개 주소가 새 파일을 줄 때까지 쉬어 가며 대조한다. 끝까지 옛 사본이 나오는 것만 돌려준다. */
export async function waitUntilPublic(db: SupabaseClient, cleaned: Cleaned[], onLeft: (left: number) => void, rounds = 7): Promise<Cleaned[]> {
  let left = cleaned;
  for (let i = 0; i < rounds && left.length; i++) {
    if (i) await new Promise(done => setTimeout(done, 20000));
    const old: Cleaned[] = [];
    await each(left, 6, async c => {
      const now = await fetchPhoto(db, c.path, true).then(digest).catch(() => '');
      if (now !== c.print) old.push(c);
    });
    left = old;
    onLeft(left.length);
  }
  return left;
}

/** 몇 개씩 나눠 처리하고 하나 끝날 때마다 알린다. */
export async function each<T>(items: T[], workers: number, run: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: workers }, async () => { for (let x = queue.shift(); x !== undefined; x = queue.shift()) await run(x); }));
}
