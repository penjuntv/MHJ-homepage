import type { Metadata } from 'next';
import Link from 'next/link';
import { CookieSettingsButton } from '@/components/CookieConsent';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.mhj.nz';

// /privacy 와 같은 취급 — 법적 안내 페이지는 검색 결과에 올리지 않는다(2026-11-27 개인정보 묶음).
export const metadata: Metadata = {
  title: 'Cookie Policy',
  description: 'The cookies and browser storage MHJ uses, why, and how long they last.',
  robots: { index: false, follow: true },
  alternates: { canonical: `${SITE_URL}/cookies` },
};

const sectionStyle: React.CSSProperties = { marginBottom: 48 };

const h2Style: React.CSSProperties = {
  fontSize: 'clamp(20px, 2vw, 24px)',
  fontWeight: 700,
  color: 'var(--text)',
  marginBottom: 16,
  lineHeight: 1.3,
};

const pStyle: React.CSSProperties = {
  fontSize: 16,
  lineHeight: 1.7,
  color: 'var(--text-secondary)',
  fontWeight: 500,
  marginBottom: 16,
};

const linkStyle: React.CSSProperties = { color: 'var(--text)', fontWeight: 700, textDecoration: 'underline' };

const thStyle: React.CSSProperties = {
  textAlign: 'left',
  fontSize: 11,
  fontWeight: 900,
  letterSpacing: 2,
  textTransform: 'uppercase',
  color: 'var(--text-tertiary)',
  padding: '0 12px 12px 0',
  borderBottom: '1px solid var(--border-medium)',
  whiteSpace: 'nowrap',
};

const tdStyle: React.CSSProperties = {
  fontSize: 14,
  lineHeight: 1.6,
  color: 'var(--text-secondary)',
  fontWeight: 500,
  padding: '12px 12px 12px 0',
  borderBottom: '1px solid var(--border-medium)',
  verticalAlign: 'top',
};

type Row = { name: string; type: string; by: string; purpose: string; lasts: string };

/** 실제로 쓰는 키만 — 코드에서 새 저장소 키를 만들면 여기에도 적는다. */
const ANALYTICS: Row[] = [
  { name: '_ga, _ga_<ID>', type: 'Cookie', by: 'Google Analytics', purpose: 'Counts visits and which pages are read. Set only if analytics is allowed (see below).', lasts: '2 years' },
];

const ESSENTIAL: Row[] = [
  { name: 'mhj-consent', type: 'Local storage', by: 'MHJ', purpose: 'Remembers your cookie choice.', lasts: 'Until you clear it' },
  { name: 'mhj-theme', type: 'Local storage', by: 'MHJ', purpose: 'Remembers light or dark mode.', lasts: 'Until you clear it' },
  { name: 'mhj_sid', type: 'Session storage', by: 'MHJ', purpose: 'A random ID for this tab only, used for our own anonymous visit counts. No cookie, no IP address stored. Not sent if you decline analytics.', lasts: 'Until you close the tab' },
  { name: 'mhj_utm', type: 'Session storage', by: 'MHJ', purpose: 'If you arrived from a campaign link (for example our Instagram), remembers that link tag so our visit counts credit the right source.', lasts: 'Until you close the tab' },
  { name: 'viewed:*, blog_read_*, scroll_depth_*', type: 'Session storage', by: 'MHJ', purpose: 'Makes sure one story is counted only once per tab (view, finished reading, how far you scrolled).', lasts: 'Until you close the tab' },
  { name: 'mhj_comment_last', type: 'Session storage', by: 'MHJ', purpose: 'Time of your last blog comment, to stop accidental repeat posts.', lasts: 'Until you close the tab' },
  { name: 'mag_nickname', type: 'Session storage', by: 'MHJ', purpose: 'Remembers the nickname you used for magazine comments.', lasts: 'Until you close the tab' },
  { name: 'mag_liked, mag_spread_liked', type: 'Session storage', by: 'MHJ', purpose: 'Stops the same magazine page being liked twice.', lasts: 'Until you close the tab' },
  { name: 'sb-*', type: 'Cookie', by: 'Supabase', purpose: 'Sign-in for site administrators only. Readers never get these.', lasts: 'Session' },
  { name: 'mhj_track_optout', type: 'Local storage', by: 'MHJ', purpose: 'Marks site administrators’ own devices so their visits are not counted. Readers never get this.', lasts: 'Until you clear it' },
];

