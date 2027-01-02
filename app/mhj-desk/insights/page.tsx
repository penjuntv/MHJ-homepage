'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase-browser';
import { readOptOutState, setOperatorOptOut } from '@/lib/first-party';
import {
  formatDuration, groupSources, hasPreviousPeriod, isSitePath, listSources, nzToday, otherPages, splitDaily, totalOf,
  type Compared, type DailyRow, type DayPoint, type Period, type SourceGroup, type SourceRow,
} from '@/lib/desk-dashboard';
import VisitsChart from '../_components/VisitsChart';
import { PeriodSwitch, num, previousText } from '../_components/PeriodParts';
import s from '../desk.module.css';

interface SourcePvRow extends SourceRow { pageviews: number | string }
interface DailyPvRow extends DailyRow { pageviews: number | string }
interface PageRow { path: string; pageviews: number | string; avg_engagement_ms: number | string | null }
interface ContentRow { blog_slug: string; pageviews: number | string; avg_engagement_ms: number | string | null; read_complete: number | string }
interface PostRow extends ContentRow { id: number | null; title: string }

/** null = 불러오지 못함. */
interface Traffic {
  days: Period;
  visits: Compared | null;
  pageviews: Compared | null;
  search: Compared | null;
  finished: Compared | null;
  sources: SourceGroup[] | null;
  daily: DayPoint[] | null;
  posts: PostRow[] | null;
  pages: PageRow[] | null;
}

const ALL = 1000;      // 글·페이지 수보다 넉넉한 값(합계를 내려면 전부 필요하다)
const MAX_POSTS = 15;
const SHORT = 5;
const SHORT_SOURCES = 6;

const PAGE_LABELS: Record<string, string> = {
  '/': '첫 화면', '/blog': '저널 목록', '/about': '소개', '/magazine': '매거진 목록', '/gallery': '갤러리', '/storypress': 'StoryPress',
};

const pageLabel = (path: string) => (Object.hasOwn(PAGE_LABELS, path) ? PAGE_LABELS[path] : path);

async function loadTraffic(days: Period): Promise<{ data: Traffic; failed: boolean }> {
  const today = nzToday();
  const compare = hasPreviousPeriod(days, today);
  const [cur, both, daily, pages, content, contentBoth] = await Promise.all([
    supabase.rpc('mhj_traffic_by_source', { days }),
    compare ? supabase.rpc('mhj_traffic_by_source', { days: days * 2 }) : null,
    // 하루 더 — 집계는 지금부터 24시간씩 거슬러 가서 첫날이 반쪽이다
    supabase.rpc('mhj_daily_pageviews', { days: (compare ? days * 2 : days) + 1 }),
    supabase.rpc('mhj_top_pages', { days, lim: ALL }),
    supabase.rpc('mhj_content_engagement', { days, lim: ALL }),
    compare ? supabase.rpc('mhj_content_engagement', { days: days * 2, lim: ALL }) : null,
  ]);

  const sourceOk = !cur.error && !both?.error;
  const contentOk = !content.error && !contentBoth?.error;
  const now = (cur.data ?? []) as SourcePvRow[];
  const all = both ? ((both.data ?? []) as SourcePvRow[]) : null;
  const outside = (rows: SourcePvRow[]) => rows.filter((r) => r.medium !== 'internal');
  const grouped = sourceOk ? groupSources(now, all) : null;

  const slugs = ((content.data ?? []) as ContentRow[]).map((r) => r.blog_slug);

  let posts: PostRow[] | null = null;
  let titlesFailed = false;
  if (!content.error) {
    const rows = ((content.data ?? []) as ContentRow[]).filter((r) => Number(r.pageviews) > 0).slice(0, MAX_POSTS);
    const titles = rows.length
      ? await supabase.from('blogs').select('id, slug, title').in('slug', rows.map((r) => r.blog_slug))
      : { data: [], error: null };
    titlesFailed = !!titles.error;
    const bySlug = new Map((titles.data ?? []).map((b) => [b.slug as string, b]));
    posts = rows.map((r) => {
      const b = bySlug.get(r.blog_slug);
      return { ...r, id: b?.id ?? null, title: b?.title ?? r.blog_slug };
    });
  }

  return {
    data: {
      days,
      visits: grouped?.total ?? null,
      pageviews: sourceOk ? totalOf(outside(now), all && outside(all), (r) => r.pageviews) : null,
      search: grouped?.search ?? null,
      finished: contentOk
        ? totalOf((content.data ?? []) as ContentRow[], contentBoth ? ((contentBoth.data ?? []) as ContentRow[]) : null, (r) => r.read_complete)
        : null,
      sources: sourceOk ? listSources(now, all) : null,
      daily: daily.error ? null : splitDaily(
        ((daily.data ?? []) as DailyPvRow[]).map((r) => ({ day: r.day, sessions: r.pageviews })), days, today, compare,
      ),
      posts,
      // 글 집계가 없으면 글과 다른 페이지를 가를 수 없다
      pages: pages.error || content.error ? null : otherPages((pages.data ?? []) as PageRow[], slugs).slice(0, MAX_POSTS),
    },
    failed: !sourceOk || !contentOk || !!daily.error || !!pages.error || titlesFailed,
  };
}

