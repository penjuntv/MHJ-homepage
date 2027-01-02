'use client';

/**
 * 관련 글 선택 + 내부 링크 제안 — 한 패널이 두 일을 한다.
 *
 * 둘 다 "이 글과 가까운 발행 글" 목록이 필요하다. 목록을 한 번만 불러 점수를 매기고(lib/link-suggest.mjs),
 * 행마다 두 가지 행동을 준다:
 *   · 관련 글로 추가 → `related_slugs` — 글 끝 Read More 2칸에 이 순서로 먼저 나온다(2026-11-22 부터 2편까지).
 *   · 링크 복사     → 본문에 붙여넣을 <a> 한 줄(선택). 2026-11-22 부터 주간 점검은 Read More 칸도 링크로 센다 —
 *                     본문 끝에 Read More 줄을 따로 붙일 필요는 없다.
 *
 * ⚠️ 본문을 대신 고치지 않는다 — 추천만 한다(.claude/skills/internal-link-suggester/SKILL.md Gotchas).
 */

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase-browser';
import { toast } from 'sonner';
import { X, ArrowUp } from 'lucide-react';
import { suggestLinks, bodyLinkHtml } from '@/lib/link-suggest.mjs';
import { SITE_URL } from '@/lib/seo';
import { READ_MORE_SLOTS } from '@/lib/read-more-picks.mjs';
import s from './editor.module.css';

interface Candidate {
  slug: string;
  title: string;
  category: string;
  tags: string[] | null;
  date: string;
  view_count: number | null;
  created_at: string | null;
  carousel_series_name: string | null;
}

interface Props {
  current: { slug: string; title: string; meta_description: string; category: string; tags: string[]; carousel_series_name: string | null };
  selected: string[];
  onChange: (slugs: string[]) => void;
}

export default function RelatedSuggestions({ current, selected, onChange }: Props) {
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('blogs')
        .select('slug, title, category, tags, date, view_count, created_at, carousel_series_name')
        .eq('published', true)
        // 예약발행 글은 아직 공개 페이지에 없다 — 여기서 고르면 상세 페이지가 조용히 빼 버린다(CLAUDE.md 3).
        .or(`publish_at.is.null,publish_at.lte.${new Date().toISOString()}`)
        .order('created_at', { ascending: false });
      if (cancelled) return;
      if (error) { console.error('RelatedSuggestions:', error.message); setFailed(true); setCandidates([]); return; }
      setCandidates((data ?? []) as Candidate[]);
    })();
    return () => { cancelled = true; };
  }, []);

  // 제목·본문이 바뀔 때마다 점수를 다시 매긴다. 84편 규모라 클라이언트 계산으로 충분하다.
  const ranked = useMemo(
    () => (candidates ? suggestLinks(current, candidates, 8) : []),
    [candidates, current],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ranked;
    return (candidates ?? [])
      .filter((c) => c.slug !== current.slug && c.title.toLowerCase().includes(q))
      .slice(0, 8)
      .map((c) => ({ ...c, score: 0, reasons: [] as string[] }));
  }, [search, ranked, candidates, current.slug]);

  const bySlug = useMemo(() => new Map((candidates ?? []).map((c) => [c.slug, c])), [candidates]);

  const add = (slug: string) => {
    if (selected.includes(slug)) return;
    if (selected.length >= READ_MORE_SLOTS) { toast.warning(`추천 글은 ${READ_MORE_SLOTS}편까지입니다. 하나를 빼고 고르세요.`); return; }
    onChange([...selected, slug]);
  };
  const remove = (slug: string) => onChange(selected.filter((s) => s !== slug));
  const moveUp = (i: number) => {
    if (i === 0) return;
    const next = [...selected];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(next);
  };
  const copyLink = async (c: { slug: string; title: string }) => {
    const html = bodyLinkHtml(c, SITE_URL);
    try {
      // text/html 이 있어야 본문 에디터(TipTap)가 링크로 붙인다 — text/plain 뿐이면 `<a href…>` 글자가 그대로 박힌다.
      // text/plain 은 손으로 쓰는 인포블록 HTML 칸용으로 같은 태그를 둔다.
      let wroteHtml = false;
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([html], { type: 'text/plain' }),
          })]);
          wroteHtml = true;
        } catch { /* text/html 쓰기를 막는 환경 — 아래 글자 복사로 */ }
      }
      if (!wroteHtml) await navigator.clipboard.writeText(html);
      toast.success('링크를 복사했습니다 — 본문에 붙이면 링크로 들어갑니다.');
    } catch {
      toast.error('클립보드 복사 실패 — 링크: /blog/' + c.slug);
    }
  };

  return (
    <>
      <div className={s.label}>
        <span>글 끝 추천 글 {selected.length}/{READ_MORE_SLOTS}</span>
        <button type="button" className={s.link} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? '닫기' : '고르기'}</button>
      </div>

      {selected.length === 0 && <p>비워 두면 같은 카테고리 글로 자동으로 채웁니다.</p>}
      <ul className={s.picked}>
        {selected.map((slug, i) => {
          // 후보 목록(발행 + 예약 통과)에 없으면 공개 페이지에서도 조용히 빠진다 —
          // 슬러그가 바뀌었거나 발행이 취소된 경우다. 저장 전에 눈에 띄어야 한다.
          const missing = candidates !== null && !failed && !bySlug.has(slug);
          const title = bySlug.get(slug)?.title ?? slug;
          return (
            <li key={slug}>
              <span>
                {title}
                {missing && <small className={s.attention}>발행되지 않았거나 주소가 바뀐 글입니다</small>}
                {!missing && i >= READ_MORE_SLOTS && <small className={s.attention}>{READ_MORE_SLOTS}편까지만 보입니다</small>}
              </span>
              {i > 0 && <button type="button" className={s.icon} onClick={() => moveUp(i)} aria-label={`${title} 위로`}><ArrowUp size={14} /></button>}
              <button type="button" className={s.icon} onClick={() => remove(slug)} aria-label={`${title} 빼기`}><X size={14} /></button>
            </li>
          );
        })}
      </ul>

      {open && (
        <div className={s.finder}>
          <input type="search" className={s.input} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="추천 글 찾기" placeholder="제목으로 찾기 (비우면 추천순)" />
          {candidates === null && <p>불러오는 중…</p>}
          {failed && <p className={s.attention}>글 목록을 불러오지 못했습니다.</p>}
          {candidates !== null && !failed && filtered.length === 0 && (
            <p>{search.trim() ? '찾는 글이 없습니다.' : '추천할 글이 없습니다. 제목과 카테고리를 채우면 나옵니다.'}</p>
          )}
          <ul className={s.picked}>
            {filtered.map((c) => (
              <li key={c.slug}>
                <span>{c.title}<small>{[c.category, ...c.reasons].join(' · ')}</small></span>
                <button type="button" className={s.link} onClick={() => copyLink(c)} aria-label={`${c.title} 본문용 링크 복사`}>링크 복사</button>
                <button type="button" className={s.link} onClick={() => add(c.slug)} disabled={selected.includes(c.slug)} aria-label={`${c.title} 추천 글로 넣기`}>
                  {selected.includes(c.slug) ? '넣음' : '넣기'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
