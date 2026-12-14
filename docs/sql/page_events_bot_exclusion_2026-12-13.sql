-- ============================================================================
-- page_events 리포트에서 "봇으로 보이는 direct 세션" 제외 — 2026-12-13
-- 프로덕션 적용: 2026-12-13, 마이그레이션 `page_events_bot_like_session_exclusion`
--
-- 왜: 2026-10-26 주부터 direct 세션이 주 5~50 → 138~399 로 뛰었다. 거의 전부 해외(US·CN·HK·SG·BR…)
--     데스크탑, 세션당 페이지뷰 1개, URL 이 세션마다 다름 → 자바스크립트를 실행하는 자동 브라우저(크롤러).
--     UA 는 평범한 Chrome 이라 /api/track 의 isBot(UA) 을 통과한다. 수집 단계에서 확실히 가를 신호가 없어서
--     리포트(집계 RPC)에서 뺀다. 원본 행은 지우지 않는다(26개월 보관 규칙 그대로).
--
-- 규칙 (세션 단위, 리포트 기간 안의 이벤트로 판정):
--   ① 페이지뷰가 정확히 1개
--   ② 그 페이지뷰의 medium 이 direct (null 도 direct 로 본다 — mhj_traffic_by_source 와 같은 기준)
--   ③ engagement·scroll·read_complete·outbound·click 이벤트가 하나도 없음 (vitals 는 따지지 않는다)
--   → 세 조건을 모두 만족하면 그 세션의 이벤트 전부를 4개 리포트 RPC 에서 뺀다.
--
-- 한계 (docs/DB_SCHEMA.md §page_events 에도 적음):
--   - 창을 닫을 때 체류(engagement)·스크롤을 보내는 봇은 남는다(10/26 이후 해외 데스크탑 약 340세션).
--   - 1초 안에 나가고 스크롤도 안 한 실제 direct 방문자도 빠진다(10/26 이전 8주 NZ 31세션).
--   - 지금 사이트를 보고 있는 방문자는 떠나며 체류 이벤트를 보내기 전까지 잠시 빠진다.
--   - organic·social·email 등 direct 가 아닌 유입은 영향 없음.
-- ============================================================================

-- 1) 판정 함수 — 규칙의 단일 출처. 리포트 RPC(security definer, 소유자 postgres) 안에서만 부른다.
--    security invoker: 직접 호출하면 page_events 에 select 정책이 없어 빈 결과. 그래도 execute 는 회수한다.
create or replace function public.mhj_bot_like_sessions(since timestamptz)
returns table (session_id text)
language sql
stable
set search_path = public
as $$
  select e.session_id
  from public.page_events e
  where e.created_at >= since
    and e.session_id is not null
  group by e.session_id
  having count(*) filter (where e.event_type = 'pageview') = 1
     and bool_and(e.event_type <> 'pageview' or coalesce(e.medium, 'direct') = 'direct')
     and not bool_or(e.event_type in ('engagement', 'scroll', 'read_complete', 'outbound', 'click'));
$$;

revoke execute on function public.mhj_bot_like_sessions(timestamptz) from public;
revoke execute on function public.mhj_bot_like_sessions(timestamptz) from anon;
revoke execute on function public.mhj_bot_like_sessions(timestamptz) from authenticated;

-- 2) 리포트 RPC 4개 — 시그니처·반환 모양 그대로(create or replace 는 기존 ACL 보존). 바뀐 것은 제외 조건뿐.

create or replace function public.mhj_traffic_by_source(days integer default 30)
returns table (source text, medium text, sessions bigint, pageviews bigint)
language sql
security definer
set search_path = public
as $$
  with bot as (
    select b.session_id from public.mhj_bot_like_sessions(now() - make_interval(days => days)) b
  )
  select coalesce(e.source, 'direct'), coalesce(e.medium, 'direct'),
         count(distinct e.session_id), count(*)
  from public.page_events e
  where public.mhj_is_admin()
    and e.event_type = 'pageview'
    and e.created_at >= now() - make_interval(days => days)
    and not exists (select 1 from bot where bot.session_id = e.session_id)
  group by 1, 2 order by 3 desc;
$$;

create or replace function public.mhj_daily_pageviews(days integer default 30)
returns table (day date, pageviews bigint, sessions bigint)
language sql
security definer
set search_path = public
as $$
  with bot as (
    select b.session_id from public.mhj_bot_like_sessions(now() - make_interval(days => days)) b
  )
  select (e.created_at at time zone 'Pacific/Auckland')::date, count(*), count(distinct e.session_id)
  from public.page_events e
  where public.mhj_is_admin()
    and e.event_type = 'pageview'
    and e.created_at >= now() - make_interval(days => days)
    and not exists (select 1 from bot where bot.session_id = e.session_id)
  group by 1 order by 1;
$$;

create or replace function public.mhj_top_pages(days integer default 30, lim integer default 20)
returns table (path text, pageviews bigint, sessions bigint, avg_engagement_ms numeric)
language sql
security definer
set search_path = public
as $$
  with bot as (
    select b.session_id from public.mhj_bot_like_sessions(now() - make_interval(days => days)) b
  ),
  pv as (
    select e.path, e.session_id from public.page_events e
    where public.mhj_is_admin() and e.event_type = 'pageview'
      and e.created_at >= now() - make_interval(days => days)
      and not exists (select 1 from bot where bot.session_id = e.session_id)
  ),
  -- 제외 세션은 정의상 engagement 가 없으므로 체류 평균은 그대로 둔다.
  eng as (
    select e.path, avg(e.engagement_ms)::numeric as avg_ms from public.page_events e
    where public.mhj_is_admin() and e.event_type = 'engagement' and e.engagement_ms is not null
      and e.created_at >= now() - make_interval(days => days)
    group by e.path
  )
  select pv.path, count(*), count(distinct pv.session_id), round(coalesce(eng.avg_ms, 0))
  from pv left join eng on eng.path = pv.path
  group by pv.path, eng.avg_ms order by 2 desc limit lim;
$$;

create or replace function public.mhj_content_engagement(days integer default 30, lim integer default 20)
returns table (blog_slug text, pageviews bigint, avg_engagement_ms numeric, read_complete bigint, scroll100 bigint)
language sql
security definer
set search_path = public
as $$
  with bot as (
    select b.session_id from public.mhj_bot_like_sessions(now() - make_interval(days => days)) b
  )
  select e.blog_slug,
         count(*) filter (where e.event_type = 'pageview'),
         round(avg(e.engagement_ms) filter (where e.event_type = 'engagement')),
         count(*) filter (where e.event_type = 'read_complete'),
         count(*) filter (where e.event_type = 'scroll' and e.scroll_pct >= 100)
  from public.page_events e
  where public.mhj_is_admin()
    and e.blog_slug is not null
    and e.created_at >= now() - make_interval(days => days)
    and not exists (select 1 from bot where bot.session_id = e.session_id)
  group by e.blog_slug order by 2 desc limit lim;
$$;
