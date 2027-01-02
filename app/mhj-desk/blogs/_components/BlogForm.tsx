'use client';

import { useState, useRef, useEffect, useMemo, lazy, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase-browser';
import type { Blog, BlogFaqItem } from '@/lib/types';
import { preflightChecks, blockingFailures } from '@/lib/blog-preflight.mjs';
import { flagsOf, HARD_FLAGS, FLAG_META } from '@/lib/seo-defects.mjs';
import { stripHtml, sanitizeFaq } from '@/lib/content-html.mjs';
import { searchTitle } from '@/lib/search-title.mjs';
import RelatedSuggestions from './RelatedSuggestions';
import { BLOG_CATEGORIES, CATEGORY_TO_SLUG } from '@/lib/constants';
import { Upload, Loader2, Sparkles, Eye, Plus, X } from 'lucide-react';
import ImagePreviewTabs from '@/components/admin/ImagePreviewTabs';
import ImageCropModal from '@/components/admin/ImageCropModal';
import AffiliateLinksValidator from '@/components/admin/AffiliateLinksValidator';
import { slugify as romanizeSlugify } from 'transliteration';

const TipTapEditor = lazy(() => import('@/components/TipTapEditor'));

type BlogInput = Omit<Blog, 'id' | 'created_at'>;

/** 선택 텍스트 컬럼: 공백뿐이면 NULL ('' 는 저장하지 않는다) */
const blankToNull = (v?: string | null) => v?.trim() || null;
type ScheduleMode = 'now' | 'schedule';

interface Props {
  initial?: Blog;
}

const CATEGORIES: Blog['category'][] = [...BLOG_CATEGORIES];
/** 글 폼의 "구독자에게 뉴스레터 발송" 체크박스. 2026-11-04 유씨 설문으로 숨김(계획서 F4). */
const SHOW_NEWSLETTER_TOGGLE = false;

/* ── 발행 전 체크리스트 ── */
/** AI 초안 버튼 — 컴포넌트 밖에 둔다. 안에 두면 렌더마다 타입이 바뀌어 리마운트되고,
 *  생성 중이던 스피너가 처음부터 다시 돌고 포커스가 날아간다. */
function AiDraftButton({ mode, aiMode, onGenerate }: {
  mode: 'description' | 'seo_title' | 'summary_ko';
  aiMode: null | 'description' | 'seo_title' | 'summary_ko';
  onGenerate: (mode: 'description' | 'seo_title' | 'summary_ko') => void;
}) {
  const busy = aiMode === mode;
  const disabled = aiMode !== null;
  return (
    <button
      type="button"
      onClick={() => onGenerate(mode)}
      disabled={disabled}
      style={{
        display: 'flex', alignItems: 'center', gap: 5,
        padding: '6px 12px', borderRadius: 999,
        background: disabled ? '#F8FAFC' : '#4F46E5',
        color: disabled ? '#94A3B8' : 'white',
        border: 'none', fontSize: 10, fontWeight: 900,
        letterSpacing: 1.5, textTransform: 'uppercase',
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'all 0.2s',
      }}
    >
      {busy ? <Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={11} />}
      {busy ? '생성 중...' : 'AI 초안'}
    </button>
  );
}

function PublishChecklist({ draft, baselineFailures }: {
  draft: Parameters<typeof preflightChecks>[0];
  /** 글을 열었을 때 이미 미충족이던 항목 id — 새 글이면 null */
  baselineFailures: Set<string> | null;
}) {
  const checks = preflightChecks(draft);
  const newlyBroken = checks.filter(c => !c.ok && baselineFailures && !baselineFailures.has(c.id));
  const allRequired = checks.filter(c => c.required).every(c => c.ok);
  const allOk = checks.every(c => c.ok);
  const recommendedOk = checks.filter(c => !c.required && c.ok).length;
  const recommendedTotal = checks.filter(c => !c.required).length;

  return (
    <div style={{
      padding: '20px 24px', background: 'white', borderRadius: 20,
      border: `1.5px solid ${allRequired ? (allOk ? '#D1FAE5' : '#FEF3C7') : '#FEE2E2'}`,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <p style={{ fontSize: 13, fontWeight: 800, color: '#1a1a1a', margin: 0 }}>
          발행 전 체크리스트
          <span style={{ fontSize: 11, fontWeight: 600, color: '#94A3B8', marginLeft: 8 }}>
            권장 {recommendedOk}/{recommendedTotal}
            {newlyBroken.length > 0 && (
              <span style={{ color: '#B91C1C', fontWeight: 900, marginLeft: 6 }}>· 이번 편집으로 {newlyBroken.length}개</span>
            )}
          </span>
        </p>
        <span style={{
          fontSize: 10, fontWeight: 900, letterSpacing: 2, textTransform: 'uppercase',
          padding: '4px 10px', borderRadius: 8,
          background: allRequired ? (allOk ? '#D1FAE5' : '#FEF3C7') : '#FEE2E2',
          color: allRequired ? (allOk ? '#065F46' : '#92400E') : '#B91C1C',
        }}>
          {allOk ? '준비됨' : allRequired ? '권장 항목 미완료' : '필수 항목 미완료'}
        </span>
      </div>
      {/* 권장 항목은 저장을 막지 않는다(D3: 경고 모드). 기존 글은 대부분 여러 개가 미완료로 뜨는데,
          그것이 W5 정비 큐에서 무엇을 고칠지의 목록이다. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {checks.map(c => (
          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 18, height: 18, borderRadius: '50%', flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: c.ok ? '#10B981' : (c.required ? '#EF4444' : '#F59E0B'),
              color: 'white', fontSize: 10, fontWeight: 900,
            }}>
              {c.ok ? '✓' : '!'}
            </div>
            <span style={{ fontSize: 13, color: c.ok ? '#64748B' : '#1A1A1A', fontWeight: c.ok ? 500 : 700 }}>
              {c.label}
              {!c.required && <span style={{ fontSize: 10, color: '#94A3B8', marginLeft: 6, fontWeight: 500 }}>권장</span>}
              {!c.ok && baselineFailures && !baselineFailures.has(c.id) && (
                <span style={{ fontSize: 10, color: '#B91C1C', marginLeft: 6, fontWeight: 900 }}>이번 편집</span>
              )}
            </span>
            {!c.ok && c.hint && (
              <span style={{ fontSize: 11, color: '#94A3B8', marginLeft: 'auto', fontWeight: 500 }}>{c.hint}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** URL 에 쓸 수 있는 slug — 영문 소문자·숫자를 하이픈 하나로 잇는다. */
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * transliteration 은 마침표 같은 문장부호를 남긴다("Honestly, I got lost." → "honestly-i-got-lost.").
 * 카톡·메일은 주소 끝 마침표를 문장부호로 보고 떼어 버려 공유받은 사람이 404 를 본다(2026-11-01).
 */
function cleanSlug(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function slugify(text: string) {
  return cleanSlug(romanizeSlugify(text, {
    lowercase: true,
    separator: '-',
    ignore: [],
  }));
}

export default function BlogForm({ initial }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const isEdit = !!initial;
  const draftKey = `blog-draft-${initial?.id ?? 'new'}`;

  const [form, setForm] = useState<BlogInput>({
    category: initial?.category ?? 'Life in Aotearoa',
    title: initial?.title ?? '',
    author: initial?.author ?? 'Yussi',
    date: initial?.date ?? new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\. /g, '.').replace('.', '.'),
    image_url: initial?.image_url ?? '',
    content: initial?.content ?? '',
    slug: initial?.slug ?? '',
    meta_description: initial?.meta_description ?? '',
    og_image_url: initial?.og_image_url ?? '',
    published: initial?.published ?? false,
    is_sponsored: initial?.is_sponsored ?? false,
    sponsor_name: initial?.sponsor_name ?? '',
    info_block_html: initial?.info_block_html ?? '',
    seo_title: initial?.seo_title ?? '',
    summary_ko: initial?.summary_ko ?? '',
    og_image_alt: initial?.og_image_alt ?? '',
  });

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [coverCaption, setCoverCaption] = useState<string>(initial?.cover_caption ?? '');
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  // 배열·객체는 set() 의 string|boolean 시그니처를 못 타므로 tags·coverCaption 처럼 따로 둔다.
  const [faq, setFaq] = useState<BlogFaqItem[]>(initial?.faq_json ?? []);
  const [relatedSlugs, setRelatedSlugs] = useState<string[]>(initial?.related_slugs ?? []);
  const [tagInput, setTagInput] = useState('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>(
    initial?.publish_at ? 'schedule' : 'now'
  );
  const [scheduleAt, setScheduleAt] = useState<string>(
    initial?.publish_at
      ? new Date(initial.publish_at).toLocaleString('sv-SE', { timeZone: 'Pacific/Auckland' }).slice(0, 16)
      : ''
  );
  const [sendAsNewsletter, setSendAsNewsletter] = useState(false);
  /** 새 글은 카테고리 기본값 없이 시작한다(유씨 설문 Q12 "기본값 없이 매번 고르기", 계획서 F1′).
   *  form.category 는 타입상 비울 수 없어 내부값은 남겨 두고, "골랐는가" 를 따로 든다. */
  const [categoryChosen, setCategoryChosen] = useState(isEdit);
  const categoryRef = useRef<HTMLDivElement>(null);
  /** 선택 칸(검색 제목·메타 설명·한국어 요약·FAQ·인포블록·관련 글)은 접어 둔다(F5).
   *  값이 하나라도 있는 글은 펼친 채로 연다 — 접힌 칸에 든 값을 못 보고 지나치지 않게. */
  const [extrasOpen, setExtrasOpen] = useState(() => !!(
    initial?.seo_title || initial?.meta_description || initial?.summary_ko || initial?.info_block_html
    || initial?.faq_json?.length || initial?.related_slugs?.length
  ));
  const [aiMode, setAiMode] = useState<null | 'description' | 'seo_title' | 'summary_ko'>(null);
  const [infoBlockPreview, setInfoBlockPreview] = useState(false);

  /** 예약발행을 고르면 저장이 곧 발행이다(handleSubmit 과 같은 규칙) — 캡션 필수 판정에 쓰인다. */
  const willPublish = form.published || (scheduleMode === 'schedule' && !!scheduleAt);
  /** 체크리스트·제출 검증·경고 토스트가 모두 이 하나를 본다.
   *  본문 한 글자마다 전 항목을 다시 재지 않도록 값 단위로 메모한다(TipTap 은 타이핑마다 onChange 한다). */
  const draftForChecks = useMemo(() => ({
    title: form.title,
    content: form.content,
    info_block_html: form.info_block_html,
    image_url: form.image_url,
    slug: form.slug,
    meta_description: form.meta_description,
    seo_title: form.seo_title,
    summary_ko: form.summary_ko,
    cover_caption: coverCaption,
    faq,
    related_slugs: relatedSlugs,
    alreadyPublished: !!initial?.published,
    willPublish,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [form.title, form.content, form.info_block_html, form.image_url, form.slug,
    form.meta_description, form.seo_title, form.summary_ko, coverCaption, faq, relatedSlugs, initial, willPublish]);

  /** 열었을 때의 상태. "이번 편집으로 새로 깨진 항목" 을 가려내는 기준선 —
   *  기존 글은 권장 항목 대부분이 원래 미충족이라(실측 평균 8.5개) 그걸 다 경고하면 아무도 안 본다. */
  const baselineFailures = useMemo(() => {
    if (!initial) return null;
    const rows = preflightChecks({
      title: initial.title,
      content: initial.content,
      info_block_html: initial.info_block_html,
      image_url: initial.image_url,
      slug: initial.slug,
      meta_description: initial.meta_description,
      seo_title: initial.seo_title,
      summary_ko: initial.summary_ko,
      cover_caption: initial.cover_caption,
      faq: initial.faq_json,
      related_slugs: initial.related_slugs,
      alreadyPublished: !!initial.published,
      willPublish: !!initial.published,
    });
    return new Set(rows.filter((c) => !c.ok).map((c) => c.id));
  }, [initial]);

  /** 추천 패널 입력 — 객체 리터럴을 그대로 주면 자식의 useMemo 가 매 렌더 무효가 된다.
   *  carousel_series_name 은 폼이 편집하지 않지만 점수(+5)에 쓰이므로 원본에서 그대로 전달한다. */
  const suggestCurrent = useMemo(() => ({
    slug: form.slug,
    title: form.title,
    meta_description: form.meta_description ?? '',
    category: form.category,
    tags,
    carousel_series_name: initial?.carousel_series_name ?? null,
  }), [form.slug, form.title, form.meta_description, form.category, tags, initial]);

  /* ── 슬러그 중복 검사 ── */
  const [slugError, setSlugError] = useState('');
  const [slugChecking, setSlugChecking] = useState(false);
  const slugCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const slug = form.slug;
    if (!slug) { setSlugError(''); return; }
    if (!SLUG_RE.test(slug)) {
      setSlugError('영문 소문자·숫자·하이픈(-)만 쓸 수 있고, 끝에 마침표·하이픈이 오면 안 됩니다.');
      return;
    }
    if (slugCheckTimer.current) clearTimeout(slugCheckTimer.current);
    slugCheckTimer.current = setTimeout(async () => {
      setSlugChecking(true);
      let query = supabase.from('blogs').select('id', { count: 'exact', head: true }).eq('slug', slug);
      if (isEdit) query = query.neq('id', initial!.id);
      const { count } = await query;
      setSlugError(count && count > 0 ? '이미 사용 중인 URL입니다.' : '');
      setSlugChecking(false);
    }, 500);
  }, [form.slug]); // eslint-disable-line

  /* ── Auto-save ── */
  const [showRestoreBanner, setShowRestoreBanner] = useState(false);
  const [autoSaveLabel, setAutoSaveLabel] = useState('');
  const autoSaveLabelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 최신 상태를 ref로 추적 (interval이 stale closure를 참조하지 않도록)
  const stateRef = useRef({ form, tags, scheduleMode, scheduleAt, coverCaption, faq, relatedSlugs, categoryChosen });
  useEffect(() => {
    stateRef.current = { form, tags, scheduleMode, scheduleAt, coverCaption, faq, relatedSlugs, categoryChosen };
  }, [form, tags, scheduleMode, scheduleAt, coverCaption, faq, relatedSlugs, categoryChosen]);

  /** 열었을 때의 내용. 이것과 달라졌을 때만 임시저장한다 — 열어만 본 글이 "임시저장된 글" 로 뜨지 않게. */
  const [openedAs] = useState(() => JSON.stringify(stateRef.current));
  /** 복원하면 올린다. TipTap 은 처음 받은 content 만 읽으므로, 편집기를 새로 띄워야 복원한 본문이 보인다. */
  const [editorKey, setEditorKey] = useState(0);

  // 마운트 시 임시저장 확인
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(draftKey);
      if (!saved) return;
      if (saved === openedAs) sessionStorage.removeItem(draftKey);
      else setShowRestoreBanner(true);
    } catch { /* sessionStorage 접근 불가 환경 무시 */ }
  }, []); // eslint-disable-line

  /** 저장을 마치고 목록으로 넘어가는 사이에 자동저장이 돌아 초안이 되살아나지 않게 한다. */
  const savedRef = useRef(false);

  /** 임시저장. 저장했으면 true. */
  function saveDraft(): boolean {
    if (savedRef.current) return false;
    try {
      let serialized = JSON.stringify(stateRef.current);
      if (serialized === openedAs) {
        sessionStorage.removeItem(draftKey);
        return false;
      }
      if (serialized.length > 3_000_000) {
        // 3MB 초과 시 본문만 뺀다. 빈 문자열로 넣으면 복원할 때 지금 본문을 지운다.
        serialized = JSON.stringify({ ...stateRef.current, form: { ...stateRef.current.form, content: undefined } });
      }
      sessionStorage.setItem(draftKey, serialized);
      return true;
    } catch { return false; /* sessionStorage 접근 불가 환경 무시 */ }
  }

  // 30초마다 자동저장. 복원할지 고르기 전에는 멈춘다 — 먼저 돌면 남아 있던 초안을 덮어쓴다.
  useEffect(() => {
    if (showRestoreBanner) return;
    const id = setInterval(() => {
      if (!saveDraft()) return;
      const now = new Date();
      const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setAutoSaveLabel(`임시저장됨 ${hm}`);
      if (autoSaveLabelTimer.current) clearTimeout(autoSaveLabelTimer.current);
      autoSaveLabelTimer.current = setTimeout(() => setAutoSaveLabel(''), 1000);
    }, 30_000);
    return () => clearInterval(id);
  }, [draftKey, showRestoreBanner]); // eslint-disable-line

  function restoreDraft() {
    try {
      const saved = sessionStorage.getItem(draftKey);
      if (!saved) return;
      const { form: f, tags: t, scheduleMode: sm, scheduleAt: sa, coverCaption: cc, faq: fq, relatedSlugs: rs, categoryChosen: ch } = JSON.parse(saved);
      // 통째 교체하면 배포 전에 저장된 옛 초안이 새 컬럼(seo_title 등)을 지운다 — 병합한다.
      if (f) setForm(prev => ({ ...prev, ...f }));
      // 이 칸이 생기기 전의 초안(ch 없음)은 "안 고름" 으로 둔다 — 기본값이 고른 것처럼 보이면 F1′ 이 무너진다.
      if (ch === true) setCategoryChosen(true);
      if (f && (f.seo_title || f.meta_description || f.summary_ko || f.info_block_html)
        || (Array.isArray(fq) && fq.length) || (Array.isArray(rs) && rs.length)) setExtrasOpen(true);
      if (t) setTags(t);
      if (sm) setScheduleMode(sm);
      if (sa !== undefined) setScheduleAt(sa);
      if (cc !== undefined) setCoverCaption(cc);
      // 손상된 초안(형태가 다른 원소)이 그대로 들어오면 저장 시 던진다 — 렌더러와 같은 필터로 거른다.
      if (Array.isArray(fq)) setFaq(sanitizeFaq(fq));
      if (Array.isArray(rs)) setRelatedSlugs(rs);
      setEditorKey(k => k + 1);
      setShowRestoreBanner(false);
      toast.success('임시저장된 글을 복원했습니다.');
    } catch {
      setShowRestoreBanner(false);
    }
  }

  function dismissDraft() {
    try { sessionStorage.removeItem(draftKey); } catch { /* ignore */ }
    setShowRestoreBanner(false);
  }

  /** AI 초안 — 결과는 폼에 들어가고 편집자가 고쳐 저장한다(자동 확정 아님). */
  async function generateWithAI(mode: 'description' | 'seo_title' | 'summary_ko') {
    if (!form.title) { toast.error('AI 생성을 위해 제목을 먼저 입력하세요.'); return; }
    setAiMode(mode);
    try {
      const plainText = stripHtml(form.content);
      const res = await fetch('/api/ai-seo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: form.title, content: plainText, mode }),
      });
      const data = await res.json();
      const text: string | undefined = data.text ?? data.meta_description;
      if (text) {
        set(mode === 'description' ? 'meta_description' : mode, text);
        if (data.truncated) {
          toast.warning('AI 초안이 길이 한도에서 끊겼습니다 — 마지막 문장을 확인하세요.');
        } else {
          toast.success('AI 초안이 들어갔습니다 — 확인하고 고쳐 주세요.');
        }
      } else {
        toast.error('AI 생성 실패: ' + (data.error ?? '알 수 없는 오류'));
      }
    } catch {
      toast.error('AI 생성 요청 실패');
    }
    setAiMode(null);
  }


  function set(key: keyof BlogInput, value: string | boolean) {
    setForm(prev => {
      const next = { ...prev, [key]: value };
      if (key === 'title' && !isEdit) {
        next.slug = slugify(value as string);
      }
      return next;
    });
  }

  async function uploadImage(fileOrBlob: File | Blob, fileName?: string) {
    setUploading(true);
    const name = fileName ?? (fileOrBlob instanceof File ? fileOrBlob.name : 'image.jpg');
    const ext = name.split('.').pop();
    const path = `blogs/${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('images').upload(path, fileOrBlob);
    if (upErr) {
      toast.error('이미지 업로드 실패: ' + upErr.message);
      setUploading(false);
      return;
    }
    const { data: { publicUrl } } = supabase.storage.from('images').getPublicUrl(path);
    set('image_url', publicUrl);
    toast.success('이미지가 업로드되었습니다.');
    setUploading(false);
  }

  function addTag(raw: string) {
    const t = raw.trim().toLowerCase().replace(/[^a-z0-9가-힣-]/g, '');
    if (t && !tags.includes(t)) setTags(prev => [...prev, t]);
    setTagInput('');
  }

  function removeTag(tag: string) {
    setTags(prev => prev.filter(t => t !== tag));
  }

  function handleTagKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(tagInput);
    }
  }

  /** 저장 실패 — 쓰던 내용을 곧바로 임시저장하고 화면에 그대로 둔다. */
  function failSave(e: { code?: string; message: string } | null) {
    saveDraft();
    // 42501 = 권한 없음(RLS). e 가 없으면 고친 행이 0개다.
    setError(!e || e.code === '42501'
      ? '저장되지 않았습니다. 로그인이 풀렸거나 글이 이미 지워졌을 수 있습니다. 쓰던 내용은 이 화면에 그대로 있으니, 새 탭에서 로그인한 뒤 다시 저장해 주세요.'
      : `저장되지 않았습니다. 쓰던 내용은 이 화면에 그대로 있습니다. (${e.message})`);
    toast.error('저장되지 않았습니다.');
    setSaving(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // 카테고리를 아직 안 골랐으면 저장 전에 알약으로 데려간다(F1′ — 기본값으로 조용히 들어가지 않게).
    if (!categoryChosen) {
      toast.error('카테고리를 골라 주세요.');
      setError('카테고리를 골라 주세요 — 맨 위 알약 중 하나를 누르면 됩니다.');
      categoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    // ── 발행 전 체크리스트 유효성 검사 ──
    // 체크리스트와 같은 판정을 쓴다 — 두 목록이 갈라지면 "체크리스트는 통과인데 저장이 막히는" 일이 생긴다.
    const failedRequired = blockingFailures(draftForChecks);

    if (failedRequired.length > 0) {
      toast.error(`필수 항목 미완료: ${failedRequired.join(', ')}`);
      setError(`필수 항목을 채워주세요: ${failedRequired.join(', ')}`);
      return;
    }

    // 권장 항목은 막지 않고 알린다(D3: 4주간 경고 모드). 다만 **처음 공개될 때만** —
    // 이미 공개된 옛 글을 고칠 때마다 8~9개를 알리면 경고가 벽지가 된다(매거진 넘침 경고의 전례).
    // 그 경우엔 이번 편집으로 **새로 깨진** 항목만 짚는다.
    const weak = preflightChecks(draftForChecks).filter(c => !c.required && !c.ok);
    const newlyBroken = baselineFailures ? weak.filter(c => !baselineFailures.has(c.id)) : weak;
    const toWarn = initial?.published ? newlyBroken : weak;
    if (toWarn.length) {
      toast.warning(`권장 항목 ${toWarn.length}개 미완료: ${toWarn.slice(0, 3).map(c => c.label).join(', ')}${toWarn.length > 3 ? ' 외' : ''}`);
    }

    /* 예약발행 처리 — 아래 하드 플래그 확인창이 shouldPublish 를 보므로 그보다 먼저 정한다. */
    let publishAt: string | null = null;
    let shouldPublish = form.published;
    if (scheduleMode === 'schedule' && scheduleAt) {
      publishAt = new Date(scheduleAt + ':00').toISOString();
      shouldPublish = true;
    } else {
      publishAt = null;
    }

    /* 주간 감사가 '실패'로 보고할 결함은 토스트가 아니라 확인창으로 짚는다.
       배경(2026-09-14): D3 경고 모드(~10/08 차단 전환) 동안 발행된 글이 alt·내부링크 없이
       나가면서 주간 site-audit 의 SEO 회귀가 하드 실패 → 이슈 #77. 토스트는 사라지고
       아무도 못 본 채 게이트만 매주 빨개진다(매거진 넘침 경고가 오탐으로 무시된 전례와 같은 길).
       발행을 막지는 않는다(D3 존중) — 다만 "이대로면 주간 감사가 실패한다"를 의식적으로 넘기게 한다.
       판정은 lib/seo-defects.mjs 한 곳을 그대로 쓴다 — 감사와 폼이 갈라지지 않게. */
    if (shouldPublish && !initial?.published) {
      const hard = flagsOf({
        content: form.content,
        info_block_html: form.info_block_html,
        meta_description: form.meta_description,
      }).filter((f: string) => HARD_FLAGS.includes(f));

      if (hard.length) {
        const lines = hard.map((f: string) => `  · ${FLAG_META[f]?.label ?? f}`).join('\n');
        const ok = window.confirm(
          `이대로 발행하면 주간 사이트 감사가 실패로 보고합니다.\n\n${lines}\n\n` +
          `발행은 가능합니다. 지금 고치면 감사가 깨끗하게 유지됩니다.\n\n그래도 발행할까요?`,
        );
        if (!ok) return;
      }
    }

    const cleanFaq = sanitizeFaq(faq);

    setSaving(true);
    setError('');

    const payload = {
      ...form,
      tags,
      publish_at: publishAt,
      published: shouldPublish,
      // 선택 텍스트는 '' 대신 NULL — DB 트리거(set_blogs_updated_at)도 같은 정규화를 하지만 클라이언트가 먼저 맞춘다
      cover_caption: blankToNull(coverCaption),
      og_image_url: blankToNull(form.og_image_url),
      seo_title: blankToNull(form.seo_title),
      summary_ko: blankToNull(form.summary_ko),
      og_image_alt: blankToNull(form.og_image_alt),
      // 빈 배열 대신 NULL — "없음" 의 표현을 하나로 (W4-A 트리거와 같은 규칙).
      // 비어 있는 줄은 저장하지 않는다(DB CHECK: 원소마다 q·a 문자열).
      faq_json: cleanFaq.length ? cleanFaq : null,
      related_slugs: relatedSlugs.length ? relatedSlugs : null,
      meta_description: blankToNull(form.meta_description),
      sponsor_name: blankToNull(form.sponsor_name),
      info_block_html: blankToNull(form.info_block_html),
    };

    let blogId: number | undefined;
    if (isEdit) {
      // 권한이 없으면(로그인 풀림 등) DB 는 오류 없이 0행을 고친다 — 고친 행을 돌려받아 확인한다.
      const { data, error: e } = await supabase.from('blogs').update(payload).eq('id', initial.id).select('id');
      if (e || !data?.length) { failSave(e); return; }
      blogId = initial.id;
    } else {
      const { data, error: e } = await supabase.from('blogs').insert(payload).select('id').single();
      if (e) { failSave(e); return; }
      blogId = data?.id;
    }

    // 뉴스레터 발송
    if (sendAsNewsletter && form.published && blogId) {
      await fetch('/api/send-newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: searchTitle(form),
          content: form.content,
          blogPost: {
            title: searchTitle(form),
            image_url: form.image_url,
            slug: form.slug,
            category: form.category,
            date: form.date,
            author: form.author,
            meta_description: form.meta_description,
          },
        }),
      });
    }

    // On-demand revalidation + IndexNow (published일 때만)
    try {
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.mhj.nz';
      const toHub = (c: string) => CATEGORY_TO_SLUG[c as keyof typeof CATEGORY_TO_SLUG];
      const categorySlug = toHub(form.category);
      // 편집으로 카테고리·슬러그가 바뀌면 이전 허브·이전 URL 도 낡는다.
      const prevCategorySlug = initial && initial.category !== form.category ? toHub(initial.category) : undefined;
      const prevSlug = initial && initial.slug !== form.slug ? initial.slug : undefined;
      // 공개 상태가 관여하는 저장(발행·예약·기발행 글 수정·발행 취소)만 파생 엔드포인트
      // (sitemap·feed·llms — 서버가 목록을 소유)까지 갱신한다. 초안 저장은 공개 표면이 안 변한다.
      const touchesPublic = shouldPublish || !!initial?.published;
      await fetch('/api/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paths: [
            `/blog/${form.slug}`, '/', '/blog',
            ...(categorySlug ? [`/blog/category/${categorySlug}`] : []),
            ...(prevCategorySlug ? [`/blog/category/${prevCategorySlug}`] : []),
            ...(prevSlug ? [`/blog/${prevSlug}`] : []),
          ],
          derived: touchesPublic,
          ...(shouldPublish ? { indexNowUrls: [`${siteUrl}/blog/${form.slug}`] } : {}),
        }),
      });
    } catch { /* revalidation 실패해도 저장은 성공 */ }

    // 임시저장 삭제 + 토스트
    savedRef.current = true;
    try { sessionStorage.removeItem(draftKey); } catch { /* ignore */ }
    toast.success(shouldPublish ? '글이 발행되었습니다.' : '글이 저장되었습니다.');
    router.push('/mhj-desk/blogs');
    router.refresh();
  }

  const inputStyle = {
    width: '100%', padding: '14px 16px', borderRadius: '16px',
    border: '1px solid #E2E8F0', background: '#F8FAFC',
    fontSize: '14px', color: '#1A1A1A', outline: 'none', boxSizing: 'border-box' as const,
    fontFamily: 'inherit',
  };
  const labelStyle = {
    display: 'block', fontSize: '10px', fontWeight: 900,
    letterSpacing: '3px', color: '#94A3B8', textTransform: 'uppercase' as const,
    marginBottom: '8px',
  };

  return (
    <div style={{ padding: '48px', maxWidth: '800px', margin: '0 auto' }}>
      <div style={{ marginBottom: '40px' }}>
        <h1 className="font-display font-black uppercase" style={{ fontSize: '48px', letterSpacing: '-2px' }}>
          {isEdit ? 'Edit Journal' : 'New Journal'}
        </h1>
        <p className="font-black uppercase text-mhj-text-tertiary" style={{ fontSize: '10px', letterSpacing: '4px', marginTop: '8px' }}>
          {isEdit ? '저널 글 수정' : '새 저널 글 작성'}
        </p>
      </div>

      {/* ── 임시저장 복원 배너 ── 고를 때까지 폼이 잠기므로 화면에 고정한다.
          새로고침하면 브라우저가 이전 스크롤 위치로 돌아가 맨 위의 안내는 안 보인다. */}
      {showRestoreBanner && (
        <div role="alert" style={{
          position: 'fixed', top: 72, left: 0, right: 0, margin: '0 auto', zIndex: 45,
          width: 'min(560px, calc(100% - 32px))', boxSizing: 'border-box',
          padding: '16px 20px', background: '#FEF3C7', borderRadius: 12,
          border: '1px solid #FDE68A', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#92400E', margin: 0 }}>
            임시저장된 글이 있습니다. 복원할지 버릴지 먼저 골라 주세요.
          </p>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <button
              type="button" onClick={restoreDraft}
              style={{ padding: '8px 18px', borderRadius: 999, background: '#92400E', color: 'white', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
            >복원</button>
            <button
              type="button" onClick={dismissDraft}
              style={{ padding: '8px 18px', borderRadius: 999, background: 'white', color: '#92400E', border: '1px solid #FDE68A', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
            >버리기</button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} inert={showRestoreBanner} style={{ display: 'flex', flexDirection: 'column', gap: '24px', opacity: showRestoreBanner ? 0.5 : 1 }}>

        {/* 카테고리 */}
        <div ref={categoryRef}>
          <label style={labelStyle}>카테고리 *</label>
          <div role="radiogroup" aria-label="카테고리" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {/* 7개 모두 보인다. 옛 Whānau 숨김(유씨 Q9)은 2026-11-06 School Log 로 이름을 바꾸며 PeNnY 지시로 풀었다. */}
            {CATEGORIES.map(c => {
              const on = categoryChosen && form.category === c;
              return (
                <button
                  key={c} type="button" role="radio" aria-checked={on}
                  onClick={() => { set('category', c); setCategoryChosen(true); setError(''); }}
                  style={{
                    padding: '10px 20px', borderRadius: '999px', border: '1px solid',
                    borderColor: on ? '#000' : (categoryChosen ? '#F1F5F9' : '#CBD5E1'),
                    background: on ? '#000' : 'white',
                    color: on ? 'white' : '#64748B',
                    fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                  }}
                >
                  {c}
                </button>
              );
            })}
          </div>
          {!categoryChosen && (
            <p style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px' }}>
              이 글이 들어갈 서랍을 하나 골라 주세요.
            </p>
          )}
        </div>

        {/* 제목 */}
        <div>
          <label style={labelStyle}>제목 *</label>
          <input
            value={form.title}
            onChange={e => set('title', e.target.value)}
            placeholder="글 제목을 입력하세요"
            required
            style={inputStyle}
          />
        </div>

        {/* 슬러그 */}
        <div>
          <label style={labelStyle}>슬러그 (URL) *</label>
          <input
            value={form.slug}
            onChange={e => set('slug', e.target.value)}
            onBlur={() => { const c = cleanSlug(form.slug); if (c !== form.slug) set('slug', c); }}
            placeholder="url-friendly-slug"
            required
            style={{ ...inputStyle, borderColor: slugError ? '#FCA5A5' : '#F1F5F9' }}
          />
          {slugChecking && (
            <p style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Loader2 size={10} style={{ animation: 'spin 1s linear infinite' }} /> 확인 중...
            </p>
          )}
          {!slugChecking && slugError && (
            <p style={{ fontSize: '11px', color: '#EF4444', marginTop: '6px', fontWeight: 700 }}>
              ⚠ {slugError}
            </p>
          )}
          {!slugChecking && !slugError && (
            <p style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px' }}>
              URL: /blog/{form.slug || 'slug'}
            </p>
          )}
        </div>

        {/* 저자 + 날짜 */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
          <div>
            <label style={labelStyle}>저자</label>
            <input value={form.author} onChange={e => set('author', e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>날짜</label>
            <input value={form.date} onChange={e => set('date', e.target.value)} placeholder="2026.03.08" style={inputStyle} />
          </div>
        </div>

        {/* 이미지 */}
        <div>
          <label style={labelStyle}>대표 이미지</label>
          <div
            onClick={() => fileRef.current?.click()}
            style={{
              border: '2px dashed #F1F5F9', borderRadius: '20px', padding: '28px',
              textAlign: 'center', cursor: 'pointer', background: '#F8FAFC',
              transition: 'all 0.3s',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', color: '#94A3B8' }}>
              {uploading ? <Loader2 size={24} style={{ animation: 'spin 1s linear infinite' }} /> : <Upload size={24} />}
              <p style={{ fontSize: '12px', fontWeight: 700 }}>{uploading ? '업로드 중...' : '클릭해서 이미지 업로드'}</p>
            </div>
          </div>
          <input
            ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) { setCropFile(f); e.target.value = ''; } }}
          />
          <input
            value={form.image_url}
            onChange={e => set('image_url', e.target.value)}
            placeholder="또는 이미지 URL 직접 입력"
            style={{ ...inputStyle, marginTop: '8px' }}
          />
          <ImagePreviewTabs
            imageUrl={form.image_url}
            tabs={[
              { id: 'card',   label: 'Card',   ratio: '1:1',   description: 'Journal Library 카드 — 정사각형으로 잘립니다' },
              { id: 'hero',   label: 'Hero',   ratio: '16:9',  description: 'Landing 히어로 캐러셀 — 좌우 여백 없이 꽉 채웁니다' },
              { id: 'detail', label: 'Detail', ratio: '21:9',  description: '글 상세 하단 이미지 — 위아래가 많이 잘립니다' },
            ]}
          />
          <div style={{ marginTop: 12 }}>
            <label style={labelStyle}>
              커버 이미지 캡션{' '}
              <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
                {!initial ? '(신규 글 발행 시 필수)' : '(선택)'}
              </span>
            </label>
            <input
              type="text"
              value={coverCaption}
              onChange={(e) => setCoverCaption(e.target.value)}
              maxLength={120}
              placeholder="예: Photograph by Yussi, Mairangi Bay"
              style={inputStyle}
            />
            <p style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>
              상세 페이지 커버 이미지 아래에 이탤릭 한 줄로 표시됩니다. 비워두면 표시되지 않습니다.
            </p>
          </div>
          <div style={{ marginTop: 12 }}>
            <label style={labelStyle}>
              공유 카드 이미지 설명 (og:image alt){' '}
              <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(선택)</span>
            </label>
            <input
              type="text"
              value={form.og_image_alt ?? ''}
              onChange={(e) => set('og_image_alt', e.target.value)}
              maxLength={120}
              placeholder="예: A school bag on the kitchen table the night before term starts"
              style={inputStyle}
            />
            <p style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>
              장면을 서술하세요 — 제목을 그대로 옮기면 도움이 되지 않습니다. 비우면 글 제목이 쓰입니다.
            </p>
          </div>
        </div>

        {/* 내용 */}
        <div>
          <label style={labelStyle}>내용 *</label>
          <Suspense fallback={
            <div style={{ ...inputStyle, minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8' }}>
              <Loader2 size={20} style={{ animation: 'spin 1s linear infinite', marginRight: 8 }} />
              에디터 로딩 중...
            </div>
          }>
            <TipTapEditor
              key={editorKey}
              content={form.content}
              onChange={(html) => set('content', html)}
              placeholder="글 내용을 입력하세요..."
            />
          </Suspense>
        </div>

        {/* ── 선택 칸 묶음(F5) — 필수 4칸 뒤에 접어 둔다. 저장 경로·검증은 그대로다. ── */}
        <details
          open={extrasOpen}
          onToggle={e => setExtrasOpen((e.currentTarget as HTMLDetailsElement).open)}
          style={{ background: 'white', borderRadius: 20, padding: extrasOpen ? '20px 24px 24px' : '18px 24px' }}
        >
          <summary style={{ cursor: 'pointer', listStyle: 'revert', fontSize: 14, fontWeight: 700, color: '#1A1A1A' }}>
            더 보기 <span style={{ fontWeight: 400, color: '#94A3B8', fontSize: 12 }}>— 검색 제목 · 메타 설명 · 한국어 요약 · FAQ · 인포블록 · 관련 글 (모두 선택)</span>
          </summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24, marginTop: 20 }}>
        {(() => {
          const titleLen = form.title.length;
          const seoTitleLen = (form.seo_title ?? '').length;
          const metaLen = (form.meta_description ?? '').length;
          // 30~60자가 목표라 짧아도 초록이 아니다 — 비었을 때는 중립색.
          const seoTitleColor = seoTitleLen === 0 ? '#94A3B8'
            : seoTitleLen > 60 ? '#EF4444' : seoTitleLen < 30 ? '#F59E0B' : '#10B981';
          const metaColor = metaLen > 160 ? '#EF4444' : metaLen > 140 ? '#F59E0B' : '#64748B';
          return (
            <div style={{ background: 'white', borderRadius: 20, padding: '24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
              <p style={{ fontSize: 9, fontWeight: 900, letterSpacing: 4, textTransform: 'uppercase', color: '#94a3b8', margin: 0 }}>
                SEO 최적화
              </p>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>검색 제목 (seo_title)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: seoTitleColor }}>
                      {seoTitleLen}<span style={{ color: '#CBD5E1', fontWeight: 500 }}>/60</span>
                    </span>
                    <AiDraftButton mode="seo_title" aiMode={aiMode} onGenerate={generateWithAI} />
                  </div>
                </div>
                <div style={{ height: 4, background: '#F1F5F9', borderRadius: 2, overflow: 'hidden', marginBottom: 6 }}>
                  <div style={{
                    height: '100%',
                    width: `${Math.min(seoTitleLen / 60 * 100, 100)}%`,
                    background: seoTitleColor,
                    transition: 'width 0.2s, background 0.2s',
                    borderRadius: 2,
                  }} />
                </div>
                <input
                  type="text"
                  value={form.seo_title ?? ''}
                  onChange={e => set('seo_title', e.target.value)}
                  placeholder={form.title || '비우면 글 제목이 그대로 쓰입니다'}
                  style={inputStyle}
                />
                <p style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>
                  검색 결과·공유 카드에만 쓰입니다. 지면의 큰 제목은 바뀌지 않습니다. 30~60자 권장.{' '}
                  {seoTitleLen === 0 && (
                    <>비우면 글 제목(<span style={{ fontWeight: 800, color: titleLen > 60 ? '#EF4444' : '#94A3B8' }}>{titleLen}자</span>)이 그대로 검색 제목이 됩니다{titleLen > 60 ? ' — 60자를 넘어 잘립니다.' : '.'}</>
                  )}
                </p>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>메타 설명</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: metaColor }}>
                      {metaLen}<span style={{ color: '#CBD5E1', fontWeight: 500 }}>/160</span>
                    </span>
                    <AiDraftButton mode="description" aiMode={aiMode} onGenerate={generateWithAI} />
                  </div>
                </div>
                <div style={{ height: 4, background: '#F1F5F9', borderRadius: 2, overflow: 'hidden', marginBottom: 8 }}>
                  <div style={{
                    height: '100%',
                    width: `${Math.min(metaLen / 160 * 100, 100)}%`,
                    background: metaColor,
                    transition: 'width 0.2s, background 0.2s',
                    borderRadius: 2,
                  }} />
                </div>
                <textarea
                  value={form.meta_description ?? ''}
                  onChange={e => set('meta_description', e.target.value)}
                  placeholder="검색 결과에 표시될 설명 (120~155자 권장)"
                  rows={3}
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </div>

              {/* 한국어 요약 — 영어 정본 뒤에 <section lang="ko"> 로 나간다(D1, W4-B 렌더) */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>한국어 요약 (summary_ko)</label>
                  <AiDraftButton mode="summary_ko" aiMode={aiMode} onGenerate={generateWithAI} />
                </div>
                <textarea
                  value={form.summary_ko ?? ''}
                  onChange={e => set('summary_ko', e.target.value)}
                  placeholder="한국인 독자를 위한 2~3문단 요약. 빈 줄로 문단을 나눕니다."
                  rows={5}
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
                <p style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>
                  비워두면 글에 표시되지 않습니다. AI 초안은 확인·수정 후 저장하세요.
                </p>
              </div>

              {/* FAQ — 화면의 Q&A 와 FAQPage 구조화 데이터가 같은 내용이어야 한다 */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>FAQ ({faq.length}/4)</label>
                  <button
                    type="button"
                    onClick={() => faq.length < 4 && setFaq([...faq, { q: '', a: '' }])}
                    disabled={faq.length >= 4}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', borderRadius: 999,
                      background: faq.length >= 4 ? '#F8FAFC' : '#1A1A1A', color: faq.length >= 4 ? '#94A3B8' : 'white',
                      border: 'none', fontSize: 10, fontWeight: 900, letterSpacing: 1.5,
                      cursor: faq.length >= 4 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <Plus size={11} /> 질문 추가
                  </button>
                </div>
                {faq.length === 0 && (
                  <p style={{ fontSize: 11, color: '#94A3B8', margin: 0 }}>
                    2~3개를 권장합니다. 입력하면 글 하단에 Q&amp;A 로 표시되고 FAQPage 구조화 데이터로도 나갑니다.
                  </p>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {faq.map((item, i) => (
                    <div key={i} style={{ border: '1px solid #F1F5F9', borderRadius: 12, padding: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <input
                          type="text"
                          value={item.q}
                          onChange={e => setFaq(faq.map((f, j) => j === i ? { ...f, q: e.target.value } : f))}
                          placeholder="질문"
                          style={{ ...inputStyle, padding: '10px 12px', fontWeight: 700 }}
                        />
                        <button
                          type="button"
                          onClick={() => setFaq(faq.filter((_, j) => j !== i))}
                          aria-label={`FAQ ${i + 1} 삭제`}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', padding: 4, flexShrink: 0 }}
                        >
                          <X size={16} />
                        </button>
                      </div>
                      <textarea
                        value={item.a}
                        onChange={e => setFaq(faq.map((f, j) => j === i ? { ...f, a: e.target.value } : f))}
                        placeholder="답변"
                        rows={2}
                        style={{ ...inputStyle, padding: '10px 12px', resize: 'vertical' }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p style={{ ...labelStyle, marginBottom: 10 }}>Google 검색 미리보기</p>
                <div style={{
                  border: '1px solid #E2E8F0', borderRadius: 12,
                  padding: '16px 20px', background: '#FAFAFA',
                  fontFamily: 'Arial, sans-serif',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <div style={{
                      width: 22, height: 22, borderRadius: 4,
                      background: '#4F46E5', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                      <span style={{ color: 'white', fontSize: 11, fontWeight: 900, letterSpacing: -0.5 }}>M</span>
                    </div>
                    <div>
                      <div style={{ fontSize: 13, color: '#202124', lineHeight: 1.2 }}>My Mairangi Journal</div>
                      <div style={{ fontSize: 11, color: '#4D5156', lineHeight: 1.2 }}>
                        mairangijournal.com › blog › {form.slug || 'slug'}
                      </div>
                    </div>
                  </div>
                  <div style={{
                    fontSize: 18, color: '#1A0DAB', fontWeight: 400,
                    marginBottom: 4, lineHeight: 1.3,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {form.seo_title || form.title || '글 제목'}
                  </div>
                  <div style={{
                    fontSize: 13, color: '#4D5156', lineHeight: 1.5,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical' as const,
                    overflow: 'hidden',
                  }}>
                    {form.meta_description || '메타 설명이 없으면 글 본문에서 자동 추출됩니다.'}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ── INFO BLOCK HTML ── */}
        <div style={{ background: 'white', borderRadius: 20, padding: '24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontSize: 9, fontWeight: 900, letterSpacing: 4, textTransform: 'uppercase', color: '#94a3b8', margin: 0 }}>
              Info Block HTML
            </p>
            <button type="button" onClick={() => setInfoBlockPreview(p => !p)}
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                padding: '6px 12px', borderRadius: 999,
                background: infoBlockPreview ? '#4F46E5' : '#F8FAFC',
                color: infoBlockPreview ? 'white' : '#64748B',
                border: '1px solid #E2E8F0', fontSize: 10, fontWeight: 900,
                letterSpacing: 1.5, textTransform: 'uppercase', cursor: 'pointer',
              }}>
              <Eye size={11} /> {infoBlockPreview ? '코드 보기' : '미리보기'}
            </button>
          </div>
          {infoBlockPreview ? (
            <div
              style={{ border: '1px solid #E2E8F0', borderRadius: 12, padding: '20px', minHeight: 120, background: '#FAFAFA' }}
              dangerouslySetInnerHTML={{ __html: form.info_block_html || '<p style="color:#94A3B8;font-size:13px">인포블록 HTML을 입력하면 여기에 렌더링됩니다.</p>' }}
            />
          ) : (
            <textarea
              value={form.info_block_html ?? ''}
              onChange={e => set('info_block_html', e.target.value)}
              placeholder="유씨팩토리에서 받은 인포블록 HTML을 붙여넣으세요..."
              rows={12}
              style={{ ...inputStyle, fontFamily: 'monospace', fontSize: 12, lineHeight: 1.6, resize: 'vertical', minHeight: 300 }}
            />
          )}
          <AffiliateLinksValidator infoBlockHtml={form.info_block_html ?? ''} />
          <p style={{ fontSize: 11, color: '#94A3B8', margin: 0 }}>본문 아래 별도 영역으로 렌더링됩니다. 비워두면 표시 안 됩니다.</p>
        </div>

        <RelatedSuggestions
          current={suggestCurrent}
          selected={relatedSlugs}
          onChange={setRelatedSlugs}
        />
          </div>
        </details>

        {/* 태그 */}
        <div>
          <label style={labelStyle}>태그</label>
          <div style={{
            border: '1px solid #F1F5F9', borderRadius: '16px',
            padding: '12px 14px', background: '#F8FAFC',
            display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center',
          }}>
            {tags.map(tag => (
              <span key={tag} style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '6px 12px', borderRadius: '999px',
                background: 'white', border: '1px solid #E2E8F0',
                fontSize: '11px', fontWeight: 900, letterSpacing: '2px',
                textTransform: 'uppercase', color: '#64748B',
              }}>
                #{tag}
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', fontSize: '14px', lineHeight: 1, padding: 0 }}
                >
                  ×
                </button>
              </span>
            ))}
            <input
              value={tagInput}
              onChange={e => setTagInput(e.target.value)}
              onKeyDown={handleTagKey}
              onBlur={() => tagInput.trim() && addTag(tagInput)}
              placeholder={tags.length === 0 ? '태그 입력 후 Enter 또는 쉼표' : '+ 태그 추가'}
              style={{
                border: 'none', background: 'none', outline: 'none',
                fontSize: '13px', fontFamily: 'inherit', flex: 1, minWidth: '160px',
              }}
            />
          </div>
          <p style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px' }}>
            Enter 또는 쉼표(,)로 태그를 추가하세요
          </p>
        </div>

        {/* 예약 발행 */}
        <div style={{ padding: '20px 24px', background: 'white', borderRadius: '20px' }}>
          <p style={{ fontSize: '14px', fontWeight: 700, color: '#1A1A1A', marginBottom: '12px' }}>발행 시점</p>
          <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
            {(['now', 'schedule'] as ScheduleMode[]).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => setScheduleMode(mode)}
                style={{
                  padding: '10px 20px', borderRadius: '999px', border: '1px solid',
                  borderColor: scheduleMode === mode ? '#000' : '#F1F5F9',
                  background: scheduleMode === mode ? '#000' : 'white',
                  color: scheduleMode === mode ? 'white' : '#64748B',
                  fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                }}
              >
                {mode === 'now' ? '즉시 발행' : '예약 발행'}
              </button>
            ))}
          </div>
          {scheduleMode === 'schedule' && (
            <div>
              <label style={{ ...labelStyle, marginBottom: '6px' }}>NZ 시간 기준 발행 일시</label>
              <input
                type="datetime-local"
                value={scheduleAt}
                onChange={e => setScheduleAt(e.target.value)}
                style={inputStyle}
              />
              <p style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px' }}>
                뉴질랜드 시간(NZST/NZDT) 기준으로 입력하세요
              </p>
            </div>
          )}
        </div>

        {/* 발행 여부 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '20px 24px', background: 'white', borderRadius: '20px' }}>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: '14px', fontWeight: 700, color: '#1A1A1A' }}>발행 상태</p>
            <p style={{ fontSize: '12px', color: '#94A3B8', marginTop: '2px' }}>
              {form.published ? '현재 발행됨 — 검색에 노출됩니다' : '현재 비공개 — 검색에 노출되지 않습니다'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => set('published', !form.published)}
            style={{
              width: '52px', height: '28px', borderRadius: '999px', border: 'none',
              background: form.published ? '#000' : '#E2E8F0',
              cursor: 'pointer', position: 'relative', transition: 'background 0.3s',
              flexShrink: 0,
            }}
          >
            <span style={{
              position: 'absolute', top: '4px',
              left: form.published ? '28px' : '4px',
              width: '20px', height: '20px', borderRadius: '50%',
              background: 'white', transition: 'left 0.3s',
              boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
            }} />
          </button>
        </div>

        {/* 뉴스레터 발송 — 폼에서 숨김(F4, 유씨 Q4 "뉴스레터는 매주 고정, 글마다 안 보냄").
            발송 코드·/api/send-newsletter·뉴스레터 화면은 그대로다. 다시 보이려면 SHOW_NEWSLETTER_TOGGLE 하나만 켠다. */}
        {SHOW_NEWSLETTER_TOGGLE && <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '18px 24px', background: 'white', borderRadius: '20px' }}>
          <input
            id="send-newsletter"
            type="checkbox"
            checked={sendAsNewsletter}
            onChange={e => setSendAsNewsletter(e.target.checked)}
            style={{ width: 18, height: 18, cursor: 'pointer', flexShrink: 0 }}
          />
          <label htmlFor="send-newsletter" style={{ cursor: 'pointer' }}>
            <p style={{ fontSize: '14px', fontWeight: 700, color: '#1A1A1A', margin: 0 }}>
              구독자에게 뉴스레터 발송
            </p>
            <p style={{ fontSize: '12px', color: '#94A3B8', marginTop: '2px' }}>
              이 글 발행 시 구독자에게 자동으로 이메일을 보냅니다 (RESEND_API_KEY 필요)
            </p>
          </label>
        </div>}

        {/* 스폰서 콘텐츠 */}
        <div style={{ padding: '20px 24px', background: 'white', borderRadius: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: '14px', fontWeight: 700, color: '#1A1A1A' }}>Sponsored Post</p>
              <p style={{ fontSize: '12px', color: '#94A3B8', marginTop: '2px' }}>
                {form.is_sponsored ? '스폰서 콘텐츠로 표시됩니다' : '일반 글로 표시됩니다'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => set('is_sponsored', !form.is_sponsored)}
              style={{
                width: '52px', height: '28px', borderRadius: '999px', border: 'none',
                background: form.is_sponsored ? '#F59E0B' : '#E2E8F0',
                cursor: 'pointer', position: 'relative', transition: 'background 0.3s',
                flexShrink: 0,
              }}
            >
              <span style={{
                position: 'absolute', top: '4px',
                left: form.is_sponsored ? '28px' : '4px',
                width: '20px', height: '20px', borderRadius: '50%',
                background: 'white', transition: 'left 0.3s',
                boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
              }} />
            </button>
          </div>
          {form.is_sponsored && (
            <input
              value={form.sponsor_name ?? ''}
              onChange={e => set('sponsor_name', e.target.value)}
              placeholder="Sponsor name"
              style={inputStyle}
            />
          )}
        </div>

        {/* ── 발행 전 체크리스트 ── */}
        <PublishChecklist draft={draftForChecks} baselineFailures={baselineFailures} />

        {error && (
          <p style={{ color: '#EF4444', fontSize: '14px', padding: '16px', background: '#FEF2F2', borderRadius: '12px' }}>
            {error}
          </p>
        )}

        {/* 버튼 */}
        <div style={{ display: 'flex', gap: '12px', paddingTop: '8px', flexWrap: 'wrap' }}>
          <button
            type="submit"
            disabled={saving || !!slugError}
            className="font-black uppercase"
            style={{
              background: '#000', color: '#fff', border: 'none',
              borderRadius: '999px', padding: '16px 40px',
              fontSize: '12px', letterSpacing: '3px',
              cursor: (saving || !!slugError) ? 'not-allowed' : 'pointer',
              opacity: (saving || !!slugError) ? 0.5 : 1,
              display: 'flex', alignItems: 'center', gap: '8px',
            }}
          >
            {saving && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
            {saving ? '저장 중...' : (isEdit ? '수정 완료' : '발행하기')}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!form.slug) { toast.error('슬러그를 입력해야 미리보기가 가능합니다.'); return; }
              const url = form.published
                ? `/blog/${form.slug}`
                : `/api/preview?slug=${form.slug}`;
              window.open(url, '_blank');
            }}
            style={{
              background: 'white', color: '#4F46E5', border: '1px solid #C7D2FE',
              borderRadius: '999px', padding: '16px 28px', fontSize: '12px',
              fontWeight: 700, letterSpacing: '2px', cursor: 'pointer', textTransform: 'uppercase',
              display: 'flex', alignItems: 'center', gap: '8px',
            }}
          >
            <Eye size={14} /> 미리보기
          </button>
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              background: 'white', color: '#64748B', border: '1px solid #F1F5F9',
              borderRadius: '999px', padding: '16px 32px', fontSize: '12px',
              fontWeight: 700, letterSpacing: '2px', cursor: 'pointer', textTransform: 'uppercase',
            }}
          >
            취소
          </button>
        </div>
      </form>

      {/* ── 자동저장 레이블 (우하단 고정) ── */}
      {autoSaveLabel && (
        <div style={{
          position: 'fixed', bottom: 24, right: 24, zIndex: 200,
          fontSize: 11, fontWeight: 700, color: '#64748B',
          background: 'white', padding: '8px 16px',
          borderRadius: 999, boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
          border: '1px solid #F1F5F9',
        }}>
          {autoSaveLabel}
        </div>
      )}

      {cropFile && (
        <ImageCropModal
          imageFile={cropFile}
          defaultAspect={16 / 10}
          onCropComplete={(blob, name) => { setCropFile(null); uploadImage(blob, name); }}
          onSkip={(file) => { setCropFile(null); uploadImage(file); }}
          onCancel={() => setCropFile(null)}
        />
      )}
    </div>
  );
}
