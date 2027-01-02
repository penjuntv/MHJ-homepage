'use client';

import { useState, useRef, useEffect, useMemo, lazy, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase-browser';
import { uploadImage as uploadImageFile } from '@/lib/upload-image';
import type { Blog, BlogFaqItem } from '@/lib/types';
import { preflightChecks } from '@/lib/blog-preflight.mjs';
import { flagsOf, HARD_FLAGS, FLAG_META } from '@/lib/seo-defects.mjs';
import { stripHtml, sanitizeFaq } from '@/lib/content-html.mjs';
import { searchTitle } from '@/lib/search-title.mjs';
import { postStatus } from '@/lib/desk-dashboard';
import { planSave, isoToNzLocal, type SaveIntent } from '@/lib/blog-editor';
import RelatedSuggestions from './RelatedSuggestions';
import { useBlogDraft } from './useBlogDraft';
import { BLOG_CATEGORIES, CATEGORY_TO_SLUG } from '@/lib/constants';
import { X } from 'lucide-react';
import SafeImage from '@/components/SafeImage';
import ImagePreviewTabs from '@/components/admin/ImagePreviewTabs';
import ImageCropModal from '@/components/admin/ImageCropModal';
import AffiliateLinksValidator from '@/components/admin/AffiliateLinksValidator';
import { slugify as romanizeSlugify } from 'transliteration';
import s from './editor.module.css';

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

type AiMode = 'description' | 'seo_title' | 'summary_ko';
type Tab = 'write' | 'basic' | 'search';

/** AI 초안 버튼 — 컴포넌트 밖에 둔다. 안에 두면 렌더마다 타입이 바뀌어 리마운트되고 포커스가 날아간다. */
function AiDraftButton({ mode, aiMode, onGenerate }: {
  mode: AiMode; aiMode: AiMode | null; onGenerate: (mode: AiMode) => void;
}) {
  return (
    <button type="button" className={s.link} onClick={() => onGenerate(mode)} disabled={aiMode !== null}>
      {aiMode === mode ? '쓰는 중…' : 'AI 초안'}
    </button>
  );
}

/** 점검 항목(lib/blog-preflight.mjs) → 이 화면의 이름과 고치러 갈 칸. 판정은 그대로, 이름만 화면과 맞춘다. */
const CHECK_UI: Record<string, { label?: string; field: string }> = {
  category: { field: 'category' },
  title: { label: '제목', field: 'title' },
  body: { field: 'body' },
  cover: { label: '대표 사진', field: 'cover' },
  slug: { label: '글 주소', field: 'slug' },
  cover_caption: { label: '대표 사진 설명', field: 'cover_caption' },
  meta_description: { label: '검색 설명 120~160자', field: 'meta_description' },
  seo_title: { label: '검색 제목 30~60자', field: 'seo_title' },
  summary_ko: { field: 'summary_ko' },
  faq: { field: 'faq' },
  answer_first: { field: 'body' },
  body_image: { label: '본문 사진', field: 'body' },
  h2: { label: '본문 제목(H2) 3개 이상', field: 'body' },
  takeaways: { label: '핵심 요약(Key takeaways) 목록', field: 'body' },
  link_labels: { label: '링크 문구에서 [Y7] 표기 빼기', field: 'body' },
  related: { label: '글 끝 추천 글 2편', field: 'related' },
  alt: { label: '본문 사진 설명', field: 'body' },
};
const SEARCH_FIELDS = new Set(['seo_title', 'meta_description', 'summary_ko', 'related', 'faq']);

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
  /** 서버에 저장돼 있는 상태. 예약 시각이 지나면 공개로 바뀌므로 그때그때 잰다. */
  const status = initial ? postStatus({ published: initial.published, publish_at: initial.publish_at ?? null }) : 'draft';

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
      ? isoToNzLocal(initial.publish_at)
      : ''
  );
  const [sendAsNewsletter, setSendAsNewsletter] = useState(false);
  /** 새 글은 카테고리 기본값 없이 시작한다(유씨 설문 Q12 "기본값 없이 매번 고르기", 계획서 F1′).
   *  form.category 는 타입상 비울 수 없어 내부값은 남겨 두고, "골랐는가" 를 따로 든다. */
  const [categoryChosen, setCategoryChosen] = useState(isEdit);
  /** 가끔 쓰는 칸(FAQ·인포블록·태그·공유 사진 설명·스폰서)은 접어 둔다.
   *  값이 하나라도 있는 글은 펼친 채로 연다 — 접힌 칸에 든 값을 못 보고 지나치지 않게. */
  const [rareOpen, setRareOpen] = useState(() => !!(
    initial?.info_block_html || initial?.faq_json?.length || initial?.tags?.length
    || initial?.og_image_alt || initial?.is_sponsored
  ));
  /** 좁은 화면에서 보이는 것. 넓은 화면은 글이 늘 보이므로 오른쪽 설정(side)은 따로 기억한다. */
  const [tab, setTabState] = useState<Tab>('write');
  const [side, setSide] = useState<Exclude<Tab, 'write'>>('basic');
  function setTab(next: Tab) { setTabState(next); if (next !== 'write') setSide(next); }
  const [checksOpen, setChecksOpen] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode | null>(null);
  const [infoBlockPreview, setInfoBlockPreview] = useState(false);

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
    // 점검은 늘 "발행한다면" 을 본다. 비공개로 저장할 때만 handleSave 가 이 값을 내린다.
    willPublish: true,
  }), [form.title, form.content, form.info_block_html, form.image_url, form.slug,
    form.meta_description, form.seo_title, form.summary_ko, coverCaption, faq, relatedSlugs, initial]);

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
      willPublish: true, // draftForChecks 와 같은 기준이라야 안 고친 칸이 "이번 편집" 으로 잡히지 않는다
    });
    return new Set(rows.filter((c) => !c.ok).map((c) => c.id));
  }, [initial]);

  const checks = useMemo(() => [
    { id: 'category', label: '카테고리', required: true, ok: categoryChosen, hint: undefined as string | undefined },
    ...preflightChecks(draftForChecks),
  ], [draftForChecks, categoryChosen]);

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

  /* ── 글 주소 검사 ── 확인된 것만 "쓸 수 있다" 고 말한다 */
  const [slugState, setSlugState] = useState<'' | 'checking' | 'ok' | 'taken' | 'invalid' | 'unknown'>('');
  const postId = initial?.id;
  useEffect(() => {
    const slug = form.slug;
    if (!slug) { setSlugState(''); return; }
    if (!SLUG_RE.test(slug)) { setSlugState('invalid'); return; }
    setSlugState('checking');
    let stale = false;
    const timer = setTimeout(async () => {
      let query = supabase.from('blogs').select('id', { count: 'exact', head: true }).eq('slug', slug);
      if (postId) query = query.neq('id', postId);
      const { count, error: e } = await query;
      if (!stale) setSlugState(e || count === null ? 'unknown' : count > 0 ? 'taken' : 'ok');
    }, 500);
    return () => { stale = true; clearTimeout(timer); };
  }, [form.slug, postId]);
  const slugNote = {
    '': '', checking: '확인하는 중…', ok: '쓸 수 있는 주소입니다', taken: '이미 쓰고 있는 주소입니다',
    invalid: '영문 소문자·숫자·하이픈(-)만 됩니다', unknown: '겹치는지 확인하지 못했습니다',
  }[slugState];
  const slugBad = slugState === 'taken' || slugState === 'invalid';

  /* ── 임시저장 ── */
  const draftState = useMemo(
    () => ({ form, tags, scheduleMode, scheduleAt, coverCaption, faq, relatedSlugs, categoryChosen }),
    [form, tags, scheduleMode, scheduleAt, coverCaption, faq, relatedSlugs, categoryChosen],
  );
  const draft = useBlogDraft({ postId: initial?.id ?? 'new', base: initial?.updated_at ?? null, state: draftState });
  /** 복원하면 올린다. TipTap 은 처음 받은 content 만 읽으므로, 편집기를 새로 띄워야 복원한 본문이 보인다. */
  const [editorKey, setEditorKey] = useState(0);

  function restoreDraft() {
    const d = draft.pending?.state as Partial<typeof draftState> | undefined;
    if (!d) return;
    // 통째로 바꾸면 옛 초안이 그 뒤에 생긴 칸을 지운다 — 병합한다.
    if (d.form) setForm(prev => ({ ...prev, ...d.form }));
    // 이 칸이 생기기 전의 초안은 "안 고름" 으로 둔다 — 기본값이 고른 것처럼 보이면 F1′ 이 무너진다.
    if (d.categoryChosen === true) setCategoryChosen(true);
    if (Array.isArray(d.tags)) setTags(d.tags);
    if (d.scheduleMode) setScheduleMode(d.scheduleMode);
    if (d.scheduleAt !== undefined) setScheduleAt(d.scheduleAt);
    if (d.coverCaption !== undefined) setCoverCaption(d.coverCaption);
    // 손상된 초안(형태가 다른 원소)이 그대로 들어오면 저장 시 던진다 — 렌더러와 같은 필터로 거른다.
    if (Array.isArray(d.faq)) setFaq(sanitizeFaq(d.faq));
    if (Array.isArray(d.relatedSlugs)) setRelatedSlugs(d.relatedSlugs);
    if (d.form?.info_block_html || d.form?.og_image_alt || d.form?.is_sponsored || d.faq?.length || d.tags?.length) setRareOpen(true);
    setEditorKey(k => k + 1);
    draft.accept();
    toast.success('임시저장된 글을 복원했습니다.');
  }

  /* ── 나가기 전 확인 ── 메뉴 이동과 탭 닫기. 뒤로 가기는 막지 않고 임시저장에 맡긴다. */
  const { isDirty, save: saveDraft } = draft;
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => { if (isDirty()) e.preventDefault(); };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.('a[href]');
      if (!a || a.getAttribute('target') === '_blank' || a.closest('.ProseMirror') || !isDirty()) return;
      if (window.confirm('아직 저장하지 않은 내용이 있습니다.\n이 기기에 임시저장해 두고 나갈까요?')) { saveDraft(); return; }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('click', onClick, true);
    };
  }, [isDirty, saveDraft]);

  /** 그 칸이 있는 탭을 열고 데려간다 — 안 보이는 탭에 빠진 것이 있으면 왜 막혔는지 모른다. */
  function goTo(field: string) {
    setTab(field === 'title' || field === 'body' ? 'write' : SEARCH_FIELDS.has(field) ? 'search' : 'basic');
    if (field === 'faq') setRareOpen(true);
    setTimeout(() => {
      const el = field === 'body'
        ? document.querySelector<HTMLElement>('#ed-body .ProseMirror')
        : document.getElementById(`ed-${field}`);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: field === 'body' ? 'nearest' : 'center' });
    }, 50);
  }

  /** AI 초안 — 결과는 폼에 들어가고 편집자가 고쳐 저장한다(자동 확정 아님). */
  async function generateWithAI(mode: AiMode) {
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
    const { error: upErr } = await uploadImageFile(path, fileOrBlob);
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
    // 42501 = 권한 없음(RLS). e 가 없으면 고친 행이 0개다. 23505 = 같은 주소가 이미 있다.
    setError(!e || e.code === '42501'
      ? '저장되지 않았습니다. 로그인이 풀렸거나 글이 이미 지워졌을 수 있습니다. 쓰던 내용은 이 화면에 그대로 있으니, 새 탭에서 로그인한 뒤 다시 저장해 주세요.'
      : e.code === '23505'
        ? '저장되지 않았습니다. 같은 글 주소가 이미 있습니다. 주소를 바꾼 뒤 다시 저장해 주세요.'
        : `저장되지 않았습니다. 쓰던 내용은 이 화면에 그대로 있습니다. (${e.message})`);
    toast.error('저장되지 않았습니다.');
    setSaving(false);
  }

  /** 누른 단추가 곧 결과다(lib/blog-editor.ts planSave). Enter 로는 저장하지 않는다. */
  async function handleSave(intent: SaveIntent) {
    if (saving || uploading) return;
    setError('');

    // ── 필수 항목 ── 아래 점검 줄과 같은 판정을 쓴다. 비공개로 저장할 때는 첫 발행에만 필요한 것을 묻지 않는다.
    const missing = (intent === 'draft'
      ? [checks[0], ...preflightChecks({ ...draftForChecks, willPublish: false })]
      : checks).filter(c => c.required && !c.ok);
    if (missing.length) {
      setError(`먼저 채워 주세요: ${missing.map(c => CHECK_UI[c.id]?.label ?? c.label).join(', ')}`);
      goTo(CHECK_UI[missing[0].id]?.field ?? 'title');
      return;
    }
    if (slugBad) { setError(`글 주소를 고쳐 주세요. ${slugNote}.`); goTo('slug'); return; }

    const plan = planSave(intent, {
      scheduled: scheduleMode === 'schedule', scheduleAt, currentPublishAt: initial?.publish_at ?? null,
    });
    if ('problem' in plan) { setError(plan.problem); goTo('schedule'); return; }

    // ── 공개 상태가 바뀌는 저장은 한 번 확인한다 ──
    if (intent === 'publish') {
      const weak = checks.filter(c => !c.required && !c.ok).length;
      /* 주간 감사가 '실패'로 보고할 결함은 여기서 짚는다(2026-09-14, 이슈 #77). 막지는 않는다(D3 존중).
         판정은 lib/seo-defects.mjs 한 곳을 그대로 쓴다 — 감사와 폼이 갈라지지 않게. */
      const hard = initial?.published ? [] : flagsOf({
        content: form.content,
        info_block_html: form.info_block_html,
        meta_description: form.meta_description,
      }).filter((f: string) => HARD_FLAGS.includes(f));
      const ok = window.confirm([
        plan.live ? `"${form.title}" 을 지금 사이트에 공개할까요?` : `"${form.title}" 을 ${scheduleAt.replace('T', ' ')} (뉴질랜드 시각)에 공개되도록 예약할까요?`,
        hard.length ? `이대로면 주간 사이트 감사가 실패로 보고합니다.\n${hard.map((f: string) => `  · ${FLAG_META[f]?.label ?? f}`).join('\n')}` : '',
        weak ? `권장 항목 ${weak}개가 남아 있습니다. 나중에 채워도 됩니다.` : '',
      ].filter(Boolean).join('\n\n'));
      if (!ok) return;
    } else if (intent === 'draft' && status !== 'draft') {
      if (!window.confirm(status === 'published'
        ? '이 글을 비공개로 바꿀까요? 사이트에서 바로 내려가고, 공유된 링크도 열리지 않습니다.'
        : '예약을 취소하고 비공개로 저장할까요?')) return;
    } else if (intent === 'keep') {
      // 이미 공개된 글은 이번 편집으로 **새로 깨진** 권장 항목만 짚는다 — 매번 다 알리면 벽지가 된다.
      const broken = checks.filter(c => !c.required && !c.ok && baselineFailures && !baselineFailures.has(c.id));
      if (broken.length) toast.warning(`이번 편집으로 빠진 권장 항목: ${broken.map(c => CHECK_UI[c.id]?.label ?? c.label).join(', ')}`);
    }

    const cleanFaq = sanitizeFaq(faq);

    setSaving(true);

    const payload = {
      ...form,
      tags,
      publish_at: plan.publish_at,
      published: plan.published,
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
    if (sendAsNewsletter && plan.live && blogId) {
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
      const touchesPublic = plan.published || !!initial?.published;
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
          ...(plan.live ? { indexNowUrls: [`${siteUrl}/blog/${form.slug}`] } : {}),
        }),
      });
    } catch { /* revalidation 실패해도 저장은 성공 */ }

    draft.finish();
    toast.success(
      intent === 'keep' ? '수정한 내용을 저장했습니다.'
        : intent === 'draft' ? (status === 'published' ? '비공개로 바꿨습니다.' : '비공개로 저장했습니다.')
          : plan.live ? '글을 발행했습니다.' : '예약했습니다.');
    router.push('/mhj-desk/blogs');
    router.refresh();
  }

  const required = checks.filter(c => c.required);
  const optional = checks.filter(c => !c.required);
  const left = checks.filter(c => !c.ok);
  const blocking = required.filter(c => !c.ok);
  const nameOf = (c: { id: string; label: string }) => CHECK_UI[c.id]?.label ?? c.label;
  const busy = saving || uploading;
  const seoLen = (form.seo_title ?? '').length;
  const metaLen = (form.meta_description ?? '').length;

  function preview() {
    if (!initial) { toast.info('비공개로 저장한 뒤에 미리 볼 수 있습니다.'); return; }
    if (isDirty()) toast.info('마지막으로 저장한 내용이 열립니다. 지금 고친 것은 저장해야 보입니다.');
    window.open(status === 'published' ? `/blog/${initial.slug}` : `/api/preview?slug=${initial.slug}`, '_blank');
  }

  return (
    <>
      {/* ── 임시저장 복원 ── 고를 때까지 폼이 잠기므로 화면에 고정한다. */}
      {draft.pending && (
        <div role="alert" className={s.restore}>
          <p>
            <strong>
              {new Date(draft.pending.savedAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}에
              임시저장된 글이 있습니다. 복원할지 버릴지 먼저 골라 주세요.
            </strong>
            {(draft.pending.state as Partial<typeof draftState>).form?.title && <> “{(draft.pending.state as Partial<typeof draftState>).form?.title}”</>}
            {initial && draft.pending.base !== (initial.updated_at ?? null) && <> 임시저장한 뒤에 글이 다른 곳에서 수정됐습니다. 복원하면 옛 내용으로 돌아갑니다.</>}
          </p>
          <button type="button" className={s.button} onClick={draft.discard}>버리기</button>
          <button type="button" className={`${s.button} ${s.main}`} onClick={restoreDraft}>복원</button>
        </div>
      )}

      <form className={s.editor} data-tab={tab} onSubmit={e => e.preventDefault()} inert={!!draft.pending}>
        <div className={s.crumbs}>
          <Link href="/mhj-desk/blogs">저널</Link>
          <span aria-hidden="true">/</span>
          <h1>{isEdit ? '저널 고치기' : '새 저널'}</h1>
          <span className={status === 'published' ? s.live : s.attention}>
            {status === 'published' ? '발행됨' : status === 'scheduled' ? `예약 ${isoToNzLocal(initial!.publish_at!).slice(5).replace('T', ' ')}` : '비공개'}
          </span>
          <span className={draft.saved?.ok === false ? s.attention : s.saved} role="status">
            {draft.saved ? (draft.saved.ok ? `${draft.saved.at} 이 기기에 임시저장됨` : '임시저장을 못 하고 있습니다') : ''}
          </span>
        </div>

        <div className={s.actions}>
          <button type="button" className={s.button} aria-disabled={!isEdit} onClick={preview}
            title={isEdit ? undefined : '비공개로 저장한 뒤에 미리 볼 수 있습니다'}>
            {status === 'published' ? '사이트에서 보기' : '미리보기'}
          </button>
          {status === 'published' ? (
            <button type="button" className={`${s.button} ${s.main}`} disabled={busy} onClick={() => handleSave('keep')}>
              {saving ? '저장 중…' : '수정 저장'}
            </button>
          ) : (
            <>
              <button type="button" className={s.button} disabled={busy} onClick={() => handleSave('draft')}>
                {status === 'scheduled' ? '예약 취소' : '비공개로 저장'}
              </button>
              <button type="button" className={`${s.button} ${s.main}`} disabled={busy} onClick={() => handleSave('publish')}>
                {saving ? '저장 중…' : scheduleMode === 'now' ? '발행하기' : status === 'scheduled' ? '예약 저장' : '예약하기'}
              </button>
            </>
          )}
        </div>

        {error && <p role="alert" className={s.error}>{error}</p>}

        {/* 좁은 화면: 글과 설정을 오간다 */}
        <div className={s.tabsNarrow}>
          {([['write', '글'], ['basic', '기본'], ['search', '검색·추천']] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        <div className={s.columns}>
          <section className={s.write} aria-label="글">
            <div className={s.titleGrow} data-value={form.title}>
              <textarea
                id="ed-title" rows={1} aria-label="제목" placeholder="제목"
                value={form.title}
                onChange={e => set('title', e.target.value.replace(/\s*\n\s*/g, ' '))}
                onKeyDown={e => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  goTo('body');
                }}
              />
            </div>
            <div id="ed-body" className={s.body}>
              <Suspense fallback={<p className={s.loading}>편집기를 불러오는 중…</p>}>
                <TipTapEditor
                  key={editorKey}
                  fill
                  content={form.content}
                  onChange={(html) => set('content', html)}
                  placeholder="여기에 글을 쓰세요"
                />
              </Suspense>
            </div>
          </section>

          <aside className={s.side} aria-label="글 설정">
            <div className={s.tabsSide}>
              <button type="button" aria-pressed={side === 'basic'} onClick={() => setTab('basic')}>기본</button>
              <button type="button" aria-pressed={side === 'search'} onClick={() => setTab('search')}>검색·추천</button>
            </div>

            {/* 두 탭 모두 늘 떠 있다 — 숨길 뿐 지우지 않아야 쓰던 값과 후보 목록이 남는다 */}
            <div className={s.pane} hidden={side !== 'basic'}>
              <div>
                <div className={s.label}><label htmlFor="ed-category">카테고리</label></div>
                {/* 새 글은 기본값 없이 매번 고른다(F1′) */}
                <select id="ed-category" className={s.input} value={categoryChosen ? form.category : ''}
                  onChange={e => { set('category', e.target.value); setCategoryChosen(true); setError(''); }}>
                  <option value="" disabled>골라 주세요</option>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div>
                <div className={s.label}>
                  <span>대표 사진</span>
                  {form.image_url && (
                    <button type="button" id="ed-cover" className={s.link} disabled={uploading} onClick={() => fileRef.current?.click()}>
                      {uploading ? '올리는 중…' : '바꾸기'}
                    </button>
                  )}
                </div>
                {form.image_url ? (
                  <div className={s.cover}><SafeImage src={form.image_url} alt="대표 사진" fill sizes="360px" style={{ objectFit: 'cover' }} /></div>
                ) : (
                  <button type="button" id="ed-cover" className={s.drop} disabled={uploading} onClick={() => fileRef.current?.click()}>
                    {uploading ? '올리는 중…' : '사진 올리기'}
                  </button>
                )}
                <input ref={fileRef} type="file" accept="image/*" hidden
                  onChange={e => { const f = e.target.files?.[0]; if (f) { setCropFile(f); e.target.value = ''; } }} />
                <details className={s.fold}>
                  <summary>사진 주소 · 잘린 모양 보기</summary>
                  <input className={s.input} value={form.image_url} onChange={e => set('image_url', e.target.value)}
                    aria-label="사진 주소" placeholder="사진 주소를 직접 넣기" />
                  <ImagePreviewTabs
                    imageUrl={form.image_url}
                    tabs={[
                      { id: 'card',   label: 'Card',   ratio: '1:1',   description: '목록 카드 — 정사각형으로 잘립니다' },
                      { id: 'hero',   label: 'Hero',   ratio: '16:9',  description: '첫 화면 — 좌우 여백 없이 꽉 채웁니다' },
                      { id: 'detail', label: 'Detail', ratio: '21:9',  description: '글 하단 — 위아래가 많이 잘립니다' },
                    ]}
                  />
                </details>
              </div>

              <div>
                <div className={s.label}><label htmlFor="ed-cover_caption">사진 설명{!initial?.published && ' (첫 발행 때 필수)'}</label></div>
                <textarea id="ed-cover_caption" className={s.input} rows={2} maxLength={120} value={coverCaption}
                  onChange={e => setCoverCaption(e.target.value.replace(/\n/g, ' '))}
                  placeholder="예: Photograph by Yussi, Mairangi Bay" />
              </div>

              <div>
                <div className={s.label}>
                  <label htmlFor="ed-slug">글 주소</label>
                  <span role="status" className={slugBad ? s.attention : undefined}>{slugNote}</span>
                </div>
                <input id="ed-slug" className={s.input} value={form.slug} aria-invalid={slugBad} placeholder="제목을 쓰면 만들어집니다"
                  onChange={e => set('slug', e.target.value)}
                  onBlur={() => { const c = cleanSlug(form.slug); if (c !== form.slug) set('slug', c); }} />
                {initial?.published && form.slug !== initial.slug && (
                  <p className={s.attention}>주소를 바꾸면 이미 공유된 옛 주소는 열리지 않습니다.</p>
                )}
              </div>

              <div className={s.two}>
                <div>
                  <div className={s.label}><label htmlFor="ed-date">날짜</label></div>
                  <input id="ed-date" className={s.input} value={form.date} onChange={e => set('date', e.target.value)} placeholder="2026.03.08" />
                </div>
                <div>
                  <div className={s.label}><label htmlFor="ed-author">저자</label></div>
                  <input id="ed-author" className={s.input} value={form.author} onChange={e => set('author', e.target.value)} />
                </div>
              </div>

              {status === 'published' ? (
                <p className={s.row}>
                  <span>사이트에 공개된 글입니다</span>
                  <button type="button" className={s.link} disabled={busy} onClick={() => handleSave('draft')}>비공개로 바꾸기</button>
                </p>
              ) : (
                <div>
                  <div className={s.label}><span>공개 시점</span>{scheduleMode === 'schedule' && <span>뉴질랜드 시각</span>}</div>
                  <div className={s.segment}>
                    <button type="button" aria-pressed={scheduleMode === 'now'} onClick={() => setScheduleMode('now')}>바로</button>
                    <button type="button" aria-pressed={scheduleMode === 'schedule'} onClick={() => setScheduleMode('schedule')}>예약</button>
                  </div>
                  {scheduleMode === 'schedule' && (
                    <input id="ed-schedule" type="datetime-local" className={s.input} style={{ marginTop: 8 }} aria-label="예약 시각(뉴질랜드)"
                      value={scheduleAt} onChange={e => setScheduleAt(e.target.value)} />
                  )}
                </div>
              )}
            </div>

            <div className={s.pane} hidden={side !== 'search'}>
              <div>
                <div className={s.label}>
                  <label htmlFor="ed-seo_title">검색 제목</label>
                  <AiDraftButton mode="seo_title" aiMode={aiMode} onGenerate={generateWithAI} />
                  <span className={seoLen > 60 ? s.attention : undefined}>{seoLen}/60</span>
                </div>
                <textarea id="ed-seo_title" className={s.input} rows={2} value={form.seo_title ?? ''}
                  onChange={e => set('seo_title', e.target.value.replace(/\n/g, ' '))}
                  placeholder="비우면 글 제목이 그대로 쓰입니다" />
              </div>
              <div>
                <div className={s.label}>
                  <label htmlFor="ed-meta_description">검색 설명</label>
                  <AiDraftButton mode="description" aiMode={aiMode} onGenerate={generateWithAI} />
                  <span className={metaLen > 160 ? s.attention : undefined}>{metaLen}/160</span>
                </div>
                <textarea id="ed-meta_description" className={s.input} rows={4} value={form.meta_description ?? ''}
                  onChange={e => set('meta_description', e.target.value)}
                  placeholder="검색 결과에 보이는 설명, 120~155자" />
              </div>
              {/* 영어 정본 뒤에 <section lang="ko"> 로 나간다(D1, W4-B 렌더) */}
              <div>
                <div className={s.label}>
                  <label htmlFor="ed-summary_ko">한국어 요약</label>
                  <AiDraftButton mode="summary_ko" aiMode={aiMode} onGenerate={generateWithAI} />
                </div>
                <textarea id="ed-summary_ko" className={s.input} rows={5} value={form.summary_ko ?? ''}
                  onChange={e => set('summary_ko', e.target.value)}
                  placeholder="2~3문단. 빈 줄로 문단을 나눕니다. 비우면 글에 나오지 않습니다." />
              </div>

              <div id="ed-related" tabIndex={-1}>
                <RelatedSuggestions current={suggestCurrent} selected={relatedSlugs} onChange={setRelatedSlugs} />
              </div>

              <details className={s.fold}>
                <summary>Google에서 보이는 모습</summary>
                <div className={s.google}>
                  <span>www.mhj.nz › blog › {form.slug || '글-주소'}</span>
                  <strong>{form.seo_title || form.title || '글 제목'}</strong>
                  <p>{form.meta_description || '검색 설명이 없으면 본문에서 자동으로 뽑습니다.'}</p>
                </div>
              </details>

              <details className={s.fold} open={rareOpen} onToggle={e => setRareOpen(e.currentTarget.open)}>
                <summary>가끔 쓰는 칸<span>FAQ · 인포블록 · 태그 · 공유 사진 설명 · 스폰서</span></summary>

                {/* 화면의 Q&A 와 FAQPage 구조화 데이터가 같은 내용이어야 한다 */}
                <div>
                  <div className={s.label}>
                    <span>FAQ {faq.length}/4</span>
                    <button type="button" id="ed-faq" className={s.link} disabled={faq.length >= 4} onClick={() => setFaq([...faq, { q: '', a: '' }])}>질문 추가</button>
                  </div>
                  {faq.map((item, i) => (
                    <div key={i} className={s.faq}>
                      <input className={s.input} value={item.q} placeholder="질문" aria-label={`FAQ ${i + 1} 질문`}
                        onChange={e => setFaq(faq.map((f, j) => j === i ? { ...f, q: e.target.value } : f))} />
                      <button type="button" className={s.icon} aria-label={`FAQ ${i + 1} 삭제`} onClick={() => setFaq(faq.filter((_, j) => j !== i))}><X size={16} /></button>
                      <textarea className={s.input} rows={2} value={item.a} placeholder="답변" aria-label={`FAQ ${i + 1} 답변`}
                        onChange={e => setFaq(faq.map((f, j) => j === i ? { ...f, a: e.target.value } : f))} />
                    </div>
                  ))}
                </div>

                <div>
                  <div className={s.label}>
                    <label htmlFor="ed-info">인포블록 HTML</label>
                    <button type="button" className={s.link} onClick={() => setInfoBlockPreview(p => !p)}>{infoBlockPreview ? '코드 보기' : '모양 보기'}</button>
                  </div>
                  {infoBlockPreview ? (
                    <div className={s.info} dangerouslySetInnerHTML={{ __html: form.info_block_html || '<p>HTML을 넣으면 여기에 보입니다.</p>' }} />
                  ) : (
                    <textarea id="ed-info" className={`${s.input} ${s.code}`} rows={8} value={form.info_block_html ?? ''}
                      onChange={e => set('info_block_html', e.target.value)} placeholder="유씨팩토리에서 받은 HTML을 붙여넣으세요" />
                  )}
                  <AffiliateLinksValidator infoBlockHtml={form.info_block_html ?? ''} />
                </div>

                <div>
                  <div className={s.label}><label htmlFor="ed-tags">태그</label><span>Enter 또는 쉼표로 추가</span></div>
                  {tags.length > 0 && (
                    <div className={s.tags}>
                      {tags.map(tag => (
                        <span key={tag}>#{tag}<button type="button" aria-label={`태그 ${tag} 빼기`} onClick={() => removeTag(tag)}><X size={12} /></button></span>
                      ))}
                    </div>
                  )}
                  <input id="ed-tags" className={s.input} value={tagInput} onChange={e => setTagInput(e.target.value)}
                    onKeyDown={handleTagKey} onBlur={() => tagInput.trim() && addTag(tagInput)} />
                </div>

                <div>
                  <div className={s.label}><label htmlFor="ed-og">공유 사진 설명</label></div>
                  <input id="ed-og" className={s.input} maxLength={120} value={form.og_image_alt ?? ''} onChange={e => set('og_image_alt', e.target.value)}
                    placeholder="장면을 서술하세요. 비우면 글 제목이 쓰입니다" />
                </div>

                <div>
                  <label className={s.tick}>
                    <input type="checkbox" checked={!!form.is_sponsored} onChange={e => set('is_sponsored', e.target.checked)} />
                    스폰서 글로 표시
                  </label>
                  {form.is_sponsored && (
                    <input className={s.input} value={form.sponsor_name ?? ''} onChange={e => set('sponsor_name', e.target.value)}
                      aria-label="스폰서 이름" placeholder="스폰서 이름" />
                  )}
                </div>

                {/* 숨김(F4, 유씨 Q4 "뉴스레터는 매주 고정, 글마다 안 보냄"). 다시 보이려면 SHOW_NEWSLETTER_TOGGLE 하나만 켠다. */}
                {SHOW_NEWSLETTER_TOGGLE && (
                  <label className={s.tick}>
                    <input type="checkbox" checked={sendAsNewsletter} onChange={e => setSendAsNewsletter(e.target.checked)} />
                    발행할 때 구독자에게 뉴스레터로 보내기
                  </label>
                )}
              </details>
            </div>

            {/* ── 발행 전 점검 ── */}
            <div className={s.checks}>
              <div className={s.label}>
                <strong className={blocking.length ? s.attention : undefined}>
                  {blocking.length ? `채울 것 ${blocking.length}개` : status === 'published' ? '저장할 수 있습니다' : '발행할 수 있습니다'}
                </strong>
                <button type="button" className={s.link} aria-expanded={checksOpen} onClick={() => setChecksOpen(o => !o)}>{checksOpen ? '접기' : '점검 전체'}</button>
              </div>
              {checksOpen ? (
                <ul>
                  {[...blocking, ...left.filter(c => !c.required), ...checks.filter(c => c.ok)].map(c => (
                    <li key={c.id} data-ok={c.ok || undefined}>
                      <button type="button" onClick={() => goTo(CHECK_UI[c.id]?.field ?? 'title')}>
                        <span aria-hidden="true">{c.ok ? '✓' : '·'}</span>
                        <span>{nameOf(c)}{c.ok ? '' : c.required ? ' — 필수' : ''}{!c.ok && baselineFailures && !baselineFailures.has(c.id) && ' — 이번 편집'}</span>
                        {!c.ok && c.hint && <small>{c.hint}</small>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  필수 {required.length - blocking.length}/{required.length} · 권장 {optional.filter(c => c.ok).length}/{optional.length}
                  {left.length > 0 && ` · 남은 것: ${[...blocking, ...left.filter(c => !c.required)].slice(0, 3).map(nameOf).join(', ')}${left.length > 3 ? ` 외 ${left.length - 3}개` : ''}`}
                </p>
              )}
            </div>
          </aside>
        </div>
      </form>

      {cropFile && (
        <ImageCropModal
          imageFile={cropFile}
          defaultAspect={16 / 10}
          onCropComplete={(blob, name) => { setCropFile(null); uploadImage(blob, name); }}
          onSkip={(file) => { setCropFile(null); uploadImage(file); }}
          onCancel={() => setCropFile(null)}
        />
      )}
    </>
  );
}
