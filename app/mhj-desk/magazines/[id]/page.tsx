'use client';

import React, {
  useEffect, useState, useRef, useCallback, useMemo,
} from 'react';
import SafeImage from '@/components/SafeImage';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase-browser';
import type { Magazine, Article, ArticlePage } from '@/lib/types';
import {
  Plus, X, Upload, Loader2, Check,
  BookOpen,   Image as ImageIcon, ZoomIn, ZoomOut, AlertTriangle,
} from 'lucide-react';
import { ACCENT_PRESETS, COVER_FILTERS, DEFAULT_CONTRIBUTORS, SEASONAL_ACCENTS } from '@/lib/magazine-themes';
import ImageCropModal from '@/components/admin/ImageCropModal';
import CoverPreview from '@/components/magazine/CoverPreview';
import TocPreview from '@/components/magazine/TocPreview';
import MagazinePage from '@/components/magazine/MagazinePage';
import MagazineCanvas from '@/components/magazine/MagazineCanvas';
import { MAG_PAGE_W, MAG_PAGE_H } from '@/components/magazine/canvas-constants';
import ArticlePageRenderer from '@/components/magazine/ArticlePageRenderer';
import DownloadBtn from '@/components/DownloadBtn';
import type { ArticlePreviewData, StyleOverrides } from '@/components/magazine/templates/shared';
import { replaceArticlePages } from '@/lib/magazine-pages';
import { measureMagazineClip, stripTrailingEmptyBlocks } from '@/lib/magazine-clip.mjs';
import PngSection from './png-section';
import { useBlogDraft } from '../../blogs/_components/useBlogDraft';
import { ArticleList, EditPane, clipText, templateLabel, type ArticleInput, type ArticleStatus, type ArticleType, type Clip, type EditTab } from './article-editor';
import s from '../../blogs/_components/editor.module.css';
import m from './mag.module.css';

/* ─── 타입 ─── */
type TabKey = 'cover' | 'articles' | 'spread' | 'images';

const EDITOR_OPTIONS = ['PeNnY', 'Yussi', 'Min', 'Hyun', 'Jin'];

/** 저장 안 한 내용이 있는지 비교할 때 쓰는 값 — 순서는 ↑↓ 버튼이 따로 저장하므로 뺀다. */
const formKey = (f: ArticleInput) => JSON.stringify({ ...f, sort_order: 0 });
/** RLS 로 거부된 update 는 에러 없이 0행이다 — .select('id') 로 확인하고 이 문구를 쓴다. */
const NOT_SAVED = '저장되지 않았습니다. 로그인이 풀렸거나 이미 지워졌을 수 있습니다. 쓰던 내용은 이 화면에 그대로 있으니, 새 탭에서 로그인한 뒤 다시 저장해 주세요.';

/* 기사 개별 페이지(/magazine/[id]/[slug]) 주소. 2026-04~08 호 기사 17편이 slug 없이 발행돼 개별 페이지·색인이
   없었다(2026-09-28 DB 백필). 규칙은 기존 slug 와 같다("Mum's Note" → mum-s-note). 같은 호 안에서 겹치면 -2, -3. */
function articleSlugFor(title: string, issueArticles: Article[], selfId: number | null): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'article';
  const taken = new Set(issueArticles.filter(a => a.id !== selfId && a.slug).map(a => a.slug as string));
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}

const TODAY = new Date()
  .toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' })
  .replace(/\. /g, '.').replace(/\.$/, '');

const EMPTY_FORM = (magazineId: string, nextOrder: number): ArticleInput => ({
  magazine_id: magazineId, title: '', author: '', date: TODAY,
  image_url: '', content: '', pdf_url: '',
  article_type: 'article', sort_order: nextOrder,
  template: 'middle', article_status: 'draft', article_images: [], image_positions: [],
  style_overrides: {},
  kicker: '', subtitle: '',
  sidebar_title: '', sidebar_body: '',
  directory_items: [],
  quote_text: '', quote_attribution: '',
});

/* ─── 공통 스타일 ─── */
const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 14px', borderRadius: '12px',
  border: '1px solid #F1F5F9', background: '#F8FAFC',
  fontSize: '13px', outline: 'none', boxSizing: 'border-box',
  fontFamily: 'inherit', color: '#1A1A1A',
};
const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 900,
  letterSpacing: '3px', color: '#94A3B8', textTransform: 'uppercase',
  marginBottom: '5px',
};

