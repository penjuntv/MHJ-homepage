'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase-browser';
import {
  buildTodos, groupSources, hasPreviousPeriod, nzToday, splitDaily,
  type Compared, type DailyRow, type DayPoint, type Period, type SourceGroup, type SourceRow, type Todo,
} from '@/lib/desk-dashboard';
import VisitsChart, { monthDay } from './_components/VisitsChart';
import s from './desk.module.css';

const PERIODS: Period[] = [7, 30, 90];

interface TopPost { slug: string; title: string; views: number; id: number | null }
interface RecentPost { id: number; title: string; date: string; created_at: string; published: boolean; publish_at: string | null }

/** 기간에 따라 바뀌는 숫자. null = 불러오지 못함(0 과 구별해 '—' 로 보인다). */
interface PeriodData {
  days: Period;
  visits: Compared | null;
  search: Compared | null;
  sources: SourceGroup[] | null;
  daily: DayPoint[] | null;
  posts: Compared | null;
  newSubscribers: number | null;
  top: TopPost[] | null;
}
interface DeskData { subscribers: number | null; recent: RecentPost[] | null; todos: Todo[] }

async function loadPeriod(days: Period): Promise<{ data: PeriodData; failed: boolean }> {
  const now = new Date();
  const today = nzToday(now);
  const ago = (n: number) => new Date(now.getTime() - n * 86400000).toISOString();
  const compare = hasPreviousPeriod(days, today);
  const posts = () => supabase.from('blogs').select('id', { count: 'exact', head: true }).eq('published', true)
    .or(`publish_at.is.null,publish_at.lte.${now.toISOString()}`);

  const [cur, both, daily, postsNow, postsBefore, subs, content] = await Promise.all([
    supabase.rpc('mhj_traffic_by_source', { days }),
    compare ? supabase.rpc('mhj_traffic_by_source', { days: days * 2 }) : null,
    // 하루 더 — 집계는 지금부터 24시간씩 거슬러 가서 첫날이 반쪽이다
    supabase.rpc('mhj_daily_pageviews', { days: (compare ? days * 2 : days) + 1 }),
    posts().gt('created_at', ago(days)).lte('created_at', now.toISOString()),
    posts().gt('created_at', ago(days * 2)).lte('created_at', ago(days)),
    supabase.from('subscribers').select('id', { count: 'exact', head: true }).eq('active', true).gt('subscribed_at', ago(days)),
    supabase.rpc('mhj_content_engagement', { days, lim: 5 }),
  ]);

  const grouped = cur.error || both?.error
    ? null
    : groupSources((cur.data ?? []) as SourceRow[], both ? ((both.data ?? []) as SourceRow[]) : null);

  let top: TopPost[] | null = null;
  let titlesFailed = false;
  if (!content.error) {
    const rows = ((content.data ?? []) as { blog_slug: string; pageviews: number | string }[]).filter((r) => Number(r.pageviews) > 0);
    const titles = rows.length
      ? await supabase.from('blogs').select('id, slug, title').in('slug', rows.map((r) => r.blog_slug))
      : { data: [], error: null };
    titlesFailed = !!titles.error;
    const bySlug = new Map((titles.data ?? []).map((b) => [b.slug as string, b]));
    top = rows.map((r) => {
      const b = bySlug.get(r.blog_slug);
      return { slug: r.blog_slug, views: Number(r.pageviews), title: b?.title ?? r.blog_slug, id: b?.id ?? null };
    });
  }

  return {
    data: {
      days,
      visits: grouped?.total ?? null,
      search: grouped?.search ?? null,
      sources: grouped?.rows ?? null,
      daily: daily.error ? null : splitDaily((daily.data ?? []) as DailyRow[], days, today, compare),
      posts: postsNow.error || postsBefore.error ? null : { current: postsNow.count ?? 0, previous: postsBefore.count ?? 0 },
      newSubscribers: subs.error ? null : subs.count ?? 0,
      top,
    },
    failed: !!(cur.error || both?.error || daily.error || postsNow.error || postsBefore.error || subs.error || content.error || titlesFailed),
  };
}

