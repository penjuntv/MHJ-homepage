#!/usr/bin/env node
/**
 * 분석 쿠키 동의(2026-11-27 개인정보 묶음) 브라우저 검증 — 시간대별로 띠·GA·거절 동작을 본다.
 *
 *   (a) 뉴질랜드 시간대: 띠가 자동으로 뜨지 않고 GA(gtag.js)를 싣는다
 *   (b) 유럽 시간대(Europe/London): 띠가 뜨고, 고르기 전에는 GA 요청 0
 *   (c) 거절하면 GA 쿠키(_ga·_ga_<ID>·_gid)가 지워지고, 새로고침 뒤에도 GA·자체 통계 전송 0
 *   (d) 푸터 "Cookie settings" 로 띠가 다시 열린다(닫기 버튼 포함), /cookies 본문 버튼도 같다
 *   (e) /cookies·/privacy 화면과 갱신일(Last updated: November 2026)
 *
 * ⚠️ 바깥으로 나가는 기록은 전부 가로챈다: googletagmanager·google-analytics(빈 JS 로 응답) · /api/track(204).
 *    운영 GA·page_events 를 오염시키지 않는다. 자동 브라우저라 글 조회수도 안 올라간다(canCountView).
 *
 * Usage: node scripts/qa/test-cookie-consent.mjs --base=http://localhost:3013 [--shots=qa-screenshots/2026-11-29]
 * exit 0 = 전부 통과 · 1 = 실패 있음 · 2 = 실행 실패
 */
import pw from 'playwright';
import { mkdirSync } from 'node:fs';

const { chromium } = pw;
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=') ?? d;
const BASE = arg('base', 'http://localhost:3013').replace(/\/$/, '');
const SHOTS = arg('shots', '');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const NZ = 'Pacific/Auckland';
const EU = 'Europe/London';
const GA_ID = 'G-326N3JJFGN';
const UPDATED = 'Last updated: November 2026';