/** 접힌 목록을 펴는 버튼. 접힌 줄이 없으면 그리지 않는다. */
function More({ total, short, open, onToggle, unit, what }: { total: number; short: number; open: boolean; onToggle: () => void; unit: string; what: string }) {
  if (total <= short) return null;
  return (
    <button type="button" className={s.more} aria-expanded={open} aria-label={`${what} ${open ? '접기' : `${total}${unit} 모두 보기`}`} onClick={onToggle}>
      {open ? '접기' : `${total}${unit} 모두 보기`}
    </button>
  );
}

/**
 * 이 브라우저가 1st-party 분석 수집에서 빠져 있는지 보여 주고 끄고 켠다(2026-09-20).
 * 설정은 이 브라우저에만 남는다. 과거 기록은 바뀌지 않는다.
 */
function OptOutLine() {
  const [excluded, setExcluded] = useState<boolean | null>(null);
  useEffect(() => { setExcluded(readOptOutState() === 'admin'); }, []);
  if (excluded === null) return null;
  return (
    <span>
      이 브라우저의 방문은 집계에 {excluded ? '들어가지 않습니다' : '들어갑니다'}{' '}
      <button type="button" onClick={() => { setOperatorOptOut(!excluded); setExcluded(!excluded); }}>
        {excluded ? '다시 포함' : '이 브라우저 제외'}
      </button>
    </span>
  );
}

