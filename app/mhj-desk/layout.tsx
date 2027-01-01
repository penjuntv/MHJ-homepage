'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { enableOperatorOptOutOnLogin } from '@/lib/first-party';
import { Toaster } from 'sonner';
import { supabase } from '@/lib/supabase-browser';
import s from './desk.module.css';

interface NavItem { href: string; label: string; exact?: boolean; badge?: 'comments' }

const NAV: { label?: string; items: NavItem[] }[] = [
  { items: [
    { href: '/mhj-desk', label: '대시보드', exact: true },
    { href: '/mhj-desk/insights', label: '트래픽' },
  ] },
  { label: '콘텐츠', items: [
    { href: '/mhj-desk/blogs', label: '저널' },
    { href: '/mhj-desk/magazines', label: '매거진' },
    { href: '/mhj-desk/landing-photos', label: '랜딩 사진' },
    { href: '/mhj-desk/gallery', label: '갤러리' },
    { href: '/mhj-desk/hero', label: '히어로 슬라이드' },
    { href: '/mhj-desk/carousel-v3', label: '캐러셀 V3' },
    { href: '/mhj-desk/seo', label: 'SEO' },
  ] },
  { label: '페이지', items: [
    { href: '/mhj-desk/pages', label: '페이지 관리' },
    { href: '/mhj-desk/navigation', label: '내비게이션' },
  ] },
  { label: '커뮤니티', items: [
    { href: '/mhj-desk/comments', label: '댓글', badge: 'comments' },
    { href: '/mhj-desk/newsletter', label: '뉴스레터' },
    { href: '/mhj-desk/subscribers', label: '구독자' },
    { href: '/mhj-desk/affiliates', label: '어필리에이트' },
  ] },
  { label: '설정', items: [
    { href: '/mhj-desk/family', label: '패밀리' },
    { href: '/mhj-desk/settings', label: '사이트 설정' },
    { href: '/mhj-desk/design-kit', label: '디자인 키트' },
  ] },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [pendingComments, setPendingComments] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const isLogin = pathname === '/mhj-desk/login' || pathname === '/mhj-desk/mfa-setup' || pathname === '/mhj-desk/mfa-verify';

  // 모바일 메뉴: 열면 첫 항목으로, Esc 로 닫으면 메뉴 버튼으로 포커스를 돌린다.
  useEffect(() => {
    if (!menuOpen) return;
    rail.current?.querySelector('a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    // 메뉴를 연 채 창을 넓히면 본문이 잠긴 채 남지 않게 닫는다.
    const wide = window.matchMedia('(min-width: 768px)');
    const onWide = () => setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      window.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [menuOpen]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session && !isLogin) {
        router.replace('/mhj-desk/login');
        return;
      }
      setReady(true);
      if (session) {
        // 인증된 관리자 세션이 확인된 기기는 공개 페이지 방문도 1st-party 분석에서 뺀다(운영자 제외).
        // 인사이트 화면에서 "수집 유지"로 끈 브라우저는 다시 켜지 않는다. 해제·상태는 그 화면에서.
        enableOperatorOptOutOnLogin();
        supabase.from('comments').select('id', { count: 'exact', head: true }).eq('approved', false)
          .then(({ count }) => setPendingComments(count ?? 0));
      }
    }).catch(() => {
      if (!isLogin) router.replace('/mhj-desk/login');
    });
  }, [isLogin, router]);

  const logout = async () => {
    await supabase.auth.signOut();
    router.replace('/mhj-desk/login');
  };

  if (isLogin) return <div style={{ minHeight: '100vh', background: '#F8FAFC' }}>{children}</div>;

  if (!ready) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F8FAFC' }}>
      <p style={{ fontSize: 11, fontWeight: 900, letterSpacing: 4, color: '#CBD5E1', textTransform: 'uppercase' }}>Loading...</p>
    </div>
  );

  return (
    <div className={s.shell}>
      <header className={s.topbar}>
        <Link href="/mhj-desk" className={s.logo}>MHJ</Link>
        <button ref={menuButton} type="button" aria-expanded={menuOpen} aria-controls="desk-rail" onClick={() => setMenuOpen((o) => !o)}>
          메뉴
        </button>
      </header>

      <aside id="desk-rail" ref={rail} className={`${s.rail}${menuOpen ? ` ${s.railOpen}` : ''}`}>
        <Link href="/mhj-desk" className={s.logo} onClick={() => setMenuOpen(false)}>MHJ</Link>
        <nav aria-label="관리 메뉴">
          {NAV.map((group) => (
            <Fragment key={group.label ?? 'top'}>
              {group.label && <span className={s.groupLabel}>{group.label}</span>}
              {group.items.map(({ href, label, exact, badge }) => {
                const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link key={href} href={href} className={s.navLink} aria-current={active ? 'page' : undefined} onClick={() => setMenuOpen(false)}>
                    {label}
                    {badge === 'comments' && pendingComments > 0 && <span className={s.badge}>{pendingComments}</span>}
                  </Link>
                );
              })}
            </Fragment>
          ))}
        </nav>
        <div className={s.external}>
          <a href="https://analytics.google.com" target="_blank" rel="noopener noreferrer">GA4</a>
          <a href="https://search.google.com/search-console?resource_id=https%3A%2F%2Fwww.mhj.nz" target="_blank" rel="noopener noreferrer">서치콘솔</a>
          <a href="https://www.mhj.nz" target="_blank" rel="noopener noreferrer">사이트</a>
          <button type="button" onClick={logout}>로그아웃</button>
        </div>
      </aside>
      <button type="button" className={s.scrim} aria-label="메뉴 닫기" tabIndex={-1} onClick={() => setMenuOpen(false)} />

      <main className={s.content} inert={menuOpen}>{children}</main>

      <Toaster position="bottom-right" richColors closeButton />
    </div>
  );
}