async function loadDesk(): Promise<{ data: DeskData; failed: boolean }> {
  const [subs, recent, comments, drafts, letters, magazines] = await Promise.all([
    supabase.from('subscribers').select('id', { count: 'exact', head: true }).eq('active', true),
    supabase.from('blogs').select('id, title, date, created_at, published, publish_at').order('created_at', { ascending: false }).limit(5),
    supabase.from('comments').select('id', { count: 'exact', head: true }).eq('approved', false),
    supabase.from('blogs').select('id', { count: 'exact', head: true }).eq('published', false),
    supabase.from('newsletters').select('status').in('status', ['draft', 'failed']),
    supabase.from('magazines').select('id, title, published'),
  ]);
  return {
    data: {
      subscribers: subs.error ? null : subs.count ?? 0,
      recent: recent.error ? null : ((recent.data ?? []) as RecentPost[]),
      todos: buildTodos({
        pendingComments: comments.count ?? 0,
        draftPosts: drafts.count ?? 0,
        newsletters: letters.data ?? [],
        magazines: magazines.data ?? [],
      }),
    },
    failed: [subs, recent, comments, drafts, letters, magazines].some((r) => r.error),
  };
}

const num = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('ko-KR'));

/** blogs.date 는 '2027.01.01.' 꼴의 글자다. */
function postDate(p: RecentPost): string {
  const m = p.date.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  const day = m ? monthDay(`${m[1]}-${m[2]}-${m[3]}`) : p.date;
  if (!p.published) return `비공개 · ${day}`;
  if (p.publish_at && new Date(p.publish_at) > new Date()) return `예약 · ${day}`;
  return day;
}

