'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Heart, Share2, List, X } from 'lucide-react';
import { supabase } from '@/lib/supabase-browser';
import ArticlePageRenderer from './ArticlePageRenderer';
import MagazinePage from './MagazinePage';
import type { StyleOverrides } from './templates/shared';
import type { Magazine, Article, ArticlePage } from '@/lib/types';
import { isLegacyPngIssue } from '@/lib/magazine-themes';
import CoverPreview from './CoverPreview';
import TocPreview from './TocPreview';
import { MAG_PAGE_W, MAG_PAGE_H, MAG_ASPECT } from './canvas-constants';
import { useCanvasScale } from './useCanvasScale';
import { optimizePageImages, MAG_IMAGE_WIDTH } from '@/lib/magazine-image.mjs';

interface PageItem {
  type: 'cover' | 'toc' | 'article' | 'extra' | 'legacy-png';
  article?: Article;
  articlePage?: ArticlePage;
  imageUrl?: string;
  imageIndex?: number;  // 기사 내 PNG 인덱스 (0-based)
}

/* ── 커버 페이지 ── */
function CoverPreviewWrapper({ magazine }: { magazine: Magazine }) {
  return (
    <div style={{
      width: '100%', height: '100%',
      display: 'flex', alignItems: 'stretch', justifyContent: 'stretch',
    }}>
      <style>{`.mv-cover-preview > div { width: 100% !important; height: 100% !important; box-shadow: none !important; border-radius: 0 !important; }`}</style>
      <div className="mv-cover-preview" style={{ width: '100%', height: '100%' }}>
        <CoverPreview
          title={magazine.title}
          year={magazine.year ?? ''}
          month_name={magazine.month_name ?? ''}
          cover_copy={magazine.cover_copy ?? ''}
          contributors={magazine.contributors ?? []}
          image_url={magazine.image_url}
          cover_images={magazine.cover_images ?? []}
          accent_color={magazine.accent_color ?? '#1A1A1A'}
          bg_color={magazine.bg_color ?? '#F5F0EA'}
          sub_color={magazine.sub_color ?? undefined}
          cover_filter={magazine.cover_filter ?? 'none'}
          issue_number={magazine.issue_number ?? ''}
        />
      </div>
    </div>
  );
}

function CoverPage({ magazine }: { magazine: Magazine }) {
  return (
    <MagazinePage className="mv-page-fixed" bgColor={magazine.bg_color || '#FAF8F5'} showHeader={false} showFooter={false}>
      <div style={{ width: '100%', height: '100%', display: 'flex' }}>
        <div style={{ width: '100%', height: '100%', position: 'relative' }}>
          <div style={{
            position: 'absolute', inset: 0,
            display: 'flex', alignItems: 'stretch', justifyContent: 'stretch',
          }}>
            <CoverPreviewWrapper magazine={magazine} />
          </div>
        </div>
      </div>
    </MagazinePage>
  );
}

/* ── 목차 페이지 ── */
function TocPage({ magazine, articles }: {
  magazine: Magazine;
  articles: Article[];
}) {
  return (
    <MagazinePage bgColor={magazine.bg_color || '#FAF8F5'} showHeader={false} showFooter={false}>
      <div style={{ width: '100%', height: '100%', position: 'relative' }}>
        <style>{`.mv-toc-preview > div { width: 100% !important; height: 100% !important; box-shadow: none !important; border-radius: 0 !important; }`}</style>
        <div className="mv-toc-preview" style={{ width: '100%', height: '100%' }}>
          <TocPreview
            title={magazine.title}
            year={magazine.year ?? ''}
            month_name={magazine.month_name ?? ''}
            articles={articles}
            color_theme={magazine.color_theme ?? 'slate'}
            accent_color={magazine.accent_color ?? '#1A1A1A'}
            bg_color={magazine.bg_color ?? '#F5F0EA'}
          />
        </div>
      </div>
    </MagazinePage>
  );
}

/* ════════════════════════════
   메인: MagazineSpreadViewer
   ════════════════════════════ */
interface Props {
  magazine: Magazine;
  articles: Article[];
  /** 서버에서 미리 받은 추가 쪽(article_pages, 이미지 최적화 완료). 있으면 브라우저에서 다시 받지 않는다. */
  extraPages?: ArticlePage[];
  /** URL ?page (1부터). 서버가 첫 HTML 에 바로 그 쪽을 그리도록 넘긴다. */
  initialPage?: number;
}

