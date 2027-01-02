'use client';

/** 저널 목록 — 거르기 한 줄 + 글 한 줄씩. docs/specs/desk-journal-2027-01.md */
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Eye, EyeOff, Pin, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase-browser';
import { BLOG_CATEGORIES, CATEGORY_TO_SLUG, type BlogCategory } from '@/lib/constants';
import { deleteFailure, filterPosts, postStatus, type PostStatus } from '@/lib/desk-dashboard';
import BulkCategoryBar, { SelectBox } from './_components/BulkCategoryBar';
import s from '../desk.module.css';

const COLUMNS = 'id, title, slug, category, date, image_url, published, publish_at, view_count, featured';
interface Post {
  id: number; title: string; slug: string; category: BlogCategory; date: string; image_url: string | null;
  published: boolean; publish_at: string | null; view_count: number | null; featured: boolean | null;
}

const STATUSES: { value: PostStatus | ''; label: string }[] = [
  { value: '', label: '전체' }, { value: 'published', label: '발행' },
  { value: 'scheduled', label: '예약' }, { value: 'draft', label: '비공개' },
];

function statusText(p: Post): string {
  const status = postStatus(p);
  if (status === 'draft') return '비공개';
  if (status === 'published') return '발행';
  return `예약 ${new Date(p.publish_at!).toLocaleDateString('ko-KR', { timeZone: 'Pacific/Auckland', month: 'long', day: 'numeric' })}`;
}

