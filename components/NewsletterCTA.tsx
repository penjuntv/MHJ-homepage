'use client';

import { useState } from 'react';
import Link from 'next/link';
import { trackEvent } from '@/lib/analytics';
import type { SubscribeSource } from '@/lib/constants';

interface Props {
  compact?: boolean;
  reducedPadding?: boolean;
  buttonText?: string;
  /** 가입 출처 라벨 — `subscribers.source` 로 저장된다. 목록은 lib/constants.ts `SUBSCRIBE_SOURCES`. */
  location?: SubscribeSource;
  variant?: 'hero-dark' | 'inline-thin';
  copy?: string;
}

export default function NewsletterCTA({ compact = false, reducedPadding = false, buttonText, location, variant, copy }: Props) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'duplicate' | 'error'>('idle');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setStatus('loading');
    trackEvent('subscribe_click', { location: location || 'unknown' });

    const res = await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // 어느 CTA 에서 가입했는지 남긴다 — 이게 없어 구독자 15명 중 12명의 출처가 null 이었다(2026-09-11 W6-C).
      body: JSON.stringify({ email, name: compact ? '' : name, source: location || 'unknown' }),
    });

    if (res.ok) {
      setStatus('success');
      setEmail('');
      setName('');
      // 키는 `location` — 아래 subscribe_complete 의 `source`(utm) 와 같은 이름이면 GA 맞춤 측정기준에서 둘이 한 칸에 섞인다.
      trackEvent('newsletter_subscribe', { location: location || 'unknown' });
      const utmSource = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('utm_source') || 'direct'
        : 'direct';
      trackEvent('subscribe_complete', { source: utmSource });
    } else if (res.status === 409) {
      setStatus('duplicate');
    } else {
      setStatus('error');
    }
  };

  /* ── Inline-thin variant (세션 4, 기사 끝) ── */
  if (variant === 'inline-thin') {
    const inlineCopy = copy || 'A quiet letter, a few times a month.';
    return (
      <section className="newsletter-cta-inline">
        <p className="cta-copy">{inlineCopy}</p>
        {status === 'success' || status === 'duplicate' ? (
          <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', margin: 0 }}>
            Welcome! Check your inbox 📬
          </p>
        ) : (
          <form onSubmit={submit} className="cta-form">
            <input
              type="email"
              placeholder="your@email.com"
              aria-label="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <button type="submit" disabled={status === 'loading'}>
              {status === 'loading' ? '...' : (buttonText || 'Subscribe →')}
            </button>
          </form>
        )}
        {/* 다른 두 변형과 같은 개인정보 안내 — 이 변형만 빠져 있었다(2026-11-27 개인정보 묶음) */}
        {status !== 'success' && status !== 'duplicate' && (
          <p style={{ fontSize: 11, color: 'var(--text-tertiary)', textAlign: 'center', margin: '8px 0 0' }}>
            By subscribing, you agree to our{' '}
            <Link href="/privacy" style={{ color: 'var(--text-tertiary)', textDecoration: 'underline' }}>
              Privacy Policy
            </Link>.
          </p>
        )}
        {status === 'error' && (
          <p style={{ fontSize: 12, color: '#ef4444', textAlign: 'center', margin: '8px 0 0' }}>
            Something went wrong.
          </p>
        )}
      </section>
    );
  }

  /* ── Compact version (sidebar) ── */
  if (compact) {
    return (
      <div style={{ textAlign: 'center' }}>
        <p style={{
          fontSize: 9,
          fontWeight: 900,
          letterSpacing: 4,
          textTransform: 'uppercase',
          color: 'var(--text-tertiary)',
          marginBottom: 8,
        }}>
          Mairangi Notes
        </p>

        <p style={{
          fontSize: 13,
          color: 'var(--text-secondary)',
          fontWeight: 500,
          lineHeight: 1.6,
          marginBottom: 14,
        }}>
          Stories from our family in Mairangi Bay.
        </p>

        {status === 'success' || status === 'duplicate' ? (
          <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', textAlign: 'center' }}>
            Welcome! Check your inbox 📬
          </p>
        ) : (
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="email"
                placeholder="Email"
                aria-label="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                style={{
                  flex: 1,
                  padding: '12px 16px',
                  borderRadius: 8,
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg)',
                  color: 'var(--text)',
                  fontSize: 14,
                  fontWeight: 500,
                  outline: 'none',
                  minWidth: 0,
                  fontFamily: 'inherit',
                }}
              />
              <button
                type="submit"
                disabled={status === 'loading'}
                style={{
                  padding: '12px 16px',
                  borderRadius: 8,
                  background: status === 'loading' ? 'rgba(0,0,0,0.4)' : 'var(--text)',
                  border: 'none',
                  color: 'var(--bg)',
                  fontSize: 11,
                  fontWeight: 900,
                  letterSpacing: 2,
                  textTransform: 'uppercase',
                  cursor: status === 'loading' ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {status === 'loading' ? '...' : (buttonText || 'Subscribe →')}
              </button>
            </div>
            <p style={{ fontSize: 10, color: 'var(--text-tertiary)', textAlign: 'center', margin: 0 }}>
              By subscribing, you agree to our{' '}
              <Link href="/privacy" style={{ color: 'var(--text-tertiary)', textDecoration: 'underline' }}>
                Privacy Policy
              </Link>.
            </p>
            {status === 'error' && (
              <p style={{ fontSize: 12, color: '#ef4444', textAlign: 'center', margin: 0 }}>
                Something went wrong.
              </p>
            )}
          </form>
        )}
      </div>
    );
  }

  const isDarkVariant = location === 'homepage_bottom';

  /* ── Full version ── */
  return (
    <section className={isDarkVariant ? 'newsletter-dark-variant' : undefined} style={{
      padding: isDarkVariant
        ? 'clamp(64px, 8vw, 128px) clamp(24px, 4vw, 40px)'
        : reducedPadding
          ? 'clamp(24px, 3vw, 48px) clamp(16px, 2vw, 24px)'
          : 'clamp(64px, 8vw, 128px) clamp(24px, 4vw, 40px)',
      background: isDarkVariant ? 'var(--newsletter-dark-bg)' : 'var(--bg-surface)',
      borderTop: isDarkVariant ? 'none' : '1px solid var(--border)',
    }}>
      <div style={{ maxWidth: 680, margin: '0 auto', textAlign: 'center' }}>

        {/* 뉴스레터 이름 */}
        <p style={{
          fontSize: 10,
          fontWeight: 900,
          letterSpacing: 5,
          textTransform: 'uppercase',
          color: isDarkVariant ? 'var(--newsletter-muted)' : 'var(--text-tertiary)',
          marginBottom: reducedPadding ? 8 : 16,
        }}>
          Mairangi Notes
        </p>

        {/* site_settings 주입 카피 (세션 4) */}
        {copy && (
          <p className="font-display" style={{
            fontSize: 18,
            fontStyle: 'italic',
            fontWeight: 300,
            lineHeight: 1.5,
            color: isDarkVariant ? 'var(--newsletter-soft)' : 'var(--text-secondary)',
            marginBottom: reducedPadding ? 16 : 20,
          }}>
            {copy}
          </p>
        )}

        {/* 헤드라인 — max 56px (DESIGN_RULES §5.3) */}
        <h2
          className="font-display"
          style={{
            fontSize: reducedPadding ? 'clamp(24px, 3.5vw, 36px)' : 'clamp(32px, 5vw, 56px)',
            fontWeight: 900,
            fontStyle: 'italic',
            letterSpacing: '-0.01em',
            color: isDarkVariant ? 'var(--newsletter-dark-text)' : 'var(--text)',
            lineHeight: 1.1,
            marginBottom: reducedPadding ? 24 : 16,
          }}
        >
          {/* 2026-11-10: "Weekly" 삭제 — 위 문구(관리자 설정 "a few times a month")와 발송 주기가 어긋났다 */}
          Stories from
          <br />Mairangi Bay.
        </h2>

        {/* 설명 */}
        {!reducedPadding && (
          <p style={{
            fontSize: 15,
            color: isDarkVariant ? 'var(--newsletter-soft)' : 'var(--text-secondary)',
            fontWeight: 500,
            lineHeight: 1.7,
            marginBottom: 48,
          }}>
            Family stories, school tips, and local guides from Mairangi Bay.
            <br />
            <span style={{ color: isDarkVariant ? 'var(--newsletter-muted)' : 'var(--text-tertiary)', fontSize: 13 }}>
              No spam. Unsubscribe anytime.
            </span>
          </p>
        )}

        {status === 'success' || status === 'duplicate' ? (
          <p style={{
            fontSize: 18,
            fontWeight: 700,
            color: isDarkVariant ? 'var(--newsletter-dark-text)' : 'var(--text)',
            padding: '24px 32px',
            borderRadius: 12,
            background: isDarkVariant ? 'var(--newsletter-field-bg)' : 'var(--bg)',
            border: `1px solid ${isDarkVariant ? 'var(--newsletter-field-border)' : 'var(--border)'}`,
            display: 'inline-block',
          }}>
            Welcome! Check your inbox 📬
          </p>
        ) : (
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 480, margin: '0 auto' }}>
            {/* 이름 (선택) */}
            {!reducedPadding && (
              <input
                type="text"
                placeholder="Name (optional)"
                aria-label="Name (optional)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{
                  padding: '16px 24px',
                  borderRadius: 8,
                  border: `1px solid ${isDarkVariant ? 'var(--newsletter-field-border)' : 'var(--border-medium)'}`,
                  background: isDarkVariant ? 'var(--newsletter-field-bg)' : 'var(--bg)',
                  color: isDarkVariant ? 'var(--newsletter-dark-text)' : 'var(--text)',
                  fontSize: 15,
                  fontWeight: 500,
                  outline: 'none',
                  width: '100%',
                  boxSizing: 'border-box',
                  fontFamily: 'inherit',
                }}
              />
            )}

            {/* 이메일 + 버튼 */}
            <div className="newsletter-form-row" style={{ display: 'flex', gap: 8 }}>
              <input
                type="email"
                placeholder="your@email.com"
                aria-label="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                style={{
                  flex: 1,
                  padding: '16px 24px',
                  borderRadius: 8,
                  border: `1px solid ${isDarkVariant ? 'var(--newsletter-field-border)' : 'var(--border-medium)'}`,
                  background: isDarkVariant ? 'var(--newsletter-field-bg)' : 'var(--bg)',
                  color: isDarkVariant ? 'var(--newsletter-dark-text)' : 'var(--text)',
                  fontSize: 15,
                  fontWeight: 500,
                  outline: 'none',
                  minWidth: 0,
                  fontFamily: 'inherit',
                }}
              />
              <button
                type="submit"
                disabled={status === 'loading'}
                style={{
                  padding: '16px 24px',
                  borderRadius: 8,
                  background: status === 'loading' ? 'rgba(0,0,0,0.4)' : isDarkVariant ? 'var(--newsletter-dark-text)' : 'var(--text)',
                  border: 'none',
                  color: isDarkVariant ? 'var(--newsletter-dark-bg)' : 'var(--bg)',
                  fontSize: 12,
                  fontWeight: 900,
                  letterSpacing: 2,
                  textTransform: 'uppercase',
                  cursor: status === 'loading' ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'opacity 0.2s ease',
                  flexShrink: 0,
                }}
              >
                {status === 'loading' ? '...' : (buttonText || 'Subscribe →')}
              </button>
            </div>

            {/* Privacy 동의 문구 */}
            <p style={{ fontSize: 11, color: isDarkVariant ? 'var(--newsletter-muted)' : 'var(--text-tertiary)', textAlign: 'center', margin: 0 }}>
              By subscribing, you agree to our{' '}
              <Link href="/privacy" style={{ color: isDarkVariant ? 'var(--newsletter-muted)' : 'var(--text-tertiary)', textDecoration: 'underline' }}>
                Privacy Policy
              </Link>.
            </p>

            {/* 피드백 메시지 */}
            {status === 'error' && (
              <p style={{ fontSize: 13, color: '#ef4444', textAlign: 'center', margin: 0 }}>
                Something went wrong. Please try again.
              </p>
            )}
          </form>
        )}

      </div>
    </section>
  );
}
