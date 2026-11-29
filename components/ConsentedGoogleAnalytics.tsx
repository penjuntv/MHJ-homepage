'use client';

import { useEffect, useState } from 'react';
import Script from 'next/script';
import { GA_ID } from '@/lib/analytics';
import { analyticsAllowed, CONSENT_CHANGE_EVENT, CONSENT_STORAGE_KEY } from '@/lib/consent';

/**
 * GA 는 동의 조건을 만족할 때만 싣는다(lib/consent.ts `analyticsAllowed`, 2026-11-27 개인정보 묶음).
 * 동의 전에는 gtag.js 자체를 받지 않는다 — 구글 Consent Mode 의 "basic" 방식. EU·영국 방문자는 동의 띠에서
 * Accept 를 누르기 전까지 GA 요청이 0 이다.
 *
 * 첫 렌더는 항상 null — 서버는 방문자 시간대·localStorage 를 모르므로 마운트 뒤에 판정한다(하이드레이션 일치).
 * 그래서 서버 HTML 에는 gtag 태그가 아예 없다(test-ga-lazy 의 HTML 단언도 그대로 통과).
 * 이미 실린 뒤 거절하면 스크립트는 페이지에 남으므로 `ga-disable-<ID>` 로 이후 전송을 끈다(새로고침 뒤엔 아예 안 실린다).
 */
export default function ConsentedGoogleAnalytics() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const sync = () => {
      const ok = analyticsAllowed();
      (window as unknown as Record<string, boolean>)[`ga-disable-${GA_ID}`] = !ok;
      setAllowed(ok);
    };
    // 다른 탭에서 바꾼 선택도 따른다(storage 이벤트는 다른 탭에서만 온다).
    const onStorage = (e: StorageEvent) => { if (e.key === CONSENT_STORAGE_KEY) sync(); };
    sync();
    window.addEventListener(CONSENT_CHANGE_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CONSENT_CHANGE_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  if (!allowed) return null;

  return (
    <>
      {/* gtag.js(179KB)는 페이지 로드가 끝난 뒤(lazyOnload) 받는다. @next/third-parties 의 <GoogleAnalytics> 는
          afterInteractive 라 HTML 머리에 preload 가 들어가 CSS·대표 사진과 대역폭을 나눠 먹었다(2026-11-19, PageSpeed 사진 LCP).
          gtag() 큐는 먼저 만들어 두므로 그사이 trackEvent 도 dataLayer 에 쌓였다가 gtag.js 가 오면 나간다.
          되돌리지 말 것 — scripts/qa/test-ga-lazy.mjs */}
      <Script
        id="_next-ga-init"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `window.dataLayer=window.dataLayer||[];function gtag(){window.dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`,
        }}
      />
      <Script id="_next-ga" src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="lazyOnload" />
    </>
  );
}