/* 쪽 목록 — 렌더 중에 동기로 만든다(서버 HTML 에도 지면이 들어가도록).
   예전엔 빈 배열로 시작해 브라우저에서 article_pages 를 받은 뒤에야 채워서,
   첫 그림이 검은 배경 + 화살표뿐이었다(모바일은 지면 높이가 auto 라 0 으로 접힘, 2026-11-09 #193 깜빡임 검사).
   extras 가 아직 없으면(null) 기사 첫 쪽만으로 만든다 — 표지·목차·첫 기사까지의 순서는 extras 와 무관하다. */
function buildPages(sorted: Article[], isLegacyPng: boolean, extras: ArticlePage[] | null): PageItem[] {
  if (sorted.length === 0) return [{ type: 'cover' }, { type: 'toc' }];

  // Legacy PNG 이슈 (2025-12, 2026-01): 각 기사를 article_images[] 순서대로
  // legacy-png 페이지로 확장. article_pages(extra)는 무시.
  if (isLegacyPng) {
    return [
      { type: 'cover' },
      { type: 'toc' },
      ...sorted.flatMap((article): PageItem[] => {
        const imgs = (article.article_images ?? []).filter(Boolean) as string[];
        const list = imgs.length
          ? imgs
          : article.image_url
            ? [article.image_url]
            : [];
        return list.map((src, i) => ({
          type: 'legacy-png' as const,
          article,
          imageIndex: i,
          imageUrl: src,
        }));
      }),
    ];
  }

  const extraMap = new Map<number, ArticlePage[]>();
  (extras ?? []).forEach(ep => {
    const arr = extraMap.get(ep.article_id) ?? [];
    arr.push(ep);
    extraMap.set(ep.article_id, arr);
  });
  return [
    { type: 'cover' },
    { type: 'toc' },
    ...sorted.flatMap(article => [
      { type: 'article' as const, article },
      ...(extraMap.get(article.id) ?? []).map(ep => ({ type: 'extra' as const, article, articlePage: ep })),
    ]),
  ];
}

const SWIPE_THRESHOLD = 0.22;   // 페이지 너비의 22% 이상 스와이프 시 넘김
const AUTO_HIDE_MS = 3000;
/* 사이트 고정 네비게이션 높이(components/Navigation.tsx 의 72px, z-50).
   리더 상단 바는 그 바로 아래에 붙인다 — top:0 이던 때는 네비게이션(더 위층)에 통째로 가려
   돌아가기·목차·좋아요·공유·닫기가 보이지도 눌리지도 않았다(2026-11). */
const SITE_NAV_H = 72;

/* 고정 캔버스: 지면은 항상 620×812(42:55)로 레이아웃하고 scale로만 축소.
   → 창 크기/줌과 무관하게 지면 내부 레이아웃·분량이 항상 동일.
   치수는 canvas-constants 단일 소스에서 파생. */
const PAGE_W = MAG_PAGE_W;
const PAGE_H = MAG_PAGE_H;

