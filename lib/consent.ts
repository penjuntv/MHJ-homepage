/**
 * 분석 동의 상태 — 동의 배너(components/CookieConsent.tsx)·GA 로더(components/ConsentedGoogleAnalytics.tsx)·
 * 1st-party 비콘(lib/first-party.ts)이 같이 읽는다. 정책 설명은 /cookies·/privacy(2026-11-27 개인정보 묶음).
 *
 * - `granted` / `denied` = 방문자가 고른 값(이 브라우저에만, localStorage).
 * - 값이 없으면 "아직 안 고름" — EU·영국 등 동의가 필요한 지역은 GA 를 켜지 않고 배너를 띄우고,
 *   그 밖의 지역은 GA 를 켠다(푸터 Cookie settings 로 언제든 끌 수 있다).
 */

export type ConsentChoice = 'granted' | 'denied';

export const CONSENT_STORAGE_KEY = 'mhj-consent';
/** 선택이 바뀌었을 때(같은 탭) — GA 로더·배너가 다시 판정한다. */
export const CONSENT_CHANGE_EVENT = 'mhj-consent-change';
/** 푸터 Cookie settings 버튼 → 배너를 어느 지역에서든 다시 연다. */
export const CONSENT_OPEN_EVENT = 'mhj-consent-open';

export function readConsent(): ConsentChoice | null {
  try {
    const v = localStorage.getItem(CONSENT_STORAGE_KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch {
    return null;
  }
}

export function writeConsent(choice: ConsentChoice): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, choice);
  } catch {
    // 저장이 막힌 브라우저(시크릿·차단) — 이번 페이지에서만 반영된다.
  }
  if (choice === 'denied') clearGaCookies();
  window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, { detail: choice }));
}

/**
 * 사전 동의가 필요한 지역(EU·EEA·영국·스위스)인가 — 브라우저 시간대로 판정한다.
 *
 * 왜 시간대인가: 공개 페이지는 ISR 캐시라 서버의 국가 헤더(x-vercel-ip-country)를 페이지마다 쓸 수 없고,
 * middleware 를 공개 경로에 걸면 요청마다 Supabase 인증이 돈다. 시간대는 요청 0·즉시다.
 * `Europe/*` 는 러시아·터키 등도 포함해 넓게 잡히지만, 배너가 더 뜨는 쪽이라 안전하다.
 */
const EU_EXTRA_TIMEZONES = new Set([
  'Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Reykjavik', 'Atlantic/Faroe',
  'Africa/Ceuta', 'Asia/Nicosia', 'Asia/Famagusta', 'Arctic/Longyearbyen',
  // EU 최외곽 지역(프랑스 해외 도) — 유럽 밖 시간대지만 GDPR 이 그대로 적용된다.
  'Indian/Reunion', 'Indian/Mayotte', 'America/Guadeloupe', 'America/Martinique', 'America/Cayenne', 'America/Marigot',
]);

/**
 * 시간대를 숨긴 브라우저(Firefox resistFingerprinting·Tor 등)는 `UTC`·`Etc/*` 를 보고한다.
 * 어디인지 모르면 배너를 띄우는 쪽이 안전하다 — 뉴질랜드·한국 일반 방문자는 이 값을 쓰지 않는다.
 */
function isUnknownTimezone(tz: string): boolean {
  return !tz || tz === 'UTC' || tz === 'GMT' || tz.startsWith('Etc/');
}

export function needsConsentRegion(): boolean {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    return tz.startsWith('Europe/') || EU_EXTRA_TIMEZONES.has(tz) || isUnknownTimezone(tz);
  } catch {
    // 시간대를 아예 못 읽는 환경도 모르는 위치로 본다.
    return true;
  }
}

/** GA 를 켜도 되는가 — 동의했거나, 아직 안 골랐고 동의가 필요 없는 지역일 때. */
export function analyticsAllowed(): boolean {
  const c = readConsent();
  if (c) return c === 'granted';
  return !needsConsentRegion();
}

/** 거절하면 이미 심어진 GA 쿠키(_ga, _ga_<ID>)를 지운다 — GA 는 .mhj.nz 와 현재 호스트 양쪽에 심을 수 있다. */
function clearGaCookies(): void {
  try {
    const host = location.hostname;
    const parts = host.split('.');
    const domains = ['', host, parts.length > 2 ? `.${parts.slice(-2).join('.')}` : `.${host}`];
    for (const raw of document.cookie.split(';')) {
      const name = raw.split('=')[0]?.trim();
      if (!name || !(name === '_ga' || name.startsWith('_ga_') || name === '_gid')) continue;
      for (const d of domains) {
        document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ''}`;
      }
    }
  } catch {
    // ignore
  }
}