/** 바뀐 글을 공개 화면에 바로 반영한다. 실패해도 DB 는 이미 바뀌었으므로 알리기만 한다. */
async function refreshPublic(body: { paths: string[]; derived?: boolean; indexNowUrls?: string[] }) {
  const res = await fetch('/api/revalidate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null);
  if (!res?.ok) toast.warning('저장했지만 공개 화면에 바로 반영하지 못했습니다. 늦게 바뀔 수 있습니다.');
}

function publicPaths(p: Post): string[] {
  const hub = CATEGORY_TO_SLUG[p.category];
  return [`/blog/${p.slug}`, '/', '/blog', `/blog/category/${hub}`];
}

export default function AdminBlogsPage() {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<PostStatus | ''>('');
  const [busy, setBusy] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const lastClickedRef = useRef<number | null>(null); // Shift+클릭 범위 선택의 기준점

  async function load() {
    setFailed(false);
    const { data, error } = await supabase.from('blogs').select(COLUMNS).order('created_at', { ascending: false });
    if (error) setFailed(true); else setPosts((data ?? []) as Post[]);
  }
  useEffect(() => { load(); }, []);

  const visible = useMemo(() => filterPosts(posts ?? [], { search, category, status }), [posts, search, category, status]);
  // 선택은 지금 보이는 글 안에서만 유지한다 — 보이지 않는 글이 몰래 같이 옮겨지지 않게.
  useEffect(() => {
    const ids = new Set(visible.map((p) => p.id));
    setSelected((prev) => ([...prev].every((id) => ids.has(id)) ? prev : new Set([...prev].filter((id) => ids.has(id)))));
  }, [visible]);

  /** DB 가 실제로 바꾼 것을 확인한 뒤에만 화면을 바꾼다. */
  async function update(post: Post, patch: Partial<Post>): Promise<boolean> {
    setBusy(post.id);
    const { data, error } = await supabase.from('blogs').update(patch).eq('id', post.id).select('id');
    setBusy(null);
    if (error || !data?.length) { toast.error('바꾸지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); return false; }
    setPosts((prev) => prev && prev.map((p) => (p.id === post.id ? { ...p, ...patch } : p)));
    return true;
  }

  async function togglePublish(post: Post) {
    const next = { ...post, published: !post.published };
    const after = postStatus(next);
    const ask = after === 'draft' ? '비공개로 바꿀까요? 사이트에서 바로 사라집니다.'
      : after === 'scheduled' ? `${statusText(next)}로 걸어 둘까요?` : '발행할까요? 사이트에 바로 나타납니다.';
    if (!confirm(`「${post.title.trim()}」\n${ask}`)) return;
    if (!await update(post, { published: next.published })) return;
    toast.success(after === 'draft' ? '비공개로 바꿨습니다.' : after === 'scheduled' ? '예약했습니다.' : '발행했습니다.');
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.mhj.nz';
    await refreshPublic({
      paths: publicPaths(post), derived: true,
      ...(after === 'published' ? { indexNowUrls: [`${site}/blog/${post.slug}`] } : {}),
    });
  }

  async function togglePin(post: Post) {
    const featured = !post.featured;
    if (!await update(post, { featured })) return;
    toast.success(featured ? '첫 화면 위쪽에 고정했습니다.' : '첫 화면 고정을 풀었습니다.');
    await refreshPublic({ paths: ['/'] });
  }

  async function remove(post: Post) {
    if (!confirm(`「${post.title.trim()}」\n정말 지울까요? 되돌릴 수 없습니다.`)) return;
    setBusy(post.id);
    const { data, error } = await supabase.from('blogs').delete().eq('id', post.id).select('id');
    setBusy(null);
    if (error || !data?.length) { toast.error(deleteFailure(error)); return; }
    setPosts((prev) => prev && prev.filter((p) => p.id !== post.id));
    toast.success('글을 지웠습니다.');
    if (post.published) await refreshPublic({ paths: publicPaths(post), derived: true });
  }

  const selectedPosts = visible.filter((p) => selected.has(p.id));
  const allSelected = visible.length > 0 && selectedPosts.length === visible.length;
  // Shift+클릭: 마지막으로 누른 글부터 이번 글까지(보이는 순서) 이번 글과 같은 상태로.
  const toggleSelect = (id: number, shiftKey: boolean) => {
    const a = visible.findIndex((p) => p.id === lastClickedRef.current);
    const z = visible.findIndex((p) => p.id === id);
    lastClickedRef.current = id;
    const range = shiftKey && a >= 0 ? visible.slice(Math.min(a, z), Math.max(a, z) + 1).map((p) => p.id) : [id];
    setSelected((prev) => {
      const next = new Set(prev);
      const turnOn = !prev.has(id);
      for (const rid of range) { if (turnOn) next.add(rid); else next.delete(rid); }
      return next;
    });
  };

  const count = (f: { category?: string; status?: PostStatus | '' }) =>
    posts && filterPosts(posts, { search: '', category: '', status: '', ...f }).length;

  return (
    <div className={`${s.page} ${s.pageFixed}`}>
      <header className={s.header}>
        <h1>저널</h1>
        <Link href="/mhj-desk/blogs/new" className={s.primary}>새 저널 쓰기</Link>
      </header>

      {failed && (
        <div className={s.notice} role="alert">
          <strong>저널을 불러오지 못했습니다</strong>
          <button type="button" onClick={load}>다시 불러오기</button>
        </div>
      )}

      <div className={s.filters}>
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="제목으로 찾기" aria-label="제목으로 찾기" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="카테고리">
          <option value="">모든 카테고리</option>
          {BLOG_CATEGORIES.map((c) => <option key={c} value={c}>{c}{posts && ` (${count({ category: c })})`}</option>)}
        </select>
        <div className={s.periods} role="group" aria-label="상태">
          {STATUSES.map((o) => (
            <button key={o.value} type="button" aria-pressed={status === o.value} onClick={() => setStatus(o.value)}>
              {o.label}{posts && <span className={s.count}>{count({ status: o.value })}</span>}
            </button>
          ))}
        </div>
      </div>

      <section className={`${s.card} ${s.panel} ${s.journal}`} aria-label="저널 목록">
        <BulkCategoryBar
          visibleCount={visible.length}
          selectedBlogs={selectedPosts}
          allSelected={allSelected}
          someSelected={selectedPosts.length > 0 && !allSelected}
          onToggleAll={() => setSelected(allSelected ? new Set() : new Set(visible.map((p) => p.id)))}
          onClear={() => setSelected(new Set())}
          onChanged={load}
        />
        {visible.length ? (
          <ul className={s.rows}>
            {visible.map((p) => {
              const title = p.title.trim();
              const off = busy === p.id;
              return (
                <li key={p.id} className={s.row} data-selected={selected.has(p.id) || undefined}>
                  <SelectBox checked={selected.has(p.id)} onChange={(shift) => toggleSelect(p.id, shift)} label={`선택: ${title}`} hitArea />
                  {p.image_url ? <Image src={p.image_url} alt="" width={44} height={33} className={s.thumb} /> : <span className={s.thumb} />}
                  <Link href={`/mhj-desk/blogs/${p.id}/edit`} className={s.title} title={title}>{title}</Link>
                  <div className={s.meta}>
                    <span className={s.category}>{p.category}</span>
                    <span>{p.date.replace(/\.$/, '')}</span>
                    <span className={s.views}>조회 {(p.view_count ?? 0).toLocaleString('ko-KR')}</span>
                    <span className={postStatus(p) === 'published' ? s.live : s.attention}>{statusText(p)}</span>
                  </div>
                  <div className={s.actions}>
                    <button type="button" disabled={off} onClick={() => togglePin(p)} aria-pressed={!!p.featured} aria-label={`첫 화면에 고정: ${title}`} title={p.featured ? '첫 화면 고정 풀기' : '첫 화면에 고정'}>
                      <Pin size={16} fill={p.featured ? 'currentColor' : 'none'} aria-hidden />
                    </button>
                    <button type="button" disabled={off} onClick={() => togglePublish(p)} aria-label={`${p.published ? '비공개로 바꾸기' : '발행하기'}: ${title}`} title={p.published ? '비공개로 바꾸기' : '발행하기'}>
                      {p.published ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
                    </button>
                    <button type="button" disabled={off} onClick={() => remove(p)} aria-label={`지우기: ${title}`} title="지우기">
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={s.empty}>{posts ? (posts.length ? '조건에 맞는 글이 없습니다' : '아직 저널이 없습니다') : failed ? '불러오지 못했습니다' : '불러오는 중'}</p>
        )}
      </section>
    </div>
  );
}
