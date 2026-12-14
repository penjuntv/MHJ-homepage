'use client';

import { trackEvent } from './analytics';
import { isBot } from './traffic-source';
import { readConsent } from './consent';

/**
 * MHJ 1st-party 분석 — 클라이언트 전송 헬퍼.
 *
 * /api/track 로 이벤트를 보낸다. GA(trackEvent)와 병행 사용.
 * 실패는 조용히 무시(추적이 UX를 막지 않게). 서버가 source/medium/device 를
 * referrer·UA·헤더·UTM 으로 재산출하므로 클라이언트는 referrer 와 UTM 원문만 실어 보낸다.
 */

const SESSION_KEY = 'mhj_sid';
const OPT_OUT_KEY = 'mhj_track_optout';
/** 폐기된 1세대 키(`?notrack=1` 로도 켜졌다). 출처를 가릴 수 없어 신뢰하지 않고 지운다. */
const LEGACY_OPT_OUT_KEY = 'mhj_notrack';

/**
 * 운영자·테스트 기기 제외 — 배포 실험의 외부 유입을 운영자 방문과 가르기 위해(2026-09-20).
 *
 * **이 브라우저에만** 적용된다(localStorage). 기기가 바뀌거나 시크릿 창·인앱 브라우저로 열면 다시 수집된다.
 * 켜지는 경로는 **인증된 관리자 로그인 하나뿐**이다 — 주소만으로는 켜지지 않는다.
 * 공개 URL(`?notrack=1`)로 켜지던 1세대 방식은 링크가 공유되면 독자까지 영구 제외돼 폐기했다.
 * 상태 확인·해제는 관리자 인사이트 화면에서. 앞으로의 기록에만 적용되고 과거 행은 건드리지 않는다.
 */
export type OptOutState = 'admin' | 'off' | null;

export function readOptOutState(): OptOutState {
  try {
    // 1세대 표시는 출처(운영자 로그인 vs 공유 링크)를 가릴 수 없다 → 지우고 무시한다.
    if (localStorage.getItem(LEGACY_OPT_OUT_KEY) !== null) localStorage.removeItem(LEGACY_OPT_OUT_KEY);
    const v = localStorage.getItem(OPT_OUT_KEY);
    return v === 'admin' || v === 'off' ? v : null;
  } catch {
    return null;
  }
}

/** 관리자 화면의 토글. `off` 는 "이 브라우저는 계속 수집" 이라는 명시 선택이라 로그인해도 다시 켜지지 않는다. */
export function setOperatorOptOut(on: boolean): void {
  try {
    localStorage.setItem(OPT_OUT_KEY, on ? 'admin' : 'off');
  } catch {
    // ignore
  }
}

/** 인증된 관리자 세션이 확인됐을 때만 호출. 운영자가 명시로 끈(`off`) 브라우저는 건드리지 않는다. */
export function enableOperatorOptOutOnLogin(): void {
  if (readOptOutState() === 'off') return;
  setOperatorOptOut(true);
}

/**
 * 주소에 남은 `notrack` 파라미터를 새로고침 없이 지운다(경로·나머지 쿼리·UTM·해시는 보존).
 * 1세대 링크가 공유·북마크로 돌아다녀도 주소창에서 사라지게 — 이제 이 파라미터는 아무것도 켜지 않는다.
 */
export function stripNotrackParam(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('notrack')) return;
    url.searchParams.delete('notrack');
    const qs = url.searchParams.toString();
    window.history.replaceState(null, '', `${url.pathname}${qs ? `?${qs}` : ''}${url.hash}`);
  } catch {
    // ignore
  }
}

/**
 * 보내지 않는 경우 — 운영자 기기, 또는 방문자가 동의 띠에서 **명시적으로 거절**한 경우(2026-11-27).
 * 아직 안 고른 EU 방문자는 계속 보낸다: 쿠키 없음·IP 저장 없음·탭 세션 ID 뿐인 익명 통계라서(/privacy §2).
 */
function isOptedOut(): boolean {
  return readOptOutState() === 'admin' || readConsent() === 'denied';
}

/**
 * 글 조회수(blogs.view_count)를 올려도 되는 방문인가 — 운영자 제외 기기·자동 브라우저·로봇이면 아니다(2026-11-20).
 *
 * 왜: 조회수는 글 페이지가 Supabase RPC 를 직접 불러 올린다. /api/track 은 서버에서 로봇을 거르지만(isBot)
 * 조회수는 아무것도 거르지 않아서, 운영 사이트를 도는 테스트·주간 감사·속도 측정이 조회수를 크게 부풀렸다
 * (테스트에 쓴 글 564회 vs 실제 페이지 열기 17회). 자동 브라우저(Playwright 등)는 navigator.webdriver 가 true 다.
 * 로봇 판별은 서버와 같은 lib/traffic-source.ts isBot 을 쓴다. 앞으로의 조회수에만 적용된다.
 */
export function canCountView(): boolean {
  if (typeof window === 'undefined' || isOptedOut()) return false;
  return !isAutomatedBrowser();
}

