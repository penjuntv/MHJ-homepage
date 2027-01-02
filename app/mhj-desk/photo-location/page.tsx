'use client';

// 이미 올린 사진의 촬영 위치 지우기 (2027-01-02). 한 번 쓰는 화면 — 정리와 확인이 끝나면 지운다.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase-browser';
import { cleanPhoto, each, fetchPhoto, hasLocation, listPhotos, waitUntilPublic, type Cleaned, type StoredPhoto } from '@/lib/photo-cleanup';
import s from '../desk.module.css';

type Phase = 'idle' | 'scanning' | 'scanned' | 'cleaning' | 'checking' | 'done';
type Failure = { path: string; why: string };
const reason = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류');

export default function PhotoLocationPage() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [found, setFound] = useState<StoredPhoto[]>([]);
  /** 지우는 데 성공한 수 */
  const [cleanedCount, setCleanedCount] = useState(0);
  /** 검사하지 못한 사진은 지운 뒤에도 남겨 보여 준다 — 위치가 남아 있을 수 있다 */
  const [unscanned, setUnscanned] = useState<Failure[]>([]);
  const [failed, setFailed] = useState<Failure[]>([]);
  const busy = phase === 'scanning' || phase === 'cleaning' || phase === 'checking';
  const problems = [...failed, ...unscanned];

  useEffect(() => {
    if (!busy) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [busy]);

  async function scan() {
    setPhase('scanning'); setDone(0); setTotal(0); setFound([]); setFailed([]); setUnscanned([]);
    try {
      const all = await listPhotos(supabase);
      setTotal(all.length);
      const hits: StoredPhoto[] = [], errors: Failure[] = [];
      await each(all, 6, async photo => {
        try {
          if (hasLocation(await fetchPhoto(supabase, photo.path, true))) hits.push(photo);
        } catch (e) { errors.push({ path: photo.path, why: `검사하지 못했습니다. ${reason(e)}` }); }
        setDone(n => n + 1);
      });
      setFound(hits); setUnscanned(errors); setPhase('scanned');
    } catch (e) {
      setFailed([{ path: '사진 목록', why: reason(e) }]);
      setPhase('idle');
    }
  }

  async function clean() {
    if (!confirm(`사진 ${found.length}장의 원본을 비공개로 백업한 뒤 촬영 위치를 지웁니다. 사진 주소와 화질은 그대로입니다. 시작할까요?`)) return;
    setPhase('cleaning'); setDone(0); setTotal(found.length); setFailed([]);
    const errors: Failure[] = [], cleaned: Cleaned[] = [];
    await each(found, 3, async photo => {
      try { cleaned.push(await cleanPhoto(supabase, photo)); } catch (e) { errors.push({ path: photo.path, why: reason(e) }); }
      setDone(n => n + 1);
    });
    setCleanedCount(cleaned.length); setDone(0); setTotal(cleaned.length); setPhase('checking');
    const old = await waitUntilPublic(supabase, cleaned, left => setDone(cleaned.length - left));
    setFailed([...errors, ...old.map(c => ({ path: c.path, why: '바꿨지만 공개 주소에서는 아직 옛 사본이 나옵니다. 한 시간 뒤 다시 검사해 주세요.' }))]);
    setPhase('done');
  }

  return (
    <div className={s.page}>
      <header className={s.header}>
        <h1>사진 위치 정보 지우기</h1>
        {phase === 'idle' && <button type="button" className={s.primary} onClick={scan}>검사하기</button>}
        {(phase === 'scanned' || phase === 'done') && <button type="button" className={s.more} onClick={scan}>다시 검사</button>}
        {phase === 'scanned' && found.length > 0 && <button type="button" className={s.primary} onClick={clean}>백업하고 지우기</button>}
      </header>
      <section className={`${s.card} ${s.panel}`} aria-live="polite">
        {phase === 'idle' && <p>공개 저장소의 사진에서 촬영 위치가 남은 것을 찾습니다. 검사만으로는 아무것도 바뀌지 않습니다. 사진을 많이 내려받으니 와이파이에서 해 주세요.</p>}
        {busy && <p>{{ scanning: '검사하는 중', cleaning: '지우는 중', checking: '공개 주소에서 확인하는 중(몇 분 걸릴 수 있습니다)' }[phase as 'scanning' | 'cleaning' | 'checking']} {total ? `${done} / ${total}` : ''} · 끝날 때까지 이 창을 닫지 마세요.</p>}
        {phase === 'scanned' && <p>사진 {total}장 중 <strong>{found.length}장</strong>에 촬영 위치가 있습니다.</p>}
        {phase === 'done' && <p><strong>{cleanedCount}장</strong>의 촬영 위치를 지웠습니다.{problems.length > 0 && ' 아래 사진은 "다시 검사"로 한 번 더 확인해 주세요.'}</p>}
        {problems.length > 0 && !busy && (
          <ul role="alert">{problems.slice(0, 20).map(f => <li key={f.path}>{f.path}: {f.why}</li>)}{problems.length > 20 && <li>그 밖에 {problems.length - 20}장</li>}</ul>
        )}
      </section>
    </div>
  );
}
