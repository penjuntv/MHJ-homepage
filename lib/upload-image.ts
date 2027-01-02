import { supabase } from '@/lib/supabase-browser';
import { stripPhotoLocation } from '@/lib/photo-location';

/**
 * 관리자 화면에서 공개 저장소(images)에 올리는 유일한 통로. 사진의 촬영 위치를 지우고 올린다.
 * `supabase.storage.from('images').upload(` 를 직접 부르지 말 것 — scripts/qa/test-photo-location.mjs 가 막는다.
 * PDF·GIF 처럼 대상이 아닌 파일은 받은 그대로 올린다.
 */
export async function uploadImage(path: string, file: File | Blob, options?: { cacheControl?: string; upsert?: boolean }) {
  let body: Blob;
  try {
    const { bytes, gps, places } = stripPhotoLocation(new Uint8Array(await file.arrayBuffer()));
    body = gps || places ? new Blob([bytes], { type: file.type }) : file;
  } catch {
    return { data: null, error: { message: '사진을 읽지 못해 올리지 않았습니다. 다른 파일로 다시 해 주세요.' } };
  }
  return supabase.storage.from('images').upload(path, body, options);
}