/**
 * 자동 브라우저(Playwright·Puppeteer 등, navigator.webdriver=true)이거나 로봇 UA 인가.
 * 조회수(canCountView)와 1st-party 분석 전송(sendEvent·sendBeaconEvent)이 함께 쓴다(2026-12-13).
 * 한계: webdriver 표시를 숨기는 크롤러는 못 잡는다 → 리포트 RPC 가 세션 모양으로 한 번 더 거른다
 * (docs/DB_SCHEMA.md §page_events "봇으로 보이는 세션 제외"). 판별이 실패하면 자동으로 본다(보내지 않음).
 */
function isAutomatedBrowser(): boolean {
  try {
    return navigator.webdriver === true || isBot(navigator.userAgent);
  } catch {
    return true;
  }
}

/** 탭 세션 단위 익명 ID (쿠키 없음, sessionStorage 한정). */
export function getSessionId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let sid = sessionStorage.getItem(SESSION_KEY);
    if (!sid) {
      sid =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return '';
  }
}

export type TrackEventType =
  | 'pageview'
  | 'engagement'
  | 'scroll'
  | 'read_complete'
  | 'outbound'
  | 'click'
  /** 실제 방문자 속도(첫 로드 한 번) — components/WebVitalsBeacon.tsx, 값 정제 lib/web-vitals-meta.ts */
  | 'vitals';

export interface TrackPayload {
  type: TrackEventType;
  path?: string;
  slug?: string;
  engagementMs?: number;
  scrollPct?: number;
  meta?: Record<string, string | number | boolean>;
}

/** 표준 전송(페이지 이동·클릭 등). fetch keepalive 사용. */
export function sendEvent(payload: TrackPayload): void {
  if (typeof window === 'undefined' || isOptedOut() || isAutomatedBrowser()) return;
  const body = buildBody(payload);
  try {
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
      cache: 'no-store',
    }).catch(() => {});
  } catch {
    // ignore
  }
}

/** 언로드 시점 전송(체류시간 flush). sendBeacon 우선, 실패 시 keepalive fetch. */
export function sendBeaconEvent(payload: TrackPayload): void {
  if (typeof window === 'undefined' || isOptedOut() || isAutomatedBrowser()) return;
  const body = buildBody(payload);
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon('/api/track', blob)) return;
    }
  } catch {
    // fall through
  }
  try {
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}

const UTM_KEY = 'mhj_utm';

/**
 * 도착 주소의 UTM(utm_source·utm_medium·utm_campaign)을 탭 세션 동안 기억해 모든 이벤트에 싣는다.
 * 왜 기억하나: 사이트 안에서 페이지를 옮기면 주소에서 UTM 이 사라진다. 첫 화면만 인스타로 잡히고
 * 두 번째 화면부터 direct 로 갈라지면 채널별 세션 수가 틀린다. 새 UTM 이 달린 주소로 다시 들어오면 그걸로 바꾼다.
 * 저장할 때 그때의 document.referrer 를 함께 적어 둔다. 클라이언트 라우팅 중에는 document.referrer 가 바뀌지 않으므로
 * 같으면 같은 도착의 연장이다. 다르면(같은 탭에서 구글 등을 거쳐 새로 들어옴) 새 도착이므로 저장본을 버린다 —
 * 그러지 않으면 나중의 검색 유입이 앞선 인스타 UTM 으로 잘못 찍힌다.
 * 판정·정규화는 서버(lib/traffic-source.ts)가 다시 한다 — 여기서는 모아서 보내기만.
 */
function currentUtm(): Record<string, string> | undefined {
  try {
    const q = new URLSearchParams(window.location.search);
    const fresh: Record<string, string> = {};
    for (const k of ['source', 'medium', 'campaign'] as const) {
      const v = q.get(`utm_${k}`);
      if (v) fresh[k] = v.slice(0, 80);
    }
    const ref = document.referrer || '';
    if (fresh.source) {
      sessionStorage.setItem(UTM_KEY, JSON.stringify({ utm: fresh, ref }));
      return fresh;
    }
    const raw = sessionStorage.getItem(UTM_KEY);
    if (!raw) return undefined;
    const saved = JSON.parse(raw) as { utm?: Record<string, string>; ref?: string };
    // 사이트 안 이동이면 referrer 가 자기 사이트다 — 그때도 같은 방문의 연장으로 본다.
    const internal = (() => { try { return new URL(ref).host === window.location.host; } catch { return false; } })();
    if (saved.ref !== ref && !internal) {
      sessionStorage.removeItem(UTM_KEY);
      return undefined;
    }
    return saved.utm;
  } catch {
    return undefined;
  }
}

function buildBody(payload: TrackPayload): string {
  return JSON.stringify({
    ...payload,
    path: payload.path ?? window.location.pathname,
    sessionId: getSessionId(),
    referrer: document.referrer || '',
    utm: currentUtm(),
  });
}

/**
 * 클릭 한 번을 GA4 이벤트 + 1st-party `click` 으로 **같은 이름·같은 모양**으로 남긴다.
 * `OutboundLinkTracker` 의 `data-track` 위임과, 폼 제출처럼 클릭 위임으로 잡히지 않는 곳이 함께 쓴다.
 * 1st-party 쪽은 `meta.name` 에 이벤트명이 들어간다(`page_events.event_type = 'click'`). 2026-09-11 W6-C.
 */
export function trackClick(name: string, params: Record<string, string | number> = {}): void {
  trackEvent(name, params);
  sendEvent({
    type: 'click',
    path: typeof window !== 'undefined' ? window.location.pathname : undefined,
    meta: { name, ...params },
  });
}
