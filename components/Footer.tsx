'use client';

import Link from 'next/link';
import { Rss } from 'lucide-react';
import { CookieSettingsButton } from '@/components/CookieConsent';

/* ── Inline SVG icons (20px, monochrome) ── */
function InstagramIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

function YouTubeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19.1c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.43z" />
      <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" />
    </svg>
  );
}

function ThreadsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10" />
      <path d="M17.5 8.3c-1-1.6-2.8-2.5-5-2.3-2.4.2-4.3 1.7-5 4-.5 1.6-.3 3.4.5 4.8 1.2 2 3.4 3 5.6 2.6 1.6-.3 2.8-1.2 3.6-2.5" />
      <path d="M14.5 9.5c.8.4 1.4 1.1 1.5 2 .2 1.3-.5 2.5-1.7 3-1 .4-2.2.2-3-.5-.6-.6-.9-1.4-.8-2.3.1-1 .7-1.8 1.5-2.2.6-.3 1.3-.3 2 0z" />
    </svg>
  );
}

function SocialLink({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      style={{
        color: 'rgba(255,255,255,0.62)',
        transition: 'color 200ms',
        display: 'flex',
        alignItems: 'center',
      }}
      onMouseEnter={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.9)'; }}
      onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.62)'; }}
    >
      {children}
    </a>
  );
}

interface FooterProps {
  siteSubtitle?: string;
  footerDescription?: string;
  contactLocation?: string;
  contactEmail?: string;
  socialInstagram?: string;
  socialFacebook?: string;
  socialYoutube?: string;
  socialThreads?: string;
}

