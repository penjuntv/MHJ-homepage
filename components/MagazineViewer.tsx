'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { X, ChevronLeft, ChevronRight, Download, List, BookOpen, Image as ImageIcon, AlignLeft, Heart, MessageCircle, Send } from 'lucide-react';
import DownloadBtn from '@/components/DownloadBtn';
import SafeImage from '@/components/SafeImage';
import type { Magazine, Article, ArticlePage } from '@/lib/types';
import { optimizePageImages, MAG_IMAGE_WIDTH } from '@/lib/magazine-image.mjs';
import ArticlePageRenderer from '@/components/magazine/ArticlePageRenderer';
import MagazinePage from '@/components/magazine/MagazinePage';
import MagazineSpreadViewer from '@/components/magazine/MagazineSpreadViewer';
import PageThumbnail from '@/components/magazine/PageThumbnail';
import NewsletterCTA from '@/components/NewsletterCTA';
import Link from 'next/link';
import type { StyleOverrides } from '@/components/magazine/templates/shared';
import { supabase } from '@/lib/supabase-browser';
import { trackEvent } from '@/lib/analytics';
import { useFocusTrap } from '@/lib/useFocusTrap';

interface ArticleReaction {
  id: number;
  article_id: number;
  type: 'like' | 'comment';
  content?: string;
  author_name?: string;
  created_at: string;
}

/* ─── Dynamic import: react-pdf (SSR 비활성화 필수) ─── */
const PdfViewer = dynamic(() => import('./PdfViewer'), {
  ssr: false,
  loading: () => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '70vh' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 40, height: 40, border: '3px solid #E2D9D0', borderTopColor: '#8B7355', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 12px' }} />
        <p style={{ color: '#9C8B7A', fontSize: 11, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase' }}>Loading...</p>
      </div>
    </div>
  ),
});

type ViewerMode = 'pdf' | 'articles' | 'empty';

interface Props {
  magazine: Magazine;
  articles: Article[];
}

function getMode(magazine: Magazine, articles: Article[]): ViewerMode {
  if (magazine.pdf_url) return 'pdf';
  if (articles.length > 0) return 'articles';
  return 'empty';
}

/* ─── 준비 중인 호 (Empty 모드) ───
   표지는 있는데 기사가 아직 없는 호. 예전엔 월별 어두운 그라데이션에 흐린 "COMING SOON" 뿐이라
   이 호가 어떤 호인지도, 왜 비었는지도, 어디로 가면 되는지도 알 수 없었다.
   → 그 호의 실제 표지 + 편집실의 양해 글 + 다른 읽을거리·완성 알림. 색은 테마 변수만 써서
   .dark .mv-root 전환을 그대로 따른다. */
const MONTH_KO: Record<string, number> = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
};

function EmptyPage({ magazine }: { magazine: Magazine }) {
  const monthNo = MONTH_KO[magazine.month_name];
  const issueLabel = monthNo ? `${monthNo}월호` : '이번 호';
  return (
    <section className="mv-soon" aria-labelledby="mv-soon-title">
      <style>{`
        .mv-soon { padding: clamp(40px, 7vw, 88px) 16px; }
        .mv-soon-inner { max-width: 960px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 340px) minmax(0, 1fr); gap: clamp(32px, 6vw, 72px); align-items: center; }
        .mv-soon-cover { border-radius: 4px; overflow: hidden; box-shadow: 0 2px 0 rgba(0,0,0,0.04), 0 12px 32px rgba(0,0,0,0.12); }
        .mv-soon-kicker { display: block; font-size: 10px; font-weight: 800; letter-spacing: 0.3em; text-transform: uppercase; color: var(--text-tertiary); margin-bottom: 16px; }
        .mv-soon-title { font-family: 'Playfair Display', 'Noto Sans KR', serif; font-size: clamp(26px, 3.4vw, 36px); font-weight: 700; line-height: 1.3; letter-spacing: -0.01em; color: var(--text); margin: 0 0 20px; word-break: keep-all; }
        .mv-soon-body { font-size: 15px; line-height: 1.8; color: var(--text-secondary); margin: 0 0 12px; max-width: 34em; word-break: keep-all; }
        .mv-soon-sign { font-family: 'Playfair Display', 'Noto Sans KR', serif; font-style: italic; font-size: 14px; color: var(--text); margin: 20px 0 28px; }
        .mv-soon-actions { display: flex; flex-wrap: wrap; gap: 10px; }
        .mv-soon-btn { display: inline-flex; align-items: center; padding: 11px 18px; border-radius: 8px; font-size: 13px; font-weight: 700; text-decoration: none; transition: opacity 0.2s ease; }
        .mv-soon-btn:hover { opacity: 0.8; }
        .mv-soon-btn--primary { background: var(--text); color: var(--bg); }
        .mv-soon-btn--ghost { border: 1px solid var(--border-medium); color: var(--text); }
        .mv-soon .newsletter-cta-inline { margin: 32px 0 0; text-align: left; max-width: 440px; }
        .mv-soon .newsletter-cta-inline .cta-form { display: flex; }
        @media (max-width: 767px) {
          .mv-soon-inner { grid-template-columns: 1fr; text-align: left; }
          .mv-soon-cover { width: min(220px, 60vw); margin: 0 auto; }
        }
      `}</style>
      <div className="mv-soon-inner">
        <div className="mv-soon-cover">
          <PageThumbnail pageType="cover" magazine={magazine} />
        </div>
        <div>
          <span className="mv-soon-kicker">In Preparation · {magazine.month_name} {magazine.year}</span>
          <h2 id="mv-soon-title" className="mv-soon-title">이번 호는 아직<br />쓰이는 중입니다</h2>
          <p className="mv-soon-body">
            {issueLabel} 「{magazine.title.trim()}」는 표지까지 마쳤지만, 그 안에 담을 이야기는 아직 정리하고 있어요.
          </p>
          <p className="mv-soon-body">
            기다리게 해 드려 죄송합니다. 다 채워지면 이 자리에서 바로 펼쳐 보실 수 있어요.
          </p>
          <p className="mv-soon-sign">— MHJ 편집실</p>
          <div className="mv-soon-actions">
            <Link href="/magazine" className="mv-soon-btn mv-soon-btn--primary">다른 호 둘러보기 →</Link>
            <Link href="/blog" className="mv-soon-btn mv-soon-btn--ghost">저널 읽기</Link>
          </div>
          <NewsletterCTA
            variant="inline-thin"
            location="magazine_coming_soon"
            copy="완성되면 가장 먼저 알려 드릴게요."
            buttonText="알림 받기 →"
          />
        </div>
      </div>
    </section>
  );
}