/** 임시저장한 뒤 다른 곳에서 고쳤는지 가리는 값 — articles 에는 updated_at 이 없다. */
function stamp(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 임시저장의 기준 — 화면의 글과 DB 에서 다시 읽은 글이 같은 값이 되게, 저장할 때 다듬는 것(끝의 빈 문단·대표 사진·쪽 id)을 맞춘다. */
function draftBase(formJson: string, pagesJson: string): string {
  const f = formJson ? JSON.parse(formJson) as ArticleInput : null;
  const pages = JSON.parse(pagesJson) as ArticlePage[];
  return stamp(JSON.stringify([
    f && { ...f, content: stripTrailingEmptyBlocks(f.content), image_url: (f.article_images ?? []).filter(Boolean)[0] ?? f.image_url ?? '' },
    pages.map(p => [p.template, stripTrailingEmptyBlocks(p.content), p.images ?? [], p.image_positions ?? [], p.captions ?? []]),
  ]));
}
const TABS: [TabKey, string][] = [['articles', '기사'], ['cover', '표지·설정'], ['spread', '전체 보기'], ['images', '지면 그림']];

type ArticleDraft = { form: ArticleInput; pages: ArticlePage[] };
type DraftHandle = Pick<ReturnType<typeof useBlogDraft<ArticleDraft>>, 'saved' | 'save' | 'finish'>;

/** 기사 하나의 임시저장. 기사를 바꾸거나 저장을 마치면 key 가 바뀌어 새로 시작한다. */
function DraftKeeper({ id, base, state, handle, onPending, onRestore }: {
  id: string; base: string; state: ArticleDraft;
  handle: React.RefObject<DraftHandle | null>;
  onPending: (waiting: boolean) => void;
  onRestore: (d: ArticleDraft) => void;
}) {
  const [openedBase] = useState(base); // 저장 도중 기준이 바뀌면 임시저장이 다시 시작된다 — 열 때 값으로 고정
  const draft = useBlogDraft({ postId: id, base: openedBase, state });
  const { pending, saved } = draft;
  useEffect(() => { handle.current = draft; });
  useEffect(() => { onPending(!!pending); return () => onPending(false); }, [pending, onPending]);
  return (
    <>
      <span className={`${m.saved} ${saved?.ok === false ? m.warn : ''}`} role="status">
        {saved ? (saved.ok ? `${saved.at} 임시저장됨` : '임시저장을 못 하고 있습니다') : ''}
      </span>
      {pending && (
        <div role="alert" className={s.restore}>
          <p>
            <strong>
              {new Date(pending.savedAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}에 임시저장된 내용이 있습니다.
            </strong>
            {pending.state.form?.title && <> “{pending.state.form.title}”</>}
            {pending.base !== openedBase && <> 임시저장한 뒤에 기사가 다른 곳에서 수정됐습니다. 복원하면 옛 내용으로 돌아갑니다.</>}
          </p>
          <button type="button" className={s.button} onClick={draft.discard}>버리기</button>
          <button type="button" className={`${s.button} ${s.main}`} onClick={() => { onRestore(pending.state); draft.accept(); }}>복원</button>
        </div>
      )}
    </>
  );
}

/* ─── 템플릿 렌더 헬퍼 ───
   Admin 미리보기와 라이브 렌더가 동일 경로를 쓰도록 ArticlePageRenderer로 위임.
   이전에는 별도 switch 유지 → Phase 2에서 새 템플릿 추가할 때 한 쪽만 업데이트돼
   Admin 미리보기가 default(ClassicTemplate)로 빠지는 이슈 발생. */
function renderTemplate(
  tpl: string,
  artData: ArticlePreviewData,
  accentColor: string,
  bgColor?: string,
  hideTitle?: boolean,
) {
  return (
    <ArticlePageRenderer
      template={tpl}
      title={artData.title}
      author={artData.author}
      content={artData.content}
      images={(artData.article_images ?? []).filter(Boolean) as string[]}
      imagePositions={artData.image_positions ?? []}
      captions={artData.image_captions ?? []}
      accentColor={accentColor}
      bgColor={bgColor}
      hideTitle={hideTitle}
      styleOverrides={artData.style_overrides}
      kicker={artData.kicker}
      subtitle={artData.subtitle}
      sidebarTitle={artData.sidebar_title}
      sidebarBody={artData.sidebar_body}
      directoryItems={artData.directory_items}
      quoteText={artData.quote_text}
      quoteAttribution={artData.quote_attribution}
    />
  );
}

/* ════════════════════════════════════════════
   메인 페이지
   ════════════════════════════════════════════ */
export default function MagazineDetailPage() {
  const { id } = useParams<{ id: string }>();

  /* ─── 기본 데이터 ─── */
  const [magazine, setMagazine] = useState<Magazine | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [toastFailed, setToastFailed] = useState(false);

  /* ─── 탭 ─── */
  const [tab, setTab] = useState<TabKey>('articles');

  /* ─── 이슈 정보 ─── */
  const [magForm, setMagForm] = useState({
    title: '', editor: '', year: '', month_name: '', pdf_url: '', image_url: '',
    color_theme: 'ocean', cover_subtitle: '', contributors: [] as string[],
    accent_color: '#1A1A1A', bg_color: '#F5F0EA', sub_color: '#8B7D6B', cover_filter: 'none', cover_copy: '',
    cover_images: [] as string[], issue_number: '01',
  });
  const [savingMag, setSavingMag] = useState(false);
  const [uploadingMagPdf, setUploadingMagPdf] = useState(false);
  const [uploadingMagCover, setUploadingMagCover] = useState(false);
  const [uploadingExtraImg, setUploadingExtraImg] = useState(false);
  const [cropCoverFile, setCropCoverFile] = useState<File | null>(null);
  const [newContributor, setNewContributor] = useState('');

  /* ─── 인라인 기사 편집 ─── */
  const [selectedArtId, setSelectedArtId] = useState<number | null>(null);
  const [inlineForm, setInlineForm] = useState<ArticleInput | null>(null);
  const [inlineIsNew, setInlineIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [etab, setEtab] = useState<EditTab>('write');
  /** 좁은 화면에서 보이는 칸 */
  const [narrow, setNarrow] = useState<'list' | 'edit' | 'sheet'>('list');
  /** 올리면 편집기를 새로 띄운다 — TipTap 은 처음 받은 content 만 읽는다 */
  const [editorKey, setEditorKey] = useState(0);
  /** 저장을 마칠 때마다 올린다 — 임시저장이 저장된 모습을 새 기준으로 삼는다 */
  const [draftRound, setDraftRound] = useState(0);
  const [draftPending, setDraftPending] = useState(false);
  const draftHandle = useRef<DraftHandle | null>(null);
  const [pageCounts, setPageCounts] = useState<Record<number, number>>({});
  const [formError, setFormError] = useState('');
  const [uploadingContent, setUploadingContent] = useState(false);
  const [uploadingSlotIdx, setUploadingSlotIdx] = useState<number | null>(null);
  const [cropSlotFile, setCropSlotFile] = useState<{ file: File; slotIdx: number } | null>(null);
  const [cropPageSlotFile, setCropPageSlotFile] = useState<{ file: File; pageIdx: number; slotIdx: number } | null>(null);

  /* ─── 추가 페이지 (article_pages) ─── */
  const [articlePages, setArticlePages] = useState<ArticlePage[]>([]);
  /* 불러오기가 끝나기 전이나 실패한 상태에서 저장하면 "0장"으로 덮어써 전부 지워진다 — ready 일 때만 저장한다. */
  const [pagesState, setPagesState] = useState<'loading' | 'ready' | 'error'>('ready');
  /* 마지막으로 저장된 모습 — 지금과 다르면 저장 안 한 내용이 있는 것 */
  const savedForm = useRef('');
  const savedPages = useRef('[]');
  const [uploadingPageSlot, setUploadingPageSlot] = useState<{ pageIdx: number; slotIdx: number } | null>(null);
  const [focusedPageIdx, setFocusedPageIdx] = useState<number | null>(null); // null=Page1, 0+=추가페이지

  /* ─── 정렬 ─── */
  const [reordering, setReordering] = useState(false);

  /* ─── 스프레드 모달 ─── */
  type SpreadModalItem = { label: string; content: React.ReactNode };
  const [spreadModal, setSpreadModal] = useState<{ pages: SpreadModalItem[]; idx: number } | null>(null);
  const [modalZoom, setModalZoom] = useState(100);

  /* ─── refs ─── */
  const magPdfRef = useRef<HTMLInputElement>(null);
  const magCoverRef = useRef<HTMLInputElement>(null);
  const extraImgRef = useRef<HTMLInputElement>(null);
  const contentFileRef = useRef<HTMLInputElement>(null);
  const slotImgRef = useRef<HTMLInputElement>(null);
  const pendingSlot = useRef<number>(0);
  const pageSlotRef = useRef<HTMLInputElement>(null);
  const pendingPageSlot = useRef<{ pageIdx: number; slotIdx: number }>({ pageIdx: 0, slotIdx: 0 });

  /* ─── Tab 2 live preview ref ─── */
  const previewDivRef = useRef<HTMLDivElement>(null);

  /* ─── 지면 넘침 감지 ───
     지면은 620×812 고정 캔버스(overflow:hidden)라, 미리보기를 실제로 재면
     "이 상태로 발행하면 몇 px 잘리는지"를 결정적으로 알 수 있다.

     측정 정의는 lib/magazine-clip.mjs 에만 둔다 — scripts/magazine-overflow-audit.mjs
     (라이브 감사 게이트)와 반드시 같은 함수를 써야 편집자가 보는 경고와 실제 라이브가
     어긋나지 않는다.

     ⚠ 옛 구현은 overflow:hidden 요소의 scrollHeight-clientHeight 를 썼는데 오탐이 났다.
     TipTap 이 본문 끝에 남기는 빈 <p></p> 가 빈 줄 하나(≈28px)를 차지해 "넘침"으로
     잡히지만 사라지는 글자는 없다. 2026-08 라이브 실측에서 5건 중 3건이 이 오탐이었고,
     그래서 빨간 경고가 늑대소년이 됐다. 지금은 텍스트 line box 를 직접 잰다. */
  /* 쪽마다 마지막으로 잰 값을 기억한다('main' = 1쪽) — 저장 단추 하나가 모든 쪽을 저장하므로 지금 보는 쪽만 막아서는 부족하다. */
  const [clips, setClips] = useState<Record<string, Clip>>({});
  /* 미리보기에 영향 주는 입력이 바뀔 때마다 재측정 (rAF로 레이아웃 flush 후).
     ⚠ 훅 순서 유지 위해 early-return 위에 위치 (rules-of-hooks). */
  useEffect(() => {
    if (tab !== 'articles' || !inlineForm) return;
    const page = String(focusedPageIdx ?? 'main');
    let raf = 0;
    let cancelled = false;
    const measure = () => {
      if (cancelled || !previewDivRef.current) return;
      // 어드민 한 화면에 썸네일 등 .mag-page-root 가 여럿 있으므로 미리보기로 스코프를 좁힌다.
      const r = measureMagazineClip({ rootSelector: '.mag-overflow-probe .mag-page-root' });
      const next = { px: r?.clip ?? 0, sample: r?.sample ?? '' };
      setClips(c => (c[page] && !c[page].stale && c[page].px === next.px && c[page].sample === next.sample ? c : { ...c, [page]: next }));
    };
    // inlineForm 은 타이핑 한 글자마다 바뀐다. 측정은 getClientRects 로 레이아웃을
    // 강제하므로 타이핑이 멎은 뒤 한 번만 재도록 짧게 debounce 한다.
    const timer = setTimeout(() => { raf = requestAnimationFrame(measure); }, 120);
    // 웹폰트(Playfair/Noto)가 늦게 로드되면 텍스트 높이가 바뀌므로 로드 후 1회 재측정.
    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(() => { if (!cancelled) requestAnimationFrame(measure); });
    }
    return () => { cancelled = true; clearTimeout(timer); cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inlineForm, focusedPageIdx, articlePages, tab]);

  /* ─── 스프레드 스크롤 ref (마우스 휠 → 가로 스크롤) ─── */
  const spreadScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = spreadScrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [tab]); // tab이 'spread'로 바뀔 때마다 재연결

  /* ─── 데이터 로드 ─── */
  const fetchData = useCallback(async () => {
    setLoading(true);
    const [{ data: mag }, { data: arts }] = await Promise.all([
      supabase.from('magazines').select('*').eq('id', id).single(),
      supabase.from('articles').select('*').eq('magazine_id', id).order('sort_order', { ascending: true }),
    ]);
    setMagazine(mag);
    setArticles(arts ?? []);
    if (arts?.length) {
      const { data: rows } = await supabase.from('article_pages').select('article_id').in('article_id', arts.map(a => a.id));
      const counts: Record<number, number> = {};
      for (const row of rows ?? []) counts[row.article_id] = (counts[row.article_id] ?? 0) + 1;
      setPageCounts(counts);
    }
    if (mag) setMagForm({
      title: mag.title, editor: mag.editor, year: mag.year,
      month_name: mag.month_name, pdf_url: mag.pdf_url ?? '',
      image_url: mag.image_url ?? '', color_theme: mag.color_theme ?? 'ocean',
      cover_subtitle: mag.cover_subtitle ?? '',
      contributors: mag.contributors ?? [],
      accent_color: mag.accent_color ?? '#1A1A1A',
      bg_color: mag.bg_color ?? '#F5F0EA',
      sub_color: mag.sub_color ?? '#8B7D6B',
      cover_filter: mag.cover_filter ?? 'none',
      cover_copy: mag.cover_copy ?? '',
      cover_images: mag.cover_images ?? [],
      issue_number: mag.issue_number ?? '01',
    });
    setLoading(false);
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  /* ─── 추가 페이지 로드 ─── */
  const pagesRequest = useRef(0);
  const fetchArticlePages = useCallback(async (artId: number) => {
    const request = ++pagesRequest.current;
    setPagesState('loading');
    setArticlePages([]);
    savedPages.current = '[]';
    const { data, error } = await supabase
      .from('article_pages')
      .select('*')
      .eq('article_id', artId)
      .order('page_number', { ascending: true });
    if (request !== pagesRequest.current) return; // 그사이 다른 기사로 옮겼다
    if (error) { setPagesState('error'); return; }
    const pages = (data ?? []) as ArticlePage[];
    savedPages.current = JSON.stringify(pages);
    setPageCounts(c => ({ ...c, [artId]: pages.length }));
    setArticlePages(pages);
    setPagesState('ready');
  }, []);

  useEffect(() => {
    if (selectedArtId && !inlineIsNew) {
      fetchArticlePages(selectedArtId);
    } else {
      pagesRequest.current++;
      savedPages.current = '[]';
      setArticlePages([]);
      setPagesState('ready');
    }
  }, [selectedArtId, inlineIsNew, fetchArticlePages]);

  /* ─── 저장 안 한 내용 지키기 ─── */
  const articleDirty = !!inlineForm && formKey(inlineForm) !== savedForm.current;
  const pagesDirty = !!inlineForm && pagesState === 'ready' && JSON.stringify(articlePages) !== savedPages.current;
  const uploading = uploadingContent || uploadingSlotIdx !== null || uploadingPageSlot !== null;
  const unsaved = [articleDirty && '기사', pagesDirty && '추가 페이지', uploading && '올리는 중인 사진·파일'].filter(Boolean).join(', ');

  /** 떠나기 전에 묻는 말 — 임시저장이 되고 있으면 사라지지 않는다. */
  const leaveText = (verb: string) => `아직 저장하지 않은 내용이 있습니다: ${unsaved}\n` +
    (draftHandle.current?.saved?.ok === false ? `임시저장이 되지 않아 사라집니다. 그래도 ${verb}까요?` : `이 기기에 임시저장해 두고 ${verb}까요?`);

  /** 고치던 기사를 떠나도 되는지 — 저장·올리는 중에는 막고, 저장 안 한 내용이 있으면 묻는다.
      올리기가 끝나면 그때 열려 있는 폼에 주소를 넣으므로, 중간에 옮기면 사진이 다른 기사에 들어간다. */
  function canLeaveArticle(): boolean {
    if (saving) { showError('저장하는 중입니다. 끝난 뒤에 옮겨 주세요.'); return false; }
    if (uploading) { showError('사진이나 파일을 올리는 중입니다. 끝난 뒤에 옮겨 주세요.'); return false; }
    if (!unsaved) return true;
    draftHandle.current?.save();
    return window.confirm(leaveText('옮길'));
  }

  /* 메뉴 이동과 탭 닫기 */
  useEffect(() => {
    if (!unsaved) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.('a[href]');
      if (!a || a.getAttribute('target') === '_blank' || a.hasAttribute('download') || a.closest('.ProseMirror, .mag-page-root')) return;
      draftHandle.current?.save();
      if (window.confirm(leaveText('나갈'))) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('click', onClick, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsaved]);

  /* ─── 토스트 ─── */
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function showToast(msg: string, durationMs: number = 3000, failed = false) {
    clearTimeout(toastTimer.current);
    setToast(msg); setToastFailed(failed);
    toastTimer.current = setTimeout(() => setToast(''), durationMs);
  }
  const showError = (msg: string) => showToast(msg, 8000, true);

  /** 공개 지면에 반영을 요청하고 결과를 알린다. */
  const requestRevalidate = () => fetch('/api/revalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths: ['/magazine', `/magazine/${id}`, '/'], derived: true }),
    }).then(res => res.ok, () => false);
  async function revalidateAndToast(done: string) {
    const ok = await requestRevalidate();
    if (ok) showToast(done);
    else showError(`${done} 다만 사이트에 바로 반영되지 않았습니다. 잠시 뒤 다시 저장해 주세요.`);
  }

  /* ─── 이슈 정보 저장 ─── */
  async function saveMagazine() {
    if (!magazine) return;
    if (!magForm.issue_number.trim()) { showToast('이슈 번호를 입력해주세요.'); return; }
    setSavingMag(true);
    const { data, error } = await supabase.from('magazines').update({
      title: magForm.title, editor: magForm.editor, year: magForm.year,
      month_name: magForm.month_name, pdf_url: magForm.pdf_url || null,
      image_url: magForm.image_url || null, color_theme: magForm.color_theme,
      cover_subtitle: magForm.cover_subtitle, contributors: magForm.contributors,
      accent_color: magForm.accent_color, bg_color: magForm.bg_color,
      // 직접 입력한 값이 #RRGGBB 가 아니면 저장하지 않는다(null → 기본색) — 오타가 표지 글씨색을 깨뜨리지 않게
      sub_color: /^#[0-9a-fA-F]{6}$/.test(magForm.sub_color.trim()) ? magForm.sub_color.trim() : null,
      cover_filter: magForm.cover_filter,
      cover_copy: magForm.cover_copy, cover_images: magForm.cover_images,
      issue_number: magForm.issue_number,
    }).eq('id', magazine.id).select('id');
    if (error) { showError('저장 실패: ' + error.message); }
    else if (!data?.length) { showError(NOT_SAVED); }
    else {
      showToast('표지 정보가 저장되었습니다.');
      await fetchData();
      try {
        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.mhj.nz';
        await fetch('/api/revalidate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paths: ['/magazine', `/magazine/${id}`, '/'], derived: true,
            indexNowUrls: [`${siteUrl}/magazine/${id}`],
          }),
        });
      } catch { /* revalidation 실패해도 저장은 성공 */ }
    }
    setSavingMag(false);
  }

  /* ─── PDF 관련 업로드 ─── */
  async function uploadMagPdf(file: File) {
    setUploadingMagPdf(true);
    const path = `magazines/${id}/magazine_${Date.now()}.${file.name.split('.').pop()}`;
    const { error } = await supabase.storage.from('images').upload(path, file, { upsert: true });
    if (error) { showToast('업로드 실패: ' + error.message); } else {
      const { data: { publicUrl } } = supabase.storage.from('images').getPublicUrl(path);
      setMagForm(p => ({ ...p, pdf_url: publicUrl }));
    }
    setUploadingMagPdf(false);
  }

  async function uploadMagCover(fileOrBlob: File | Blob, fileName?: string) {
    setUploadingMagCover(true);
    const name = fileName ?? (fileOrBlob instanceof File ? fileOrBlob.name : 'cover.jpg');
    const path = `magazines/${id}/cover_${Date.now()}.${name.split('.').pop()}`;
    const { error } = await supabase.storage.from('images').upload(path, fileOrBlob, { upsert: true });
    if (error) { showToast('업로드 실패: ' + error.message); } else {
      const { data: { publicUrl } } = supabase.storage.from('images').getPublicUrl(path);
      setMagForm(p => ({ ...p, image_url: publicUrl }));
    }
    setUploadingMagCover(false);
  }

  async function uploadExtraCoverImage(file: File) {
    setUploadingExtraImg(true);
    const path = `magazines/${id}/extra_${Date.now()}.${file.name.split('.').pop()}`;
    const { error } = await supabase.storage.from('images').upload(path, file, { upsert: true });
    if (error) { showToast('업로드 실패: ' + error.message); } else {
      const { data: { publicUrl } } = supabase.storage.from('images').getPublicUrl(path);
      setMagForm(p => ({ ...p, cover_images: [...(p.cover_images ?? []), publicUrl] }));
    }
    setUploadingExtraImg(false);
  }

  /* ─── 기사 이미지 업로드 ─── */
  async function uploadContentFile(file: File) {
    setUploadingContent(true);
    const path = `articles/${Date.now()}_content.${file.name.split('.').pop()}`;
    const { error } = await supabase.storage.from('images').upload(path, file);
    if (error) { setFormError('파일 업로드 실패: ' + error.message); } else {
      const { data: { publicUrl } } = supabase.storage.from('images').getPublicUrl(path);
      setInlineForm(p => p ? { ...p, pdf_url: publicUrl } : p);
    }
    setUploadingContent(false);
  }

  async function uploadArticleSlotImage(fileOrBlob: File | Blob, slotIdx: number, fileName?: string) {
    setUploadingSlotIdx(slotIdx);
    const name = fileName ?? (fileOrBlob instanceof File ? fileOrBlob.name : 'slot.jpg');
    const path = `articles/${Date.now()}_slot${slotIdx}.${name.split('.').pop()}`;
    const { error } = await supabase.storage.from('images').upload(path, fileOrBlob);
    if (!error) {
      const { data: { publicUrl } } = supabase.storage.from('images').getPublicUrl(path);
      setInlineForm(p => {
        if (!p) return p;
        const imgs = [...(p.article_images ?? [])];
        imgs[slotIdx] = publicUrl;
        return { ...p, article_images: imgs };
      });
    }
    if (error) showError('사진을 올리지 못했습니다: ' + error.message);
    setUploadingSlotIdx(null);
  }

  /* ─── 저장 ─── 단추 하나가 기사와 추가 페이지를 함께 저장한다.
     추가 페이지를 먼저 저장한다 — 발행하는 기사가 빠진 쪽 없이 공개되게. */
  async function saveAll() {
    if (!inlineForm || !magazine || saving || draftPending || pagesState !== 'ready') return;
    setFormError('');
    if (!inlineForm.title.trim()) {
      setFormError('제목을 적어 주세요.');
      setFocusedPageIdx(null); setNarrow('edit');
      setTimeout(() => document.getElementById('mag-title')?.focus(), 50);
      return;
    }
    if (uploading) { showError('사진이나 파일을 올리는 중입니다. 끝난 뒤에 저장해 주세요.'); return; }

    const current = inlineIsNew ? undefined : articles.find(a => a.id === selectedArtId);
    const publishing = inlineForm.article_status === 'published';
    /* 지면 넘침 게이트 — 경고를 띄워만 두면 지나쳐서 발행된다(2026-08 사고). 초안은 막지 않는다.
       ⚠ 한 번도 열어 보지 않은 쪽은 재지 못한다 — 발행 전 scripts/magazine-overflow-audit.mjs 로 전수 확인할 것. */
    const cut = Object.entries(clips).filter(([, c]) => c.px > 0 || c.stale);
    if (publishing && cut.length > 0 && !window.confirm(
      `글이 지면에 다 들어가는지 확인해 주세요.\n\n${cut.map(([k, c]) => `${k === 'main' ? 1 : Number(k) + 2}쪽: ${c.stale ? '글자 모양을 바꾼 뒤 아직 열어 보지 않았습니다' : `약 ${c.px}px${c.sample ? ` (“${c.sample}…” 문단)` : ''} 잘립니다`}`).join('\n')}\n\n` +
      '넘친 글은 사이트에서도 잘려 보입니다. 그래도 저장할까요?')) return;
    if (magazine.published !== false && publishing !== (current?.article_status === 'published') && (publishing || current) &&
      !window.confirm(publishing ? '이 기사를 발행할까요? 바로 사이트에 공개됩니다.' : '이 기사를 사이트에서 내릴까요? 독자에게 더 보이지 않습니다.')) return;

    setSaving(true);
    try {
      if (selectedArtId && !inlineIsNew && pagesDirty) {
        const snapshot = JSON.stringify(articlePages);
        const failed = await replaceArticlePages(supabase, selectedArtId, articlePages.map(p => ({
          template: p.template,
          // 기사 본문과 동일하게 트레일링 빈 문단 정규화 (lib/magazine-clip.mjs)
          content: stripTrailingEmptyBlocks(p.content),
          images: p.images,
          image_positions: p.image_positions ?? [],
          caption: p.caption ?? null,
          captions: p.captions ?? [],
          // 내용이 바뀌었으니 옛 지면 캡처는 버린다 — '지면 그림' 탭에서 다시 만든다
          png_url: null,
          png_generated_at: null,
        })));
        if (failed) { setFormError(failed); return; }
        savedPages.current = snapshot;
        setPageCounts(c => ({ ...c, [selectedArtId]: articlePages.length }));
      }
      const problem = await saveArticle(inlineForm, current);
      if (problem) {
        setFormError(problem);
        // 추가 페이지는 이미 저장됐을 수 있다 — 그것만이라도 사이트와 맞춘다
        if (pagesDirty) void requestRevalidate();
        return;
      }
      savedForm.current = formKey(inlineForm);
      draftHandle.current?.finish();
      setDraftRound(n => n + 1);
      await revalidateAndToast(inlineIsNew ? '기사를 추가했습니다.' : '저장했습니다.');
    } finally {
      setSaving(false);
    }
  }

  /** 기사 한 행을 저장한다. @returns 실패 사유, 성공이면 null */
  async function saveArticle(form: ArticleInput, current: Article | undefined): Promise<string | null> {
    // 기사 사진 첫 번째를 대표 image_url로 자동 설정
    const firstImg = (form.article_images ?? []).filter(Boolean)[0] ?? form.image_url ?? '';
    /* TipTap 이 본문 끝에 남기는 빈 <p></p> 를 잘라낸다 — 고정 캔버스에서 이 빈 줄은
       의미 없이 자리만 차지해 헛경고를 띄우고 진짜 본문을 지면 밖으로 민다. */
    const formToSave = { ...form, image_url: firstImg, content: stripTrailingEmptyBlocks(form.content) };

    if (!inlineIsNew && selectedArtId) {
      /* sort_order 는 저장하지 않는다 — 순서는 ↑↓ 버튼(moveArticle)만 바꾼다.
         폼을 연 뒤 순서를 옮기고 저장하면, 폼에 남은 옛 번호가 덮어써서
         번호가 겹치고(예: 5·5) 그 뒤로 이동이 막히던 원인이다. */
      const { sort_order: _ignoredOrder, ...formPayload } = formToSave;
      void _ignoredOrder;
      /* 발행 기사에 slug 가 없으면 이때 한 번 만든다 — 기존 slug 는 URL 이 바뀌지 않게 절대 덮지 않는다. */
      const newSlug = !current?.slug && formPayload.article_status === 'published'
        ? articleSlugFor(formPayload.title, articles, selectedArtId) : null;
      const updatePayload = newSlug ? { ...formPayload, slug: newSlug } : formPayload;
      const { data, error } = await supabase.from('articles').update(updatePayload).eq('id', selectedArtId).select('id');
      if (error || !data?.length) return error?.message ?? NOT_SAVED;
      setArticles(prev => prev.map(a => a.id === selectedArtId ? ({ ...a, ...updatePayload } as Article) : a));
      return null;
    }
    /* 새 기사는 저장 시점의 최댓값 + 1 — 폼을 연 사이 순서가 바뀌어도 겹치지 않게 */
    const insertOrder = articles.length > 0 ? Math.max(...articles.map(a => a.sort_order ?? 0)) + 1 : 1;
    const insertSlug = formToSave.article_status === 'published' ? articleSlugFor(formToSave.title, articles, null) : null;
    const { data, error } = await supabase.from('articles')
      .insert({ ...formToSave, sort_order: insertOrder, ...(insertSlug ? { slug: insertSlug } : {}) }).select().single();
    if (error || !data) return error?.message ?? NOT_SAVED;
    setArticles(prev => [...prev, data]); setSelectedArtId(data.id); setInlineIsNew(false);
    return null;
  }

  /* ─── 페이지 이미지 업로드 ─── */
  async function uploadPageSlotImage(fileOrBlob: File | Blob, pageIdx: number, slotIdx: number, fileName?: string) {
    setUploadingPageSlot({ pageIdx, slotIdx });
    const name = fileName ?? (fileOrBlob instanceof File ? fileOrBlob.name : 'slot.jpg');
    const path = `articles/${Date.now()}_page${pageIdx}_slot${slotIdx}.${name.split('.').pop()}`;
    const { error } = await supabase.storage.from('images').upload(path, fileOrBlob);
    if (!error) {
      const { data: { publicUrl } } = supabase.storage.from('images').getPublicUrl(path);
      setArticlePages(prev => prev.map((p, i) => {
        if (i !== pageIdx) return p;
        const imgs = [...(p.images ?? [])];
        imgs[slotIdx] = publicUrl;
        return { ...p, images: imgs };
      }));
    }
    if (error) showError('사진을 올리지 못했습니다: ' + error.message);
    setUploadingPageSlot(null);
  }

  /* ─── 콘텐츠 파일 삭제 ─── */
  async function deleteContentFile() {
    if (!inlineForm?.pdf_url) return;
    if (!confirm('콘텐츠 파일을 삭제하시겠습니까?')) return;

    const url = inlineForm.pdf_url;

    // 기존 기사(DB 레코드 있음)면 DB 먼저 업데이트
    if (!inlineIsNew && selectedArtId) {
      const { error: dbErr } = await supabase
        .from('articles')
        .update({ pdf_url: null })
        .eq('id', selectedArtId);
      if (dbErr) { showToast('DB 업데이트 실패: ' + dbErr.message); return; }
    }

    // Storage에서 삭제
    const marker = '/storage/v1/object/public/images/';
    const storagePath = url.includes(marker) ? url.split(marker)[1] : null;
    if (storagePath) {
      const { error: stErr } = await supabase.storage.from('images').remove([storagePath]);
      if (stErr) showToast('Storage 삭제 실패: ' + stErr.message);
    }

    setInlineForm(p => p ? { ...p, pdf_url: '' } : p);
    if (savedForm.current) savedForm.current = formKey({ ...JSON.parse(savedForm.current), pdf_url: '' });
    showToast('파일이 삭제되었습니다.');
  }

  /* ─── 기사 삭제 ─── */
  async function deleteArticle(artId: number) {
    if (!confirm('이 기사를 삭제하시겠습니까?')) return;
    const { data, error } = await supabase.from('articles').delete().eq('id', artId).select('id');
    if (error || !data?.length) {
      showError(error?.code === '23503'
        ? '독자 반응(좋아요)이 달린 기사라 지울 수 없습니다. 상태를 "초안"으로 바꿔 주세요.'
        : `기사가 지워지지 않았습니다. ${error?.message ?? '로그인이 풀렸거나 이미 지워졌을 수 있습니다.'}`);
      return;
    }
    setArticles(prev => prev.filter(a => a.id !== artId));
    if (selectedArtId === artId) { draftHandle.current?.finish(); setSelectedArtId(null); setInlineForm(null); setNarrow('list'); }
    await revalidateAndToast('기사가 삭제되었습니다.');
  }

  /* ─── 기사 순서 변경 ───
     두 행의 sort_order 만 맞바꾸면, 값이 겹친 기사(예: 둘 다 5)끼리는 바꿔도 그대로라
     그 기사를 기준으로 이동이 막힌다. 그래서 화면 순서대로 1..n 을 다시 매기고
     값이 달라진 행만 저장한다 — 중복·빈 번호가 있어도 한 번 누르면 정리된다. */
  async function moveArticle(artId: number, dir: 'up' | 'down') {
    const sorted = [...articles].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id);
    const idx = sorted.findIndex(a => a.id === artId);
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    setReordering(true);
    [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];
    const nextOrder = new Map(sorted.map((art, i) => [art.id, i + 1]));
    const changed = sorted.filter(art => art.sort_order !== nextOrder.get(art.id));
    const results = await Promise.all(changed.map(art =>
      supabase.from('articles').update({ sort_order: nextOrder.get(art.id) }).eq('id', art.id).select('id'),
    ));
    const failed = results.find(r => r.error || !r.data?.length);
    if (failed) {
      /* 일부만 저장됐으면 성공한 행은 화면에도 반영 — 화면과 DB 가 어긋난 채로 다음 이동을 계산하지 않게 */
      const saved = new Set(changed.filter((_, i) => results[i].data?.length).map(art => art.id));
      setArticles(prev => prev.map(art => saved.has(art.id) ? { ...art, sort_order: nextOrder.get(art.id)! } : art));
      showError(`순서 저장 실패: ${failed.error?.message ?? '로그인이 풀렸을 수 있습니다.'}`);
      setReordering(false);
      return;
    }
    setArticles(prev => prev.map(art => ({ ...art, sort_order: nextOrder.get(art.id) ?? art.sort_order })));
    /* 열려 있는 편집 폼도 새 번호로 맞춘다 */
    setInlineForm(prev => (prev && selectedArtId && nextOrder.has(selectedArtId))
      ? { ...prev, sort_order: nextOrder.get(selectedArtId)! } : prev);
    /* 공개 지면도 새 순서로 — saveArticle 과 같은 경로를 무효화한다 */
    try {
      await fetch('/api/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paths: ['/magazine', `/magazine/${id}`, '/'], derived: true,
        }),
      });
    } catch { /* revalidation 실패해도 순서 저장은 성공 */ }
    setReordering(false);
  }

  /* ─── 기사 선택 ─── */
  function selectArticle(article: Article) {
    if (inlineForm && !inlineIsNew && article.id === selectedArtId) { setNarrow('edit'); return; } // 이미 열려 있다 — 고치던 내용을 되돌리지 않는다
    if (!canLeaveArticle()) return;
    openArticle(article);
    setNarrow('edit');
  }

  function openArticle(article: Article) {
    // 추가 페이지는 effect 가 불러온다 — 그 전 한 번의 렌더에 앞 기사의 쪽이 섞이지 않게 여기서 비운다
    setArticlePages([]);
    setPagesState('loading');
    setClips({});
    setEtab('write');
    setSelectedArtId(article.id);
    setInlineIsNew(false);
    setFocusedPageIdx(null);
    setFormError('');
    const form: ArticleInput = {
      magazine_id: article.magazine_id,
      title: article.title, author: article.author, date: article.date,
      image_url: article.image_url, content: article.content,
      pdf_url: (article as Article & { pdf_url?: string }).pdf_url ?? '',
      article_type: (article.article_type as ArticleType) ?? 'article',
      sort_order: article.sort_order ?? 0,
      template: (article as Article & { template?: string }).template ?? 'classic',
      article_status: ((article as Article & { article_status?: string }).article_status as ArticleStatus) ?? 'draft',
      article_images: (article as Article & { article_images?: string[] }).article_images ?? [],
      image_positions: (article as Article & { image_positions?: string[] }).image_positions ?? [],
      style_overrides: (article.style_overrides as StyleOverrides) ?? {},
      kicker: article.kicker ?? '',
      subtitle: article.subtitle ?? '',
      sidebar_title: article.sidebar_title ?? '',
      sidebar_body: article.sidebar_body ?? '',
      directory_items: article.directory_items ?? [],
      quote_text: article.quote_text ?? '',
      quote_attribution: article.quote_attribution ?? '',
    };
    savedForm.current = formKey(form);
    setInlineForm(form);
  }

  function openNewArticle() {
    if (!canLeaveArticle()) return;
    const nextOrder = articles.length > 0
      ? Math.max(...articles.map(a => a.sort_order ?? 0)) + 1 : 1;
    setSelectedArtId(null);
    setInlineIsNew(true);
    const form = EMPTY_FORM(id, nextOrder);
    savedForm.current = formKey(form);
    setInlineForm(form);
    setArticlePages([]);
    setClips({});
    setEtab('write');
    setNarrow('edit');
    setFormError('');
    setFocusedPageIdx(null);
  }

  const sortedArticles = [...articles].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id);
  const hasPdf = !!(magazine?.pdf_url);
  const accentCol = magazine?.accent_color ?? '#1A1A1A';

  /* 처음 열면 쓰던 초안(없으면 첫 기사)을 바로 띄운다 */
  const openedOnce = useRef(false);
  useEffect(() => {
    if (loading || openedOnce.current) return;
    openedOnce.current = true;
    const first = sortedArticles.find(a => (a.article_status ?? 'draft') === 'draft') ?? sortedArticles[0];
    if (first) openArticle(first);
  });

  const draftState = useMemo(() => (inlineForm ? { form: inlineForm, pages: articlePages } : null), [inlineForm, articlePages]);
  function restoreDraft(d: ArticleDraft) {
    // 통째로 바꾸면 옛 초안이 그 뒤에 생긴 칸을 지운다 — 병합한다
    if (d.form) setInlineForm(prev => (prev ? { ...prev, ...d.form, sort_order: prev.sort_order } : prev));
    if (Array.isArray(d.pages) && !inlineIsNew) setArticlePages(d.pages);
    setFocusedPageIdx(null);
    setClips({});
    setEditorKey(k => k + 1);
    showToast('임시저장된 내용을 복원했습니다.');
  }

  /* ─── 로딩 ─── 표지 저장 뒤 다시 읽을 때는 화면을 비우지 않는다(고치던 기사의 임시저장이 끊긴다) */
  if (loading && !magazine) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
      <Loader2 size={24} color="#CBD5E1" style={{ animation: 'spin 1s linear infinite' }} />
    </div>
  );

  if (!magazine) return (
    <div style={{ padding: '48px' }}>
      <p style={{ color: '#64748B' }}>매거진을 찾을 수 없습니다.</p>
      <Link href="/mhj-desk/magazines" style={{ marginTop: '16px', display: 'inline-block', color: '#4F46E5' }}>← 목록으로</Link>
    </div>
  );

  const bgCol = magazine?.bg_color ?? '#F5F0EA';

  return (
    <div style={tab === 'articles' ? undefined : { paddingBottom: '80px' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      <div className={m.page} data-main={tab}>
        <div className={m.head}>
          <Link href="/mhj-desk/magazines">매거진 /</Link>
          <h1 title={magazine.title}>{magazine.year}년 {MONTHS.indexOf(magazine.month_name?.slice(0, 3)) + 1 || magazine.month_name}월</h1>
          <span className={m.state} data-off={magazine.published === false || undefined}>{magazine.published === false ? '비공개' : '공개 중'}</span>
          <nav className={m.nav} aria-label="매거진 화면">
            {TABS.map(([key, label]) => <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>{label}</button>)}
          </nav>
          <select className={m.navSelect} aria-label="매거진 화면" value={tab} onChange={e => setTab(e.target.value as TabKey)}>
            {TABS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          {draftState && pagesState === 'ready' && (
            <DraftKeeper
              key={`${inlineIsNew ? 'new' : selectedArtId}:${draftRound}`}
              id={`mag-${id}-${inlineIsNew ? 'new' : selectedArtId}`}
              base={draftBase(savedForm.current, savedPages.current)}
              state={draftState} handle={draftHandle} onPending={setDraftPending} onRestore={restoreDraft}
            />
          )}
        </div>
        <div className={m.acts}>
          {/* 숨김 호의 공개 주소는 404 다 — 미리보기(draftMode)를 켜고 들어간다(lib/magazine-visibility.ts). */}
          <a className={s.button} href={magazine.published === false ? `/api/preview?magazine=${encodeURIComponent(id)}` : `/magazine/${id}`} target="_blank" rel="noreferrer">사이트에서 보기</a>
          {tab === 'articles' && (
            <button type="button" className={`${s.button} ${s.main}`} disabled={!inlineForm || saving || draftPending || pagesState !== 'ready'} onClick={saveAll}>{saving ? '저장 중…' : '저장'}</button>
          )}
        </div>
        {tab === 'articles' && (() => {
          const extra = focusedPageIdx !== null ? articlePages[focusedPageIdx] : undefined;
          const clip = clips[focusedPageIdx ?? 'main'];
          return (
            <>
              {formError && <p role="alert" className={m.error}>{formError}</p>}
              <div className={m.narrow} role="group" aria-label="보이는 칸">
                {([['list', '기사'], ['edit', '편집'], ['sheet', '지면']] as const).map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={narrow === key} onClick={() => setNarrow(key)}>{label}</button>
                ))}
              </div>
              <div className={m.cols} data-narrow={narrow}>
                <ArticleList
                  articles={sortedArticles} selectedId={selectedArtId} isNew={inlineIsNew} reordering={reordering}
                  pageCounts={selectedArtId && pagesState === 'ready' ? { ...pageCounts, [selectedArtId]: articlePages.length } : pageCounts}
                  onSelect={selectArticle} onNew={openNewArticle} onMove={moveArticle}
                />
                {!inlineForm ? (
                  <section className={`${m.card} ${m.edit}`}><p className={m.empty}>기사를 고르거나 새 기사를 만드세요.</p></section>
                ) : pagesState === 'error' ? (
                  /* 쪽을 모르는 채로 저장하면 지워질 수 있다 — 편집을 열지 않는다 */
                  <section className={`${m.card} ${m.edit}`}>
                    <p role="alert" className={m.empty}>
                      이 기사의 추가 쪽을 불러오지 못했습니다.<br />
                      <button type="button" className={m.link} onClick={() => selectedArtId && fetchArticlePages(selectedArtId)}>다시 불러오기</button>
                    </p>
                  </section>
                ) : (
                  <EditPane
                    inert={saving || draftPending || pagesState !== 'ready'}
                    articleKey={`${inlineIsNew ? 'new' : selectedArtId}:${editorKey}`}
                    form={inlineForm} setForm={v => {
                      setInlineForm(p => (p ? { ...p, ...v } : p));
                      // 글자 크기·간격은 모든 쪽에 적용된다 — 다른 쪽에서 잰 값은 더 믿지 않는다
                      if (v.style_overrides) setClips(c => Object.fromEntries(Object.entries(c).map(([k, x]) => [k, k === 'main' ? x : { px: 0, sample: '', stale: true }])));
                    }} isNew={inlineIsNew}
                    pages={articlePages} setPages={setArticlePages} page={extra ? focusedPageIdx : null} setPage={setFocusedPageIdx}
                    onPagesMoved={() => { setEditorKey(k => k + 1); setClips({}); }}
                    tab={etab} setTab={setEtab} clips={clips}
                    uploading={uploading} uploadingContent={uploadingContent}
                    uploadingSlot={extra ? (uploadingPageSlot?.pageIdx === focusedPageIdx ? uploadingPageSlot.slotIdx : null) : uploadingSlotIdx}
                    onSlotUpload={slot => {
                      if (extra && focusedPageIdx !== null) { pendingPageSlot.current = { pageIdx: focusedPageIdx, slotIdx: slot }; pageSlotRef.current?.click(); }
                      else { pendingSlot.current = slot; slotImgRef.current?.click(); }
                    }}
                    onContentUpload={() => contentFileRef.current?.click()}
                    onContentDelete={deleteContentFile}
                    onDelete={() => {
                      if (!inlineIsNew) { if (selectedArtId) deleteArticle(selectedArtId); return; }
                      if (uploading) { showError('사진이나 파일을 올리는 중입니다. 끝난 뒤에 취소해 주세요.'); return; }
                      if (unsaved && !window.confirm('새 기사에 쓴 내용을 버릴까요?')) return;
                      draftHandle.current?.finish();
                      setInlineIsNew(false); setInlineForm(null); setNarrow('list');
                    }}
                  />
                )}
                <section className={`${m.card} ${m.preview}`} aria-label="지면 미리보기">
                  <div className={m.bar}>
                    <h2>{inlineForm ? `${extra ? (focusedPageIdx ?? 0) + 2 : 1}쪽 · ${templateLabel(extra ? extra.template : inlineForm.template)}` : '지면'}</h2>
                    {inlineForm && (
                      <DownloadBtn
                        targetRef={previewDivRef as React.RefObject<HTMLElement>}
                        filename={`TheMHJ_${magazine.month_name}${magazine.year}_${inlineForm.title.slice(0, 20)}${extra ? `_p${(focusedPageIdx ?? 0) + 2}` : ''}`}
                        size="sm"
                      />
                    )}
                  </div>
                  <div className={m.sheet} tabIndex={0} role="group" aria-label="지면">
                    {inlineForm ? (
                      <div>
                        {/* 232 = 지면 위아래의 머리·안내 줄 높이 */}
                        <MagazineCanvas mobileReflow={false} viewportHeightFraction={1} viewportHeightOffsetPx={232}>
                          <div ref={previewDivRef} className="mag-overflow-probe">
                            <MagazinePage bgColor={bgCol}>
                              {extra
                                ? renderTemplate(extra.template ?? inlineForm.template, {
                                  title: inlineForm.title,
                                  author: inlineForm.author,
                                  content: extra.content,
                                  article_images: (extra.images ?? []).filter(Boolean),
                                  image_positions: extra.image_positions ?? [],
                                  image_captions: extra.captions ?? [],
                                  image_url: '',
                                  template: extra.template ?? inlineForm.template,
                                  style_overrides: inlineForm.style_overrides ?? {},
                                } as ArticlePreviewData, accentCol, bgCol, true)
                                : renderTemplate(inlineForm.template, {
                                  ...inlineForm,
                                  article_images: (inlineForm.article_images ?? []).filter(Boolean),
                                  image_url: '',
                                } as ArticlePreviewData, accentCol, bgCol)}
                            </MagazinePage>
                          </div>
                        </MagazineCanvas>
                      </div>
                    ) : <p className={m.empty}>기사를 고르면 지면이 나옵니다.</p>}
                  </div>
                  {inlineForm && clip && (
                    <p className={`${m.fit} ${clip.px > 0 ? m.warn : ''}`} role="status">
                      {clipText(clip) || '글이 지면에 다 들어갑니다'}
                      {clip.px > 0 && <span>{clip.sample && `잘리는 문단: “${clip.sample}…” `}글을 줄이거나 쪽을 나누세요.</span>}
                    </p>
                  )}
                </section>
              </div>
            </>
          );
        })()}
      </div>

      {/* ══════════════════════════════════════════
          탭 1: 표지 & 설정
          ══════════════════════════════════════════ */}
      {tab === 'cover' && (
        <div style={{ padding: '0 24px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '60% 40%', gap: '32px', alignItems: 'start', minWidth: 0 }}>

            {/* ─── 좌: 폼 ─── */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

              {/* 기본 정보 */}
              <div style={{ background: 'white', borderRadius: '20px', padding: '24px', border: '1px solid #F1F5F9' }}>
                <p style={sectionTitle}>기본 정보</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <label style={labelStyle}>이슈 제목</label>
                    <input value={magForm.title} onChange={e => setMagForm(p => ({ ...p, title: e.target.value }))} style={inputStyle} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                    <div><label style={labelStyle}>연도</label><input value={magForm.year} onChange={e => setMagForm(p => ({ ...p, year: e.target.value }))} style={inputStyle} /></div>
                    <div><label style={labelStyle}>월</label><input value={magForm.month_name} onChange={e => setMagForm(p => ({ ...p, month_name: e.target.value }))} style={inputStyle} /></div>
                    <div><label style={labelStyle}>이슈 번호</label><input value={magForm.issue_number} onChange={e => setMagForm(p => ({ ...p, issue_number: e.target.value }))} style={inputStyle} /></div>
                  </div>
                  <div><label style={labelStyle}>에디터</label><select value={magForm.editor} onChange={e => setMagForm(p => ({ ...p, editor: e.target.value }))} style={inputStyle}>{/* 목록에 없는 기존 값(예: 'MHJ Family')도 항목으로 보여 준다 — 없으면 첫 항목이 표시돼 저장 시 에디터가 바뀐다 */}{[...(magForm.editor && !EDITOR_OPTIONS.includes(magForm.editor) ? [magForm.editor] : []), ...EDITOR_OPTIONS].map(n => <option key={n} value={n}>{n}</option>)}</select></div>
                  <div>
                    <label style={labelStyle}>표지 카피</label>
                    <textarea value={magForm.cover_copy} onChange={e => setMagForm(p => ({ ...p, cover_copy: e.target.value }))} rows={2} placeholder="이번 호 한 줄 카피..." style={{ ...inputStyle, resize: 'vertical' }} />
                  </div>
                </div>
              </div>

              {/* 커버 이미지 캐러셀 */}
              <div style={{ background: 'white', borderRadius: '20px', padding: '24px', border: '1px solid #F1F5F9' }}>
                <p style={sectionTitle}>커버 이미지 목록</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
                  {(magForm.cover_images ?? []).map((url, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ width: '40px', height: '52px', borderRadius: '4px', overflow: 'hidden', background: '#F1F5F9', flexShrink: 0, position: 'relative' }}>
                        {url ? <SafeImage src={url} alt="" fill sizes="40px" style={{ objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', background: '#E2E8F0' }} />}
                      </div>
                      <input value={url} onChange={e => { const imgs = [...(magForm.cover_images ?? [])]; imgs[idx] = e.target.value; setMagForm(p => ({ ...p, cover_images: imgs })); }} placeholder="이미지 URL" style={{ ...inputStyle, flex: 1 }} />
                      <button type="button" onClick={() => setMagForm(p => ({ ...p, cover_images: (p.cover_images ?? []).filter((_, i) => i !== idx) }))} style={{ padding: '7px', background: 'white', border: '1px solid #FEE2E2', borderRadius: '8px', color: '#EF4444', cursor: 'pointer', flexShrink: 0, display: 'flex' }}>
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" onClick={() => extraImgRef.current?.click()} disabled={uploadingExtraImg} style={ghostBtn}>
                    {uploadingExtraImg ? <Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} /> : <Plus size={11} />}
                    이미지 업로드
                  </button>
                  <button type="button" onClick={() => setMagForm(p => ({ ...p, cover_images: [...(p.cover_images ?? []), ''] }))} style={ghostBtn}>
                    <Plus size={11} /> URL 입력
                  </button>
                  {(magForm.cover_images ?? []).filter(Boolean).length >= 2 && (
                    <span style={{ fontSize: '10px', color: '#16A34A', fontWeight: 700, background: '#DCFCE7', padding: '3px 10px', borderRadius: '999px' }}>자동 전환됨</span>
                  )}
                </div>
              </div>

              {/* 표지 이미지 (서가용) */}
              <div style={{ background: 'white', borderRadius: '20px', padding: '24px', border: '1px solid #F1F5F9' }}>
                <p style={sectionTitle}>표지 이미지 (서가 커버)</p>
                <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                  <div style={{ width: '72px', height: '96px', borderRadius: '8px', overflow: 'hidden', background: '#F1F5F9', flexShrink: 0, position: 'relative' }}>
                    {magForm.image_url ? <SafeImage src={magForm.image_url} alt="" fill sizes="72px" style={{ objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ImageIcon size={18} color="#CBD5E1" /></div>}
                  </div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <input value={magForm.image_url} onChange={e => setMagForm(p => ({ ...p, image_url: e.target.value }))} placeholder="이미지 URL" style={inputStyle} />
                    <button type="button" onClick={() => magCoverRef.current?.click()} disabled={uploadingMagCover} style={ghostBtn}>
                      {uploadingMagCover ? <Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} /> : <Upload size={11} />}
                      이미지 업로드
                    </button>
                  </div>
                </div>
              </div>

              {/* 액센트 컬러 + 배경색 */}
              <div style={{ background: 'white', borderRadius: '20px', padding: '24px', border: '1px solid #F1F5F9' }}>
                <p style={sectionTitle}>액센트 컬러</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <input type="color" value={magForm.accent_color} onChange={e => setMagForm(p => ({ ...p, accent_color: e.target.value }))} style={{ width: '40px', height: '40px', borderRadius: '8px', border: '1px solid #F1F5F9', cursor: 'pointer', padding: '2px', flexShrink: 0 }} />
                  <input value={magForm.accent_color} onChange={e => setMagForm(p => ({ ...p, accent_color: e.target.value }))} style={{ ...inputStyle, width: '130px', fontFamily: 'monospace' }} />
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                  {ACCENT_PRESETS.map(preset => (
                    <button key={preset.value} type="button" onClick={() => setMagForm(p => ({ ...p, accent_color: preset.value }))} title={preset.label}
                      style={{ width: '26px', height: '26px', borderRadius: '50%', cursor: 'pointer', border: 'none', background: preset.value, outline: magForm.accent_color === preset.value ? `3px solid ${preset.value}` : 'none', outlineOffset: '2px', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
                  ))}
                </div>
                <p style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '3px', color: '#9B9590', textTransform: 'uppercase', margin: '0 0 6px' }}>
                  Seasonal (Bible §4)
                </p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
                  {SEASONAL_ACCENTS.map(preset => (
                    <button key={preset.value} type="button" onClick={() => setMagForm(p => ({ ...p, accent_color: preset.value }))} title={preset.label}
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px 4px 4px', borderRadius: '999px', cursor: 'pointer', border: magForm.accent_color === preset.value ? `2px solid #8A6B4F` : '2px solid #F1F5F9', background: 'white', fontSize: '10px', fontWeight: 600, color: '#1A1A1A' }}>
                      <span style={{ width: '18px', height: '18px', borderRadius: '50%', background: preset.value, display: 'inline-block' }} />
                      {preset.label.replace(/\s*\(.+\)$/, '')}
                    </button>
                  ))}
                </div>
                <p style={sectionTitle}>배경색</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                  <input type="color" value={magForm.bg_color} onChange={e => setMagForm(p => ({ ...p, bg_color: e.target.value }))} style={{ width: '40px', height: '40px', borderRadius: '8px', border: '1px solid #F1F5F9', cursor: 'pointer', padding: '2px', flexShrink: 0 }} />
                  <input value={magForm.bg_color} onChange={e => setMagForm(p => ({ ...p, bg_color: e.target.value }))} style={{ ...inputStyle, width: '130px', fontFamily: 'monospace' }} />
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {['#F5F0EA', '#FFFFFF', '#1A1A1A', '#F0F4FF', '#FFF9F0', '#F0FAF4'].map(c => (
                      <button key={c} type="button" onClick={() => setMagForm(p => ({ ...p, bg_color: c }))} title={c}
                        style={{ width: '22px', height: '22px', borderRadius: '50%', cursor: 'pointer', border: 'none', background: c, outline: magForm.bg_color === c ? `3px solid #4F46E5` : '2px solid #E2E8F0', outlineOffset: '1px' }} />
                    ))}
                  </div>
                </div>
                <p style={sectionTitle}>보조 글씨색 (부제·지역명·월)</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                  <input type="color" value={magForm.sub_color} onChange={e => setMagForm(p => ({ ...p, sub_color: e.target.value }))} style={{ width: '40px', height: '40px', borderRadius: '8px', border: '1px solid #F1F5F9', cursor: 'pointer', padding: '2px', flexShrink: 0 }} />
                  <input value={magForm.sub_color} onChange={e => setMagForm(p => ({ ...p, sub_color: e.target.value }))} style={{ ...inputStyle, width: '130px', fontFamily: 'monospace' }} />
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {['#8B7D6B', '#1A1A1A', '#FDFCFA', '#FFF6C9', '#5A4A3A'].map(c => (
                      <button key={c} type="button" onClick={() => setMagForm(p => ({ ...p, sub_color: c }))} title={c}
                        style={{ width: '22px', height: '22px', borderRadius: '50%', cursor: 'pointer', border: 'none', background: c, outline: magForm.sub_color === c ? `3px solid #4F46E5` : '2px solid #E2E8F0', outlineOffset: '1px' }} />
                    ))}
                  </div>
                </div>
                <p style={sectionTitle}>사진 필터</p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {COVER_FILTERS.map(f => (
                    <button key={f.key} type="button" onClick={() => setMagForm(p => ({ ...p, cover_filter: f.key }))}
                      style={{ padding: '6px 14px', borderRadius: '999px', cursor: 'pointer', transition: 'all 0.15s', border: magForm.cover_filter === f.key ? `2px solid ${magForm.accent_color}` : '2px solid #F1F5F9', background: magForm.cover_filter === f.key ? `${magForm.accent_color}15` : 'white', fontSize: '11px', fontWeight: 700, color: magForm.cover_filter === f.key ? magForm.accent_color : '#94A3B8' }}>
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 기여자 */}
              <div style={{ background: 'white', borderRadius: '20px', padding: '24px', border: '1px solid #F1F5F9' }}>
                <p style={sectionTitle}>기여자</p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                  {Array.from(new Set([...DEFAULT_CONTRIBUTORS, ...magForm.contributors])).map(name => {
                    const checked = magForm.contributors.includes(name);
                    return (
                      <button key={name} type="button" onClick={() => setMagForm(p => ({ ...p, contributors: checked ? p.contributors.filter(c => c !== name) : [...p.contributors, name] }))}
                        style={{ padding: '6px 14px', borderRadius: '999px', cursor: 'pointer', border: checked ? '2px solid #4F46E5' : '2px solid #F1F5F9', background: checked ? '#EEF2FF' : 'white', fontSize: 12, fontWeight: 700, color: checked ? '#4F46E5' : '#94A3B8', transition: 'all 0.15s' }}>
                        {name}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input value={newContributor} onChange={e => setNewContributor(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const v = newContributor.trim(); if (v && !magForm.contributors.includes(v)) setMagForm(p => ({ ...p, contributors: [...p.contributors, v] })); setNewContributor(''); } }}
                    placeholder="새 기여자 이름 (Enter)" style={{ ...inputStyle, flex: 1 }} />
                </div>
              </div>

              {/* 통합 PDF */}
              <div style={{ background: 'white', borderRadius: '20px', padding: '24px', border: '1px solid #F1F5F9' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                  <BookOpen size={16} color="#4F46E5" />
                  <p style={{ ...sectionTitle, margin: 0 }}>통합 PDF</p>
                  {hasPdf && <span style={{ background: '#DCFCE7', color: '#16A34A', borderRadius: '999px', padding: '2px 10px', fontSize: '10px', fontWeight: 900 }}>등록됨</span>}
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input value={magForm.pdf_url} onChange={e => setMagForm(p => ({ ...p, pdf_url: e.target.value }))} placeholder="PDF URL..." style={{ ...inputStyle, flex: 1 }} />
                  <button onClick={() => magPdfRef.current?.click()} disabled={uploadingMagPdf} style={ghostBtn}>
                    {uploadingMagPdf ? <Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} /> : <Upload size={11} />}
                    업로드
                  </button>
                </div>
              </div>

              {/* 저장 버튼 */}
              <div style={{ display: 'flex', gap: '10px' }}>
                <button onClick={saveMagazine} disabled={savingMag}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#4F46E5', color: 'white', border: 'none', borderRadius: '999px', padding: '14px 32px', fontSize: '12px', fontWeight: 900, letterSpacing: '2px', cursor: 'pointer', textTransform: 'uppercase', opacity: savingMag ? 0.7 : 1 }}>
                  {savingMag ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Check size={13} />}
                  {savingMag ? '저장 중...' : '표지 저장'}
                </button>
              </div>
            </div>

            {/* ─── 우: 스티키 프리뷰 ─── */}
            <div style={{ position: 'sticky', top: '80px', display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto', maxHeight: 'calc(100vh - 100px)', minWidth: 0 }}>
              <div>
                <p style={{ fontSize: '9px', fontWeight: 900, letterSpacing: '3px', color: '#CBD5E1', textTransform: 'uppercase', marginBottom: '8px' }}>Cover</p>
                <CoverPreview
                  title={magForm.title} year={magForm.year} month_name={magForm.month_name}
                  cover_copy={magForm.cover_copy}
                  contributors={magForm.contributors} image_url={magForm.image_url}
                  cover_images={magForm.cover_images} accent_color={magForm.accent_color}
                  bg_color={magForm.bg_color}
                  sub_color={magForm.sub_color}
                  cover_filter={magForm.cover_filter} issue_number={magForm.issue_number}
                />
              </div>
              <div>
                <p style={{ fontSize: '9px', fontWeight: 900, letterSpacing: '3px', color: '#CBD5E1', textTransform: 'uppercase', marginBottom: '8px' }}>Contents</p>
                <TocPreview
                  title={magForm.title} year={magForm.year} month_name={magForm.month_name}
                  articles={sortedArticles} accent_color={magForm.accent_color}
                  bg_color={magForm.bg_color}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          탭 3: 전체 미리보기
          ══════════════════════════════════════════ */}
      {tab === 'spread' && (() => {
        // 스프레드 페이지 목록 (모달용)
        const spreadPages: { label: string; content: React.ReactNode; artId?: number }[] = [
          {
            label: 'Cover',
            /* CoverPreview/TocPreview는 420px 고정 컴포넌트 → 620 지면(MagazinePage)에
               맞추려면 라이브 뷰어와 동일하게 내부 root를 100%로 stretch. 안 그러면
               스프레드/모달에서 68% 크기로 좌상단에 쏠려 여백이 생긴다. */
            content: (
              <MagazinePage bgColor={bgCol} showHeader={false} showFooter={false}>
                <div className="admin-cover-fill" style={{ width: '100%', height: '100%' }}>
                  <style>{`.admin-cover-fill > div { width:100% !important; height:100% !important; box-shadow:none !important; border-radius:0 !important; }`}</style>
                  <CoverPreview
                    title={magazine.title} year={magazine.year} month_name={magazine.month_name}
                    cover_copy={magazine.cover_copy ?? ''}
                    contributors={magazine.contributors ?? []} image_url={magazine.image_url}
                    cover_images={magazine.cover_images ?? []}
                    accent_color={magazine.accent_color ?? '#1A1A1A'}
                    bg_color={magazine.bg_color ?? '#F5F0EA'}
                    sub_color={magazine.sub_color ?? undefined}
                    cover_filter={magazine.cover_filter ?? 'none'}
                    issue_number={magazine.issue_number ?? ''}
                  />
                </div>
              </MagazinePage>
            ),
          },
          {
            label: 'Contents',
            content: (
              <MagazinePage bgColor={bgCol} showHeader={false} showFooter={false}>
                <div className="admin-cover-fill" style={{ width: '100%', height: '100%' }}>
                  <style>{`.admin-cover-fill > div { width:100% !important; height:100% !important; box-shadow:none !important; border-radius:0 !important; }`}</style>
                  <TocPreview
                    title={magazine.title} year={magazine.year} month_name={magazine.month_name}
                    articles={sortedArticles} accent_color={magazine.accent_color ?? '#1A1A1A'}
                    bg_color={magazine.bg_color ?? '#F5F0EA'}
                  />
                </div>
              </MagazinePage>
            ),
          },
          ...sortedArticles.filter(a => a.article_type === 'article' || !a.article_type).map((article, idx) => {
            const tpl = (article as Article & { template?: string }).template ?? 'classic';
            const artData: ArticlePreviewData = {
              title: article.title, author: article.author,
              content: article.content, image_url: article.image_url,
              article_images: (article as Article & { article_images?: string[] }).article_images ?? [],
              image_positions: (article as Article & { image_positions?: string[] }).image_positions ?? [],
              template: tpl,
              style_overrides: (article.style_overrides as StyleOverrides | null) ?? {},
            };
            return {
              label: `P.${idx + 1} · ${article.author}`,
              artId: article.id,
              content: (
                <MagazinePage bgColor={bgCol}>
                  {renderTemplate(tpl, artData, accentCol, bgCol)}
                </MagazinePage>
              ),
            };
          }),
        ];

        return (
          <div style={{ padding: '0 24px' }}>
            {/* 스프레드 (줄바꿈 그리드) */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', overflowY: 'auto' }}>
              {spreadPages.map((page, pi) => (
                <SpreadPage
                  key={pi}
                  label={page.label}
                  filename={`TheMHJ_${magazine.month_name}${magazine.year}_${page.label.replace(/[^a-zA-Z0-9]/g, '_')}`}
                  onEdit={page.artId !== undefined ? () => { setTab('articles'); selectArticle(articles.find(a => a.id === page.artId)!); } : page.label === 'Cover' ? () => setTab('cover') : undefined}
                  onPreview={() => setSpreadModal({ pages: spreadPages, idx: pi })}
                >
                  {page.content}
                </SpreadPage>
              ))}
            </div>
          </div>
        );
      })()}

      {/* ══════════════════════════════════════════
          탭 4: 이미지 (PNG 캡처)
          ══════════════════════════════════════════ */}
      {tab === 'images' && (
        <PngSection
          magazineId={id}
          initialMagazine={magazine}
          initialArticles={articles}
          onToast={showToast}
        />
      )}

      {/* ─── 스프레드 풀스크린 모달 ─── */}
      {spreadModal && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.88)', zIndex: 9000, display: 'flex', flexDirection: 'column' }}
          onClick={() => setSpreadModal(null)}
        >
          <style>{`@keyframes fadeInScale { from { opacity:0; transform:scale(0.94); } to { opacity:1; transform:scale(1); } }`}</style>

          {/* ── 상단 고정 바: 레이블 + 줌 컨트롤 + 닫기 ── */}
          <div
            style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 24px', gap: '16px', background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(12px)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}
            onClick={e => e.stopPropagation()}
          >
            {/* 레이블 */}
            <span style={{ fontSize: '11px', fontWeight: 900, letterSpacing: '3px', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', minWidth: '80px' }}>
              {spreadModal.pages[spreadModal.idx].label}
            </span>
            {/* 줌 컨트롤 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, justifyContent: 'center' }}>
              <button onClick={() => setModalZoom(p => Math.max(40, p - 10))} style={{ ...zoomBtn, background: 'rgba(255,255,255,0.1)', color: 'white', border: 'none' }}><ZoomOut size={13} /></button>
              <input type="range" min={40} max={250} value={modalZoom} onChange={e => setModalZoom(Number(e.target.value))} style={{ width: '100px', accentColor: '#4F46E5', cursor: 'pointer' }} />
              <button onClick={() => setModalZoom(p => Math.min(250, p + 10))} style={{ ...zoomBtn, background: 'rgba(255,255,255,0.1)', color: 'white', border: 'none' }}><ZoomIn size={13} /></button>
              <span style={{ fontSize: '11px', fontWeight: 900, color: 'rgba(255,255,255,0.5)', minWidth: '36px' }}>{modalZoom}%</span>
              {[50, 75, 100, 150, 200, 250].map(v => (
                <button key={v} onClick={() => setModalZoom(v)} style={{ padding: '3px 8px', borderRadius: '6px', border: 'none', background: modalZoom === v ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.1)', color: 'white', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}>{v}%</button>
              ))}
            </div>
            {/* 페이지 카운터 + 닫기 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: '80px', justifyContent: 'flex-end' }}>
              <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)' }}>{spreadModal.idx + 1} / {spreadModal.pages.length}</span>
              <button onClick={() => setSpreadModal(null)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: '8px', padding: '6px 12px', color: 'white', cursor: 'pointer', fontSize: '11px', fontWeight: 700 }}>ESC</button>
            </div>
          </div>

          {/* ── 가운데 스크롤 영역: 페이지 콘텐츠 ── */}
          <div
            style={{ flex: 1, overflowY: 'auto', overflowX: 'auto', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 24px' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ animation: 'fadeInScale 0.2s ease', transform: `scale(${modalZoom / 100})`, transformOrigin: 'top center', transition: 'transform 0.15s ease', flexShrink: 0, width: `${SPREAD_PAGE_W}px` }}>
              {spreadModal.pages[spreadModal.idx].content}
            </div>
          </div>

          {/* ── 하단 고정 바: 이전/다음 ── */}
          <div
            style={{ flexShrink: 0, display: 'flex', justifyContent: 'center', gap: '16px', padding: '14px 24px', background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(12px)', borderTop: '1px solid rgba(255,255,255,0.08)' }}
            onClick={e => e.stopPropagation()}
          >
            <button
              onClick={() => { setSpreadModal(p => p && p.idx > 0 ? { ...p, idx: p.idx - 1 } : p); setModalZoom(100); }}
              disabled={spreadModal.idx === 0}
              style={{ padding: '8px 20px', background: spreadModal.idx === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '999px', color: 'white', cursor: spreadModal.idx === 0 ? 'default' : 'pointer', fontSize: '12px', fontWeight: 700, opacity: spreadModal.idx === 0 ? 0.3 : 1 }}>
              ← 이전
            </button>
            <button
              onClick={() => { setSpreadModal(p => p && p.idx < p.pages.length - 1 ? { ...p, idx: p.idx + 1 } : p); setModalZoom(100); }}
              disabled={spreadModal.idx === spreadModal.pages.length - 1}
              style={{ padding: '8px 20px', background: spreadModal.idx === spreadModal.pages.length - 1 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '999px', color: 'white', cursor: spreadModal.idx === spreadModal.pages.length - 1 ? 'default' : 'pointer', fontSize: '12px', fontWeight: 700, opacity: spreadModal.idx === spreadModal.pages.length - 1 ? 0.3 : 1 }}>
              다음 →
            </button>
          </div>
        </div>
      )}

      {/* ─── Hidden file inputs ─── */}
      <input ref={magPdfRef} type="file" accept=".pdf,image/*" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadMagPdf(f); e.target.value = ''; }} />
      <input ref={magCoverRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) setCropCoverFile(f); e.target.value = ''; }} />
      <input ref={extraImgRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadExtraCoverImage(f); e.target.value = ''; }} />
      <input ref={contentFileRef} type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadContentFile(f); e.target.value = ''; }} />
      <input ref={slotImgRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) setCropSlotFile({ file: f, slotIdx: pendingSlot.current }); e.target.value = ''; }} />
      <input ref={pageSlotRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) setCropPageSlotFile({ file: f, pageIdx: pendingPageSlot.current.pageIdx, slotIdx: pendingPageSlot.current.slotIdx }); e.target.value = ''; }} />

      {/* ─── 토스트 ─── */}
      {toast && (
        <div style={{ position: 'fixed', bottom: '32px', left: '50%', transform: 'translateX(-50%)', background: '#1A1A1A', color: 'white', borderRadius: '12px', padding: '12px 24px', fontSize: '13px', fontWeight: 700, boxShadow: '0 10px 40px rgba(0,0,0,0.2)', zIndex: 9999, width: 'max-content', maxWidth: 'min(560px, calc(100vw - 32px))', wordBreak: 'keep-all', lineHeight: 1.5 }} role={toastFailed ? 'alert' : 'status'}>
          {toastFailed
            ? <AlertTriangle size={14} style={{ display: 'inline', marginRight: 8, color: '#FCA5A5' }} />
            : <Check size={14} style={{ display: 'inline', marginRight: 8, color: '#4ADE80' }} />}
          {toast}
        </div>
      )}

      {cropCoverFile && (
        <ImageCropModal
          imageFile={cropCoverFile}
          defaultAspect={3 / 4}
          onCropComplete={(blob, name) => { setCropCoverFile(null); uploadMagCover(blob, name); }}
          onSkip={(file) => { setCropCoverFile(null); uploadMagCover(file); }}
          onCancel={() => setCropCoverFile(null)}
        />
      )}

      {cropSlotFile && (
        <ImageCropModal
          imageFile={cropSlotFile.file}
          defaultAspect={16 / 10}
          onCropComplete={(blob, name) => {
            const slotIdx = cropSlotFile.slotIdx;
            setCropSlotFile(null);
            uploadArticleSlotImage(blob, slotIdx, name);
          }}
          onSkip={(file) => {
            const slotIdx = cropSlotFile.slotIdx;
            setCropSlotFile(null);
            uploadArticleSlotImage(file, slotIdx);
          }}
          onCancel={() => setCropSlotFile(null)}
        />
      )}

      {cropPageSlotFile && (
        <ImageCropModal
          imageFile={cropPageSlotFile.file}
          defaultAspect={16 / 10}
          onCropComplete={(blob, name) => {
            const { pageIdx, slotIdx } = cropPageSlotFile;
            setCropPageSlotFile(null);
            uploadPageSlotImage(blob, pageIdx, slotIdx, name);
          }}
          onSkip={(file) => {
            const { pageIdx, slotIdx } = cropPageSlotFile;
            setCropPageSlotFile(null);
            uploadPageSlotImage(file, pageIdx, slotIdx);
          }}
          onCancel={() => setCropPageSlotFile(null)}
        />
      )}
    </div>
  );
}

/* ─── 스타일 헬퍼 ─── */
const sectionTitle: React.CSSProperties = {
  fontSize: '10px', fontWeight: 900, letterSpacing: '3px',
  color: '#94A3B8', textTransform: 'uppercase', marginBottom: '14px', marginTop: 0,
};
const ghostBtn: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: '6px',
  padding: '7px 14px', background: '#F8FAFC', border: '1px dashed #CBD5E1',
  borderRadius: '10px', fontSize: '11px', fontWeight: 700, color: '#64748B', cursor: 'pointer',
};
const zoomBtn: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  padding: '6px', background: 'white', border: '1px solid #F1F5F9',
  borderRadius: '8px', cursor: 'pointer', color: '#64748B',
};

/* ─── SpreadPage: 스프레드 뷰 아이템 ─── */
/* 라이브 뷰어와 동일한 620×812(42:55) 고정 캔버스 기준 — WYSIWYG 보장.
   치수는 canvas-constants 단일 소스에서 파생. SPREAD_SCALE은 썸네일 표시 배율(별개). */
const SPREAD_SCALE = 0.474;
const SPREAD_PAGE_W = MAG_PAGE_W;
const SPREAD_PAGE_H = Math.round(MAG_PAGE_H); // 812
const SPREAD_SCALED_W = Math.round(SPREAD_PAGE_W * SPREAD_SCALE);  // 294
const SPREAD_SCALED_H = Math.round(SPREAD_PAGE_H * SPREAD_SCALE);  // 385

function SpreadPage({ label, children, filename, onEdit, onPreview }: {
  label: string;
  children: React.ReactNode;
  filename: string;
  pageWidth?: number; // kept for compat but unused in spread view
  onEdit?: () => void;
  onPreview: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  return (
    <div style={{ width: `${SPREAD_SCALED_W}px`, flexShrink: 0 }}>
      {/* 라벨 + 버튼 행 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '6px' }}>
        <p style={{ fontSize: '9px', fontWeight: 900, letterSpacing: '2px', color: '#CBD5E1', textTransform: 'uppercase', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
          {label}
        </p>
        <button onClick={onPreview} title="미리보기" style={{ padding: '3px 7px', background: 'white', border: '1px solid #F1F5F9', borderRadius: '6px', cursor: 'pointer', fontSize: '9px', fontWeight: 700, color: '#64748B', whiteSpace: 'nowrap' }}>🔍</button>
        {onEdit && <button onClick={onEdit} title="편집" style={{ padding: '3px 7px', background: 'white', border: '1px solid #F1F5F9', borderRadius: '6px', cursor: 'pointer', fontSize: '9px', fontWeight: 700, color: '#4F46E5', whiteSpace: 'nowrap' }}>✏️</button>}
        <DownloadBtn targetRef={wrapRef as React.RefObject<HTMLElement>} filename={filename} size="sm" />
      </div>
      {/* 스케일 클립 박스: 시각적으로 축소 표시, wrapRef는 원본 크기에 연결 */}
      <div style={{ width: `${SPREAD_SCALED_W}px`, height: `${SPREAD_SCALED_H}px`, overflow: 'hidden', flexShrink: 0 }}>
        <div style={{ transform: `scale(${SPREAD_SCALE})`, transformOrigin: 'top left', width: `${SPREAD_PAGE_W}px` }}>
          <div ref={wrapRef}>{children}</div>
        </div>
      </div>
    </div>
  );
}

/* ─── 템플릿 레이아웃 다이어그램 ─── */
