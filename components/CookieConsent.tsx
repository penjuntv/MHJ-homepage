'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import {
  readConsent, writeConsent, needsConsentRegion,
  CONSENT_OPEN_EVENT, type ConsentChoice,
} from '@/lib/consent';

/**
 * 분석 쿠키 동의 띠 — 2026-11-27 개인정보 묶음(Q1).
 *
 * - 자동으로 뜨는 경우: 동의가 필요한 지역(EU·영국 등, lib/consent.ts) + 아직 안 고름.
 * - 다시 여는 경우: 푸터 "Cookie settings" 버튼(어느 지역이든) → `CONSENT_OPEN_EVENT`.
 * - Accept/Decline 은 **같은 크기·같은 모양** — 거절을 작게 숨기면 다크 패턴이다.
 * - 모달이 아니다(페이지는 계속 읽을 수 있다). Esc·닫기는 "고르지 않음"을 유지한다.
 * - AnalyticsShell(PublicPathGate 안)에 마운트 → 관리자·캡처 렌더러에는 안 뜬다.
 */
export default function CookieConsent() {
  const [open, setOpen] = useState(false);
  const [fromSettings, setFromSettings] = useState(false);
  const [current, setCurrent] = useState<ConsentChoice | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const firstBtnRef = useRef<HTMLButtonElement>(null);
  /** 설정 버튼으로 열었을 때 그 버튼 — 닫으면 키보드 초점을 돌려준다. */
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const close = () => {
    setOpen(false);
    // 띠가 사라지면 초점이 <body> 로 떨어진다 — 설정 버튼에서 열었으면 그리로 돌려준다.
    const el = returnFocusRef.current;
    returnFocusRef.current = null;
    if (el?.isConnected) requestAnimationFrame(() => el.focus());
  };

  // 첫 판정은 마운트 뒤 — 서버는 시간대·localStorage 를 모른다.
  useEffect(() => {
    const c = readConsent();
    setCurrent(c);
    if (!c && needsConsentRegion()) setOpen(true);

    const onOpen = () => {
      returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setCurrent(readConsent());
      setFromSettings(true);
      setOpen(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, onOpen);
  }, []);

  // 설정에서 연 경우 키보드 사용자를 띠로 데려간다. Esc 로 닫는다.
  useEffect(() => {
    if (!open) return;
    if (fromSettings) firstBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, fromSettings]);

  // 떠 있는 동안 페이지 맨 아래 내용이 띠에 가리지 않게 그만큼 여백을 준다.
  useEffect(() => {
    if (!open || !boxRef.current) return;
    const prev = document.body.style.paddingBottom;
    const apply = () => {
      document.body.style.paddingBottom = `${(boxRef.current?.offsetHeight ?? 0) + 32}px`;
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(boxRef.current);
    return () => { ro.disconnect(); document.body.style.paddingBottom = prev; };
  }, [open]);

  if (!open) return null;

  const choose = (c: ConsentChoice) => {
    writeConsent(c);
    setCurrent(c);
    close();
  };

  const statusText =
    current === 'granted' ? 'You have accepted analytics cookies.'
      : current === 'denied' ? 'You have declined analytics cookies.'
        : null;

  return (
    <div
      ref={boxRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-desc"
      className="cookie-consent"
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <p id="cookie-consent-title" className="cookie-consent-title">Cookies on MHJ</p>
        {fromSettings && (
          <button type="button" onClick={close} aria-label="Close cookie settings" className="cookie-consent-close">
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <p id="cookie-consent-desc" className="cookie-consent-desc">
        We&apos;d like to use Google Analytics cookies to see which stories readers enjoy. The site works the same either way.{' '}
        <Link href="/cookies" className="cookie-consent-link">Cookie Policy</Link>
        {statusText && <><br /><span className="cookie-consent-status">{statusText}</span></>}
      </p>
      <div className="cookie-consent-actions">
        <button ref={firstBtnRef} type="button" className="cookie-consent-btn" onClick={() => choose('denied')}>
          Decline
        </button>
        <button type="button" className="cookie-consent-btn" onClick={() => choose('granted')}>
          Accept
        </button>
      </div>
    </div>
  );
}

/** 푸터 등에서 배너를 다시 여는 버튼. */
export function CookieSettingsButton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
    >
      Cookie settings
    </button>
  );
}
