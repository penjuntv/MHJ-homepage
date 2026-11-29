import Link from 'next/link';
import type { Metadata } from 'next';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.mhj.nz';

// /privacy·/cookies 와 같은 취급 — 법적 안내 페이지는 검색 결과에 올리지 않는다.
export const metadata: Metadata = {
  title: 'Terms of Use',
  description: 'The rules for reading, sharing and commenting on MHJ, how sponsored posts and affiliate links work, and the law that applies.',
  robots: { index: false, follow: true },
  alternates: { canonical: `${SITE_URL}/terms` },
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

const ulStyle: React.CSSProperties = {
  ...pStyle,
  paddingLeft: 24,
  listStyleType: 'disc',
};

const liStyle: React.CSSProperties = { marginBottom: 8 };

const linkStyle: React.CSSProperties = { color: 'var(--text)', fontWeight: 700, textDecoration: 'underline' };

const Mail = () => <a href="mailto:hello@mhj.nz" style={linkStyle}>hello@mhj.nz</a>;

/**
 * 2026-11-29 신설. 문장은 실제 동작에 맞춘다 — 바뀌면 같이 고친다:
 * 블로그 댓글 = 승인 뒤 공개(app/api/comments) · 매거진 댓글 = 바로 공개(components/MagazineViewer) ·
 * 제휴 링크 = mhj.nz/go/…(app/go/[slug]) · 스폰서 글 = "Sponsored" 표시(blog/[slug]) · AI Insight = Gemini(app/api/ai-insight).
 * 사람 이름은 쓰지 않는다(직함·MHJ 만) — CLAUDE.md 규칙 10.
 */
export default function TermsPage() {
  return (
    <div
      style={{
        maxWidth: 720,
        margin: '0 auto',
        padding: 'clamp(64px, 8vw, 96px) clamp(20px, 4vw, 32px)',
      }}
    >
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
        Terms of Use
      </h1>

      <section style={sectionStyle}>
        <h2 style={h2Style}>1. About These Terms</h2>
        <p style={pStyle}>
          MHJ &mdash; My Mairangi Journal (mhj.nz) is a family lifestyle magazine run from Mairangi Bay, Auckland,
          New Zealand. These terms apply when you read the site, subscribe to our newsletter or leave a comment.
          By using the site you agree to them. Reading MHJ is free, and you don&apos;t need an account.
        </p>
        <p style={pStyle}>
          How we handle personal information is explained in our{' '}
          <Link href="/privacy" style={linkStyle}>Privacy Policy</Link> and{' '}
          <Link href="/cookies" style={linkStyle}>Cookie Policy</Link>.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>2. Our Stories, Photos and Magazine</h2>
        <p style={pStyle}>
          The articles, photographs, illustrations, magazine issues and design on MHJ belong to MHJ or to the people
          who gave us permission to use their work. You are welcome to read them, and to share a link or a short
          quote with credit to MHJ and a link back to the original page.
        </p>
        <ul style={ulStyle}>
          <li style={liStyle}>
            Please don&apos;t republish whole articles, magazine pages or photos, or use them in your own products,
            ads or social media accounts, without asking us first.
          </li>
          <li style={liStyle}>
            Many of our photos show our family, including our children. Please never copy, edit or reuse photos of
            people from MHJ.
          </li>
        </ul>
        <p style={pStyle}>
          To ask about using our work, email <Mail />.
        </p>
        <p style={pStyle}>
          If you appear in one of our photos or stories and would like it changed or taken down, if you think we have
          used your work without permission, or if you spot a mistake, email <Mail /> and we will look at it promptly.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>3. General Information, Not Professional Advice</h2>
        <p style={pStyle}>
          We write about our own experience of family life in New Zealand &mdash; schools, settling in, places,
          prices and everyday tips. It is general information, not legal, immigration, financial, medical or other
          professional advice. Details such as school zones, fees, opening hours and rules change, so please check with
          the official source before you rely on them.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>4. AI Insight</h2>
        <p style={pStyle}>
          On our Journal posts, the &ldquo;AI Insight&rdquo; button asks an AI service (Google Gemini) to write a short
          reflection on the article. That text is written by AI, not by us, and it can be inaccurate or miss the
          point. Treat it as a light extra, not as part of the article.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>5. Comments</h2>
        <p style={pStyle}>
          Blog comments appear after we review them. Magazine comments appear straight away with the nickname you
          choose. You are responsible for what you post. Please don&apos;t post anything that:
        </p>
        <ul style={ulStyle}>
          <li style={liStyle}>is abusive, hateful, threatening or harassing;</li>
          <li style={liStyle}>shares someone else&apos;s personal details or photos;</li>
          <li style={liStyle}>is spam, advertising or unrelated links;</li>
          <li style={liStyle}>copies someone else&apos;s work or breaks the law.</li>
        </ul>
        <p style={pStyle}>
          Your comment stays yours, but by posting it you let us show it on MHJ. We may decline or remove any comment, and limit how often comments can be posted. To have your own comment removed, email{' '}
          <Mail />.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>6. Newsletter</h2>
        <p style={pStyle}>
          Our newsletter, &ldquo;Mairangi Notes&rdquo;, is free. You can unsubscribe at any time using the link in
          every email or at <Link href="/unsubscribe" style={linkStyle}>mhj.nz/unsubscribe</Link>.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>7. Sponsored Posts and Affiliate Links</h2>
        <p style={pStyle}>
          MHJ is supported in part by local partners. Posts paid for by a business are labelled &ldquo;Sponsored&rdquo;
          at the top. Some links in our posts, including links that start with mhj.nz/go/, are affiliate links: if you
          buy something after clicking one, we may earn a commission. Any purchase is between you and that business,
          on its own terms.
        </p>
        <p style={pStyle}>
          Businesses that want to work with us can see our <Link href="/media-kit" style={linkStyle}>Media Kit</Link>.
          Each partnership is agreed with us separately.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>8. Other Websites and StoryPress</h2>
        <p style={pStyle}>
          We link to other websites, maps and videos that we think are useful. We don&apos;t control them and
          aren&apos;t responsible for their content or how they handle your information.
        </p>
        <p style={pStyle}>
          StoryPress, the children&apos;s English storybook app we introduce at{' '}
          <Link href="/storypress" style={linkStyle}>mhj.nz/storypress</Link>, is a separate service at app.mhj.nz
          with its own{' '}
          <a href="https://app.mhj.nz/terms" target="_blank" rel="noopener noreferrer" style={linkStyle}>Terms of Service</a>
          {' '}and Privacy Policy. Signing up or paying for StoryPress is covered by those terms, not these.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>9. Using the Site Fairly</h2>
        <p style={pStyle}>
          Please don&apos;t try to break into the site or its admin area, disrupt it, overload it with automated
          requests, or send anything harmful through our forms.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>10. Availability and Liability</h2>
        <p style={pStyle}>
          We work to keep MHJ accurate and online, but we provide it &ldquo;as is&rdquo; and can&apos;t promise it
          will always be available or free of mistakes. We may change, move or remove content at any time. To the
          extent the law allows, MHJ is not liable for loss that comes from using the site or relying on its content.
          Nothing in these terms takes away rights you have under consumer law that cannot be excluded, including the
          New Zealand Consumer Guarantees Act 1993 and Fair Trading Act 1986 where they apply.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>11. Governing Law</h2>
        <p style={pStyle}>
          These terms are governed by the laws of New Zealand, and the courts of New Zealand can hear any dispute about
          them. If you live somewhere else, you keep the consumer-protection rights that the law where you live gives
          you and that cannot be taken away by agreement.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>12. Changes to These Terms</h2>
        <p style={pStyle}>
          We may update these terms from time to time. The &ldquo;Last updated&rdquo; date at the top shows the latest
          version. If we make an important change, we will say so on the site or in our newsletter.
        </p>
      </section>

      <section style={{ marginBottom: 0 }}>
        <h2 style={h2Style}>13. Contact Us</h2>
        <p style={{ ...pStyle, marginBottom: 8 }}>
          Email: <Mail />
        </p>
        <p style={pStyle}>Location: Mairangi Bay, Auckland, New Zealand</p>
      </section>
    </div>
  );
}