export default function MagazineSpreadViewer({ magazine, articles, extraPages, initialPage }: Props) {
  const router = useRouter();
  const sorted = useMemo(
    () => [...articles].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [articles],
  );
  const isLegacyPng = isLegacyPngIssue(magazine.id);

  // 서버가 넘긴 extraPages 가 있으면 그대로(prop 이 바뀌면 따라간다), 없으면 브라우저에서 받은 것.
  const [fetchedExtras, setExtras] = useState<ArticlePage[] | null>(null);
  const extras = extraPages ?? fetchedExtras;
  const pages = useMemo(() => buildPages(sorted, isLegacyPng, extras), [sorted, isLegacyPng, extras]);
  const [currentPage, setCurrentPage] = useState(() =>
    Math.min(Math.max((initialPage ?? 1) - 1, 0), pages.length - 1),
  );
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  // 첫 쪽에는 넘김 애니메이션(투명 → 보임)을 걸지 않는다 — 첫 그림에서 지면이 투명하면 검은 화면과 같다.
  const [animate, setAnimate] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [liked, setLiked] = useState(false);
  const [showToast, setShowToast] = useState<string | null>(null);
  const [uiVisible, setUiVisible] = useState(true);

  const pageBodyRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartX = useRef<number | null>(null);
  const touchCurrentX = useRef<number | null>(null);
  const touchStartY = useRef(0);
  const touchCurrentY = useRef(0);
  const [zoomed, setZoomed] = useState(false);

  const accentColor = magazine.accent_color || '#8A6B4F';
  const bgColor = magazine.bg_color || '#FDFCFA';

  /* ─── 추가 쪽 로드 (서버가 extraPages 를 안 넘긴 경우만) ─── */
  useEffect(() => {
    if (isLegacyPng || extraPages) return;
    const ids = sorted.map(a => a.id);
    if (ids.length === 0) return;
    let cancelled = false;
    supabase
      .from('article_pages')
      .select('*')
      .in('article_id', ids)
      .order('page_number', { ascending: true })
      .then(({ data }) => {
        if (cancelled) return;
        // 추가 쪽 이미지는 여기서 처음 불러오므로 서버 로더의 최적화를 못 거친다 — 같은 규칙을 여기서 적용.
        setExtras((data ?? []).map(ep => optimizePageImages(ep as ArticlePage, MAG_IMAGE_WIDTH.page)));
      });
    return () => { cancelled = true; };
  }, [sorted, isLegacyPng, extraPages]);

  /* ─── 고정 캔버스 스케일 (가용 영역에 contain) ─── 공용 훅.
     container 모드: min(1, (stageW−112)/620, stageH/812). 112 = 지면 바깥 좌우 화살표 여유. */
  const pageScale = useCanvasScale(stageRef, {
    heightMode: { mode: 'container' },
    horizontalInsetPx: 112,
  });

  /* ─── URL ?page 초기화 (pages 로드 후) ─── */
  useEffect(() => {
    if (pages.length === 0) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const p = parseInt(params.get('page') ?? '1', 10);
    if (Number.isFinite(p) && p >= 1) {
      const clamped = Math.min(Math.max(p - 1, 0), pages.length - 1);
      setCurrentPage(clamped);
    }
  }, [pages.length]);

  /* ─── 좋아요 로드 ─── */
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('mag_spread_liked') ?? '{}');
      if (saved[magazine.id]) setLiked(true);
    } catch { /* ignore */ }
  }, [magazine.id]);

  /* ─── toast 자동 닫기 ─── */
  useEffect(() => {
    if (!showToast) return;
    const t = setTimeout(() => setShowToast(null), 2000);
    return () => clearTimeout(t);
  }, [showToast]);

  /* ─── UI 자동 숨김 ─── */
  const resetHideTimer = useCallback(() => {
    setUiVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      // TOC 열려 있으면 숨기지 않음
      setUiVisible(prev => (tocOpen ? prev : false));
    }, AUTO_HIDE_MS);
  }, [tocOpen]);

  useEffect(() => {
    resetHideTimer();
    const activity = () => resetHideTimer();
    window.addEventListener('mousemove', activity, { passive: true });
    window.addEventListener('keydown', activity);
    window.addEventListener('touchstart', activity, { passive: true });
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      window.removeEventListener('mousemove', activity);
      window.removeEventListener('keydown', activity);
      window.removeEventListener('touchstart', activity);
    };
  }, [resetHideTimer]);

  // TOC 열리면 항상 보이게
  useEffect(() => {
    if (tocOpen) setUiVisible(true);
  }, [tocOpen]);

  /* ─── 네비게이션 ─── */
  const goToPage = useCallback((n: number) => {
    if (n < 0 || n >= pages.length) return;
    setAnimate(true);
    setDirection(n > currentPage ? 'next' : 'prev');
    setCurrentPage(n);

    // 세로로 긴 지면을 내려 읽다 넘기면 새 쪽 윗부분이 상단 바(약 49px) 뒤로 숨는다 — 맨 위부터 보이게.
    const top = pageBodyRef.current?.getBoundingClientRect().top ?? Infinity;
    if (top < SITE_NAV_H + 49) window.scrollTo({ top: 0, behavior: 'instant' });

    // URL ?page 동기화 (replaceState로 re-render 방지)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('page', String(n + 1));
      window.history.replaceState(null, '', url.toString());
    }
  }, [currentPage, pages.length]);

  const goNext = useCallback(() => goToPage(currentPage + 1), [currentPage, goToPage]);
  const goPrev = useCallback(() => goToPage(currentPage - 1), [currentPage, goToPage]);

  /* ─── 키보드 ─── */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); goNext(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
      else if (e.key === 'Escape') {
        if (tocOpen) setTocOpen(false);
        // 닫기(X)·돌아가기와 같은 곳 — 이 호의 기사 목록.
        else router.push(`/magazine/${magazine.id}`);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goNext, goPrev, router, tocOpen, magazine.id]);

  /* ─── 두 손가락 확대 상태 ─── 1.1 = 줄이다 조금 남은 배율은 원래 크기로 본다. */
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setZoomed(vv.scale > 1.1);
    update();
    vv.addEventListener('resize', update);
    return () => vv.removeEventListener('resize', update);
  }, []);

  /* ─── 터치 스와이프 ─── */
  function cancelSwipe() {
    touchStartX.current = null;
    touchCurrentX.current = null;
  }
  function onTouchStart(e: React.TouchEvent) {
    // 두 손가락 = 확대, 확대한 상태의 한 손가락 = 화면 옮겨 보기 — 둘 다 쪽 넘기기가 아니다.
    if (e.touches.length > 1 || zoomed) { cancelSwipe(); return; }
    touchStartX.current = touchCurrentX.current = e.touches[0].clientX;
    touchStartY.current = touchCurrentY.current = e.touches[0].clientY;
  }
  function onTouchMove(e: React.TouchEvent) {
    if (e.touches.length > 1) { cancelSwipe(); return; }
    if (touchStartX.current === null) return;
    touchCurrentX.current = e.touches[0].clientX;
    touchCurrentY.current = e.touches[0].clientY;
  }
  function onTouchEnd() {
    if (touchStartX.current === null || touchCurrentX.current === null) return;
    const dx = touchCurrentX.current - touchStartX.current;
    const dy = touchCurrentY.current - touchStartY.current;
    const width = pageBodyRef.current?.offsetWidth ?? 0;
    const ratio = width > 0 ? Math.abs(dx) / width : 0;
    // 위아래로 더 많이 움직였으면 읽으려고 굴린 것이다.
    if (ratio > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) goNext();
      else goPrev();
    }
    cancelSwipe();
  }

  /* ─── 공유 ─── */
  async function handleShare() {
    const url = typeof window !== 'undefined'
      ? window.location.href
      : `https://www.mhj.nz/magazine/${magazine.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: magazine.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        setShowToast('Link copied!');
      }
    } catch { /* cancelled */ }
  }

  /* ─── 좋아요 ─── */
  function toggleLike() {
    const next = !liked;
    setLiked(next);
    try {
      const saved = JSON.parse(sessionStorage.getItem('mag_spread_liked') ?? '{}');
      if (next) saved[magazine.id] = true;
      else delete saved[magazine.id];
      sessionStorage.setItem('mag_spread_liked', JSON.stringify(saved));
    } catch { /* ignore */ }
  }

  /* ─── 헤더/푸터 메타 ─── */
  const totalPages = pages.length;
  const isFirst = currentPage === 0;
  const isLast = currentPage === totalPages - 1 || totalPages === 0;
  const issueInfo = `MHJ · ${(magazine.month_name ?? '').toUpperCase()} ${magazine.year ?? ''}`.trim();

  /* ─── 현재 페이지 렌더링 ─── */
  function renderContent() {
    const p = pages[currentPage];
    if (!p) return null;

    if (p.type === 'cover') {
      return <CoverPage magazine={magazine} />;
    }

    if (p.type === 'toc') {
      return <TocPage magazine={magazine} articles={sorted} />;
    }

    if (p.type === 'legacy-png' && p.imageUrl) {
      // 과월호 PNG 시리즈 — 이미지 한 장을 페이지 전체에 contain
      return (
        <MagazinePage bgColor={bgColor} showHeader={false} showFooter={false}>
          <div style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: bgColor,
            overflow: 'hidden',
          }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.imageUrl}
              alt={p.article?.title ?? ''}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
              }}
            />
          </div>
        </MagazinePage>
      );
    }

    if ((p.type === 'article' || p.type === 'extra') && p.article) {
      const art = p.article;
      const pg = p.articlePage;
      const isExtra = p.type === 'extra' && !!pg;
      const activeTemplate = isExtra ? (pg.template ?? art.template ?? 'classic') : (art.template ?? 'classic');

      const realPageNum = currentPage + 1;
      const isLeftPage = realPageNum % 2 === 0;
      const isFullBleed = activeTemplate === 'cover';
      const showHeader = !isFullBleed;
      const showFooter = !isFullBleed;
      const sectionName = art.title ?? '';

      return (
        <MagazinePage
          bgColor={bgColor}
          showHeader={showHeader}
          showFooter={showFooter}
          pageNumber={realPageNum}
          isLeftPage={isLeftPage}
          issueInfo={issueInfo}
          sectionName={sectionName}
        >
          <ArticlePageRenderer
            template={activeTemplate}
            title={isExtra ? undefined : art.title}
            author={art.author}
            content={isExtra ? pg.content : art.content}
            images={isExtra
              ? ((pg.images ?? []).filter(Boolean) as string[])
              : ((art.article_images ?? []).filter(Boolean) as string[])
            }
            imagePositions={isExtra
              ? (pg.image_positions ?? [])
              : (art.image_positions ?? [])
            }
            captions={isExtra
              ? (pg.captions ?? [])
              : ((art as Article & { image_captions?: string[] }).image_captions ?? [])
            }
            accentColor={accentColor}
            bgColor={bgColor}
            hideTitle={isExtra}
            styleOverrides={(art.style_overrides as StyleOverrides | null) ?? undefined}
            kicker={art.kicker}
            subtitle={art.subtitle}
            sidebarTitle={art.sidebar_title}
            sidebarBody={art.sidebar_body}
            directoryItems={art.directory_items}
            quoteText={art.quote_text}
            quoteAttribution={art.quote_attribution}
          />
        </MagazinePage>
      );
    }

    return null;
  }

  /* ─── UI 색상 (다크 뷰어 배경 위) ─── */
  const barText = 'rgba(253,252,250,0.92)';
  const barSub = 'rgba(253,252,250,0.55)';
  const barHover = 'rgba(253,252,250,1)';
  const barBg = 'rgba(10,10,10,0.6)';

  return (
    <div className="mv-root" style={{
      /* 고정 높이 — 스테이지 측정이 콘텐츠 크기에 되먹임되지 않도록 함 (모바일은 CSS로 auto 복원).
         높이는 .mv-root 규칙(100vh→100dvh 폴백)에서 지정 — 모바일 브라우저 툴바 대응. */
      background: '#0A0A0A',
      display: 'flex', flexDirection: 'column',
      color: barText,
      position: 'relative',
    }}>
      <style>{`
        /* 뷰어는 사이트 네비게이션 아래에서 시작한다 — 그만큼 빼야 지면 아래가 첫 화면에 들어온다. */
        .mv-root { height: calc(100vh - ${SITE_NAV_H}px); height: calc(100dvh - ${SITE_NAV_H}px); }
        @keyframes mvSlideInRight { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes mvSlideInLeft  { from { opacity: 0; transform: translateX(-24px); } to { opacity: 1; transform: translateX(0); } }
      `}</style>

      {/* ── 상단 바 ── 사이트 네비게이션 바로 아래(top: SITE_NAV_H)에 고정.
          자동 숨김(uiVisible)은 제목·오른쪽 도구에만 건다 — 돌아가기는 항상 보인다
          (모바일에는 마우스 움직임이 없어, 숨겨지면 이 호의 기사 목록으로 돌아갈 길이 안 보인다). */}
      <div className="mv-top" style={{
        position: 'fixed', top: SITE_NAV_H, left: 0, right: 0, zIndex: 40,
        padding: '14px 20px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        background: `linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 100%)`,
        // 띠 자체는 클릭을 가로채지 않는다 — 안의 링크·버튼만 받는다.
        pointerEvents: 'none',
      }}>
        {/* 좌: 이 호의 기사 목록(호 상세)으로 돌아가기 — 항상 보인다. 서가(/magazine)는 바로 위 네비게이션에 있다. */}
        <Link
          href={`/magazine/${magazine.id}`}
          className="mv-back"
          aria-label={`Back to ${magazine.title} — all articles in this issue`}
          style={{
            display: 'flex', alignItems: 'center', gap: 5,
            fontFamily: '"Inter", sans-serif',
            fontSize: 11, fontWeight: 600, letterSpacing: '0.2em',
            textTransform: 'uppercase', color: barText, textDecoration: 'none',
            padding: '6px 8px', flexShrink: 0,
            pointerEvents: 'auto',
          }}
        >
          <ChevronLeft size={14} aria-hidden />
          Back to issue
        </Link>

        {/* 중앙: 매거진 제목 */}
        <div className="mv-fade" style={{
          flex: 1, textAlign: 'center', minWidth: 0,
          opacity: uiVisible || tocOpen ? 1 : 0,
          transition: 'opacity 280ms ease',
        }}>
          {/* 리더 화면의 유일한 제목 — <p> 였을 때 페이지에 <h1> 이 없었다(axe page-has-heading-one). */}
          <h1 className="mv-title" style={{
            fontFamily: '"Inter", sans-serif',
            fontSize: 14, fontWeight: 500, letterSpacing: '0.05em',
            color: barText,
            margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {magazine.title}
          </h1>
        </div>

        {/* 우: 페이지 / TOC / 좋아요 / 공유 / 닫기 */}
        <div className="mv-tools" style={{
          display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0,
          opacity: uiVisible || tocOpen ? 1 : 0,
          pointerEvents: uiVisible || tocOpen ? 'auto' : 'none',
          transition: 'opacity 280ms ease',
        }}>
          <span style={{
            fontFamily: '"Inter", sans-serif',
            fontSize: 12, fontWeight: 400, letterSpacing: '0.05em',
            color: barSub,
            whiteSpace: 'nowrap',
            minWidth: 54, textAlign: 'right',
          }}>
            {totalPages > 0 ? `${currentPage + 1} / ${totalPages}` : '—'}
          </span>

          {/* TOC */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setTocOpen(o => !o)}
              aria-label="Contents"
              aria-expanded={tocOpen}
              style={{
                background: tocOpen ? 'rgba(253,252,250,0.18)' : 'transparent',
                border: '1px solid rgba(253,252,250,0.25)',
                borderRadius: 6, cursor: 'pointer',
                color: barText,
                padding: '6px 8px',
                display: 'flex', alignItems: 'center',
                transition: 'background 0.15s ease',
              }}
              onMouseEnter={e => { if (!tocOpen) (e.currentTarget as HTMLElement).style.background = 'rgba(253,252,250,0.10)'; }}
              onMouseLeave={e => { if (!tocOpen) (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
            >
              <List size={14} />
            </button>

            {tocOpen && (
              <>
                <div
                  style={{ position: 'fixed', inset: 0, zIndex: 49 }}
                  onClick={() => setTocOpen(false)}
                />
                <div style={{
                  position: 'absolute', top: 'calc(100% + 8px)', right: 0,
                  background: '#FFFFFF',
                  border: '1px solid rgba(0,0,0,0.08)',
                  borderRadius: 10,
                  boxShadow: '0 12px 36px rgba(0,0,0,0.35)',
                  zIndex: 60,
                  minWidth: 260, maxWidth: 340,
                  overflow: 'hidden',
                }}>
                  <div style={{ padding: '12px 16px 8px', borderBottom: '1px solid #F1F5F9' }}>
                    <p style={{
                      fontFamily: '"Inter", sans-serif',
                      fontSize: 9, fontWeight: 700, letterSpacing: '0.3em',
                      color: '#94A3B8', textTransform: 'uppercase', margin: 0,
                    }}>
                      {magazine.title}
                    </p>
                  </div>
                  {[
                    { label: 'Cover', idx: 0 },
                    { label: 'Contents', idx: 1 },
                  ].map(item => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => { goToPage(item.idx); setTocOpen(false); }}
                      style={{
                        display: 'block', width: '100%', padding: '10px 16px',
                        background: currentPage === item.idx ? '#FAF8F5' : 'none',
                        border: 'none', cursor: 'pointer', textAlign: 'left',
                        fontFamily: '"Inter", sans-serif',
                        fontSize: 11, fontWeight: currentPage === item.idx ? 700 : 500,
                        color: currentPage === item.idx ? accentColor : '#1A1A1A',
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                  {sorted.map((art, idx) => {
                    const artPageIdx = pages.findIndex(
                      (pg, i) =>
                        i >= 2 &&
                        (pg.type === 'article' || pg.type === 'legacy-png') &&
                        pg.article?.id === art.id,
                    );
                    const isCurrent = pages[currentPage]?.article?.id === art.id;
                    return (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => { if (artPageIdx >= 0) goToPage(artPageIdx); setTocOpen(false); }}
                        style={{
                          display: 'flex', alignItems: 'baseline', gap: 10,
                          width: '100%', padding: '10px 16px',
                          background: isCurrent ? '#FAF8F5' : 'none',
                          border: 'none', cursor: 'pointer', textAlign: 'left',
                          borderTop: '1px solid #F8FAFC',
                        }}
                      >
                        <span style={{
                          fontFamily: '"Playfair Display", "Noto Sans KR", serif',
                          fontSize: 11, fontWeight: 900, fontStyle: 'italic',
                          color: '#CBD5E1', minWidth: 22,
                        }}>
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{
                            fontFamily: '"Inter", sans-serif',
                            fontSize: 12, fontWeight: isCurrent ? 700 : 500,
                            color: isCurrent ? accentColor : '#1A1A1A',
                            lineHeight: 1.3,
                          }}>
                            {art.title}
                          </div>
                          <div style={{
                            fontFamily: '"Inter", sans-serif',
                            fontSize: 9, letterSpacing: '0.18em',
                            textTransform: 'uppercase', color: '#94A3B8', marginTop: 2,
                          }}>
                            {art.author}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Like */}
          <button
            type="button"
            onClick={toggleLike}
            aria-label="Like"
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center',
              color: barText, padding: 4,
            }}
          >
            <Heart size={15} fill={liked ? '#EF4444' : 'none'} color={liked ? '#EF4444' : barText} />
          </button>

          {/* Share */}
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share"
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center',
              color: barText, padding: 4,
            }}
          >
            <Share2 size={14} />
          </button>

          {/* 닫기 → 이슈 상세 페이지 */}
          <button
            type="button"
            onClick={() => router.push(`/magazine/${magazine.id}`)}
            aria-label="Close"
            className="mv-close"
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center',
              color: barText, padding: 4,
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* ── 페이지 캔버스 ── */}
      <div className="mv-canvas" style={{
        flex: 1,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: '60px 4vw 4px', // 위 = 상단 바(57px) 자리. 합계 64 — 지면 배율(글자 크기)을 좌우한다
        boxSizing: 'border-box',
        overflowY: 'auto',
      }}>
        {/* 가용 영역 측정용 스테이지 — 지면은 620×812 고정, scale로만 축소 */}
        <div ref={stageRef} className="mv-stage" style={{
          flex: 1, minHeight: 0, width: '100%', alignSelf: 'stretch',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
        <div className="mv-page-wrap" style={{
          width: PAGE_W * pageScale,
          position: 'relative',
        }}>
          {/* 좌 화살표 (데스크톱: 페이지 바깥) */}
          <button
            type="button"
            onClick={goPrev}
            disabled={isFirst}
            aria-label="Previous page"
            className="mv-nav-side mv-nav-prev"
            style={{
              position: 'absolute', left: -52, top: '50%',
              transform: 'translateY(-50%)',
              width: 40, height: 40, borderRadius: '50%',
              background: 'rgba(253,252,250,0.08)',
              border: '1px solid rgba(253,252,250,0.15)',
              cursor: isFirst ? 'default' : 'pointer',
              color: barText,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              opacity: isFirst ? 0 : (uiVisible ? 0.72 : 0.35),
              transition: 'opacity 200ms ease',
              zIndex: 3,
              pointerEvents: isFirst ? 'none' : 'auto',
            }}
            onMouseEnter={e => { if (!isFirst) (e.currentTarget as HTMLElement).style.opacity = '1'; }}
            onMouseLeave={e => { if (!isFirst) (e.currentTarget as HTMLElement).style.opacity = uiVisible ? '0.72' : '0.35'; }}
          >
            <ChevronLeft size={18} />
          </button>

          {/* 우 화살표 (데스크톱: 페이지 바깥) */}
          <button
            type="button"
            onClick={goNext}
            disabled={isLast}
            aria-label="Next page"
            className="mv-nav-side mv-nav-next"
            style={{
              position: 'absolute', right: -52, top: '50%',
              transform: 'translateY(-50%)',
              width: 40, height: 40, borderRadius: '50%',
              background: 'rgba(253,252,250,0.08)',
              border: '1px solid rgba(253,252,250,0.15)',
              cursor: isLast ? 'default' : 'pointer',
              color: barText,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              opacity: isLast ? 0 : (uiVisible ? 0.72 : 0.35),
              transition: 'opacity 200ms ease',
              zIndex: 3,
              pointerEvents: isLast ? 'none' : 'auto',
            }}
            onMouseEnter={e => { if (!isLast) (e.currentTarget as HTMLElement).style.opacity = '1'; }}
            onMouseLeave={e => { if (!isLast) (e.currentTarget as HTMLElement).style.opacity = uiVisible ? '0.72' : '0.35'; }}
          >
            <ChevronRight size={18} />
          </button>

          {/* 페이지 본체 — 터치/스와이프. 내부는 620px 고정 레이아웃 + scale */}
          <div
            ref={pageBodyRef}
            key={`page-${currentPage}-${direction}`}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onTouchCancel={cancelSwipe}
            className="mv-page-body"
            style={{
              width: PAGE_W * pageScale,
              height: PAGE_H * pageScale,
              boxShadow: '0 8px 32px rgba(0,0,0,0.30), 0 2px 10px rgba(0,0,0,0.2)',
              overflow: 'hidden',
              animation: !animate
                ? 'none'
                : direction === 'next'
                  ? 'mvSlideInRight 0.32s ease'
                  : 'mvSlideInLeft 0.32s ease',
              // 평소엔 가로 끌기가 쪽 넘기기(브라우저 뒤로 가기와 겹치지 않게), 확대하면 화면 옮겨 보기.
              touchAction: zoomed ? 'manipulation' : 'pan-y pinch-zoom',
            }}
          >
            <div
              className="mv-page-scale"
              style={{
                width: PAGE_W,
                transform: `scale(${pageScale})`,
                transformOrigin: 'top left',
              }}
            >
              {renderContent()}
            </div>
          </div>

          {/* 모바일 터치 존 (보이지 않음) + 하단 chevron pair. 확대 중엔 글을 짚는 것이라 누르지 않는다 */}
          <div
            className="mv-touch-zone mv-touch-prev"
            onClick={zoomed ? undefined : goPrev}
            aria-hidden
            style={{
              position: 'absolute', top: 0, left: 0, bottom: 0, width: '15%',
              cursor: isFirst ? 'default' : 'pointer',
              zIndex: 2,
            }}
          />
          <div
            className="mv-touch-zone mv-touch-next"
            onClick={zoomed ? undefined : goNext}
            aria-hidden
            style={{
              position: 'absolute', top: 0, right: 0, bottom: 0, width: '15%',
              cursor: isLast ? 'default' : 'pointer',
              zIndex: 2,
            }}
          />
        </div>
        </div>

        {/* ── 모바일 하단 chevron ── */}
        <div
          className="mv-mobile-bottom"
          style={{
            marginTop: 16,
            display: 'none',
            alignItems: 'center', justifyContent: 'center', gap: 28,
          }}
        >
          <button
            type="button"
            onClick={goPrev}
            disabled={isFirst}
            aria-label="Previous page"
            style={{
              width: 44, height: 44, borderRadius: '50%',
              background: 'rgba(253,252,250,0.1)',
              border: '1px solid rgba(253,252,250,0.2)',
              color: barText,
              opacity: isFirst ? 0.25 : 1,
              cursor: isFirst ? 'default' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={goNext}
            disabled={isLast}
            aria-label="Next page"
            style={{
              width: 44, height: 44, borderRadius: '50%',
              background: 'rgba(253,252,250,0.1)',
              border: '1px solid rgba(253,252,250,0.2)',
              color: barText,
              opacity: isLast ? 0.25 : 1,
              cursor: isLast ? 'default' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <style>{`
          .mv-back { opacity: 0.92; transition: opacity 200ms ease; }
          .mv-back:hover, .mv-back:focus-visible { opacity: 1; }
          /* 세로 흐름은 좁은 화면과 낮은 화면(가로로 돌린 휴대폰) 둘 다 — 낮은 화면에서 높이에 맞춰 줄이면 본문이 4px 대가 된다. */
          @media (max-width: 767px), (max-height: 500px) {
            /* 좁은 화면: 돌아가기 + 쪽 번호 + 도구가 한 줄에 들어가게 — 제목은 화면에서만 감추고(h1 은 남긴다),
               닫기(X)는 돌아가기와 같은 곳으로 가므로 뺀다. */
            .mv-top { padding: 10px 12px !important; gap: 8px !important; }
            .mv-back { letter-spacing: 0.12em !important; padding: 6px 4px !important; }
            .mv-tools { gap: 10px !important; }
            .mv-close { display: none !important; }
            .mv-title { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
            .mv-root { height: auto !important; min-height: 100vh; min-height: 100dvh; }
            .mv-nav-side { display: none !important; }
            .mv-mobile-bottom { display: flex !important; }
            .mv-canvas { padding: 56px 0 80px !important; align-items: stretch !important; }
            /* 모바일: 스케일 대신 세로 흐름(리플로우) — 고정 캔버스 해제 */
            .mv-stage { display: block !important; flex: none !important; min-height: 0 !important; }
            .mv-page-wrap { width: 100% !important; }
            .mv-page-body { width: 100% !important; height: auto !important; }
            .mv-page-scale { width: 100% !important; transform: none !important; }
            .mv-page-wrap .mag-page-root { aspect-ratio: unset !important; height: auto !important; min-height: calc(100vh - 200px); overflow: visible !important; }
            /* 표지는 내용 전체가 position:absolute 한 겹이라 흐름 높이가 0.
               height:auto 루트 안의 height:100% 는 auto 로 계산되고(min-height 로는 % 높이가
               확정되지 않음) 표지가 0px 로 붕괴해 bg 만 보인다 → 리플로우 대신 42:55 비율 유지. */
            .mv-page-wrap .mag-page-root.mv-page-fixed { aspect-ratio: ${MAG_ASPECT} !important; min-height: 0 !important; overflow: hidden !important; }
          }
          @media (min-width: 768px) {
            .mv-touch-zone { display: none; }
          }
          /* 가로로 돌린 휴대폰: 지면 원래 폭으로 가운데 — 화면 폭까지 늘리면 줄이 너무 길다. */
          @media (min-width: 768px) and (max-height: 500px) {
            .mv-page-wrap { width: ${PAGE_W}px !important; margin: 0 auto; }
          }
        `}</style>
      </div>

      {/* Toast */}
      {showToast && (
        <div style={{
          position: 'fixed', bottom: 32, left: '50%', transform: 'translateX(-50%)',
          background: 'rgba(26,26,26,0.92)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          color: '#FDFCFA',
          fontFamily: '"Inter", sans-serif',
          fontSize: 12, fontWeight: 600,
          padding: '12px 22px', borderRadius: 10,
          zIndex: 999, letterSpacing: '0.05em',
          border: '1px solid rgba(253,252,250,0.1)',
        }}>
          {showToast}
        </div>
      )}

      {/* 사용하지 않는 변수 경고 방지 */}
      <span style={{ display: 'none' }}>{barHover}{barBg}</span>
    </div>
  );
}
