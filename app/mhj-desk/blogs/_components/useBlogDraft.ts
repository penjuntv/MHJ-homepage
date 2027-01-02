'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { draftPrefix, findDrafts, type StoredDraft } from '@/lib/blog-editor';

/**
 * 글 임시저장 — 이 기기(localStorage)에 남아 탭을 닫아도 살아 있다.
 *
 * 매거진 기사(magazines/[id]/page.tsx)도 같이 쓴다 — 그때 postId 는 'mag-<호>-<기사>' 다.
 * · 바뀐 내용이 있을 때만 5초마다, 그리고 화면을 벗어날 때 저장한다.
 * · 남은 임시저장을 복원할지 고르기 전에는 아무것도 쓰거나 지우지 않는다.
 * · 화면마다 칸이 따로고, 열려 있는 동안 Web Lock 을 쥔다 — 다른 탭에서 쓰는 중인 글을 "남은 글" 로 보지 않게.
 */
export function useBlogDraft<T extends object>({ postId, base, state }: {
  postId: number | string;
  /** 글을 열었을 때의 updated_at — 그 뒤 다른 곳에서 고쳤는지 가린다 */
  base: string | null;
  state: T;
}) {
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);

  const [openedAs] = useState(() => JSON.stringify(state));
  const [key] = useState(() => `${draftPrefix(postId)}${crypto.randomUUID()}`);
  const [waiting, setWaiting] = useState<StoredDraft<T>[]>([]);
  const [saved, setSaved] = useState<{ at: string; ok: boolean } | null>(null);

  const holdRef = useRef(true);              // 남은 글을 확인하고 고를 때까지 true
  const doneRef = useRef(false);             // 서버에 저장을 마쳤다
  const writtenRef = useRef<string | null>(null);
  const adoptedRef = useRef<string | null>(null); // 복원한 원본 칸 — 내 칸에 옮겨 적은 뒤에 지운다

  const save = useCallback(() => {
    if (holdRef.current || doneRef.current) return;
    const now = JSON.stringify(stateRef.current);
    if (now === writtenRef.current) return;
    try {
      if (now === openedAs) {
        if (writtenRef.current === null) return;
        localStorage.removeItem(key);
        writtenRef.current = null;
        setSaved(null);
        return;
      }
      localStorage.setItem(key, `{"savedAt":${Date.now()},"base":${JSON.stringify(base)},"state":${now}}`);
      writtenRef.current = now;
      if (adoptedRef.current) { localStorage.removeItem(adoptedRef.current); adoptedRef.current = null; }
      setSaved({ at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), ok: true });
    } catch {
      setSaved({ at: '', ok: false }); // 저장 공간이 없거나 막힌 브라우저
    }
  }, [base, key, openedAs]);

  useEffect(() => {
    let cancelled = false;
    let release = () => {};
    const closed = new Promise<void>((r) => { release = r; });
    navigator.locks?.request(key, () => closed).catch(() => {});

    (async () => {
      const inUse = new Set<string>();
      try { for (const l of (await navigator.locks?.query())?.held ?? []) if (l.name) inUse.add(l.name); } catch { /* 지원 안 함 */ }
      if (cancelled) return;
      try {
        // 2027-01-02 이전에는 탭 안(sessionStorage)에만 남겼다 — 배포 순간 쓰던 글을 이어받는다.
        const legacy = sessionStorage.getItem(`blog-draft-${postId}`);
        if (legacy) {
          localStorage.setItem(`${draftPrefix(postId)}legacy`, JSON.stringify({ savedAt: Date.now(), base, state: JSON.parse(legacy) }));
          sessionStorage.removeItem(`blog-draft-${postId}`);
        }
      } catch { /* 손상됐거나 저장 공간을 못 쓰는 환경 */ }
      try {
        const { drafts, junk } = findDrafts<T>(Object.entries(localStorage), postId, inUse, openedAs);
        junk.forEach((k) => localStorage.removeItem(k));
        setWaiting(drafts);
        holdRef.current = drafts.length > 0;
      } catch { holdRef.current = false; }
    })();

    const id = setInterval(save, 5_000);
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      cancelled = true;
      save();
      release();
      clearInterval(id);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
    };
  }, [base, key, openedAs, postId, save]);

  const isDirty = useCallback(
    () => !holdRef.current && !doneRef.current && JSON.stringify(stateRef.current) !== openedAs,
    [openedAs],
  );

  return {
    /** 먼저 고를 임시저장. 없으면 null */
    pending: waiting[0] ?? null,
    saved,
    save,
    isDirty,
    /** pending 을 화면에 옮긴 뒤 부른다 */
    accept() { adoptedRef.current = waiting[0]?.key ?? null; holdRef.current = false; setWaiting([]); },
    discard() {
      try { if (waiting[0]) localStorage.removeItem(waiting[0].key); } catch { /* 무시 */ }
      holdRef.current = waiting.length > 1;
      setWaiting(waiting.slice(1));
    },
    /** 서버에 저장을 마쳤다 — 임시저장을 지우고 더 쓰지 않는다 */
    finish() {
      doneRef.current = true;
      try { [key, adoptedRef.current].forEach((k) => k && localStorage.removeItem(k)); } catch { /* 무시 */ }
    },
  };
}