/* ─── 기사 팝업 (Articles 모드용) ─── */
function ArticlePopup({ article, onClose, liked, likeCount, onLike, accentColor = '#2C1F14', bgColor = '#FDFBF8' }: {
  article: Article; onClose: () => void;
  liked: boolean; likeCount: number; onLike: () => void;
  accentColor?: string; bgColor?: string;
}) {
  const isImage = !!article.pdf_url && !article.pdf_url.toLowerCase().includes('.pdf');
  const isPdf = !!article.pdf_url && article.pdf_url.toLowerCase().includes('.pdf');

  /* ─── 다중 페이지 ─── */
  const [extraPages, setExtraPages] = useState<ArticlePage[]>([]);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    supabase
      .from('article_pages')
      .select('*')
      .eq('article_id', article.id)
      .order('page_number', { ascending: true })
      // 추가 쪽 이미지는 브라우저에서 처음 불러온다 — 서버 로더와 같은 최적화 규칙을 여기서 적용.
      .then(({ data }) => { setExtraPages(((data ?? []) as ArticlePage[]).map((ep) => optimizePageImages(ep, MAG_IMAGE_WIDTH.page))); });
  }, [article.id]);

  const totalPages = 1 + extraPages.length;

  const [comments, setComments] = useState<ArticleReaction[]>([]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [authorName, setAuthorName] = useState(() => {
    try { return sessionStorage.getItem('mag_nickname') ?? ''; } catch { return ''; }
  });
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // 카드에서 Enter/Space 로 열면 포커스가 뒤쪽 카드에 남아 Tab 이 그리드부터 돈다.
  // 대화상자로 옮겨 가두고, 닫히면 연 카드로 돌려준다(useFocusTrap cleanup).
  // 트랩이 먼저 등록돼야 "열기 직전 포커스" 가 카드로 잡힌다 — 두 줄 순서를 바꾸지 말 것.
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);
  useEffect(() => { dialogRef.current?.focus(); }, []);

  const loadComments = useCallback(async () => {
    const { data } = await supabase.from('article_reactions').select('*')
      .eq('article_id', article.id).eq('type', 'comment')
      .order('created_at', { ascending: false });
    setComments((data ?? []) as ArticleReaction[]);
  }, [article.id]);

  useEffect(() => { loadComments(); }, [loadComments]);

  async function submitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!authorName.trim() || !commentText.trim()) return;
    setSubmitting(true);
    await supabase.from('article_reactions').insert({
      article_id: article.id, type: 'comment',
      content: commentText.trim(), author_name: authorName.trim(),
    });
    try { sessionStorage.setItem('mag_nickname', authorName.trim()); } catch { /* ignore */ }
    await loadComments();
    setCommentText('');
    setSubmitting(false);
  }

  /* ── 라이트박스용 이미지 수집 ── */
  const allImages = useMemo(() => {
    const imgs: string[] = [];
    // article_images
    (article.article_images ?? []).filter(Boolean).forEach(src => { if (src && !imgs.includes(src)) imgs.push(src); });
    // content 안의 img 태그
    const parser = typeof DOMParser !== 'undefined' ? new DOMParser() : null;
    if (parser && article.content) {
      const doc = parser.parseFromString(article.content, 'text/html');
      doc.querySelectorAll('img').forEach(el => {
        const src = el.getAttribute('src');
        if (src && !imgs.includes(src)) imgs.push(src);
      });
    }
    return imgs;
  }, [article.article_images, article.content]);

  /* 본문 영역 이미지 클릭 핸들러 */
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'IMG') {
        const src = target.getAttribute('src');
        if (src) {
          const idx = allImages.indexOf(src);
          if (idx >= 0) { setLightboxIdx(idx); }
          else { setLightboxIdx(allImages.length); allImages.push(src); }
        }
      }
    };
    el.addEventListener('click', handler);
    return () => el.removeEventListener('click', handler);
  }, [allImages]);

  /* 라이트박스 키보드 */
  useEffect(() => {
    if (lightboxIdx === null) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowLeft') setLightboxIdx(i => i !== null ? Math.max(0, i - 1) : null);
      else if (e.key === 'ArrowRight') setLightboxIdx(i => i !== null ? Math.min(allImages.length - 1, i + 1) : null);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [lightboxIdx, allImages.length]);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={article.title}
      tabIndex={-1}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, outline: 'none' }}
    >
      <style>{`
        .apop-nav-side { position: absolute; top: 50%; transform: translateY(-50%); }
        .apop-nav-bottom { display: none; }
        @media (max-width: 860px) {
          .apop-nav-side { display: none !important; }
          .apop-nav-bottom { display: flex !important; }
        }
      `}</style>

      {/* 좌우 화살표 — 모달 가장자리 바깥 (데스크톱) */}
      {totalPages > 1 && (
        <>
          <button
            className="apop-nav-side"
            onClick={(e) => { e.stopPropagation(); setCurrentPage(p => Math.max(1, p - 1)); }}
            disabled={currentPage === 1}
            style={{
              left: 'calc(50% - 380px - 48px - 14px)', zIndex: 210,
              width: 48, height: 48, borderRadius: '50%',
              border: 'none', cursor: currentPage === 1 ? 'default' : 'pointer',
              background: currentPage === 1 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.5)',
              color: currentPage === 1 ? 'rgba(255,255,255,0.2)' : 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all 0.2s', backdropFilter: 'blur(4px)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
            }}
            aria-label="Previous page"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            className="apop-nav-side"
            onClick={(e) => { e.stopPropagation(); setCurrentPage(p => Math.min(totalPages, p + 1)); }}
            disabled={currentPage === totalPages}
            style={{
              right: 'calc(50% - 380px - 48px - 14px)', zIndex: 210,
              width: 48, height: 48, borderRadius: '50%',
              border: 'none', cursor: currentPage === totalPages ? 'default' : 'pointer',
              background: currentPage === totalPages ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.5)',
              color: currentPage === totalPages ? 'rgba(255,255,255,0.2)' : 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all 0.2s', backdropFilter: 'blur(4px)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
            }}
            aria-label="Next page"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}

      <div style={{ background: 'var(--bg-card)', borderRadius: 16, width: '100%', maxWidth: 760, maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', position: 'relative' }}>

        {/* 헤더 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: `2px solid ${accentColor}20`, flexShrink: 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 9, fontWeight: 900, letterSpacing: 4, color: accentColor + '80', textTransform: 'uppercase', margin: '0 0 3px' }}>{article.article_type || 'Article'} · {article.author}</p>
            <p style={{ fontSize: 15, fontWeight: 900, color: accentColor, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{article.title}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {/* 페이지 인디케이터 */}
            {totalPages > 1 && (
              <span style={{ fontSize: 10, fontWeight: 900, color: '#9C8B7A', letterSpacing: 1.5, whiteSpace: 'nowrap' }}>
                {currentPage}/{totalPages}
              </span>
            )}
            {/* 좋아요 버튼 — 0개일 때는 하트뿐이라 이름이 없었다. 보이는 숫자를 이름에 포함한다(WCAG 2.5.3).
                좋아요는 취소가 없다(handleLike 가 조기 반환) — aria-pressed 는 "다시 누르면 풀린다" 는 약속이라
                쓰지 않고, 상태는 이름("Liked")과 aria-disabled 로 말한다. */}
            <button type="button" onClick={onLike} aria-disabled={liked} aria-label={liked ? `Liked, ${likeCount}` : likeCount > 0 ? `Like, ${likeCount}` : 'Like'} style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '6px 12px', borderRadius: 999,
              border: `1px solid ${liked ? '#FCA5A5' : '#E8DDD4'}`,
              background: liked ? '#FFF5F5' : '#FAF7F4',
              cursor: liked ? 'default' : 'pointer',
              fontSize: 12, fontWeight: 700,
              color: liked ? '#EF4444' : '#9C8B7A', transition: 'all 0.2s',
            }}>
              <Heart size={13} fill={liked ? '#EF4444' : 'none'} color={liked ? '#EF4444' : '#9C8B7A'} />
              {likeCount > 0 && <span>{likeCount}</span>}
            </button>
            {/* 댓글 수 */}
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#9C8B7A', fontWeight: 600 }}>
              <MessageCircle size={13} />
              {comments.length > 0 && <span>{comments.length}<span className="sr-only"> comments</span></span>}
            </span>
            <button type="button" onClick={onClose} aria-label="Close" style={{ background: '#F5F0EB', border: 'none', borderRadius: 8, padding: 8, cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
              <X size={15} color="#6B5B4E" />
            </button>
          </div>
        </div>

        {/* 본문 */}
        <div ref={bodyRef} style={{ flex: 1, overflow: 'auto', cursor: 'default' }}>
          {/* ── 페이지 1: 기사 콘텐츠 (template 기반 렌더링) ── */}
          {currentPage === 1 && (
            <>
              {isPdf ? (
                <iframe src={article.pdf_url!} style={{ width: '100%', height: '55vh', border: 'none', display: 'block' }} title={article.title} />
              ) : isImage && article.pdf_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={article.pdf_url} alt={article.title} style={{ width: '100%', display: 'block', maxHeight: '55vh', objectFit: 'contain', background: '#F5F0EB' }} />
              ) : (
                <div style={{ width: '100%', maxWidth: 'min(90vw, 600px)', aspectRatio: '3/4', margin: '0 auto' }}>
                  <MagazinePage bgColor={bgColor}>
                    <ArticlePageRenderer
                      template={article.template ?? 'classic'}
                      title={article.title}
                      author={article.author}
                      content={article.content}
                      images={(article.article_images ?? []).filter(Boolean) as string[]}
                      imagePositions={article.image_positions ?? []}
                      captions={((article as Article & { image_captions?: string[] }).image_captions ?? [])}
                      accentColor={accentColor}
                      bgColor={bgColor}
                      hideTitle={false}
                      styleOverrides={(article.style_overrides as StyleOverrides | null) ?? undefined}
                      kicker={article.kicker}
                      subtitle={article.subtitle}
                      sidebarTitle={article.sidebar_title}
                      sidebarBody={article.sidebar_body}
                      directoryItems={article.directory_items}
                      quoteText={article.quote_text}
                      quoteAttribution={article.quote_attribution}
                    />
                  </MagazinePage>
                </div>
              )}
            </>
          )}

          {/* ── 추가 페이지 콘텐츠 (template 기반 렌더링) ── */}
          {currentPage > 1 && (() => {
            const pg = extraPages[currentPage - 2];
            if (!pg) return null;
            return (
              <div style={{ width: '100%', maxWidth: 'min(90vw, 600px)', aspectRatio: '3/4', margin: '0 auto' }}>
                <MagazinePage bgColor={bgColor}>
                  <ArticlePageRenderer
                    template={pg.template ?? article.template ?? 'classic'}
                    title={article.title}
                    author={article.author}
                    content={pg.content}
                    images={(pg.images ?? []).filter(Boolean) as string[]}
                    imagePositions={pg.image_positions ?? []}
                    captions={pg.captions ?? []}
                    accentColor={accentColor}
                    bgColor={bgColor}
                    hideTitle={true}
                    styleOverrides={(article.style_overrides as StyleOverrides | null) ?? undefined}
                    kicker={article.kicker}
                    subtitle={article.subtitle}
                    sidebarTitle={article.sidebar_title}
                    sidebarBody={article.sidebar_body}
                    directoryItems={article.directory_items}
                    quoteText={article.quote_text}
                    quoteAttribution={article.quote_attribution}
                  />
                </MagazinePage>
              </div>
            );
          })()}

          {/* 모바일 페이지 네비게이션 (하단) */}
          {totalPages > 1 && (
            <div className="apop-nav-bottom" style={{ display: 'none', alignItems: 'center', justifyContent: 'center', gap: 16, padding: '12px 20px', borderTop: '1px solid #F1F5F9', background: '#FAF7F4' }}>
              <button
                type="button"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                aria-label="Previous page"
                style={{
                  width: 36, height: 36, borderRadius: '50%',
                  border: '1px solid #E8DDD4', background: 'white',
                  color: currentPage === 1 ? '#CBD5E1' : '#4A3F35',
                  cursor: currentPage === 1 ? 'default' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <ChevronLeft size={16} />
              </button>
              <span style={{ fontSize: 11, fontWeight: 900, color: '#9C8B7A', letterSpacing: 2 }}>
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                aria-label="Next page"
                style={{
                  width: 36, height: 36, borderRadius: '50%',
                  border: '1px solid #E8DDD4', background: currentPage === totalPages ? 'white' : '#2C1F14',
                  color: currentPage === totalPages ? '#CBD5E1' : 'white',
                  cursor: currentPage === totalPages ? 'default' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          {/* 댓글 섹션 (접기/펼치기) */}
          <div style={{ borderTop: '1px solid #F1F5F9' }}>
            <button
              onClick={() => setCommentsOpen(o => !o)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                padding: '14px 28px', background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 10, fontWeight: 900, letterSpacing: 4, textTransform: 'uppercase',
                color: '#9C8B7A', transition: 'background 0.15s',
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = '#FAF7F4'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'none'; }}
            >
              <MessageCircle size={13} />
              Comments{comments.length > 0 ? ` (${comments.length})` : ''}
              <ChevronRight size={12} style={{ transform: commentsOpen ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }} />
            </button>

            {commentsOpen && (
              <div style={{ padding: '0 28px 28px' }}>
                {comments.length === 0 ? (
                  <p style={{ fontSize: 13, color: '#C4B8AB', marginBottom: 20 }}>No comments yet. Be the first to share your thoughts.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
                    {comments.map(c => (
                      <div key={c.id} style={{ padding: '12px 16px', background: '#FAF7F4', borderRadius: 12 }}>
                        <div style={{ display: 'flex', gap: 10, marginBottom: 5, alignItems: 'center' }}>
                          <span style={{ fontSize: 13, fontWeight: 800, color: '#2C1F14' }}>{c.author_name}</span>
                          <span style={{ fontSize: 11, color: '#C4B8AB' }}>{new Date(c.created_at).toLocaleDateString('en-NZ')}</span>
                        </div>
                        <p style={{ fontSize: 13, color: '#4A3F35', lineHeight: 1.6, margin: 0 }}>{c.content}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* 댓글 작성 폼 */}
                <form onSubmit={submitComment} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    value={authorName}
                    onChange={e => setAuthorName(e.target.value)}
                    placeholder="Nickname"
                    required
                    style={{ padding: '10px 14px', borderRadius: 10, border: '1px solid #E8DDD4', background: '#FAF7F4', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
                  />
                  <textarea
                    value={commentText}
                    onChange={e => setCommentText(e.target.value)}
                    placeholder="Leave a comment..."
                    required
                    rows={3}
                    style={{ padding: '10px 14px', borderRadius: 10, border: '1px solid #E8DDD4', background: '#FAF7F4', fontSize: 13, outline: 'none', resize: 'vertical', fontFamily: 'inherit' }}
                  />
                  <button type="submit" disabled={submitting} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    padding: '10px 20px', borderRadius: 999, alignSelf: 'flex-end',
                    background: '#2C1F14', color: 'white', border: 'none',
                    fontSize: 12, fontWeight: 700, cursor: submitting ? 'not-allowed' : 'pointer',
                    opacity: submitting ? 0.6 : 1,
                  }}>
                    <Send size={12} /> {submitting ? 'Posting...' : 'Post Comment'}
                  </button>
                  {/* 무엇이 공개되는지 한 줄(2026-11-27 개인정보 묶음). 이 패널은 테마와 무관한 밝은 배경이라
                      테마를 따르지 않는 on-light 회색 토큰을 쓴다(다크에서 --text-tertiary 는 밝아져 대비가 깨진다). */}
                  <p style={{ fontSize: 11, lineHeight: 1.6, color: 'var(--sp-onlight-muted)', margin: '4px 0 0', fontWeight: 500 }}>
                    Your nickname and comment are shown publicly.{' '}
                    <Link href="/privacy" style={{ color: 'var(--sp-onlight-muted)', textDecoration: 'underline' }}>Privacy Policy</Link>
                  </p>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 이미지 라이트박스 ── */}
      {lightboxIdx !== null && allImages[lightboxIdx] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged image"
          onClick={(e) => { if (e.target === e.currentTarget) setLightboxIdx(null); }}
          style={{
            position: 'fixed', inset: 0, zIndex: 300,
            background: 'rgba(0,0,0,0.92)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          {/* 닫기 */}
          <button
            onClick={() => setLightboxIdx(null)}
            aria-label="Close"
            style={{
              position: 'absolute', top: 16, right: 16, zIndex: 310,
              width: 40, height: 40, borderRadius: '50%',
              background: 'rgba(255,255,255,0.15)', border: 'none',
              color: 'white', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={18} />
          </button>

          {/* 인디케이터 */}
          {allImages.length > 1 && (
            <div style={{
              position: 'absolute', top: 20, left: '50%', transform: 'translateX(-50%)',
              fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.6)', letterSpacing: 2,
            }}>
              {lightboxIdx + 1} / {allImages.length}
            </div>
          )}

          {/* 이전 */}
          {allImages.length > 1 && (
            <button
              onClick={(e) => { e.stopPropagation(); setLightboxIdx(i => i !== null ? Math.max(0, i - 1) : null); }}
              disabled={lightboxIdx === 0}
              aria-label="Previous image"
              style={{
                position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)',
                width: 44, height: 44, borderRadius: '50%',
                background: lightboxIdx === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.15)',
                border: 'none', cursor: lightboxIdx === 0 ? 'default' : 'pointer',
                color: lightboxIdx === 0 ? 'rgba(255,255,255,0.2)' : 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.2s',
              }}
            >
              <ChevronLeft size={22} />
            </button>
          )}

          {/* 이미지 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={lightboxIdx}
            src={allImages[lightboxIdx]}
            alt={`Image ${lightboxIdx + 1} of ${allImages.length}`}
            style={{
              maxWidth: 'calc(100vw - 120px)', maxHeight: 'calc(100vh - 80px)',
              objectFit: 'contain', borderRadius: 4,
              animation: 'lbFadeIn 0.2s ease',
            }}
          />

          {/* 다음 */}
          {allImages.length > 1 && (
            <button
              onClick={(e) => { e.stopPropagation(); setLightboxIdx(i => i !== null ? Math.min(allImages.length - 1, i + 1) : null); }}
              disabled={lightboxIdx === allImages.length - 1}
              aria-label="Next image"
              style={{
                position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)',
                width: 44, height: 44, borderRadius: '50%',
                background: lightboxIdx === allImages.length - 1 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.15)',
                border: 'none', cursor: lightboxIdx === allImages.length - 1 ? 'default' : 'pointer',
                color: lightboxIdx === allImages.length - 1 ? 'rgba(255,255,255,0.2)' : 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.2s',
              }}
            >
              <ChevronRight size={22} />
            </button>
          )}

          <style>{`@keyframes lbFadeIn { from { opacity: 0; transform: scale(0.97); } to { opacity: 1; transform: scale(1); } }`}</style>
        </div>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════
   메인 MagazineViewer
   ════════════════════════════════════════════ */
export default function MagazineViewer({ magazine, articles }: Props) {
  const mode = getMode(magazine, articles);

  /* articles 모드 → 데스크톱/모바일 공통 페이지 넘김 뷰어 */
  if (mode === 'articles') {
    return <MagazineSpreadViewer magazine={magazine} articles={articles} />;
  }

  return <MagazineViewerLegacy magazine={magazine} articles={articles} />;
}

/* 기존 PDF/Empty 모드 뷰어 (hooks 포함) */
function MagazineViewerLegacy({ magazine, articles }: Props) {
  const mode = getMode(magazine, articles);
  const router = useRouter();
  const hasBothModes = !!magazine.pdf_url && articles.length > 0;
  const [activeTab, setActiveTab] = useState<'articles' | 'pdf'>('articles');
  const showPdf = hasBothModes ? activeTab === 'pdf' : mode === 'pdf';
  const showArticles = hasBothModes ? activeTab === 'articles' : mode === 'articles';
  const showEmpty = mode === 'empty';
  const touchStartX = useRef<number | null>(null);

  const sortedArticles = [...articles].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const coverItems = sortedArticles.filter(a => a.article_type === 'cover' || a.article_type === 'contents');
  const mainArticles = sortedArticles.filter(a => a.article_type === 'article' || !a.article_type);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPdfPages, setTotalPdfPages] = useState(0);
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  /* ── 좋아요/댓글 카운트 ── */
  const [reactionCounts, setReactionCounts] = useState<Record<number, { likes: number; comments: number }>>({});
  const [likedArticles, setLikedArticles] = useState<Set<number>>(new Set());

  useEffect(() => {
    const ids = sortedArticles.map(a => a.id);
    if (!ids.length) return;
    // sessionStorage에서 좋아요한 기사 ID 로드
    try {
      const saved = JSON.parse(sessionStorage.getItem('mag_liked') ?? '[]') as number[];
      setLikedArticles(new Set(saved));
    } catch { /* ignore */ }
    // 반응 카운트 fetch
    supabase.from('article_reactions').select('article_id, type').in('article_id', ids)
      .then(({ data }) => {
        const counts: Record<number, { likes: number; comments: number }> = {};
        ids.forEach(id => { counts[id] = { likes: 0, comments: 0 }; });
        (data ?? []).forEach(r => {
          if (!counts[r.article_id]) counts[r.article_id] = { likes: 0, comments: 0 };
          if (r.type === 'like') counts[r.article_id].likes++;
          else if (r.type === 'comment') counts[r.article_id].comments++;
        });
        setReactionCounts(counts);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLike = useCallback(async (articleId: number) => {
    if (likedArticles.has(articleId)) return;
    trackEvent('article_reaction', { blog_id: articleId, reaction_type: 'like' });
    await supabase.from('article_reactions').insert({ article_id: articleId, type: 'like' });
    const next = new Set(likedArticles);
    next.add(articleId);
    setLikedArticles(next);
    try { sessionStorage.setItem('mag_liked', JSON.stringify(Array.from(next))); } catch { /* ignore */ }
    setReactionCounts(prev => ({
      ...prev,
      [articleId]: { ...(prev[articleId] ?? { likes: 0, comments: 0 }), likes: (prev[articleId]?.likes ?? 0) + 1 },
    }));
  }, [likedArticles]);

  const pageCount = totalPdfPages;

  /* 현재 페이지 기준 활성 기사 */
  const activeArticle = sortedArticles.find(a =>
    a.page_start != null && a.page_end != null &&
    currentPage >= (a.page_start as number) && currentPage <= (a.page_end as number)
  ) ?? null;

  /* ─── Bug fix: goTo는 pageCount 제한 없이 직접 setState
      (pageCount가 0이어도 나중에 PDF가 올바른 페이지를 표시함) ─── */
  const goTo = useCallback((page: number) => {
    setCurrentPage(Math.max(1, page));
  }, []);

  const goToPrev = useCallback(() => {
    if (currentPage > 1) setCurrentPage(p => p - 1);
  }, [currentPage]);

  const goToNext = useCallback(() => {
    if (pageCount === 0 || currentPage < pageCount) setCurrentPage(p => p + 1);
  }, [currentPage, pageCount]);

  /* 기사 클릭: PDF 모드면 해당 page_start로 이동, 아니면 팝업 */
  const handleArticleClick = useCallback((article: Article) => {
    if (showPdf && article.page_start != null) {
      // totalPdfPages가 확정된 경우 범위 내로 클램프 (초과 페이지 에러 방지)
      const targetPage = article.page_start as number;
      const safePage = totalPdfPages > 0 ? Math.min(targetPage, totalPdfPages) : targetPage;
      setCurrentPage(safePage);
      setSidebarOpen(false);
    } else {
      setSelectedArticle(article);
    }
  }, [showPdf, totalPdfPages]);

  /* 키보드 */
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (selectedArticle) { if (e.key === 'Escape') setSelectedArticle(null); return; }
      if (showPdf) {
        if (e.key === 'ArrowLeft') goToPrev();
        else if (e.key === 'ArrowRight') goToNext();
      }
      if (e.key === 'Escape') router.push('/magazine');
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goToPrev, goToNext, router, showPdf, selectedArticle]);

  /* 터치 스와이프 */
  const onTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || !showPdf) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 50) { if (diff > 0) goToNext(); else goToPrev(); }
    touchStartX.current = null;
  };

  /* 페이지 수 계산 helper */
  const articlePageCount = (a: Article) => {
    if (a.page_start != null && a.page_end != null) return (a.page_end as number) - (a.page_start as number) + 1;
    return null;
  };

  return (
    <>
      <div
        className="mv-root"
        style={{ minHeight: '100vh', background: '#F5F0EB', display: 'flex', flexDirection: 'column', color: '#2C1F14' }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {/* ─── 상단 바 ─── */}
        <div className="mv-header" style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '12px 20px',
          borderBottom: '1px solid #E8DDD4',
          background: '#FAF7F4',
          flexShrink: 0, gap: 12,
          position: 'sticky', top: 0, zIndex: 30,
        }}>
          <div style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 9, fontWeight: 900, letterSpacing: 4, color: '#9C8B7A', textTransform: 'uppercase', marginBottom: 2 }}>
              {magazine.year} · {magazine.month_name}
            </span>
            <h1 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: '#2C1F14', letterSpacing: 0.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {magazine.title}
            </h1>
          </div>

          {showPdf && pageCount > 0 && (
            <div style={{ color: '#9C8B7A', fontSize: 12, fontWeight: 700, letterSpacing: 1, flexShrink: 0 }}>
              {currentPage} / {pageCount}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="mag-mobile-btn" style={{ ...topBtn, display: 'none' }} title="Contents">
              <List size={15} />
            </button>
            {showPdf && magazine.pdf_url && (
              <a href={magazine.pdf_url} download target="_blank" rel="noopener noreferrer" title="Download full PDF" style={{ ...topBtn, textDecoration: 'none' }}>
                <Download size={15} />
              </a>
            )}
            <button onClick={() => router.push('/magazine')} title="Back to the shelf" style={topBtn}>
              <X size={15} />
            </button>
          </div>
        </div>

        {/* ─── 탭 전환 (PDF + Articles 둘 다 있을 때만) ─── */}
        {hasBothModes && (
          <div className="mv-header" style={{
            display: 'flex', gap: 4,
            padding: '10px 20px',
            background: '#FAF7F4',
            borderBottom: '1px solid #E8DDD4',
            flexShrink: 0,
          }}>
            {(['articles', 'pdf'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                style={{
                  padding: '7px 18px',
                  borderRadius: 999,
                  border: activeTab === tab ? 'none' : '1px solid #E8DDD4',
                  background: activeTab === tab ? '#2C1F14' : 'transparent',
                  color: activeTab === tab ? 'white' : '#9C8B7A',
                  fontSize: 10, fontWeight: 900, letterSpacing: 3,
                  textTransform: 'uppercase', cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
              >
                {tab === 'articles' ? 'Articles' : 'Full Issue (PDF)'}
              </button>
            ))}
          </div>
        )}

        {/* ══════════════════════════════════════════════
            PDF 모드 — 2단 레이아웃
            ══════════════════════════════════════════════ */}
        {showPdf && (
          <div className="mag-layout">

            {/* 좌: PDF 뷰어 (책이 테이블에 놓인 느낌) */}
            <div className="mag-book-panel">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '85vh', padding: '40px 20px 28px', position: 'relative' }}>

                {/* 이전 버튼 */}
                <button onClick={goToPrev} disabled={currentPage <= 1} style={navBtn(currentPage <= 1, 'left')} aria-label="Previous page">
                  <ChevronLeft size={20} />
                </button>

                {/* ━━ Bug 1 fix: key={magazine.pdf_url} → URL 변경 시 PdfViewer 강제 재마운트
                    Bug 2 fix: currentPage를 직접 setState로 관리, key는 애니메이션용만 ━━ */}
                <div
                  key={currentPage} // 페이지 전환 애니메이션용
                  style={{
                    maxWidth: 540,
                    width: 'calc(100% - 100px)',
                    /* 책이 테이블에 놓인 느낌 */
                    boxShadow: '0 2px 0 rgba(0,0,0,0.04), 0 8px 24px rgba(0,0,0,0.08), 0 24px 60px rgba(0,0,0,0.14)',
                    borderRadius: '2px 8px 8px 2px',
                    overflow: 'hidden',
                    background: '#fff',
                    animation: 'bookPageIn 0.3s ease',
                    position: 'relative',
                  }}
                >
                  {/* 바인딩 선 효과 */}
                  <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: 'linear-gradient(to right, rgba(0,0,0,0.12), transparent)', zIndex: 1, pointerEvents: 'none' }} />

                  {/* Bug 1 핵심 fix: key={magazine.pdf_url} → 다른 매거진 열면 PDF 완전 재로드 */}
                  <PdfViewer
                    key={magazine.pdf_url || magazine.id}
                    url={magazine.pdf_url!}
                    currentPage={currentPage}
                    onLoadSuccess={setTotalPdfPages}
                  />
                </div>

                {/* 다음 버튼 */}
                <button onClick={goToNext} disabled={pageCount > 0 && currentPage >= pageCount} style={navBtn(pageCount > 0 && currentPage >= pageCount, 'right')} aria-label="Next page">
                  <ChevronRight size={20} />
                </button>
              </div>

              {/* 도트 인디케이터 */}
              {pageCount > 1 && pageCount <= 24 && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: 5, padding: '0 24px 16px', flexWrap: 'wrap' }}>
                  {Array.from({ length: pageCount }).map((_, i) => (
                    <button
                      key={i}
                      onClick={() => goTo(i + 1)}
                      style={{
                        width: i === currentPage - 1 ? 20 : 5, height: 5, borderRadius: 3,
                        background: i === currentPage - 1 ? '#8B7355' : '#D4C9BD',
                        border: 'none', cursor: 'pointer', padding: 0,
                        transition: 'all 0.3s ease', flexShrink: 0,
                      }}
                      aria-label={`${i + 1}페이지`}
                    />
                  ))}
                </div>
              )}

              <p style={{ textAlign: 'center', padding: '2px 0 20px', color: '#C4B8AB', fontSize: 9, letterSpacing: 3, fontWeight: 700, textTransform: 'uppercase' }}>
                ← → 키보드 · 스와이프
              </p>
            </div>

            {/* 우: 기사 목록 사이드바 */}
            <div className={`mag-sidebar${sidebarOpen ? ' mag-sidebar-open' : ''}`}>
              <div style={{ padding: '28px 20px 32px' }}>

                {/* 매거진 커버 */}
                {magazine.image_url && (
                  <div style={{ aspectRatio: '3/4', position: 'relative', borderRadius: 10, overflow: 'hidden', marginBottom: 16, boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
                    <SafeImage src={magazine.image_url} alt={magazine.title} fill sizes="360px" className="object-cover" />
                  </div>
                )}

                {/* 매거진 메타 */}
                <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: 5, textTransform: 'uppercase', color: '#8B7355', display: 'block', marginBottom: 4 }}>
                  {magazine.year} · {magazine.month_name}
                </span>
                <h2 style={{ fontSize: 17, fontWeight: 900, letterSpacing: -0.5, color: '#2C1F14', margin: '0 0 2px', lineHeight: 1.2 }}>
                  {magazine.title}
                </h2>
                <p style={{ fontSize: 11, color: '#9C8B7A', margin: '0 0 20px', fontStyle: 'italic' }}>
                  Editor — {magazine.editor}
                </p>

                {/* 구분선 */}
                <div style={{ height: 1, background: '#E8DDD4', marginBottom: 16 }} />
                <p style={{ fontSize: 8, fontWeight: 900, letterSpacing: 5, textTransform: 'uppercase', color: '#B5A89A', margin: '0 0 12px' }}>
                  Contents
                </p>

                {/* Cover / Contents — 소형 행 */}
                {coverItems.map(a => {
                  const isActive = activeArticle?.id === a.id;
                  return (
                    <button
                      key={a.id}
                      onClick={() => handleArticleClick(a)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8,
                        background: isActive ? '#EDE4D9' : 'transparent',
                        border: 'none', borderRadius: 7,
                        padding: '6px 8px', cursor: 'pointer',
                        textAlign: 'left', width: '100%', marginBottom: 3,
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={e => { if (!isActive) (e.currentTarget as HTMLButtonElement).style.background = '#EDE4D9'; }}
                      onMouseLeave={e => { if (!isActive) (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
                    >
                      <span style={{ fontSize: 9, color: isActive ? '#8B7355' : '#B5A89A', fontWeight: 700, width: 18, textAlign: 'right', flexShrink: 0 }}>
                        {a.page_start ?? '—'}
                      </span>
                      <span style={{ fontSize: 11, fontWeight: 600, color: isActive ? '#5C3D1E' : '#7A6958', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {a.title}
                      </span>
                      <span style={{ fontSize: 8, color: '#C4B8AB', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, flexShrink: 0 }}>
                        {a.article_type}
                      </span>
                    </button>
                  );
                })}

                {coverItems.length > 0 && mainArticles.length > 0 && (
                  <div style={{ height: 1, background: '#E8DDD4', margin: '10px 0 12px' }} />
                )}

                {/* 주요 기사 — 카드형 (세련된 리스트) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {mainArticles.map(a => {
                    const isActive = activeArticle?.id === a.id;
                    const pgCount = articlePageCount(a);
                    return (
                      <button
                        key={a.id}
                        onClick={() => handleArticleClick(a)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 12,
                          background: isActive ? '#FDFBF8' : '#fff',
                          border: '1px solid #EDE4D9',
                          borderLeft: `3px solid ${isActive ? '#4F46E5' : 'transparent'}`,
                          borderRadius: '0 12px 12px 0',
                          padding: '12px 14px 12px 12px',
                          cursor: 'pointer', textAlign: 'left', width: '100%',
                          transition: 'all 0.18s',
                          boxShadow: isActive ? '0 2px 12px rgba(79,70,229,0.08)' : 'none',
                        }}
                        onMouseEnter={e => {
                          if (!isActive) {
                            const el = e.currentTarget as HTMLButtonElement;
                            el.style.background = '#FAF7F4';
                            el.style.borderLeftColor = '#C9A97A';
                            el.style.boxShadow = '0 2px 8px rgba(44,31,20,0.06)';
                          }
                        }}
                        onMouseLeave={e => {
                          if (!isActive) {
                            const el = e.currentTarget as HTMLButtonElement;
                            el.style.background = '#fff';
                            el.style.borderLeftColor = 'transparent';
                            el.style.boxShadow = 'none';
                          }
                        }}
                      >
                        {/* 썸네일 */}
                        <ArticleThumbnail article={a} isActive={isActive} />

                        {/* 텍스트 */}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{
                            fontSize: 12, fontWeight: 800,
                            color: isActive ? '#1A1A1A' : '#2C1F14',
                            margin: '0 0 3px', lineHeight: 1.35,
                            overflow: 'hidden', display: '-webkit-box',
                            WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                          }}>
                            {a.title}
                          </p>
                          <p style={{ fontSize: 10, color: '#9C8B7A', margin: 0, fontWeight: 600, letterSpacing: 0.3 }}>
                            {a.author}
                            {pgCount != null && (
                              <span style={{ color: '#C4B8AB', marginLeft: 4 }}>· {pgCount}p</span>
                            )}
                          </p>
                        </div>

                        {/* 페이지 번호 뱃지 */}
                        {a.page_start != null && (
                          <div style={{
                            flexShrink: 0, width: 28, height: 28, borderRadius: '50%',
                            background: isActive ? '#4F46E5' : '#EDE4D9',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}>
                            <span style={{ fontSize: 9, color: isActive ? '#fff' : '#8B7355', fontWeight: 900, letterSpacing: 0.5 }}>
                              {a.page_start}
                            </span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            Articles 모드 (과월호): 사진 그리드
            ══════════════════════════════════════════════ */}
        {showArticles && (
          <div style={{ flex: 1, padding: 'clamp(48px, 6vw, 80px) clamp(24px, 4vw, 48px)' }}>
            <div className="mv-articles-wrap" style={{ maxWidth: 1100, margin: '0 auto' }}>
              <span className="mv-label" style={{ fontSize: 10, fontWeight: 900, letterSpacing: 5, textTransform: 'uppercase', color: '#8B7355', display: 'block', marginBottom: 10 }}>Past Issue</span>
              <h2 className="mv-title" style={{ margin: 0, fontSize: 'clamp(28px, 5vw, 48px)', fontWeight: 900, letterSpacing: -1.5, textTransform: 'uppercase', marginBottom: 8, color: '#2C1F14' }}>
                {magazine.title}
              </h2>
              <p className="mv-meta" style={{ margin: '0 0 40px', fontSize: 14, color: '#7A6958', fontWeight: 500 }}>
                {magazine.year} {magazine.month_name} · Editor: {magazine.editor} · {sortedArticles.length} Articles
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 48 }}>
                {sortedArticles.map(a => (
                  <ArticleGridCard
                    key={a.id}
                    article={a}
                    onOpen={() => setSelectedArticle(a)}
                    magazineLabel={`${magazine.month_name}${magazine.year}`}
                    magazineCoverUrl={magazine.image_url}
                    liked={likedArticles.has(a.id)}
                    likeCount={reactionCounts[a.id]?.likes ?? 0}
                    commentCount={reactionCounts[a.id]?.comments ?? 0}
                    onLike={() => handleLike(a.id)}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Empty 모드 */}
        {showEmpty && <div style={{ flex: 1 }}><EmptyPage magazine={magazine} /></div>}
      </div>

      {/* Articles 모드 팝업 */}
      {selectedArticle && (
        <ArticlePopup
          article={selectedArticle}
          onClose={() => setSelectedArticle(null)}
          liked={likedArticles.has(selectedArticle.id)}
          likeCount={reactionCounts[selectedArticle.id]?.likes ?? 0}
          onLike={() => handleLike(selectedArticle.id)}
          accentColor={magazine.accent_color ?? '#2C1F14'}
          bgColor={magazine.bg_color ?? '#FDFBF8'}
        />
      )}

      {/* 모바일 사이드바 오버레이 */}
      {sidebarOpen && (
        <div onClick={() => setSidebarOpen(false)} className="mag-overlay" style={{ display: 'none', position: 'fixed', inset: 0, background: 'rgba(44,31,20,0.45)', zIndex: 40 }} />
      )}

      <style>{`
        @keyframes bookPageIn {
          from { opacity: 0; transform: translateX(8px) scale(0.99); }
          to   { opacity: 1; transform: translateX(0) scale(1); }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        .mag-layout {
          display: flex;
          flex-direction: row;
          flex: 1;
          min-height: 0;
        }
        .mag-book-panel {
          flex: 1 1 0;
          min-width: 0;
        }
        /* 그리드 카드 — 제목 속 버튼의 ::after 가 카드(.mv-card, position:relative) 전체를 덮는다.
           포커스 링도 ::after 에 그려야 제목 글자가 아니라 카드 전체에 보인다. */
        .mv-card-open {
          background: none; border: 0; padding: 0; margin: 0;
          font: inherit; color: inherit; letter-spacing: inherit; text-align: left;
          cursor: pointer;
        }
        .mv-card-open::after { content: ''; position: absolute; inset: 0; }
        .mv-card-open:focus-visible { outline: none; }
        .mv-card-open:focus-visible::after { outline: 2px solid currentColor; outline-offset: -3px; border-radius: 16px; }
        .dark .mag-sidebar {
          background: var(--bg-card) !important;
          border-left-color: var(--border) !important;
        }
        .mag-sidebar {
          flex: 0 0 300px;
          background: #FAF7F4;
          border-left: 1px solid #E8DDD4;
          overflow-y: auto;
          max-height: calc(100vh - 49px);
          position: sticky;
          top: 49px;
        }
        @media (max-width: 860px) {
          .mag-mobile-btn {
            display: flex !important;
          }
          .mag-sidebar {
            position: fixed;
            right: 0; top: 0; bottom: 0;
            width: 280px;
            max-width: 85vw;
            max-height: 100vh;
            z-index: 50;
            transform: translateX(100%);
            transition: transform 0.3s cubic-bezier(0.16,1,0.3,1);
            box-shadow: -8px 0 32px rgba(44,31,20,0.15);
          }
          .mag-sidebar.mag-sidebar-open {
            transform: translateX(0);
          }
          .mag-overlay {
            display: block !important;
          }
        }
      `}</style>
    </>
  );
}

/* ─── Articles 모드 그리드 카드 ───
   여는 동작은 <h3> 안의 <button>(.mv-card-open) 하나가 맡고, 그 ::after 가 카드 전체를 덮어 어디를
   눌러도 열린다(아래 <style>). 카드 통째로 <button> 이면 <h3> 가 버튼 안에서 제목 의미를 잃고
   좋아요 버튼이 버튼 안에 중첩된다(axe nested-interactive).
   <Link> 가 아닌 이유: 기사에 slug 가 없으면 갈 주소가 없다 — 같은 그리드에서 어떤 카드는 Space 로
   열리고 어떤 카드는 안 열리게 된다(DESIGN_RULES §15.5).
   ⚠️ 이 그리드가 뜨는 호(비-legacy + PDF + 공개 기사)는 page.tsx 가 MagazineIssueDetail 을 거치지 않는다 —
   그래서 이 화면에는 기사 단독 페이지(/magazine/{id}/{slug})로 가는 내부 링크가 없고, sitemap.ts 만 싣는다.
   그런 호를 발행하면 slug 있는 기사에 별도 링크를 둘지 검토할 것. */
function ArticleGridCard({ article, onOpen, magazineLabel, magazineCoverUrl, liked, likeCount, commentCount, onLike }: {
  article: Article; onOpen: () => void; magazineLabel: string; magazineCoverUrl?: string;
  liked: boolean; likeCount: number; commentCount: number;
  onLike: () => void;
}) {
  const isImageFile = !!article.pdf_url && !article.pdf_url.toLowerCase().includes('.pdf');
  const cardRef = useRef<HTMLDivElement>(null);
  const hasOwnImage = isImageFile ? !!article.pdf_url : !!article.image_url;
  const fallbackSrc = magazineCoverUrl || '';
  const isFallback = !hasOwnImage && !!fallbackSrc;
  return (
    <div style={{ position: 'relative' }}>
      <div
        ref={cardRef}
        className="mv-card"
        style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', background: '#fff', border: '1px solid #E8DDD4', cursor: 'pointer', transition: 'transform 0.25s ease, box-shadow 0.25s ease', boxShadow: '0 2px 8px rgba(44,31,20,0.06)' }}
        onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.transform = 'scale(1.02)'; (e.currentTarget as HTMLDivElement).style.boxShadow = '0 16px 40px rgba(44,31,20,0.12)'; }}
        onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.transform = 'scale(1)'; (e.currentTarget as HTMLDivElement).style.boxShadow = '0 2px 8px rgba(44,31,20,0.06)'; }}
      >
        <div style={{ aspectRatio: '4/3', position: 'relative', overflow: 'hidden', background: '#EDE4D9' }}>
          {isImageFile && article.pdf_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={article.pdf_url} alt={article.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : hasOwnImage ? (
            <SafeImage src={article.image_url} alt={article.title} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover" />
          ) : isFallback ? (
            <SafeImage src={fallbackSrc} alt={article.title} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover" style={{ filter: 'brightness(0.85) saturate(0.7)' }} />
          ) : (
            <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <p style={{ fontSize: 8, fontWeight: 900, letterSpacing: 5, color: 'rgba(139,115,85,0.3)', textTransform: 'uppercase', margin: 0 }}>MHJ</p>
              <p style={{ fontSize: 11, fontWeight: 800, color: 'rgba(139,115,85,0.5)', textAlign: 'center', margin: 0, padding: '0 12px', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{article.title}</p>
            </div>
          )}
        </div>
        <div style={{ padding: '14px 16px 12px' }}>
          <p style={{ margin: '0 0 5px', fontSize: 9, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase', color: '#9C8B7A' }}>
            {article.author} · {article.date}
          </p>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 900, lineHeight: 1.3, color: '#2C1F14', letterSpacing: -0.3 }}>
            <button type="button" onClick={onOpen} className="mv-card-open">
              {article.title}
            </button>
          </h3>
          {/* 좋아요 / 댓글 수 — 카드를 덮는 .mv-card-open::after 위로 올려야 눌린다 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'relative', zIndex: 1 }}>
            <button
              type="button"
              onClick={onLike}
              aria-disabled={liked}
              aria-label={liked ? `Liked, ${likeCount}` : likeCount > 0 ? `Like, ${likeCount}` : 'Like'}
              style={{
                display: 'flex', alignItems: 'center', gap: 4,
                padding: '5px 10px', borderRadius: 999,
                border: `1px solid ${liked ? '#FCA5A5' : '#E8DDD4'}`,
                background: liked ? '#FFF5F5' : 'transparent',
                cursor: liked ? 'default' : 'pointer',
                fontSize: 11, fontWeight: 700,
                color: liked ? '#EF4444' : '#9C8B7A', transition: 'all 0.2s',
              }}
            >
              <Heart size={11} fill={liked ? '#EF4444' : 'none'} color={liked ? '#EF4444' : '#9C8B7A'} />
              {likeCount > 0 ? likeCount : 'Like'}
            </button>
            {commentCount > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#9C8B7A', fontWeight: 600 }}>
                <MessageCircle size={11} /> {commentCount}<span className="sr-only"> comments</span>
              </span>
            )}
          </div>
        </div>
      </div>
      {/* 다운로드 버튼 오버레이 — 카드(.mv-card)의 형제라 클릭이 카드로 번지지 않는다 */}
      <div style={{ position: 'absolute', bottom: '52px', right: '12px' }}>
        <DownloadBtn
          targetRef={cardRef as React.RefObject<HTMLElement>}
          filename={`TheMHJ_${magazineLabel}_${article.title.slice(0, 20)}`}
          size="sm"
        />
      </div>
    </div>
  );
}

/* ─── 스타일 헬퍼 ─── */
const topBtn: React.CSSProperties = {
  background: '#EDE4D9',
  border: '1px solid #D4C9BD',
  borderRadius: 8,
  padding: 8,
  color: '#6B5B4E',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'background 0.15s',
};

function navBtn(disabled: boolean, side: 'left' | 'right'): React.CSSProperties {
  return {
    position: 'absolute',
    [side]: 6,
    zIndex: 10,
    width: 40, height: 40,
    borderRadius: '50%',
    background: disabled ? '#EDE4D9' : '#fff',
    boxShadow: disabled ? 'none' : '0 2px 12px rgba(44,31,20,0.12)',
    border: `1px solid ${disabled ? '#D4C9BD' : '#E8DDD4'}`,
    color: disabled ? '#C4B8AB' : '#6B5B4E',
    cursor: disabled ? 'not-allowed' : 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    transition: 'all 0.2s',
  };
}

/* ─── 사이드바 기사 썸네일 ───
   이미지 있으면 표시, 없으면 article_type별 아이콘 플레이스홀더 */
function ArticleThumbnail({ article, isActive }: { article: Article; isActive: boolean }) {
  const [imgError, setImgError] = useState(false);

  // pdf_url이 이미지 파일인 경우 우선 사용
  const imgSrc = article.pdf_url && !article.pdf_url.toLowerCase().includes('.pdf')
    ? article.pdf_url
    : article.image_url;

  const hasValidImg = !!imgSrc && !imgError;

  // article_type별 아이콘 + 배경
  const iconMap: Record<string, { icon: React.ReactNode; bg: string; color: string }> = {
    cover: { icon: <ImageIcon size={16} />, bg: '#C7D2FE', color: '#4F46E5' },
    contents: { icon: <AlignLeft size={16} />, bg: '#DDD6FE', color: '#7C3AED' },
    article: { icon: <BookOpen size={16} />, bg: '#E0E7FF', color: '#4F46E5' },
  };
  const fallback = iconMap[article.article_type ?? 'article'] ?? iconMap.article;

  return (
    <div style={{
      width: 52, height: 64, borderRadius: 10, overflow: 'hidden',
      position: 'relative', flexShrink: 0,
      background: isActive ? '#4F46E5' : fallback.bg,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {hasValidImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imgSrc}
          alt={article.title}
          onError={() => setImgError(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <span style={{ color: isActive ? 'rgba(255,255,255,0.9)' : fallback.color }}>
          {fallback.icon}
        </span>
      )}
    </div>
  );
}
