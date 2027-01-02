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
  const steps = [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 40, 50];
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

// ── 트래픽 화면(app/mhj-desk/insights/page.tsx) ──

const SOURCE_LABELS = new Map(Object.entries({
  direct: '직접 · 경로 불명', newsletter: '뉴스레터',
  google: 'Google', naver: '네이버', bing: 'Bing', daum: '다음', duckduckgo: 'DuckDuckGo', yahoo: 'Yahoo',
  ecosia: 'Ecosia', baidu: 'Baidu', yandex: 'Yandex', brave: 'Brave',
  facebook: 'Facebook', instagram: 'Instagram', threads: 'Threads', x: 'X(트위터)', youtube: 'YouTube',
  kakaotalk: '카카오톡', pinterest: 'Pinterest', linkedin: 'LinkedIn', reddit: 'Reddit', tiktok: 'TikTok',
  band: '밴드', naverblog: '네이버 블로그',
  chatgpt: 'ChatGPT', perplexity: 'Perplexity', copilot: 'Copilot', gemini: 'Gemini', claude: 'Claude',
}));

/** 이번 기간 합과 이전 기간 합(= 두 배 기간 − 이번). both 가 null 이면 비교하지 않는다. */
export function totalOf<T>(current: T[], both: T[] | null, pick: (row: T) => number | string): Compared {
  const sum = (rows: T[]) => rows.reduce((a, r) => a + Number(pick(r)), 0);
  const now = sum(current);
  return { current: now, previous: both ? Math.max(0, sum(both) - now) : null };
}

/** 유입원 하나하나(Google·Bing …). 묶음은 groupSources 를 쓴다. */
export function listSources(current: SourceRow[], both: SourceRow[] | null): SourceGroup[] {
  const outside = (rows: SourceRow[]) => rows.filter((r) => r.medium !== 'internal');
  const cur = outside(current);
  const all = both ? outside(both) : null;
  return [...new Set([...cur, ...(all ?? [])].map((r) => r.source))]
    .map((key) => ({
      key,
      label: SOURCE_LABELS.get(key) ?? key,
      ...totalOf(cur.filter((r) => r.source === key), all && all.filter((r) => r.source === key), (r) => r.sessions),
    }))
    .filter((r) => r.current > 0 || (r.previous ?? 0) > 0)
    .sort((a, b) => b.current - a.current || (b.previous ?? 0) - (a.previous ?? 0));
}

/** 글 표에 나오는 글(slugs)의 주소만 뺀다. 카테고리·태그 목록과 지워진 글 주소는 글 표에 없으므로 남긴다. */
export function otherPages<T extends { path: string }>(rows: T[], slugs: string[]): T[] {
  const posts = new Set(slugs.map((slug) => `/blog/${slug}`));
  return rows.filter((r) => !posts.has(r.path));
}

/** path 는 공개 API(/api/track)가 받은 값이라 누구나 꾸밀 수 있다. 브라우저가 사이트 안으로 풀이하는 값만 링크로 만든다. */
export function isSitePath(path: string): boolean {
  const base = 'https://site.invalid';
  try {
    return path.startsWith('/') && new URL(path, base).origin === base;
  } catch {
    return false;
  }
}

export function formatDuration(ms: number | string | null): string {
  const sec = Math.round(Number(ms ?? 0) / 1000);
  if (Number(ms ?? 0) < 1000) return '—';
  if (sec < 60) return `${sec}초`;
  return sec % 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : `${sec / 60}분`;
}

// ── 저널 목록(app/mhj-desk/blogs/page.tsx) ──

export type PostStatus = 'published' | 'scheduled' | 'draft';
export interface ListedPost { title: string; category: string; published: boolean | null; publish_at: string | null }

export function postStatus(p: Pick<ListedPost, 'published' | 'publish_at'>, now = new Date()): PostStatus {
  if (!p.published) return 'draft';
  return p.publish_at && new Date(p.publish_at) > now ? 'scheduled' : 'published';
}

/** 빈 값은 거르지 않는다. 검색은 제목의 일부, 대소문자·앞뒤 공백 무시. */
export function filterPosts<T extends ListedPost>(
  posts: T[], f: { search: string; category: string; status: PostStatus | '' }, now = new Date(),
): T[] {
  const word = f.search.trim().normalize('NFC').toLowerCase();
  return posts.filter((p) =>
    (!f.category || p.category === f.category)
    && (!f.status || postStatus(p, now) === f.status)
    && (!word || p.title.normalize('NFC').toLowerCase().includes(word)));
}

/** 댓글·뉴스레터가 물려 있으면 DB 가 삭제를 거부한다(외래키 23503). */
export function deleteFailure(error: { code?: string } | null): string {
  return error?.code === '23503'
    ? '댓글이나 뉴스레터에 연결된 글이라 지울 수 없습니다. 대신 비공개로 바꿔 주세요.'
    : '글을 지우지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
}
