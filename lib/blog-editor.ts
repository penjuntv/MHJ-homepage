/**
 * 글쓰기 화면의 판정 규칙 — docs/specs/desk-editor-2027-01.md
 * 화면(BlogForm)과 node 테스트(scripts/qa/test-blog-editor.mjs)가 같은 코드를 쓴다.
 */

const NZ = 'Pacific/Auckland';

/** 그 순간 오클랜드 벽시계를 UTC 인 것처럼 읽은 값(ms). */
function nzWall(ms: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: NZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(ms).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
}

/** 'YYYY-MM-DDTHH:mm'(오클랜드 시각) → ISO. 기기가 다른 나라 시간대여도 같은 값이다. 형식이 틀리면 null. */
export function nzLocalToIso(local: string): string | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = wall - (nzWall(wall) - wall);
  t = wall - (nzWall(t) - t); // 서머타임이 바뀌는 날 한 번 더 맞춘다
  return new Date(t).toISOString();
}

/** ISO → 'YYYY-MM-DDTHH:mm'(오클랜드 시각). */
export function isoToNzLocal(iso: string): string {
  return new Date(nzWall(new Date(iso).getTime())).toISOString().slice(0, 16);
}

/** 누른 단추: draft = 비공개로, publish = 발행·예약, keep = 공개된 글의 내용만 수정 */
export type SaveIntent = 'draft' | 'publish' | 'keep';
export type SavePlan = { published: boolean; publish_at: string | null; live: boolean } | { problem: string };

/** 단추가 곧 결과다 — 예약을 골라 둔 채 "비공개로 저장" 을 눌러도 비공개, 시각이 비었거나 지났으면 멈춘다. */
export function planSave(intent: SaveIntent, o: {
  scheduled: boolean; scheduleAt: string; currentPublishAt: string | null; now?: Date;
}): SavePlan {
  if (intent === 'draft') return { published: false, publish_at: null, live: false };
  if (intent === 'keep') return { published: true, publish_at: o.currentPublishAt, live: true };
  if (!o.scheduled) return { published: true, publish_at: null, live: true };
  const at = nzLocalToIso(o.scheduleAt);
  if (!at) return { problem: '예약 시각을 골라 주세요.' };
  if (new Date(at) <= (o.now ?? new Date())) return { problem: '예약 시각이 이미 지났습니다. 앞으로 올 시각을 골라 주세요.' };
  return { published: true, publish_at: at, live: false };
}

// ── 임시저장 ──

export interface StoredDraft<T = unknown> { key: string; savedAt: number; base: string | null; state: T }

/** 글마다, 열린 화면마다 칸이 따로다 — 두 탭에서 새 글을 쓰면 서로 덮어쓰지 않는다. */
export const draftPrefix = (postId: number | string) => `mhj-draft:${postId}:`;

/**
 * 되살릴 수 있는 임시저장, 최신순.
 * `inUse` 는 지금 다른 탭이 쓰고 있는 칸이라 뺀다. 손상된 것과 연 글과 같은 것은 `junk` 로 돌려준다.
 */
export function findDrafts<T>(
  entries: [string, string][], postId: number | string, inUse: Set<string>, openedAs: string,
): { drafts: StoredDraft<T>[]; junk: string[] } {
  const drafts: StoredDraft<T>[] = [];
  const junk: string[] = [];
  for (const [key, raw] of entries) {
    if (!key.startsWith(draftPrefix(postId)) || inUse.has(key)) continue;
    try {
      const d = JSON.parse(raw);
      if (!d?.state || typeof d.state !== 'object' || JSON.stringify(d.state) === openedAs) junk.push(key);
      else drafts.push({ key, savedAt: Number(d.savedAt) || 0, base: d.base ?? null, state: d.state });
    } catch { junk.push(key); }
  }
  return { drafts: drafts.sort((a, b) => b.savedAt - a.savedAt), junk };
}