export default function Footer({
  siteSubtitle = 'Family Archive',
  footerDescription = 'A family archive from Mairangi Bay, Auckland.',
  contactLocation = 'Mairangi Bay, Auckland, New Zealand',
  contactEmail = 'hello@mhj.nz',
  socialInstagram,
  socialFacebook,
  socialYoutube,
  socialThreads,
}: FooterProps) {
  // 푸터 배경은 테마와 무관하게 #111111 이다 — 브랜드 색을 테마에 따라 바꾸면 라이트에서
  // 로고(3.86:1)와 부제가 서로 다른 갈색이 되고 대비도 얕아진다. 락업 전체를 밝은 짝으로 고정한다.
  const brandColor = 'var(--mhj-brown-dark)';  /* #111111 위 8.46:1 */
  const descLines = footerDescription.split('\n');

  return (
    <footer style={{ background: '#111111', padding: '96px clamp(20px, 4vw, 40px) 48px' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))',
          gap: '80px',
          maxWidth: '1320px',
          margin: '0 auto',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          paddingBottom: '80px',
        }}
      >
        {/* Brand */}
        <div>
          <Link
            href="/"
            style={{ textDecoration: 'none', display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', marginBottom: '24px' }}
          >
            <span
              className="font-display"
              style={{ fontSize: 28, fontWeight: 400, letterSpacing: '0.05em', color: brandColor, lineHeight: 1 }}
            >
              MHJ
            </span>
            <span style={{ width: 56, height: 1, background: brandColor, display: 'block', margin: '5px 0' }} />
            <span
              style={{
                fontFamily: 'var(--font-inter), Inter, sans-serif',
                fontSize: 10,
                fontWeight: 400,
                letterSpacing: '0.28em',
                color: brandColor,
                textTransform: 'lowercase',
                lineHeight: 1,
              }}
            >
              my mairangi
            </span>
          </Link>
          <p
            style={{
              fontSize: '14px',
              color: 'rgba(255,255,255,0.62)',
              lineHeight: '1.8',
              fontWeight: 500,
            }}
          >
            {descLines.map((line, i) => (
              <span key={i}>{line}{i < descLines.length - 1 && <br />}</span>
            ))}
          </p>
        </div>

        {/* Explore */}
        <div>
          <div
            className="font-black uppercase"
            style={{
              fontSize: '10px',
              letterSpacing: '4px',
              color: 'rgba(255,255,255,0.5)',  /* 0.3 은 #111111 위에서 2.67:1 — 10px 라벨은 4.5:1 이 필요하다 */
              marginBottom: '24px',
            }}
          >
            Explore
          </div>
          <div className="flex flex-col" style={{ gap: '12px' }}>
            {[
              { label: 'About',      href: '/about' },
              { label: 'Journal',    href: '/blog' },
              { label: 'Magazine',   href: '/magazine' },
              { label: 'Gallery',    href: '/gallery' },
              { label: 'StoryPress', href: '/storypress' },
              { label: 'Privacy',    href: '/privacy' },
              { label: 'Cookies',    href: '/cookies' },
              { label: 'Terms',      href: '/terms' },
            ].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                {...(link.href === '/storypress' ? { 'data-track': 'storypress_click', 'data-track-location': 'footer' } : {})}
                className="font-bold uppercase transition-colors duration-300 hover:text-white"
                style={{
                  fontSize: '14px',
                  letterSpacing: '3px',
                  color: 'rgba(255,255,255,0.62)',
                  textDecoration: 'none',
                }}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        {/* Contact */}
        <div>
          <div
            className="font-black uppercase"
            style={{
              fontSize: '10px',
              letterSpacing: '4px',
              color: 'rgba(255,255,255,0.5)',  /* 0.3 은 #111111 위에서 2.67:1 — 10px 라벨은 4.5:1 이 필요하다 */
              marginBottom: '24px',
            }}
          >
            Contact
          </div>
          <div className="flex flex-col" style={{ gap: '8px' }}>
            <p className="font-bold" style={{ fontSize: '14px', color: 'rgba(255,255,255,0.62)' }}>
              {contactLocation}
            </p>
            <a
              href={`mailto:${contactEmail}`}
              className="font-bold transition-colors duration-200"
              style={{ fontSize: '14px', color: 'rgba(255,255,255,0.62)', textDecoration: 'none' }}
              onMouseEnter={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.9)'; }}
              onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.62)'; }}
            >
              {contactEmail}
            </a>

            {/* SNS Icons */}
            <div style={{ display: 'flex', gap: '16px', marginTop: '16px' }}>
              {socialInstagram && (
                <SocialLink href={socialInstagram} label="Instagram">
                  <InstagramIcon />
                </SocialLink>
              )}
              {socialFacebook && (
                <SocialLink href={socialFacebook} label="Facebook">
                  <FacebookIcon />
                </SocialLink>
              )}
              {socialYoutube && (
                <SocialLink href={socialYoutube} label="YouTube">
                  <YouTubeIcon />
                </SocialLink>
              )}
              {socialThreads && (
                <SocialLink href={socialThreads} label="Threads">
                  <ThreadsIcon />
                </SocialLink>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div
        className="flex items-center justify-between"
        style={{
          maxWidth: '1320px',
          margin: '64px auto 0',
          paddingTop: '32px',
          borderTop: '1px solid rgba(255,255,255,0.1)',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <p
          style={{ fontSize: '10px', color: 'rgba(255,255,255,0.5)', letterSpacing: '2px' }}
          className="font-black uppercase"
        >
          &copy; 2026 My Mairangi Journal
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          {/* 분석 쿠키 선택을 어느 나라에서든 다시 여는 버튼(동의 띠, 2026-11-27) */}
          <CookieSettingsButton
            className="footer-cookie-settings font-black uppercase"
            style={{ fontSize: '10px', color: 'rgba(255,255,255,0.62)', letterSpacing: '2px', textDecoration: 'underline' }}
          />
          <p
            style={{ fontSize: '10px', color: 'rgba(255,255,255,0.5)', letterSpacing: '2px' }}
            className="font-black uppercase"
          >
            {siteSubtitle}
          </p>
          <Link href="/feed.xml" title="RSS Feed" className="rss-icon-link">
            <Rss size={14} />
          </Link>
        </div>
      </div>
    </footer>
  );
}
