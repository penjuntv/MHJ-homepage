/**
 * 관리자 대시보드(app/mhj-desk/page.tsx)의 계산 규칙 — import 없는 순수 모듈.
 * 테스트: node --experimental-strip-types scripts/qa/test-desk-dashboard.mjs
 */

/** page_events 에 실제로 남아 있는 첫 날. 이보다 앞이 섞인 기간과는 비교하지 않는다(늘어난 것처럼 보인다). */
export const COLLECT_START = '2026-09-02';

export type Period = 7 | 30 | 90;

export interface SourceRow { source: string; medium: string; sessions: number | string }
export interface DailyRow { day: string; sessions: number | string }
export interface Compared { current: number; previous: number | null }
export interface SourceGroup extends Compared { key: string; label: string }
export interface DayPoint extends Compared { day: string; previousDay: string }

const GROUP_LABELS: Record<string, string> = {
  direct: '직접 · 경로 불명', organic: '검색', email: '뉴스레터', ai: 'AI 답변', social: 'SNS', referral: '다른 사이트',
};

function sumByGroup(rows: SourceRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (r.medium === 'internal') continue; // 사이트 안 이동은 유입이 아니다(트래픽 화면과 같은 규칙)
    const key = r.medium in GROUP_LABELS ? r.medium : 'referral';
    out[key] = (out[key] ?? 0) + Number(r.sessions);
  }
  return out;
}

/** both = 두 배 기간 집계. 이전 기간 = both − current. 비교할 기록이 없으면 null 을 넘긴다. */
export function groupSources(current: SourceRow[], both: SourceRow[] | null) {
  const cur = sumByGroup(current);
  const all = both ? sumByGroup(both) : null;
  const rows: SourceGroup[] = Object.keys(GROUP_LABELS)
    .map((key) => ({
      key,
      label: GROUP_LABELS[key],
      current: cur[key] ?? 0,
      previous: all ? Math.max(0, (all[key] ?? 0) - (cur[key] ?? 0)) : null,
    }))
    .filter((r) => r.current > 0 || (r.previous ?? 0) > 0)
    .sort((a, b) => b.current - a.current || (b.previous ?? 0) - (a.previous ?? 0));
  const total: Compared = {
    current: rows.reduce((a, r) => a + r.current, 0),
    previous: all ? rows.reduce((a, r) => a + (r.previous ?? 0), 0) : null,
  };
  const s = rows.find((r) => r.key === 'organic');
  const search: Compared = { current: s?.current ?? 0, previous: all ? s?.previous ?? 0 : null };
  return { rows, total, search };
}

/** 'YYYY-MM-DD' 에 날 수를 더한다. 날짜만 다루므로 UTC 로 계산해 서머타임 영향을 받지 않는다. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function nzToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function hasPreviousPeriod(days: number, today: string): boolean {
  return addDays(today, -2 * days) >= COLLECT_START;
}

export function splitDaily(rows: DailyRow[], days: number, today: string, withPrevious: boolean): DayPoint[] {
  const by = new Map(rows.map((r) => [r.day, Number(r.sessions)]));
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i - days + 1);
    const previousDay = addDays(day, -days);
    return { day, previousDay, current: by.get(day) ?? 0, previous: withPrevious ? by.get(previousDay) ?? 0 : null };
  });
}

/** 눈금 3칸이 모두 정수가 되는 축 최댓값. */
export function niceMax(v: number): number {
  const steps = [1, 2, 5, 10, 20, 50];
  for (let p = 1; ; p *= 100) for (const s of steps) if (s * p * 3 >= v) return s * p * 3;
}

export interface Todo { key: string; text: string; href: string; action: string }

export function buildTodos(input: {
  pendingComments: number;
  draftPosts: number;
  newsletters: { status: string }[];
  magazines: { id: string; title: string; published: boolean }[];
}): Todo[] {
  const todos: Todo[] = [];
  const failed = input.newsletters.filter((n) => n.status === 'failed').length;
  const drafts = input.newsletters.filter((n) => n.status === 'draft').length;
  if (failed) todos.push({ key: 'newsletter-failed', text: `발송 실패한 뉴스레터 ${failed}`, href: '/mhj-desk/newsletter', action: '뉴스레터 열기' });
  if (input.pendingComments) todos.push({ key: 'comments', text: `승인 기다리는 댓글 ${input.pendingComments}`, href: '/mhj-desk/comments', action: '댓글 열기' });
  if (drafts) todos.push({ key: 'newsletter-draft', text: `쓰던 뉴스레터 ${drafts}`, href: '/mhj-desk/newsletter', action: '뉴스레터 열기' });
  if (input.draftPosts) todos.push({ key: 'posts', text: `비공개 저널 ${input.draftPosts}`, href: '/mhj-desk/blogs', action: '저널 열기' });

  // 최신 공개호보다 뒤의 비공개호만 "만드는 중"으로 본다. 그 앞의 비공개호는 일부러 내린 것이라 매일 알리지 않는다.
  const latest = input.magazines.filter((m) => m.published).map((m) => m.id).sort().pop() ?? '';
  const next = input.magazines.filter((m) => !m.published && m.id > latest).map((m) => m.id).sort();
  if (next.length) todos.push({ key: 'magazines', text: `비공개 매거진 ${next.join(', ')}`, href: '/mhj-desk/magazines', action: '매거진 열기' });
  return todos;
}
