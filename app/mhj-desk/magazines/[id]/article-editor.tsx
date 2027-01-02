'use client';

import React, { lazy, Suspense, useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Image as ImageIcon, X } from 'lucide-react';
import SafeImage from '@/components/SafeImage';
import StyleOverridePanel from '@/components/admin/StyleOverridePanel';
import { TEMPLATE_PHOTO_COUNT, type StyleOverrides } from '@/components/magazine/templates/shared';
import type { Article, ArticlePage, DirectoryItem } from '@/lib/types';
import s from '../../blogs/_components/editor.module.css';
import m from './mag.module.css';

const TipTapEditor = lazy(() => import('@/components/TipTapEditor'));

/* 매거진 기사 편집 화면의 칸들 — docs/specs/desk-magazine-2027-01.md. 상태와 저장은 page.tsx 가 쥔다. */

export type ArticleType = 'cover' | 'contents' | 'article';
export type ArticleStatus = 'draft' | 'complete' | 'published';

export type ArticleInput = {
  magazine_id: string;
  title: string;
  author: string;
  date: string;
  image_url: string;
  content: string;
  pdf_url: string;
  article_type: ArticleType;
  sort_order: number;
  template: string;
  article_status: ArticleStatus;
  article_images: string[];
  image_positions: string[];
  style_overrides: StyleOverrides;
  // 2D: 템플릿 전용 입력 필드
  kicker: string;
  subtitle: string;
  sidebar_title: string;
  sidebar_body: string;
  directory_items: DirectoryItem[];
  quote_text: string;
  quote_attribution: string;
};


type TemplateMeta = { key: string; label: string; desc: string; photos: number };
const TEMPLATE_CATEGORIES: { key: string; label: string; templates: TemplateMeta[] }[] = [
  {
    key: 'corner', label: '고정 코너',
    templates: [
      { key: 'mums-note', label: "Mum's Note", desc: '여는 에세이', photos: 1 },
      { key: 'little-notes', label: 'Little Notes', desc: '닫는 인용', photos: 1 },
    ],
  },
  {
    key: 'main', label: '메인 기사',
    templates: [
      { key: 'middle', label: 'Middle', desc: '상단 풀블리드', photos: 1 },
      { key: 'feature-half', label: 'Feature Half', desc: '하단 풀블리드', photos: 1 },
      { key: 'left', label: 'Left', desc: '좌측 이미지 3장', photos: 3 },
      { key: 'right', label: 'Right', desc: '우측 이미지 3장', photos: 3 },
    ],
  },
  {
    key: 'special', label: '그달의 사진',
    templates: [
      { key: 'special', label: 'Special', desc: '9장 그리드', photos: 9 },
    ],
  },
  {
    key: 'research', label: '리서치',
    templates: [
      { key: 'sidebar', label: 'Sidebar', desc: '본문 + 인포블록', photos: 0 },
    ],
  },
  {
    key: 'free', label: '자유 편집',
    templates: [
      { key: 'free', label: 'Free', desc: '사진 없는 에세이', photos: 0 },
    ],
  },
];

/* 평탄화 (label lookup 호환) */
export const TEMPLATE_META: TemplateMeta[] = TEMPLATE_CATEGORIES.flatMap(c => c.templates);

/* Legacy 값 — 드롭다운에서 숨기되 기존 기사가 이 값을 가지면 안내 표시 */
const LEGACY_TEMPLATES = [
  'text-only', 'essay', 'classic', 'split', 'photo-hero', 'photo-essay',
  'story-2', 'cover', 'title-card', 'directory', 'pull-quote',
];

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 14px', borderRadius: '12px',
  border: '1px solid #F1F5F9', background: '#F8FAFC',
  fontSize: '13px', outline: 'none', boxSizing: 'border-box',
  fontFamily: 'inherit', color: '#1A1A1A',
};

const STATUS: [ArticleStatus, string, string][] = [['draft', '초안', '초안'], ['complete', '완료', '완료'], ['published', '발행', '발행됨']];
const NAMES = ['PeNnY', 'Yussi', 'Min', 'Hyun', 'Jin'];
const POSITIONS: [string, string][] = [
  ['center', '가운데 맞춤'], ['top', '위 맞춤'], ['bottom', '아래 맞춤'], ['left', '왼쪽 맞춤'], ['right', '오른쪽 맞춤'],
  ['top left', '왼쪽 위'], ['top right', '오른쪽 위'], ['bottom left', '왼쪽 아래'], ['bottom right', '오른쪽 아래'],
];
const LITTLE = ['little-notes', 'little-note'];
const filled = (a?: (string | null)[] | null) => (a ?? []).filter(Boolean).length;
const hasText = (html?: string | null) => !!html && (/<(img|iframe|hr|div)/i.test(html) || html.replace(/<[^>]*>|&nbsp;/g, '').trim() !== '');
export const templateLabel = (key?: string | null) => TEMPLATE_META.find(t => t.key === key)?.label ?? key ?? '';
export const isEmptyPage = (p: ArticlePage) => !hasText(p.content) && filled(p.images) === 0;