export default function AdminDashboard() {
  const [days, setDays] = useState<Period>(30);
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState<PeriodData | null>(null);
  const [desk, setDesk] = useState<DeskData | null>(null);
  const [periodFailed, setPeriodFailed] = useState(false);
  const [deskFailed, setDeskFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadPeriod(days)
      .then((r) => { if (!cancelled) { setPeriod(r.data); setPeriodFailed(r.failed); } })
      .catch(() => { if (!cancelled) setPeriodFailed(true); });
    return () => { cancelled = true; };
  }, [days, attempt]);

  useEffect(() => {
    let cancelled = false;
    loadDesk()
      .then((r) => { if (!cancelled) { setDesk(r.data); setDeskFailed(r.failed); } })
      .catch(() => { if (!cancelled) setDeskFailed(true); });
    return () => { cancelled = true; };
  }, [attempt]);

  const failed = periodFailed || deskFailed;
  // 기간을 바꾸는 동안 앞 기간 숫자를 흐리게 남겨 둔다. 글자(이전 30일)는 그 숫자의 기간을 따른다.
  const stale = !!period && period.days !== days;
  const shown = period?.days ?? days;
  const before = (c: Compared | null | undefined) =>
    !c ? '—' : c.previous === null ? '비교할 이전 기록 없음' : `이전 ${shown}일 ${num(c.previous)}`;
  const maxSource = Math.max(1, ...(period?.sources ?? []).map((r) => r.current));
  const fallback = (loaded: boolean, empty: string) => (loaded ? empty : failed ? '불러오지 못했습니다' : '불러오는 중');
  const dim = stale ? ` ${s.stale}` : '';

  return (
    <div className={s.page}>
      <header className={s.header}>
        <h1>대시보드</h1>
        <div className={s.periods} role="group" aria-label="기간">
          {PERIODS.map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{d}일</button>
          ))}
        </div>
        <Link href="/mhj-desk/blogs/new" className={s.primary}>새 저널 쓰기</Link>
      </header>

      {failed && (
        <div className={s.notice} role="alert">
          <strong>일부 내용을 불러오지 못했습니다</strong>
          <button type="button" onClick={() => { setPeriodFailed(false); setDeskFailed(false); setAttempt((n) => n + 1); }}>다시 불러오기</button>
        </div>
      )}

      {desk && desk.todos.length > 0 && (
        <section className={s.notice} aria-labelledby="desk-todo">
          <h2 id="desk-todo">확인할 것 {desk.todos.length}</h2>
          <ul>
            {desk.todos.map((t) => (
              <li key={t.key}><span>{t.text}</span><Link href={t.href}>{t.action}</Link></li>
            ))}
          </ul>
        </section>
      )}

      <dl className={`${s.card} ${s.kpis}${dim}`} aria-busy={stale || !period}>
        <div><dt>방문</dt><dd className={s.value}>{num(period?.visits?.current)}</dd><dd>{before(period?.visits)}</dd></div>
        <div><dt>검색으로 온 방문</dt><dd className={s.value}>{num(period?.search?.current)}</dd><dd>{before(period?.search)}</dd></div>
        <div><dt>새 저널</dt><dd className={s.value}>{num(period?.posts?.current)}</dd><dd>{before(period?.posts)}</dd></div>
        <div><dt>구독자</dt><dd className={s.value}>{num(desk?.subscribers)}</dd><dd>{shown}일간 새 구독 {num(period?.newSubscribers)}</dd></div>
      </dl>

      <div className={`${s.middle}${dim}`}>
        <section className={`${s.card} ${s.panel}`}>
          <div className={s.panelHead}>
            <h2>일별 방문</h2>
            <span className={s.keyNow}>최근 {shown}일</span>
            {period?.daily?.[0].previous != null && <span className={s.keyBefore}>이전 {shown}일</span>}
          </div>
          {period?.daily ? <VisitsChart points={period.daily} /> : <p className={s.empty}>{fallback(false, '')}</p>}
        </section>

        <section className={`${s.card} ${s.panel}`}>
          <div className={s.panelHead}>
            <h2>어디서 왔나</h2>
            <Link href="/mhj-desk/insights">트래픽 전체</Link>
          </div>
          {period?.sources?.length ? (
            <ul className={s.sources}>
              {period.sources.map((r) => (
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
          ) : <p className={s.empty}>{fallback(!!period?.sources, '이 기간에 방문이 없습니다')}</p>}
        </section>
      </div>

      <div className={s.bottom}>
        <section className={`${s.card} ${s.panel}${dim}`}>
          <div className={s.panelHead}><h2>많이 읽은 글</h2><span>최근 {shown}일</span></div>
          {period?.top?.length ? (
            <ol className={s.posts}>
              {period.top.map((p) => (
                <li key={p.slug}>
                  <Link href={p.id ? `/mhj-desk/blogs/${p.id}/edit` : `/blog/${p.slug}`}>
                    <span className={s.title} title={p.title}>{p.title}</span><strong>{num(p.views)}</strong>
                  </Link>
                </li>
              ))}
            </ol>
          ) : <p className={s.empty}>{fallback(!!period?.top, '이 기간에 읽은 글이 없습니다')}</p>}
        </section>

        <section className={`${s.card} ${s.panel}`}>
          <div className={s.panelHead}><h2>최근 저널</h2><Link href="/mhj-desk/blogs">저널 전체</Link></div>
          {desk?.recent?.length ? (
            <ol className={s.posts}>
              {desk.recent.map((p) => (
                <li key={p.id}>
                  <Link href={`/mhj-desk/blogs/${p.id}/edit`}>
                    <span className={s.title} title={p.title}>{p.title}</span><span className={s.date}>{postDate(p)}</span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : <p className={s.empty}>{fallback(!!desk?.recent, '아직 저널이 없습니다')}</p>}
        </section>
      </div>
    </div>
  );
}