export default function InsightsPage() {
  const [days, setDays] = useState<Period>(30);
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<Traffic | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState({ sources: false, posts: false, pages: false });
  const toggle = (key: keyof typeof open) => setOpen((o) => ({ ...o, [key]: !o[key] }));

  useEffect(() => {
    let cancelled = false;
    loadTraffic(days)
      .then((r) => { if (!cancelled) { setData(r.data); setFailed(r.failed); } })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [days, attempt]);

  // 기간을 바꾸는 동안 앞 기간 숫자를 흐리게 남겨 둔다. 글자(이전 30일)는 그 숫자의 기간을 따른다.
  const stale = !!data && data.days !== days;
  const shown = data?.days ?? days;
  const dim = stale ? ` ${s.stale}` : '';
  const maxSource = Math.max(1, ...(data?.sources ?? []).map((r) => r.current));
  const fallback = (loaded: boolean, empty: string) => (loaded ? empty : failed ? '불러오지 못했습니다' : '불러오는 중');

  return (
    <div className={s.page}>
      <header className={s.header}>
        <h1>트래픽</h1>
        <PeriodSwitch days={days} onChange={setDays} />
      </header>

      {failed && (
        <div className={s.notice} role="alert">
          <strong>일부 내용을 불러오지 못했습니다</strong>
          <button type="button" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>다시 불러오기</button>
        </div>
      )}

      <dl className={`${s.card} ${s.kpis}${dim}`} aria-busy={stale || !data}>
        <div><dt>방문</dt><dd className={s.value}>{num(data?.visits?.current)}</dd><dd>{previousText(data?.visits, shown)}</dd></div>
        <div><dt>페이지뷰</dt><dd className={s.value}>{num(data?.pageviews?.current)}</dd><dd>{previousText(data?.pageviews, shown)}</dd></div>
        <div><dt>검색으로 온 방문</dt><dd className={s.value}>{num(data?.search?.current)}</dd><dd>{previousText(data?.search, shown)}</dd></div>
        <div><dt>글을 끝까지 내린 횟수</dt><dd className={s.value}>{num(data?.finished?.current)}</dd><dd>{previousText(data?.finished, shown)}</dd></div>
      </dl>

      <div className={`${s.middle}${dim}`}>
        <section className={`${s.card} ${s.panel}`}>
          <div className={s.panelHead}>
            <h2>일별 페이지뷰</h2>
            <span className={s.keyNow}>최근 {shown}일</span>
            {data?.daily?.[0].previous != null && <span className={s.keyBefore}>이전 {shown}일</span>}
          </div>
          {data?.daily ? <VisitsChart points={data.daily} unit="페이지뷰" /> : <p className={s.empty}>{fallback(false, '')}</p>}
        </section>

        <section className={`${s.card} ${s.panel}`}>
          <div className={s.panelHead}>
            <h2>어디서 왔나</h2>
            <More what="유입 경로" unit="곳" total={data?.sources?.length ?? 0} short={SHORT_SOURCES} open={open.sources} onToggle={() => toggle('sources')} />
          </div>
          {data?.sources?.length ? (
            <ul className={s.sources}>
              {data.sources.slice(0, open.sources ? undefined : SHORT_SOURCES).map((r) => (
                <li key={r.key}>
                  <div className={s.sourceRow}>
                    <span>{r.label}</span>
                    <strong>{num(r.current)}</strong>
                    {r.previous !== null && <span className={s.before}>이전 {num(r.previous)}</span>}
                  </div>
                  <div className={`${s.bar}${r.key === 'direct' ? ` ${s.barUnknown}` : ''}`} style={{ width: `${(r.current / maxSource) * 100}%` }} />
                </li>
              ))}
            </ul>
          ) : <p className={s.empty}>{fallback(!!data?.sources, '이 기간에 방문이 없습니다')}</p>}
        </section>
      </div>

      <div className={`${s.bottom} ${s.bottomWide}${dim}`}>
        <section className={`${s.card} ${s.panel}`}>
          <div className={s.panelHead}>
            <h2>글별 읽기</h2>
            <More what="글" unit="편" total={data?.posts?.length ?? 0} short={SHORT} open={open.posts} onToggle={() => toggle('posts')} />
          </div>
          {data?.posts?.length ? (
            <table className={s.table}>
              <thead><tr><th scope="col">글</th><th scope="col">조회</th><th scope="col">평균 체류</th><th scope="col">끝까지</th></tr></thead>
              <tbody>
                {data.posts.slice(0, open.posts ? undefined : SHORT).map((p) => (
                  <tr key={p.blog_slug}>
                    <td><Link href={p.id ? `/mhj-desk/blogs/${p.id}/edit` : `/blog/${p.blog_slug}`} title={p.title}>{p.title}</Link></td>
                    <td><strong>{num(Number(p.pageviews))}</strong></td>
                    <td>{formatDuration(p.avg_engagement_ms)}</td>
                    <td>{num(Number(p.read_complete))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className={s.empty}>{fallback(!!data?.posts, '이 기간에 읽은 글이 없습니다')}</p>}
        </section>

        <section className={`${s.card} ${s.panel}`}>
          <div className={s.panelHead}>
            <h2>글 말고 다른 페이지</h2>
            <More what="다른 페이지" unit="곳" total={data?.pages?.length ?? 0} short={SHORT} open={open.pages} onToggle={() => toggle('pages')} />
          </div>
          {data?.pages?.length ? (
            <table className={`${s.table} ${s.tableShort}`}>
              <thead><tr><th scope="col">페이지</th><th scope="col">조회</th><th scope="col">평균 체류</th></tr></thead>
              <tbody>
                {data.pages.slice(0, open.pages ? undefined : SHORT).map((p) => (
                  <tr key={p.path}>
                    <td>
                      {isSitePath(p.path)
                        ? <a href={p.path} target="_blank" rel="noopener noreferrer" title={p.path}>{pageLabel(p.path)}</a>
                        : <span title={p.path}>{p.path}</span>}
                    </td>
                    <td><strong>{num(Number(p.pageviews))}</strong></td>
                    <td>{formatDuration(p.avg_engagement_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className={s.empty}>{fallback(!!data?.pages, '이 기간에 열린 페이지가 없습니다')}</p>}
        </section>
      </div>

      <footer className={s.note}>
        <OptOutLine />
        <details>
          <summary>숫자 읽는 법</summary>
          <p>
            사이트가 쿠키 없이 직접 모은 기록이고 날짜는 오클랜드 기준입니다. 페이지 하나만 열고 머문 흔적이 없는 직접 방문은 봇으로 보고 뺍니다.
            그래서 지금 읽고 있는 방문자는 페이지를 떠날 때까지 빠져 있을 수 있습니다. 남아 있는 봇은 &lsquo;직접 · 경로 불명&rsquo;에 섞입니다.
            검색어는 서치콘솔에서, 전체 채널은 GA4에서 볼 수 있습니다(왼쪽 메뉴 아래).
          </p>
        </details>
      </footer>
    </div>
  );
}