/* ─── 기사 목록 ─── */
export function ArticleList({ articles, selectedId, isNew, pageCounts, reordering, onSelect, onNew, onMove }: {
  articles: Article[];
  selectedId: number | null;
  isNew: boolean;
  pageCounts: Record<number, number>;
  reordering: boolean;
  onSelect: (a: Article) => void;
  onNew: () => void;
  onMove: (id: number, dir: 'up' | 'down') => void;
}) {
  return (
    <section className={`${m.card} ${m.articles}`} aria-label="기사 목록">
      <div className={m.bar}>
        <h2>기사 {articles.length}</h2>
        <button type="button" className={m.link} onClick={onNew}>새 기사</button>
      </div>
      <ul className={m.list}>
        {isNew && <li data-on><span className={m.item}><span className={m.thumb} /><strong>새 기사</strong></span></li>}
        {articles.map((a, i) => {
          const on = !isNew && a.id === selectedId;
          const status = a.article_status ?? 'draft';
          const extra = pageCounts[a.id] ?? 0;
          return (
            <li key={a.id} data-on={on || undefined}>
              <button type="button" className={m.item} aria-current={on || undefined} onClick={() => onSelect(a)}>
                <span className={m.thumb}>
                  {a.image_url && <SafeImage src={a.image_url} alt="" fill sizes="36px" style={{ objectFit: 'cover' }} />}
                </span>
                <span>
                  <strong>{a.title || '제목 없음'}</strong>
                  <small className={status === 'draft' ? m.warn : undefined}>
                    {[a.article_type === 'cover' ? '표지' : a.article_type === 'contents' ? '차례' : '', a.author,
                      STATUS.find(x => x[0] === status)?.[2], extra > 0 ? `${extra + 1}쪽` : ''].filter(Boolean).join(' · ')}
                  </small>
                </span>
              </button>
              {on && (
                <span className={m.move}>
                  <button type="button" className={m.small} aria-label="한 칸 위로" disabled={i === 0 || reordering} onClick={() => onMove(a.id, 'up')}><ChevronUp size={14} /></button>
                  <button type="button" className={m.small} aria-label="한 칸 아래로" disabled={i === articles.length - 1 || reordering} onClick={() => onMove(a.id, 'down')}><ChevronDown size={14} /></button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {articles.length === 0 && !isNew && <p className={m.empty}>아직 기사가 없습니다.</p>}
    </section>
  );
}

const Loading = () => <p className={m.empty}>편집기를 여는 중…</p>;

function Field({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <label>
      <span className={s.label}>{label}</span>
      {children}
      {note && <span className={m.note}>{note}</span>}
    </label>
  );
}

/* ─── 사진 칸 (1쪽과 추가 쪽이 같이 쓴다) ─── */
function Photos({ count, images, positions, captions, uploadingSlot, onUpload, onChange }: {
  count: number;
  images: string[];
  positions: string[];
  captions?: string[];
  uploadingSlot: number | null;
  onUpload: (slot: number) => void;
  onChange: (patch: { images?: string[]; positions?: string[]; captions?: string[] }) => void;
}) {
  const put = (list: string[], i: number, v: string) => { const next = Array.from({ length: Math.max(list.length, i + 1) }, (_, k) => list[k] ?? ''); next[i] = v; return next; };
  if (count === 0) return <p className={m.note}>이 모양에는 사진 칸이 없습니다. 사진을 넣으려면 “모양”에서 다른 지면을 고르세요.</p>;
  return (
    <div className={m.photos}>
      {Array.from({ length: count }, (_, i) => {
        const src = images[i];
        const pos = positions[i] || 'center';
        const up = uploadingSlot === i;
        return (
          <div key={i} className={m.photo}>
            <button type="button" className={m.shot} data-empty={!src || undefined} disabled={up} onClick={() => onUpload(i)} aria-label={`사진 ${i + 1} ${src ? '바꾸기' : '넣기'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {src && <img src={src} alt="" style={{ objectPosition: pos }} />}
              <span>{up ? '올리는 중…' : src ? '바꾸기' : `사진 ${i + 1} 넣기`}</span>
            </button>
            {src && (
              <div className={m.row}>
                <select aria-label={`사진 ${i + 1} 위치`} value={pos} onChange={e => onChange({ positions: put(positions, i, e.target.value) })}>
                  {POSITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <button type="button" className={m.quiet} disabled={uploadingSlot !== null} onClick={() => onChange({ images: put(images, i, '') })}>빼기</button>
              </div>
            )}
            {captions && (
              <input className={s.input} aria-label={`사진 ${i + 1} 설명`} placeholder="사진 설명 (선택)" value={captions[i] ?? ''}
                onChange={e => onChange({ captions: put(captions, i, e.target.value) })} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ─── 지면 모양 고르기 ─── */
function Looks({ value, onPick }: { value: string; onPick: (key: string) => void }) {
  const meta = TEMPLATE_META.find(t => t.key === value);
  return (
    <div>
      <p className={s.label}><span>지면 모양</span><span>{meta ? `${meta.desc} · 사진 ${meta.photos}장` : ''}</span></p>
      {LEGACY_TEMPLATES.includes(value) && <p className={`${m.note} ${m.warn}`} style={{ marginBottom: 8 }}>지금은 옛 모양({value})입니다. 아래에서 새 모양을 고르는 것이 좋습니다.</p>}
      <div className={m.looks}>
        {TEMPLATE_META.map(t => (
          <button key={t.key} type="button" className={m.look} aria-pressed={value === t.key} title={t.desc} onClick={() => onPick(t.key)}>
            <span aria-hidden><TemplateDiagram tplKey={t.key} /></span>{t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export type EditTab = 'write' | 'photo' | 'look';
/** stale = 글자 크기 등이 바뀐 뒤 아직 다시 재지 않은 쪽 */
export type Clip = { px: number; sample: string; stale?: boolean };
export const clipText = (c?: Clip) => (c && c.px > 0 ? `글이 지면을 약 ${c.px}px 넘어 잘립니다` : '');

/* ─── 편집 칸 ─── */
export function EditPane(props: {
  inert: boolean;
  articleKey: string;
  form: ArticleInput;
  setForm: (patch: Partial<ArticleInput>) => void;
  isNew: boolean;
  pages: ArticlePage[];
  setPages: React.Dispatch<React.SetStateAction<ArticlePage[]>>;
  /** null = 1쪽(기사 본문), 0 부터 = 추가 쪽 */
  page: number | null;
  setPage: (p: number | null) => void;
  /** 쪽 순서가 바뀌면 편집기를 새로 띄우고 넘침 기록을 비운다 */
  onPagesMoved: () => void;
  tab: EditTab;
  setTab: (t: EditTab) => void;
  clips: Record<string, Clip>;
  uploading: boolean;
  uploadingContent: boolean;
  uploadingSlot: number | null;
  onSlotUpload: (slot: number) => void;
  onContentUpload: () => void;
  onContentDelete: () => void;
  onDelete: () => void;
}) {
  const { form, setForm, pages, setPages, page, setPage, tab, isNew } = props;
  const extra = page !== null ? pages[page] : undefined;
  const template = extra ? extra.template : form.template;
  const count = TEMPLATE_PHOTO_COUNT[template] ?? 0;
  const images = (extra ? extra.images : form.article_images) ?? [];
  const patchPage = (patch: Partial<ArticlePage>) => setPages(ps => ps.map((p, i) => (i === page ? { ...p, ...patch } : p)));
  const authors = form.author.split(',').map(x => x.trim()).filter(Boolean);
  const setAuthors = (list: string[]) => setForm({ author: list.join(', ') });
  const fixedTitle = form.template === 'mums-note' ? "Mum's Note" : LITTLE.includes(form.template) ? 'Little Notes' : null;
  const clip = clipText(props.clips[page ?? 'main']);

  /* 저자 고르기 창은 바깥을 누르면 닫는다 — 아래 탭을 가린다 */
  const authorBox = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => { if (authorBox.current && !authorBox.current.contains(e.target as Node)) authorBox.current.open = false; };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  function movePage(to: number) {
    if (page === null || to < 0 || to >= pages.length) return;
    setPages(ps => { const next = [...ps]; [next[page], next[to]] = [next[to], next[page]]; return next; });
    props.onPagesMoved();
    setPage(to);
  }
  function removePage() {
    if (page === null || !extra) return;
    if (!isEmptyPage(extra) && !window.confirm(`${page + 2}쪽의 글과 사진을 뺄까요?\n저장을 눌러야 사이트에서도 빠집니다.`)) return;
    setPages(ps => ps.filter((_, i) => i !== page));
    props.onPagesMoved();
    setPage(page > 0 ? page - 1 : null);
  }
  function pickTemplate(key: string) {
    if (extra) { patchPage({ template: key }); return; }
    // 고정 코너는 제목이 정해져 있다
    setForm({ template: key, ...(key === 'mums-note' ? { title: "Mum's Note" } : key === 'little-notes' ? { title: 'Little Notes' } : {}) });
  }

  const editor = (content: string, onChange: (html: string) => void, placeholder: string) => (
    <div className={m.body}>
      <Suspense fallback={<Loading />}>
        <TipTapEditor key={`${props.articleKey}:${page ?? 'main'}`} fill content={content} onChange={onChange} placeholder={placeholder} />
      </Suspense>
    </div>
  );

  return (
    <section className={`${m.card} ${m.edit}`} aria-label="기사 편집" inert={props.inert}>
      <div className={m.pages} role="group" aria-label="쪽 고르기">
        <button type="button" aria-pressed={page === null} data-clip={props.clips.main?.px > 0 || undefined} onClick={() => setPage(null)}>1쪽</button>
        {pages.map((p, i) => {
          const empty = isEmptyPage(p);
          return (
            <button key={i} type="button" aria-pressed={page === i} data-empty={empty || undefined} data-clip={props.clips[i]?.px > 0 || undefined} onClick={() => setPage(i)}>
              {i + 2}쪽{empty ? ' 빔' : ''}
            </button>
          );
        })}
        <button type="button" aria-label="쪽 더하기" disabled={isNew} title={isNew ? '기사를 먼저 저장하면 쪽을 더할 수 있습니다' : '쪽 더하기'}
          onClick={() => { setPages(ps => [...ps, { article_id: 0, page_number: ps.length + 1, template: 'free', content: '', images: [], captions: [] }]); setPage(pages.length); }}>+</button>
      </div>

      {extra ? (
        <div className={m.bar}>
          <h2>{(page ?? 0) + 2}쪽</h2>
          <span style={{ display: 'flex', gap: 16 }}>
            <button type="button" className={m.quiet} disabled={page === 0 || props.uploading} onClick={() => movePage((page ?? 0) - 1)}>앞으로</button>
            <button type="button" className={m.quiet} disabled={page === pages.length - 1 || props.uploading} onClick={() => movePage((page ?? 0) + 1)}>뒤로</button>
            <button type="button" className={m.quiet} disabled={props.uploading} onClick={removePage}>이 쪽 빼기</button>
          </span>
        </div>
      ) : (
        <div style={{ flex: 'none' }}>
          {fixedTitle
            ? <p className={m.title} title="이 모양은 제목이 정해져 있습니다">{fixedTitle}</p>
            : <input id="mag-title" className={m.title} aria-label="제목" placeholder="제목" value={form.title} onChange={e => setForm({ title: e.target.value })} />}
          <div className={m.by}>
            <details ref={authorBox}>
              <summary>저자 <b>{form.author || '고르기'}</b></summary>
              <div className={m.names}>
                {[...NAMES, ...authors.filter(a => !NAMES.includes(a))].map(n => (
                  <button key={n} type="button" aria-pressed={authors.includes(n)}
                    onClick={() => setAuthors(authors.includes(n) ? authors.filter(a => a !== n) : [...authors, n])}>{n}</button>
                ))}
                <input className={s.input} aria-label="다른 이름" placeholder="다른 이름을 적고 Enter" onKeyDown={e => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  const v = e.currentTarget.value.trim();
                  if (v && !authors.includes(v)) setAuthors([...authors, v]);
                  e.currentTarget.value = '';
                }} />
              </div>
            </details>
            <input className={m.date} aria-label="날짜" value={form.date} onChange={e => setForm({ date: e.target.value })} />
          </div>
        </div>
      )}

      <div className={m.tabs} role="group" aria-label="편집할 내용">
        <button type="button" aria-pressed={tab === 'write'} onClick={() => props.setTab('write')}>글</button>
        <button type="button" aria-pressed={tab === 'photo'} onClick={() => props.setTab('photo')}>사진{count > 0 ? ` ${Math.min(filled(images.slice(0, count)), count)}/${count}` : ''}</button>
        <button type="button" aria-pressed={tab === 'look'} onClick={() => props.setTab('look')}>모양</button>
      </div>

      <div className={m.pane} hidden={tab !== 'write'}>
        {extra ? editor(extra.content, html => patchPage({ content: html }), '이 쪽의 글을 쓰세요') : (
          <>
            {(form.template === 'title-card' || form.template === 'photo-hero') && (
              <div className={m.pad}>
                <Field label="제목 위 작은 글 (Kicker)"><input className={s.input} value={form.kicker} placeholder="Feature / Essay / Story" onChange={e => setForm({ kicker: e.target.value })} /></Field>
                <Field label="소제목 (Subtitle)" note="비우면 본문 첫 문단이 들어갑니다."><textarea className={s.input} rows={2} value={form.subtitle} onChange={e => setForm({ subtitle: e.target.value })} /></Field>
              </div>
            )}
            {form.template === 'directory' && (
              <div className={m.pad}><DirectoryItemsEditor items={form.directory_items} onChange={next => setForm({ directory_items: next })} accentColor="#3E5F4A" /></div>
            )}
            {(form.template === 'pull-quote' || LITTLE.includes(form.template)) && (
              <div className={m.pad}>
                <Field label="인용구"><textarea className={s.input} rows={5} value={form.quote_text} placeholder="인용할 문장을 적으세요" onChange={e => setForm({ quote_text: e.target.value })} /></Field>
                <Field label="서명" note="비우면 저자 이름이 들어갑니다."><input className={s.input} value={form.quote_attribution} placeholder="예: Min (7세)" onChange={e => setForm({ quote_attribution: e.target.value })} /></Field>
              </div>
            )}
            {!LITTLE.includes(form.template) && editor(form.content, html => setForm({ content: html }), '여기에 글을 쓰세요')}
            {/* left/right 도 사진 아래에 정보 상자를 갖는다 — 영업시간·준비물을 본문에서 빼 넘침을 막는다 */}
            {['sidebar', 'left', 'right'].includes(form.template) && (
              <details key={`${props.articleKey}:info`} className={m.fold} open={form.template === 'sidebar' || hasText(form.sidebar_body) || !!form.sidebar_title || undefined}>
                <summary>정보 상자 <span>{hasText(form.sidebar_body) || form.sidebar_title ? '있음' : '비워 두면 나오지 않습니다'}</span></summary>
                <div className={m.pad} style={{ paddingTop: 0 }}>
                  <Field label="상자 제목"><input className={s.input} value={form.sidebar_title} placeholder="참고 / Tips" onChange={e => setForm({ sidebar_title: e.target.value })} /></Field>
                  <div className={m.inner}>
                    <Suspense fallback={<Loading />}>
                      <TipTapEditor key={`${props.articleKey}:sidebar`} fill content={form.sidebar_body} onChange={html => setForm({ sidebar_body: html })} placeholder="영업시간, 준비물, 링크" />
                    </Suspense>
                  </div>
                </div>
              </details>
            )}
          </>
        )}
      </div>

      <div className={m.pane} hidden={tab !== 'photo'}>
        <div className={m.pad}>
          {template === 'special' && <p className={m.note}>9장을 권합니다. 모자라면 빈 칸으로 나옵니다.</p>}
          <Photos
            count={count} images={images} uploadingSlot={props.uploadingSlot} onUpload={props.onSlotUpload}
            positions={(extra ? extra.image_positions : form.image_positions) ?? []}
            captions={extra ? extra.captions ?? [] : undefined}
            onChange={p => (extra
              ? patchPage({ ...(p.images && { images: p.images }), ...(p.positions && { image_positions: p.positions }), ...(p.captions && { captions: p.captions }) })
              : setForm({ ...(p.images && { article_images: p.images }), ...(p.positions && { image_positions: p.positions }) }))}
          />
        </div>
      </div>

      <div className={m.pane} hidden={tab !== 'look'}>
        <div className={m.pad}>
          <Looks value={template} onPick={pickTemplate} />
          {extra && <p className={m.note}>글자 크기와 간격은 1쪽에서 정하면 모든 쪽에 같이 적용됩니다.</p>}
        </div>
        {!extra && (
          <>
            <StyleOverridePanel value={form.style_overrides ?? {}} onChange={so => setForm({ style_overrides: so })} />
            <details className={m.fold}>
              <summary>지면 파일 (이미지 / PDF) <span>{form.pdf_url ? '있음' : '없음'}</span></summary>
              <div className={m.pad} style={{ paddingTop: 0 }}>
                {form.pdf_url && <p className={m.note} style={{ overflowWrap: 'anywhere' }}>{form.pdf_url.split('/').pop()}</p>}
                <div style={{ display: 'flex', gap: 16 }}>
                  <button type="button" className={m.link} disabled={props.uploadingContent} onClick={props.onContentUpload}>{props.uploadingContent ? '올리는 중…' : form.pdf_url ? '바꾸기' : '파일 올리기'}</button>
                  {form.pdf_url && <button type="button" className={m.quiet} onClick={props.onContentDelete}>파일 지우기</button>}
                </div>
              </div>
            </details>
          </>
        )}
      </div>

      <div className={m.foot}>
        {clip && <p className={`${m.footClip} ${m.warn}`}>{clip}</p>}
        <div className={m.seg} role="group" aria-label="기사 상태">
          {STATUS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={form.article_status === key} onClick={() => setForm({ article_status: key })}>{label}</button>
          ))}
        </div>
        <button type="button" className={m.quiet} onClick={props.onDelete}>{isNew ? '새 기사 취소' : '기사 지우기'}</button>
      </div>
    </section>
  );
}

/* ─── 지면 모양 그림 ─── */
function TemplateDiagram({ tplKey }: { tplKey: string }) {
  const photo = (label: string, radius = '2px') => (
    <div style={{ background: '#CFC3B4', borderRadius: radius, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2px', width: '100%', height: '100%' }}>
      <ImageIcon size={10} color="#5F5546" strokeWidth={2} />
      <span style={{ fontSize: '7px', fontWeight: 900, color: '#5F5546', lineHeight: 1 }}>{label}</span>
    </div>
  );
  const line = (w: string, h = '2px', bg = '#E5E7EB') => (
    <div style={{ height: h, background: bg, borderRadius: '1px', width: w, flexShrink: 0 }} />
  );
  const style: React.CSSProperties = { display: 'flex', height: '100%', padding: '5px', boxSizing: 'border-box' };

  if (tplKey === 'photo-hero') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px' }}>
      <div style={{ flex: 3, width: '100%' }}>{photo('A', '3px')}</div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center' }}>
        {line('75%', '3px', '#D1D5DB')}{line('90%')}{line('65%')}
      </div>
    </div>
  );
  if (tplKey === 'classic') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {line('70%', '3px', '#D1D5DB')}{line('90%')}{line('55%')}
      </div>
      <div style={{ flex: 1, width: '100%' }}>{photo('A', '3px')}</div>
    </div>
  );
  if (tplKey === 'photo-essay') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px' }}>
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: '3px' }}>
        {['A', 'B', 'C', 'D'].map(l => <div key={l} style={{ minHeight: 0 }}>{photo(l)}</div>)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {line('80%')}{line('60%')}
      </div>
    </div>
  );
  if (tplKey === 'story-2') return (
    <div style={{ ...style, flexDirection: 'row', gap: '5px' }}>
      <div style={{ width: '25%' }}>{photo('A', '3px')}</div>
      <div style={{ width: '25%' }}>{photo('B', '3px')}</div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center' }}>
        {line('90%', '3px', '#D1D5DB')}{line('80%')}{line('85%')}{line('70%')}
      </div>
    </div>
  );
  if (tplKey === 'text-only') return (
    <div style={{ ...style, flexDirection: 'column', gap: '3px', justifyContent: 'center' }}>
      {line('45%', '2px', '#9CA3AF')}
      {line('85%', '3px', '#D1D5DB')}
      {line('90%')}{line('80%')}{line('90%')}{line('75%')}{line('85%')}
    </div>
  );
  if (tplKey === 'cover') return (
    <div style={{ ...style, padding: 0, position: 'relative' }}>
      <div style={{ position: 'absolute', inset: 0, background: '#CFC3B4', borderRadius: '2px' }} />
      <div style={{ position: 'absolute', top: '6px', left: '7px', fontSize: '9px', fontWeight: 900, color: 'white', letterSpacing: '1px' }}>MHJ</div>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.7), transparent 55%)', borderRadius: '2px' }} />
      <div style={{ position: 'absolute', left: '7px', right: '7px', bottom: '6px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {line('70%', '4px', 'rgba(255,255,255,0.9)')}
        {line('50%', '2px', 'rgba(255,255,255,0.6)')}
      </div>
    </div>
  );
  if (tplKey === 'title-card') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px', justifyContent: 'center', alignItems: 'center' }}>
      {line('30%', '2px', '#D1D5DB')}
      <div style={{ height: '3px' }} />
      {line('60%', '4px', '#CFC3B4')}
      {line('70%', '4px', '#CFC3B4')}
      <div style={{ height: '2px' }} />
      {line('55%', '2px', '#D1D5DB')}
      <div style={{ width: '12px', height: '1px', background: '#9CA3AF', margin: '3px 0' }} />
      {line('25%', '2px', '#D1D5DB')}
    </div>
  );
  if (tplKey === 'sidebar') return (
    <div style={{ ...style, flexDirection: 'row', gap: '4px' }}>
      <div style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center' }}>
        {line('80%', '3px', '#D1D5DB')}
        {line('95%')}{line('85%')}{line('90%')}{line('70%')}
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center', background: '#F3F1EC', borderLeft: '2px solid #9CA3AF', padding: '3px' }}>
        {line('70%', '2px', '#9CA3AF')}
        {line('90%')}{line('75%')}{line('85%')}
      </div>
    </div>
  );
  if (tplKey === 'directory') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px' }}>
      {line('40%', '3px', '#CFC3B4')}
      {line('25%', '1px', '#9CA3AF')}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' }}>
        {[0, 1, 2].map(i => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
            <div style={{ fontSize: '8px', color: '#9CA3AF', fontStyle: 'italic', fontWeight: 900 }}>0{i + 1}</div>
            {line('90%', '2px', '#CFC3B4')}
            {line('70%', '1px', '#D1D5DB')}
          </div>
        ))}
      </div>
    </div>
  );
  if (tplKey === 'pull-quote') return (
    <div style={{ ...style, flexDirection: 'column', gap: '3px', justifyContent: 'center', alignItems: 'center', position: 'relative' }}>
      <span style={{ position: 'absolute', top: '4px', left: '10px', fontFamily: '"Playfair Display", "Noto Sans KR", serif', fontStyle: 'italic', fontSize: '28px', color: '#9CA3AF', opacity: 0.4, lineHeight: 1 }}>“</span>
      {line('70%', '4px', '#CFC3B4')}
      {line('85%', '4px', '#CFC3B4')}
      {line('55%', '4px', '#CFC3B4')}
      <div style={{ height: '4px' }} />
      {line('25%', '2px', '#9CA3AF')}
    </div>
  );
  if (tplKey === 'mums-note') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px', alignItems: 'center' }}>
      {/* 타이틀 + 구분선 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', width: '100%', alignItems: 'center' }}>
        {line('55%', '3px', '#CFC3B4')}
        {line('100%', '1px', '#E5E7EB')}
      </div>
      {/* 오너먼트 원 */}
      <div style={{ width: '22%', aspectRatio: '1 / 1', borderRadius: '50%', border: '1px solid #9CA3AF', margin: '1px 0' }} />
      {/* 본문 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', width: '100%', alignItems: 'center' }}>
        {line('90%')}{line('85%')}{line('92%')}{line('65%')}
      </div>
      {/* 하단 구분선 */}
      {line('100%', '1px', '#E5E7EB')}
    </div>
  );
  if (tplKey === 'little-notes' || tplKey === 'little-note') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px', alignItems: 'center' }}>
      {/* 타이틀 + 구분선 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', width: '100%', alignItems: 'center' }}>
        {line('55%', '3px', '#CFC3B4')}
        {line('100%', '1px', '#E5E7EB')}
      </div>
      {/* 이미지 */}
      <div style={{ width: '38%', aspectRatio: '4 / 5' }}>{photo('A', '2px')}</div>
      {/* 따옴표 + 인용 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', width: '100%', alignItems: 'center', position: 'relative' }}>
        <span style={{ fontFamily: '"Playfair Display", "Noto Sans KR", serif', fontStyle: 'italic', fontSize: '14px', color: '#9CA3AF', opacity: 0.5, lineHeight: 0.5 }}>“</span>
        {line('75%', '2px', '#CFC3B4')}
        {line('55%', '2px', '#CFC3B4')}
      </div>
      {/* 하단 구분선 */}
      {line('100%', '1px', '#E5E7EB')}
    </div>
  );
  if (tplKey === 'middle') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px' }}>
      <div style={{ flex: 1.2, width: '100%' }}>{photo('A', '2px')}</div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center' }}>
        {line('70%', '3px', '#D1D5DB')}{line('90%')}{line('80%')}{line('85%')}
      </div>
    </div>
  );
  if (tplKey === 'feature-half') return (
    <div style={{ ...style, flexDirection: 'column', gap: '4px' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center' }}>
        {line('70%', '3px', '#D1D5DB')}{line('90%')}{line('80%')}{line('85%')}
      </div>
      <div style={{ flex: 1.2, width: '100%' }}>{photo('A', '2px')}</div>
    </div>
  );
  if (tplKey === 'left') return (
    <div style={{ ...style, flexDirection: 'row', gap: '4px' }}>
      <div style={{ width: '42%', display: 'flex', flexDirection: 'column', gap: '3px' }}>
        <div style={{ flex: 1 }}>{photo('A', '2px')}</div>
        <div style={{ flex: 1 }}>{photo('B', '2px')}</div>
        <div style={{ flex: 1 }}>{photo('C', '2px')}</div>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center' }}>
        {line('90%', '3px', '#D1D5DB')}{line('85%')}{line('90%')}{line('70%')}
      </div>
    </div>
  );
  if (tplKey === 'right') return (
    <div style={{ ...style, flexDirection: 'row', gap: '4px' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center' }}>
        {line('90%', '3px', '#D1D5DB')}{line('85%')}{line('90%')}{line('70%')}
      </div>
      <div style={{ width: '42%', display: 'flex', flexDirection: 'column', gap: '3px' }}>
        <div style={{ flex: 1 }}>{photo('A', '2px')}</div>
        <div style={{ flex: 1 }}>{photo('B', '2px')}</div>
        <div style={{ flex: 1 }}>{photo('C', '2px')}</div>
      </div>
    </div>
  );
  if (tplKey === 'special') return (
    <div style={{ ...style, padding: '3px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(3, 1fr)', gap: '2px', width: '100%', height: '100%' }}>
        {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map(l => (
          <div key={l} style={{ minHeight: 0 }}>{photo(l, '1px')}</div>
        ))}
      </div>
    </div>
  );
  if (tplKey === 'free') return (
    <div style={{ ...style, flexDirection: 'column', gap: '3px', justifyContent: 'center' }}>
      {line('45%', '2px', '#9CA3AF')}
      {line('85%', '3px', '#D1D5DB')}
      {line('90%')}{line('80%')}{line('90%')}{line('75%')}{line('85%')}
    </div>
  );
  /* split */
  return (
    <div style={{ ...style, flexDirection: 'row', gap: '5px' }}>
      <div style={{ width: '45%' }}>{photo('A', '3px')}</div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', justifyContent: 'center' }}>
        {line('90%', '3px', '#D1D5DB')}{line('80%')}{line('85%')}{line('70%')}
      </div>
    </div>
  );
}
/* ─── 차례 항목 ─── */
function DirectoryItemsEditor({
  items, onChange, accentColor = '#8A6B4F',
}: {
  items: DirectoryItem[];
  onChange: (next: DirectoryItem[]) => void;
  accentColor?: string;
}) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const patch = (idx: number, delta: Partial<DirectoryItem>) => {
    onChange(items.map((it, i) => (i === idx ? { ...it, ...delta } : it)));
  };
  const remove = (idx: number) => onChange(items.filter((_, i) => i !== idx));
  const move = (idx: number, dir: 'up' | 'down') => {
    const swap = dir === 'up' ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= items.length) return;
    const next = [...items];
    [next[idx], next[swap]] = [next[swap], next[idx]];
    onChange(next);
  };
  const add = () => onChange([...items, { number: pad(items.length + 1), title: '' }]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {items.length === 0 && (
        <p style={{ fontSize: '11px', color: '#94A3B8', textAlign: 'center', padding: '14px 8px', margin: 0, fontStyle: 'italic' }}>
          목차 항목이 없습니다. 아래 버튼으로 추가하세요.
        </p>
      )}
      {items.map((item, i) => (
        <div
          key={i}
          style={{
            border: '1px solid #F1F5F9',
            borderRadius: '10px',
            padding: '10px',
            background: '#FAFAF9',
            display: 'flex', flexDirection: 'column', gap: '6px',
          }}
        >
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input
              value={item.number ?? ''}
              onChange={e => patch(i, { number: e.target.value })}
              placeholder={pad(i + 1)}
              style={{ ...inputStyle, width: '60px', textAlign: 'center', padding: '7px 8px', fontSize: '12px' }}
              aria-label="항목 번호"
            />
            <input
              type="number"
              value={item.page ?? ''}
              onChange={e => patch(i, { page: e.target.value ? Number(e.target.value) : undefined })}
              placeholder="p."
              style={{ ...inputStyle, width: '70px', textAlign: 'center', padding: '7px 8px', fontSize: '12px' }}
              aria-label="페이지 번호"
            />
            <div style={{ flex: 1 }} />
            <button
              type="button"
              onClick={() => move(i, 'up')}
              disabled={i === 0}
              style={{ padding: '5px', background: 'white', border: '1px solid #F1F5F9', borderRadius: '6px', cursor: i === 0 ? 'default' : 'pointer', opacity: i === 0 ? 0.3 : 1, display: 'flex', color: '#64748B' }}
              aria-label="위로 이동"
            >
              <ChevronUp size={12} />
            </button>
            <button
              type="button"
              onClick={() => move(i, 'down')}
              disabled={i === items.length - 1}
              style={{ padding: '5px', background: 'white', border: '1px solid #F1F5F9', borderRadius: '6px', cursor: i === items.length - 1 ? 'default' : 'pointer', opacity: i === items.length - 1 ? 0.3 : 1, display: 'flex', color: '#64748B' }}
              aria-label="아래로 이동"
            >
              <ChevronDown size={12} />
            </button>
            <button
              type="button"
              onClick={() => remove(i)}
              style={{ padding: '5px', background: '#FEF2F2', border: '1px solid #FEE2E2', borderRadius: '6px', cursor: 'pointer', color: '#EF4444', display: 'flex' }}
              aria-label="항목 삭제"
            >
              <X size={12} />
            </button>
          </div>
          <input
            value={item.title}
            onChange={e => patch(i, { title: e.target.value })}
            placeholder="항목 제목"
            style={inputStyle}
          />
          <textarea
            value={item.description ?? ''}
            onChange={e => patch(i, { description: e.target.value })}
            placeholder="설명 (선택)"
            rows={2}
            style={{ ...inputStyle, resize: 'vertical' }}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={add}
        style={{
          padding: '10px',
          background: 'white',
          border: `1.5px dashed ${accentColor}`,
          borderRadius: '10px',
          color: accentColor,
          fontSize: '11px',
          fontWeight: 800,
          letterSpacing: '1.5px',
          textTransform: 'uppercase',
          cursor: 'pointer',
        }}
      >
        + 항목 추가
      </button>
    </div>
  );
}
