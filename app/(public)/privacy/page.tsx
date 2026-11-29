import Link from 'next/link';
import type { Metadata } from 'next';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.mhj.nz';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What personal information MHJ collects, why, who helps us process it, how long we keep it, and your rights in New Zealand, Australia, the EU/UK, Korea and California.',
  robots: { index: false, follow: true },
  alternates: { canonical: `${SITE_URL}/privacy` },
};

const sectionStyle: React.CSSProperties = {
  marginBottom: 48,
};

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

const ulStyle: React.CSSProperties = {
  fontSize: 16,
  lineHeight: 1.7,
  color: 'var(--text-secondary)',
  fontWeight: 500,
  paddingLeft: 24,
  marginBottom: 16,
  listStyleType: 'disc',
};

const liStyle: React.CSSProperties = {
  marginBottom: 8,
};

const linkStyle: React.CSSProperties = { color: 'var(--text)', fontWeight: 700, textDecoration: 'underline' };

const h3Style: React.CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  color: 'var(--text)',
  margin: '24px 0 8px',
};

const Mail = () => <a href="mailto:hello@mhj.nz" style={linkStyle}>hello@mhj.nz</a>;

export default function PrivacyPage() {
  // 레이아웃의 <main> 안이라 여기서 또 <main> 을 쓰면 랜드마크가 중첩·중복된다.
  // 2026-11-27 개인정보 묶음: 빠졌던 수집·서비스(자체 방문 통계·Vercel·Google Fonts)·보관 기간·나라별 권리·Privacy Officer 추가.
  // 사람 이름은 쓰지 않는다(직함만) — CLAUDE.md 규칙 10. 쿠키 세부는 /cookies.
  return (
    <div
      style={{
        maxWidth: 720,
        margin: '0 auto',
        padding: 'clamp(64px, 8vw, 96px) clamp(20px, 4vw, 32px)',
      }}
    >
      {/* Label */}
      <span
        style={{
          fontSize: 11,
          fontWeight: 900,
          letterSpacing: 3,
          textTransform: 'uppercase',
          color: 'var(--text-tertiary)',
          display: 'block',
          marginBottom: 16,
        }}
      >
        Last updated: November 2026
      </span>

      {/* Title */}
      <h1
        className="font-display"
        style={{
          fontSize: 'clamp(32px, 4vw, 48px)',
          fontWeight: 900,
          letterSpacing: -2,
          lineHeight: 0.9,
          color: 'var(--text)',
          marginBottom: 48,
        }}
      >
        Privacy Policy
      </h1>

      {/* 1 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>1. Who We Are</h2>
        <p style={pStyle}>
          MHJ &mdash; My Mairangi Journal (mhj.nz) is a family lifestyle magazine based in
          Mairangi Bay, Auckland, New Zealand. We are responsible for the personal information
          described here. This policy follows the New Zealand Privacy Act 2020 and also explains
          the rights readers have under other laws (section 7).
        </p>
        <p style={pStyle}>
          <strong>Privacy Officer:</strong> MHJ Privacy Officer, <Mail />
        </p>
      </section>

      {/* 2 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>2. What Information We Collect</h2>
        <ul style={ulStyle}>
          <li style={liStyle}>
            <strong>Newsletter subscription:</strong> your email address, your name if you give it,
            and which sign-up box you used (for example &ldquo;end of article&rdquo;).
          </li>
          <li style={liStyle}>
            <strong>Blog comments:</strong> display name, email address (never shown publicly) and your comment.
          </li>
          <li style={liStyle}>
            <strong>Magazine comments:</strong> the nickname you choose and your comment, both shown publicly.
          </li>
          <li style={liStyle}>
            <strong>Article reactions:</strong> a scrambled (hashed) version of your IP address, not
            the address itself, so the same person can&apos;t vote twice.
          </li>
          <li style={liStyle}>
            <strong>Our own visit counts:</strong> the page you open, where you came from (the referring
            site or campaign link), device type (mobile, tablet or desktop), country, time spent reading, how far you
            scroll, which links you click and page-speed timings, linked by a random ID that lasts only while the tab is open. We do not
            store your IP address or set a cookie for this.
          </li>
          <li style={liStyle}>
            <strong>Google Analytics (GA4):</strong> pages visited and general usage, linked to a random
            identifier in a cookie. In the EU, the EEA, the UK and Switzerland this only runs after you accept it.
          </li>
          <li style={liStyle}>
            <strong>Technical data:</strong> like every website, our host receives your IP address and
            browser details to deliver pages and protect the site from abuse (for example, limiting how
            often comments can be posted).
          </li>
        </ul>
        <p style={pStyle}>
          We don&apos;t ask for payment details, ID numbers or any sensitive information, and we don&apos;t
          build advertising profiles.
        </p>
      </section>

      {/* 3 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>3. How We Use It (and Our Legal Basis)</h2>
        <ul style={ulStyle}>
          <li style={liStyle}>
            <strong>Email address:</strong> to send our newsletter &ldquo;Mairangi Notes&rdquo; and a short
            welcome series. Basis: your consent when you subscribe. You can unsubscribe at any time.
          </li>
          <li style={liStyle}>
            <strong>Comment details:</strong> to show your comment after we approve it, and to contact you
            only if we need to about that comment. Basis: our legitimate interest in running a comment section.
          </li>
          <li style={liStyle}>
            <strong>Visit counts and analytics:</strong> to understand which stories are useful and to keep the
            site fast. Basis: our legitimate interest for our own cookie-free counts; your consent for Google
            Analytics where the law requires it.
          </li>
        </ul>
        <p style={pStyle}>
          We do not sell, rent or trade your personal information, and we do not share it for advertising.
        </p>
      </section>

      {/* 4 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>4. Services That Help Us (and Where Your Data Goes)</h2>
        <p style={pStyle}>
          These companies process information for us. Some are outside New Zealand, so your information may
          be stored or handled overseas. We choose established providers that protect data with encryption and
          contracts.
        </p>
        <ul style={ulStyle}>
          <li style={liStyle}>
            <strong>Supabase</strong> &mdash; Sydney, Australia: our database (subscribers, comments, visit counts).
          </li>
          <li style={liStyle}>
            <strong>Vercel</strong> &mdash; United States: website hosting (our server runs in Sydney) and cookie-free visit and page-speed measurement.
          </li>
          <li style={liStyle}>
            <strong>Resend</strong> &mdash; United States: sending our emails (receives your email address and name).
          </li>
          <li style={liStyle}>
            <strong>Google</strong> &mdash; United States: Google Analytics, Google Fonts, and Google Maps on posts
            that show a map. Our typefaces are downloaded from Google&apos;s servers, so Google receives your IP
            address when a page loads.
          </li>
        </ul>
        <p style={pStyle}>
          Our Instagram feed is fetched by our server, so viewing it doesn&apos;t send your information to Instagram.
          Videos we embed use YouTube&apos;s privacy-enhanced (youtube-nocookie.com) mode.
        </p>
      </section>

      {/* 5 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>5. How Long We Keep It</h2>
        <ul style={ulStyle}>
          <li style={liStyle}>
            <strong>Newsletter:</strong> while you are subscribed. When you unsubscribe we keep only your email
            address on a do-not-send list, so we never email you again by mistake. Ask us and we will delete it completely.
          </li>
          <li style={liStyle}>
            <strong>Comments:</strong> until you ask us to remove them, or we remove them.
          </li>
          <li style={liStyle}>
            <strong>Our own visit counts:</strong> deleted automatically after 26 months.
          </li>
          <li style={liStyle}>
            <strong>Google Analytics:</strong> kept by Google under its retention settings, at most 14 months.
          </li>
        </ul>
      </section>

      {/* 6 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>6. Cookies</h2>
        <p style={pStyle}>
          We use one optional cookie (Google Analytics) and a little browser storage the site needs, such as your
          dark-mode setting. The full list, and how to change your choice, is in our{' '}
          <Link href="/cookies" style={linkStyle}>Cookie Policy</Link>. No advertising cookies or tracking pixels are used.
        </p>
      </section>

      {/* 7 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>7. Your Rights</h2>
        <p style={pStyle}>
          Wherever you live, you can ask us to show you, correct or delete the personal information we hold about
          you, and you can unsubscribe from our newsletter at any time using the link in every email or at{' '}
          <Link href="/unsubscribe" style={linkStyle}>mhj.nz/unsubscribe</Link>. Email <Mail /> &mdash; we may ask
          you to confirm it&apos;s you, and there is no charge. Depending on where you live, you also have these rights:
        </p>

        <h3 style={h3Style}>New Zealand</h3>
        <p style={pStyle}>
          Under the Privacy Act 2020 you can access and correct your information. We reply within 20 working days.
          You can complain to the{' '}
          <a href="https://www.privacy.org.nz" target="_blank" rel="noopener noreferrer" style={linkStyle}>Privacy Commissioner</a>.
        </p>

        <h3 style={h3Style}>Australia</h3>
        <p style={pStyle}>
          Under the Australian Privacy Principles you can access and correct your information, and we reply within
          30 days. Some of your information is handled overseas (section 4). You can complain to the{' '}
          <a href="https://www.oaic.gov.au" target="_blank" rel="noopener noreferrer" style={linkStyle}>OAIC</a>.
        </p>

        <h3 style={h3Style}>European Union, EEA, United Kingdom and Switzerland</h3>
        <p style={pStyle}>
          Under the GDPR and UK GDPR you can access, correct, delete or move your data, object to or limit how we use
          it, and withdraw consent at any time (for example through Cookie settings, or by unsubscribing) without
          affecting what happened before. We reply within one month. You can complain to your local data protection authority.
        </p>

        <h3 style={h3Style}>South Korea</h3>
        <p style={pStyle}>
          Under the Personal Information Protection Act you can ask to see, correct or delete your information, or ask
          us to stop processing it. We reply within 10 days. Your information is transferred overseas to the services
          and countries listed in section 4, for the purposes and periods in sections 3 and 5.
        </p>

        <h3 style={h3Style}>California and other US states</h3>
        <p style={pStyle}>
          We do not sell or share personal information for advertising, and we will never treat you differently for
          using your privacy rights.
        </p>
      </section>

      {/* 8 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>8. Children&apos;s Privacy</h2>
        <p style={pStyle}>
          While our content discusses family life including our children, we do not knowingly collect personal
          information from children under 16. The newsletter subscription and comment features are intended for
          adults. If you think a child has given us information, email us and we will delete it.
        </p>
      </section>

      {/* 9 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>9. Security</h2>
        <p style={pStyle}>
          Information is sent over encrypted connections and stored with encryption. Only site administrators can see
          subscriber and comment details. If a privacy breach is likely to cause serious harm, we will tell the people
          affected and the relevant regulator.
        </p>
      </section>

      {/* 10 */}
      <section style={sectionStyle}>
        <h2 style={h2Style}>10. Changes to This Policy</h2>
        <p style={pStyle}>
          We may update this policy from time to time. The &ldquo;Last updated&rdquo; date at the top shows the latest
          version. If we make an important change, we will say so on the site or in our newsletter.
        </p>
      </section>

      {/* 11 */}
      <section style={{ marginBottom: 0 }}>
        <h2 style={h2Style}>11. Contact Us</h2>
        <p style={pStyle}>
          Questions about this policy or your personal information:
        </p>
        <p style={{ ...pStyle, marginBottom: 8 }}>
          Email: <Mail />
        </p>
        <p style={pStyle}>
          Location: Mairangi Bay, Auckland, New Zealand
        </p>
      </section>
    </div>
  );
}