function StorageTable({ rows, caption }: { rows: Row[]; caption: string }) {
  return (
    // 600px 이하에서는 행마다 카드로 쌓인다(globals.css .cookie-table) — 좁은 표에서 이름이 글자 단위로 끊겼다.
    // display:block 이 되면 일부 브라우저가 표 의미를 버리므로 role 을 명시한다.
    <div style={{ marginBottom: 16 }}>
      <table role="table" className="cookie-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <caption style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{caption}</caption>
        <thead>
          <tr>
            <th role="columnheader" scope="col" style={thStyle}>Name</th>
            <th role="columnheader" scope="col" style={thStyle}>Type</th>
            <th role="columnheader" scope="col" style={thStyle}>Set by</th>
            <th role="columnheader" scope="col" style={thStyle}>Purpose</th>
            <th role="columnheader" scope="col" style={thStyle}>Lasts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr role="row" key={r.name}>
              <td role="cell" data-label="Name" style={{ ...tdStyle, color: 'var(--text)', fontWeight: 700 }}><code>{r.name}</code></td>
              <td role="cell" data-label="Type" style={tdStyle}>{r.type}</td>
              <td role="cell" data-label="Set by" style={tdStyle}>{r.by}</td>
              <td role="cell" data-label="Purpose" style={tdStyle}>{r.purpose}</td>
              <td role="cell" data-label="Lasts" style={tdStyle}>{r.lasts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CookiesPage() {
  // 레이아웃의 <main> 안이라 여기서 또 <main> 을 쓰지 않는다(/privacy 와 같다).
  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: 'clamp(64px, 8vw, 96px) clamp(20px, 4vw, 32px)' }}>
      <span
        style={{
          fontSize: 11, fontWeight: 900, letterSpacing: 3, textTransform: 'uppercase',
          color: 'var(--text-tertiary)', display: 'block', marginBottom: 16,
        }}
      >
        Last updated: November 2026
      </span>

      <h1
        className="font-display"
        style={{ fontSize: 'clamp(32px, 4vw, 48px)', fontWeight: 900, letterSpacing: -2, lineHeight: 0.9, color: 'var(--text)', marginBottom: 48 }}
      >
        Cookie Policy
      </h1>

      <section style={sectionStyle}>
        <h2 style={h2Style}>1. The short version</h2>
        <p style={pStyle}>
          MHJ uses one kind of optional cookie: Google Analytics, to see which stories people read.
          Everything else listed below is small browser storage the site needs to work, such as remembering
          dark mode. We use no advertising cookies and no tracking pixels.
        </p>
        <p style={pStyle}>
          This page sits alongside our{' '}
          <Link href="/privacy" style={linkStyle}>Privacy Policy</Link>.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>2. When analytics cookies are used</h2>
        <ul style={{ ...pStyle, paddingLeft: 24, listStyleType: 'disc' }}>
          <li style={{ marginBottom: 8 }}>
            <strong>In the EU, the EEA, the UK and Switzerland:</strong> only after you choose
            &ldquo;Accept&rdquo;. Until then Google Analytics is not loaded at all.
          </li>
          <li style={{ marginBottom: 8 }}>
            <strong>Everywhere else:</strong> Google Analytics is on by default, and you can switch it off at any time.
          </li>
        </ul>
        <p style={pStyle}>
          You can change your choice whenever you like:{' '}
          <CookieSettingsButton
            className="footer-cookie-settings"
            style={{ ...linkStyle, fontSize: 16 }}
          />
          . If you decline, we also delete existing Google Analytics cookies and stop sending our own anonymous visit counts.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>3. Optional: analytics</h2>
        <StorageTable rows={ANALYTICS} caption="Optional analytics cookies" />
        <p style={pStyle}>
          Google may process this data in the United States. See{' '}
          <a href="https://policies.google.com/technologies/cookies" target="_blank" rel="noopener noreferrer" style={linkStyle}>
            how Google uses cookies
          </a>.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>4. Needed for the site to work</h2>
        <StorageTable rows={ESSENTIAL} caption="Storage needed for the site to work" />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>5. Other services that see your visit</h2>
        <p style={pStyle}>
          Your browser connects to these services, so they receive your IP address:
        </p>
        <ul style={{ ...pStyle, paddingLeft: 24, listStyleType: 'disc' }}>
          <li style={{ marginBottom: 8 }}><strong>Google Fonts:</strong> our typefaces are downloaded from Google&apos;s servers.</li>
          <li style={{ marginBottom: 8 }}><strong>Vercel</strong> (our host): cookie-free page-speed and visit measurement.</li>
          <li style={{ marginBottom: 8 }}>
            <strong>YouTube:</strong> embedded videos use the privacy-enhanced youtube-nocookie.com address.
            YouTube may store data in your browser only once you press play.
          </li>
          <li style={{ marginBottom: 8 }}>
            <strong>Google Maps:</strong> some posts show a map from Google. Google receives your visit when that
            map loads and may store data in your browser under its own policy.
          </li>
        </ul>
      </section>

      <section style={{ marginBottom: 0 }}>
        <h2 style={h2Style}>6. Contact</h2>
        <p style={pStyle}>
          Questions about cookies:{' '}
          <a href="mailto:hello@mhj.nz" style={linkStyle}>hello@mhj.nz</a>.
        </p>
      </section>
    </div>
  );
}