let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`✅ ${name}${detail ? ` — ${detail}` : ''}`);
  else { failed++; console.log(`🔴 ${name}${detail ? ` — ${detail}` : ''}`); }
};
const shot = async (page, file, opts = {}) => {
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/${file}`, ...opts });
  console.log(`   📷 ${SHOTS}/${file}`);
};

const browser = await chromium.launch();

/** 시간대·화면 폭별 새 브라우저 — 요청 카운터가 붙는다. */
async function session(timezoneId, width = 1440, colorScheme = 'light') {
  const height = width >= 1024 ? 900 : width >= 768 ? 1024 : 844;
  // 자체 통계는 자동 브라우저(navigator.webdriver)·로봇 UA(헤드리스 기본 UA 는 'HeadlessChrome')면 보내지 않는다
  // (2026-12-13 봇 제외, lib/first-party.ts isAutomatedBrowser). 이 검사는 "사람 방문자의 동의·전송 동작"을 보므로
  // 보통 크롬 UA 를 쓰고 webdriver 표시를 숨긴다 — 안 그러면 ① NZ 전송 > 0 이 실패하고 ② 거절 뒤 0 이 엉뚱한 이유로 통과한다.
  const ctx = await browser.newContext({
    timezoneId, viewport: { width, height }, colorScheme, locale: 'en-NZ',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  });
  const counts = { ga: 0, track: 0 };
  await ctx.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
  });
  await ctx.route('**/*', (route) => {
    const url = route.request().url();
    if (/googletagmanager\.com|google-analytics\.com/.test(url)) {
      counts.ga++;
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* stubbed in QA */' });
    }
    if (new URL(url).pathname === '/api/track') {
      counts.track++;
      return route.fulfill({ status: 204, body: '' });
    }
    return route.continue();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const open = async (path) => {
    counts.ga = 0; counts.track = 0;
    await page.goto(BASE + path, { waitUntil: 'load' });
    await page.waitForTimeout(2500); // gtag 는 lazyOnload(로드 뒤 유휴 시간)라 기다린다
  };
  return { ctx, page, counts, errors, open, close: () => ctx.close() };
}

const banner = (page) => page.locator('.cookie-consent');
const footerSettings = (page) => page.locator('footer').getByRole('button', { name: 'Cookie settings' });
const storageConsent = (page) => page.evaluate(() => localStorage.getItem('mhj-consent'));
const hydrationErrors = (errs) => errs.filter((e) => /hydrat|#418|#423|#425/i.test(e));

try {
  // ── (a) 뉴질랜드 ─────────────────────────────────────────────
  console.log(`\n■ (a) ${NZ} — 띠 없음 · GA 켜짐`);
  {
    const s = await session(NZ);
    await s.open('/');
    check('NZ: 띠가 자동으로 뜨지 않음', (await banner(s.page).count()) === 0);
    check('NZ: GA(gtag.js) 요청이 나감', s.counts.ga > 0, `GA 요청 ${s.counts.ga}건`);
    check('NZ: 자체 익명 통계(/api/track)도 나감', s.counts.track > 0, `${s.counts.track}건`);
    check('NZ: ga-disable 꺼짐', (await s.page.evaluate((id) => window[`ga-disable-${id}`], GA_ID)) === false);
    await shot(s.page, 'a-nz-home-1440.png');

    // ── (d) 푸터 Cookie settings → 다시 열기, (c) 거절 → 쿠키 삭제 ──
    console.log(`\n■ (c)(d) ${NZ} — 푸터 Cookie settings 로 열고 거절`);
    // GA 가 심었을 쿠키를 흉내 내 심는다(가로챈 빈 gtag 는 쿠키를 안 심는다).
    await s.ctx.addCookies(['_ga', `_ga_${GA_ID.slice(2)}`, '_gid'].map((name) => ({ name, value: 'GA1.1.123.456', url: BASE })));
    const before = (await s.ctx.cookies()).map((c) => c.name).filter((n) => n.startsWith('_g'));
    const btn = footerSettings(s.page);
    await btn.scrollIntoViewIfNeeded();
    await shot(s.page, 'd-nz-footer-cookie-settings-1440.png');
    await btn.click();
    await banner(s.page).waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
    check('NZ: 푸터 Cookie settings 로 띠가 열림', await banner(s.page).isVisible());
    check('NZ: 설정에서 연 띠에는 닫기 버튼', await s.page.getByRole('button', { name: 'Close cookie settings' }).isVisible());
    check('NZ: 키보드 초점이 띠의 첫 버튼(Decline)', (await s.page.evaluate(() => document.activeElement?.textContent?.trim())) === 'Decline');
    await shot(s.page, 'd-nz-settings-open-1440.png');
    await s.page.keyboard.press('Escape');
    check('NZ: Esc 로 닫힘(선택은 그대로 없음)', (await banner(s.page).count()) === 0 && (await storageConsent(s.page)) === null);
    await btn.click();
    await banner(s.page).getByRole('button', { name: 'Decline' }).click();
    const after = (await s.ctx.cookies()).map((c) => c.name).filter((n) => n.startsWith('_g'));
    check('거절: GA 쿠키가 지워짐', before.length === 3 && after.length === 0, `전 [${before.join(', ')}] → 후 [${after.join(', ')}]`);
    check('거절: 선택 저장 mhj-consent=denied', (await storageConsent(s.page)) === 'denied');
    check('거절: 이미 실린 GA 는 ga-disable 로 전송 끔', (await s.page.evaluate((id) => window[`ga-disable-${id}`], GA_ID)) === true);
    check('거절: 띠 닫힘', (await banner(s.page).count()) === 0);
    await s.open('/');
    check('거절 뒤 새로고침: GA 요청 0', s.counts.ga === 0, `${s.counts.ga}건`);
    check('거절 뒤 새로고침: 자체 통계 전송 0', s.counts.track === 0, `${s.counts.track}건`);
    check('거절 뒤 새로고침: 띠 안 뜸', (await banner(s.page).count()) === 0);
    await footerSettings(s.page).click();
    check('다시 열면 현재 선택 표시(declined)', await s.page.getByText('You have declined analytics cookies.').isVisible());
    await shot(s.page, 'c-nz-reopen-after-decline-1440.png');
    check('NZ: 하이드레이션 오류 0', hydrationErrors(s.errors).length === 0, hydrationErrors(s.errors).join(' | '));
    await s.close();
  }

  // ── (b) 유럽 ────────────────────────────────────────────────
  for (const [w, scheme] of [[1440, 'light'], [768, 'light'], [390, 'light'], [390, 'dark']]) {
    console.log(`\n■ (b) ${EU} ${w}px ${scheme} — 띠 표시 · GA 0`);
    const s = await session(EU, w, scheme);
    await s.open('/');
    check(`EU ${w} ${scheme}: 띠가 자동으로 뜸`, await banner(s.page).isVisible());
    check(`EU ${w} ${scheme}: 고르기 전 GA 요청 0`, s.counts.ga === 0, `${s.counts.ga}건`);
    check(`EU ${w} ${scheme}: 자동 띠에는 닫기 버튼 없음(골라야 사라짐)`, (await s.page.getByRole('button', { name: 'Close cookie settings' }).count()) === 0);
    const [d, a] = await Promise.all(['Decline', 'Accept'].map((n) => banner(s.page).getByRole('button', { name: n }).boundingBox()));
    check(`EU ${w} ${scheme}: Accept·Decline 같은 크기`, d && a && Math.abs(d.width - a.width) < 1 && Math.abs(d.height - a.height) < 1,
      `Decline ${d?.width.toFixed(0)}×${d?.height.toFixed(0)} · Accept ${a?.width.toFixed(0)}×${a?.height.toFixed(0)}`);
    const overflow = await s.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`EU ${w} ${scheme}: 가로 넘침 없음`, overflow <= 0, `${overflow}px`);
    await shot(s.page, `b-eu-home-${w}-${scheme}.png`);

    if (w === 1440) {
      console.log(`\n■ (b') ${EU} — Accept 하면 GA 켜짐`);
      console.log(`   (고르기 전 자체 익명 통계 /api/track: ${s.counts.track}건 — 쿠키·IP 없음, 설계대로 보냄)`);
      s.counts.ga = 0;
      await banner(s.page).getByRole('button', { name: 'Accept' }).click();
      await s.page.waitForTimeout(2500);
      check('EU Accept: 띠 닫힘', (await banner(s.page).count()) === 0);
      check('EU Accept: GA 요청이 나감', s.counts.ga > 0, `${s.counts.ga}건`);
      await s.open('/');
      check('EU Accept 뒤 새로고침: 띠 안 뜸 · GA 켜짐', (await banner(s.page).count()) === 0 && s.counts.ga > 0, `GA ${s.counts.ga}건`);
    }
    check(`EU ${w} ${scheme}: 하이드레이션 오류 0`, hydrationErrors(s.errors).length === 0, hydrationErrors(s.errors).join(' | '));
    await s.close();
  }

  // ── (b'') 시간대를 숨긴 브라우저(UTC)·EU 해외 영토 → 모르는/EU 위치로 보고 띠 ───────
  for (const tz of ['UTC', 'Indian/Reunion']) {
    console.log(`\n■ (b'') ${tz} — 띠 표시 · GA 0`);
    const s = await session(tz);
    await s.open('/');
    check(`${tz}: 띠가 자동으로 뜸`, await banner(s.page).isVisible());
    check(`${tz}: 고르기 전 GA 요청 0`, s.counts.ga === 0, `${s.counts.ga}건`);
    await s.close();
  }

  // ── (e) /cookies · /privacy · /terms ─────────────────────────────────
  for (const w of [1440, 768, 390]) {
    console.log(`\n■ (e) /cookies · /privacy · /terms ${w}px`);
    const s = await session(NZ, w);
    for (const path of ['/cookies', '/privacy', '/terms']) {
      await s.open(path);
      // innerText 는 CSS 대문자 변환(text-transform)을 적용해 돌려주므로 원문인 textContent 로 본다.
      const text = (await s.page.locator('main').textContent()) ?? '';
      check(`${path} ${w}: 갱신일 "${UPDATED}"`, text.includes(UPDATED));
      check(`${path} ${w}: noindex`, (await s.page.locator('meta[name="robots"]').getAttribute('content'))?.includes('noindex') ?? false);
      const overflow = await s.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${path} ${w}: 가로 넘침 없음`, overflow <= 0, `${overflow}px`);
      await shot(s.page, `e${path.replace('/', '-')}-${w}.png`, { fullPage: true });
    }
    if (w === 1440) {
      check('푸터에 Terms 링크', (await s.page.locator('footer a[href="/terms"]').count()) === 1);
      await s.open('/cookies');
      await s.page.locator('main').getByRole('button', { name: 'Cookie settings' }).click();
      check('/cookies 본문 Cookie settings 로 띠가 열림', await banner(s.page).isVisible());
    }
    check(`(e) ${w}: 하이드레이션 오류 0`, hydrationErrors(s.errors).length === 0, hydrationErrors(s.errors).join(' | '));
    await s.close();
  }
} catch (e) {
  console.error('실행 실패:', e);
  await browser.close();
  process.exit(2);
}

await browser.close();
if (failed) { console.log(`\n🔴 ${failed}건 실패`); process.exit(1); }
console.log('\n✅ 전부 통과');
