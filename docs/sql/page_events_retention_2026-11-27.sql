-- page_events(1st-party 방문 기록) 26개월 보관 — /privacy §5 "deleted automatically after 26 months" 의 실행 장치.
-- 2026-11-27 개인정보 묶음(Q5). 첫 기록이 2026-09-02 라 실제 삭제는 2028-11 부터 일어난다.
-- 적용: Supabase MCP apply_migration (DDL) · 확인: select jobname, schedule, command, active from cron.job;
-- 되돌리기: select cron.unschedule('page_events_retention');

create extension if not exists pg_cron;

-- 매일 03:15 UTC(뉴질랜드 오후) — 같은 이름이 있으면 덮어쓴다.
select cron.schedule(
  'page_events_retention',
  '15 3 * * *',
  $$delete from public.page_events where created_at < now() - interval '26 months'$$
);
