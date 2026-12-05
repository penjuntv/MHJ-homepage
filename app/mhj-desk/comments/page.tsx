'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase-browser';
import { Check, Trash2, MessageCircle, BookOpen, Reply, Send } from 'lucide-react';
import type { Comment } from '@/lib/types';

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return '방금 전';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}일 전`;
  const mo = Math.floor(d / 30);
  return `${mo}개월 전`;
}

/* ══════════════════════════════════════
   타입 정의
══════════════════════════════════════ */
type BlogFilterType = 'Pending' | 'Approved' | 'All';
type MainTab = 'blog' | 'magazine';

interface MagazineComment {
  id: number;
  article_id: number;
  type: string;
  content: string;
  author_name: string;
  created_at: string;
  article?: { title: string; magazine_id: string };
}

/* ══════════════════════════════════════
   공통 스타일
══════════════════════════════════════ */
const filterBtnStyle = (active: boolean): React.CSSProperties => ({
  padding: '10px 24px', borderRadius: 999, border: '1px solid',
  borderColor: active ? '#000' : '#F1F5F9',
  background: active ? '#000' : 'white',
  color: active ? 'white' : '#64748B',
  fontSize: 12, fontWeight: 700, cursor: 'pointer',
});

/* ══════════════════════════════════════
   블로그 댓글 탭
══════════════════════════════════════ */
function BlogCommentsTab() {
  const [filter, setFilter] = useState<BlogFilterType>('Pending');
  const [comments, setComments] = useState<(Comment & { blog?: { title: string; slug: string } })[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [replyTo, setReplyTo] = useState<{ id: number; blogId: number } | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replying, setReplying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('comments')
      .select('*, blog:blog_id(title, slug)')
      .order('created_at', { ascending: false });
    if (filter === 'Pending') q = q.eq('approved', false);
    if (filter === 'Approved') q = q.eq('approved', true);
    const { data } = await q;
    setComments((data ?? []) as (Comment & { blog?: { title: string; slug: string } })[]);
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    load();
    supabase.from('comments').select('*', { count: 'exact', head: true }).eq('approved', false)
      .then(({ count }) => setPendingCount(count ?? 0));
  }, [load, filter]);

  /**
   * 공개 글 페이지는 승인 댓글을 서버 HTML 에 미리 넣고 ISR(600초)로 캐시한다(2026-12-05).
   * 승인·삭제·답글 직후 해당 글 경로를 새로 고쳐야 라이브에 바로 보인다. 실패해도 600초 뒤엔 반영된다.
   */
  async function revalidateBlogs(commentIds: number[]) {
    const slugs = Array.from(new Set(
      comments.filter(c => commentIds.includes(c.id)).map(c => c.blog?.slug).filter((s): s is string => !!s),
    ));
    if (!slugs.length) return;
    try {
      await fetch('/api/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: slugs.map(s => `/blog/${s}`) }),
      });
    } catch {}
  }

  async function approve(id: number) {
    await supabase.from('comments').update({ approved: true }).eq('id', id);
    await revalidateBlogs([id]);
    load();
    setPendingCount(c => Math.max(0, c - 1));
  }

  async function remove(id: number) {
    if (!confirm('이 댓글을 삭제하시겠습니까? 답글도 함께 삭제됩니다.')) return;
    await supabase.from('comments').delete().eq('id', id);
    await revalidateBlogs([id]);
    load();
  }

  async function adminReply() {
    if (!replyTo || !replyContent.trim()) return;
    setReplying(true);
    await supabase.from('comments').insert({
      blog_id: replyTo.blogId,
      parent_id: replyTo.id,
      name: 'Yussi',
      email: 'hello@mhj.nz',
      is_admin: true,
      approved: true,
      content: replyContent.trim(),
    });
    await revalidateBlogs([replyTo.id]); // 답글은 부모 댓글과 같은 글
    setReplyTo(null);
    setReplyContent('');
    setReplying(false);
    load();
  }

  async function bulkApprove() {
    const ids = Array.from(selected);
    if (!ids.length) return;
    await supabase.from('comments').update({ approved: true }).in('id', ids);
    await revalidateBlogs(ids);
    setSelected(new Set());
    load();
  }

  async function bulkDelete() {
    const ids = Array.from(selected);
    if (!ids.length) return;
    if (!confirm(`${ids.length}개 댓글을 삭제하시겠습니까?`)) return;
    await supabase.from('comments').delete().in('id', ids);
    await revalidateBlogs(ids);
    setSelected(new Set());
    load();
  }

  function toggleSelect(id: number) {
    setSelected(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  function toggleAll() {
    if (selected.size === comments.length) setSelected(new Set());
    else setSelected(new Set(comments.map(c => c.id)));
  }

  const FILTERS: BlogFilterType[] = ['Pending', 'Approved', 'All'];

  return (
    <div>
      {/* 미승인 뱃지 + 필터 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 24, alignItems: 'center' }}>
        {FILTERS.map(f => (
          <button key={f} onClick={() => setFilter(f)} style={filterBtnStyle(filter === f)}>
            {f}
            {f === 'Pending' && pendingCount > 0 && (
              <span style={{ marginLeft: 6, background: '#EF4444', color: '#fff', borderRadius: 999, padding: '1px 7px', fontSize: 10, fontWeight: 900 }}>
                {pendingCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* 벌크 액션 */}
      {selected.size > 0 && (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 20px', background: '#EEF2FF', borderRadius: 16, marginBottom: 16 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#4F46E5' }}>{selected.size}개 선택됨</span>
          <button onClick={bulkApprove} style={{ padding: '8px 20px', borderRadius: 999, background: '#10B981', color: 'white', border: 'none', fontSize: 11, fontWeight: 900, letterSpacing: 2, textTransform: 'uppercase', cursor: 'pointer' }}>일괄 승인</button>
          <button onClick={bulkDelete} style={{ padding: '8px 20px', borderRadius: 999, background: '#EF4444', color: 'white', border: 'none', fontSize: 11, fontWeight: 900, letterSpacing: 2, textTransform: 'uppercase', cursor: 'pointer' }}>일괄 삭제</button>
        </div>
      )}

      {loading ? (
        <p style={{ textAlign: 'center', padding: 40, color: '#94A3B8', fontSize: 13 }}>로딩 중...</p>
      ) : comments.length === 0 ? (
        <p style={{ textAlign: 'center', padding: 60, color: '#94A3B8', fontSize: 14 }}>댓글이 없습니다.</p>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, padding: '0 4px' }}>
            <input type="checkbox" checked={selected.size === comments.length && comments.length > 0} onChange={toggleAll} style={{ width: 16, height: 16, cursor: 'pointer' }} />
            <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>전체 선택</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {comments.map(c => (
              <div key={c.id} style={{ background: 'white', borderRadius: 20, padding: '20px 24px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)', opacity: c.approved ? 0.7 : 1 }}>
                <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} style={{ width: 16, height: 16, cursor: 'pointer', flexShrink: 0, marginTop: 4 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {c.blog && (
                      <p
                        onClick={() => window.open(`/blog/${c.blog!.slug}`, '_blank')}
                        style={{ fontSize: 10, fontWeight: 900, letterSpacing: 2, color: '#4F46E5', textTransform: 'uppercase', marginBottom: 6, cursor: 'pointer' }}
                        title="새 탭에서 열기"
                      >
                        ↳ {c.blog.title}
                      </p>
                    )}
                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: 13, fontWeight: 900, color: '#1A1A1A' }}>
                        {c.name}
                        {c.is_admin && <span style={{ marginLeft: 6, fontSize: 11, color: '#64748B', fontWeight: 700 }}>Admin</span>}
                      </span>
                      <span style={{ fontSize: 12, color: '#94A3B8' }}>{c.email}</span>
                      <span style={{ fontSize: 11, color: '#CBD5E1' }}>{timeAgo(c.created_at)}</span>
                      {!c.approved && <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: 2, color: '#F59E0B', textTransform: 'uppercase' }}>미승인</span>}
                    </div>
                    <p style={{ fontSize: 14, color: '#374151', lineHeight: 1.6, margin: 0 }}>{c.content}</p>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    <button onClick={() => setReplyTo(replyTo?.id === c.id ? null : { id: c.id, blogId: c.blog_id })} title="답글" style={{ width: 36, height: 36, borderRadius: 10, background: replyTo?.id === c.id ? '#E0E7FF' : '#F1F5F9', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Reply size={16} color={replyTo?.id === c.id ? '#4F46E5' : '#64748B'} />
                    </button>
                    {!c.approved && (
                      <button onClick={() => approve(c.id)} title="승인" style={{ width: 36, height: 36, borderRadius: 10, background: '#ECFDF5', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Check size={16} color="#10B981" />
                      </button>
                    )}
                    <button onClick={() => remove(c.id)} title="삭제" style={{ width: 36, height: 36, borderRadius: 10, background: '#FEF2F2', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Trash2 size={16} color="#EF4444" />
                    </button>
                  </div>
                </div>
                {/* 관리자 답글 폼 */}
                {replyTo?.id === c.id && (
                  <div style={{ marginTop: 12, marginLeft: 32, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <textarea
                      value={replyContent}
                      onChange={e => setReplyContent(e.target.value)}
                      placeholder="관리자 답글 작성... (Yussi)"
                      rows={2}
                      maxLength={500}
                      style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 13, fontFamily: 'inherit', resize: 'vertical', outline: 'none' }}
                    />
                    <button
                      onClick={adminReply}
                      disabled={replying || !replyContent.trim()}
                      title="답글 보내기"
                      style={{ width: 36, height: 36, borderRadius: 10, background: '#4F46E5', border: 'none', cursor: replyContent.trim() ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: replyContent.trim() ? 1 : 0.5, flexShrink: 0 }}
                    >
                      <Send size={16} color="white" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ══════════════════════════════════════
   매거진 댓글 탭
══════════════════════════════════════ */
interface StatsData {
  totalLikes: number;
  totalComments: number;
  top5: { article_id: number; title: string; likes: number }[];
}

function MagazineCommentsTab() {
  const [comments, setComments] = useState<MagazineComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<StatsData>({ totalLikes: 0, totalComments: 0, top5: [] });

  const loadStats = useCallback(async () => {
    const { data } = await supabase
      .from('article_reactions')
      .select('article_id, type, article:article_id(title)');
    if (!data) return;

    let likes = 0, coms = 0;
    const likeMap: Record<number, { title: string; likes: number }> = {};
    (data as { article_id: number; type: string; article?: { title: string } | { title: string }[] | null }[]).forEach((r) => {
      const articleTitle = Array.isArray(r.article) ? r.article[0]?.title : r.article?.title;
      if (r.type === 'like') {
        likes++;
        if (!likeMap[r.article_id]) likeMap[r.article_id] = { title: articleTitle ?? `#${r.article_id}`, likes: 0 };
        likeMap[r.article_id].likes++;
      } else if (r.type === 'comment') {
        coms++;
      }
    });
    const top5 = Object.entries(likeMap)
      .map(([id, v]) => ({ article_id: Number(id), title: v.title, likes: v.likes }))
      .sort((a, b) => b.likes - a.likes)
      .slice(0, 5);
    setStats({ totalLikes: likes, totalComments: coms, top5 });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('article_reactions')
      .select('*, article:article_id(title, magazine_id)')
      .eq('type', 'comment')
      .order('created_at', { ascending: false });
    setComments((data ?? []) as MagazineComment[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); loadStats(); }, [load, loadStats]);

  async function remove(id: number) {
    if (!confirm('이 댓글을 삭제하시겠습니까?')) return;
    await supabase.from('article_reactions').delete().eq('id', id);
    setComments(prev => prev.filter(c => c.id !== id));
  }

  return (
    <div>
      {/* 통계 카드 */}
      <div style={{ display: 'flex', gap: 16, marginBottom: 32, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 140, background: 'white', borderRadius: 12, padding: '20px 24px', border: '1px solid #F1F5F9' }}>
          <p style={{ fontSize: 10, fontWeight: 900, letterSpacing: 3, color: '#94A3B8', textTransform: 'uppercase', marginBottom: 8 }}>총 좋아요</p>
          <p style={{ fontSize: 32, fontWeight: 900, color: '#1A1A1A', margin: 0, letterSpacing: -1 }}>{stats.totalLikes}</p>
        </div>
        <div style={{ flex: 1, minWidth: 140, background: 'white', borderRadius: 12, padding: '20px 24px', border: '1px solid #F1F5F9' }}>
          <p style={{ fontSize: 10, fontWeight: 900, letterSpacing: 3, color: '#94A3B8', textTransform: 'uppercase', marginBottom: 8 }}>총 댓글</p>
          <p style={{ fontSize: 32, fontWeight: 900, color: '#1A1A1A', margin: 0, letterSpacing: -1 }}>{stats.totalComments}</p>
        </div>
        {stats.top5.length > 0 && (
          <div style={{ flex: 2, minWidth: 240, background: 'white', borderRadius: 12, padding: '20px 24px', border: '1px solid #F1F5F9' }}>
            <p style={{ fontSize: 10, fontWeight: 900, letterSpacing: 3, color: '#94A3B8', textTransform: 'uppercase', marginBottom: 12 }}>좋아요 Top 5</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {stats.top5.map((item, i) => (
                <div key={item.article_id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 11, fontWeight: 900, color: '#CBD5E1', width: 16, textAlign: 'center' }}>{i + 1}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#374151', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</span>
                  <span style={{ fontSize: 12, fontWeight: 900, color: '#1A1A1A' }}>♥ {item.likes}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 댓글 목록 */}
      {loading ? (
        <p style={{ textAlign: 'center', padding: 40, color: '#94A3B8', fontSize: 13 }}>로딩 중...</p>
      ) : comments.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <BookOpen size={32} color="#E2E8F0" style={{ marginBottom: 12 }} />
          <p style={{ color: '#94A3B8', fontSize: 14 }}>매거진 댓글이 없습니다.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {comments.map(c => (
        <div key={c.id} style={{ background: 'white', borderRadius: 20, padding: '20px 24px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)', display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* 기사 출처 */}
            {c.article && (
              <p style={{ fontSize: 10, fontWeight: 900, letterSpacing: 2, color: '#8B7355', textTransform: 'uppercase', marginBottom: 6 }}>
                <span style={{ color: '#C4B8AB', marginRight: 4 }}>매거진</span>
                {c.article.magazine_id && <span style={{ marginRight: 4 }}>{c.article.magazine_id} ·</span>}
                {c.article.title}
              </p>
            )}
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 900, color: '#1A1A1A' }}>{c.author_name || '익명'}</span>
              <span style={{ fontSize: 11, color: '#CBD5E1' }}>{new Date(c.created_at).toLocaleDateString('ko-KR')}</span>
            </div>
            <p style={{ fontSize: 14, color: '#374151', lineHeight: 1.6, margin: 0 }}>{c.content}</p>
          </div>
          <button onClick={() => remove(c.id)} title="삭제" style={{ width: 36, height: 36, borderRadius: 10, background: '#FEF2F2', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Trash2 size={16} color="#EF4444" />
          </button>
        </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════
   메인 페이지
══════════════════════════════════════ */
export default function AdminCommentsPage() {
  const [mainTab, setMainTab] = useState<MainTab>('blog');

  const tabBtn = (active: boolean): React.CSSProperties => ({
    padding: '12px 28px', borderRadius: 999,
    border: '1.5px solid', borderColor: active ? '#000' : '#F1F5F9',
    background: active ? '#000' : 'white',
    color: active ? 'white' : '#64748B',
    fontSize: 13, fontWeight: 800, cursor: 'pointer',
    transition: 'all 0.2s',
  });

  return (
    <div style={{ padding: 48, maxWidth: 900, margin: '0 auto' }}>
      {/* 헤더 */}
      <div style={{ marginBottom: 36 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <MessageCircle size={28} />
          <h1 className="font-display font-black uppercase" style={{ fontSize: 48, letterSpacing: '-2px' }}>
            Comments
          </h1>
        </div>
        <p className="font-black uppercase" style={{ fontSize: 10, letterSpacing: 4, color: '#94A3B8' }}>
          저널 · 매거진 댓글 관리
        </p>
      </div>

      {/* 메인 탭 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 32 }}>
        <button onClick={() => setMainTab('blog')} style={tabBtn(mainTab === 'blog')}>
          📝 저널 댓글
        </button>
        <button onClick={() => setMainTab('magazine')} style={tabBtn(mainTab === 'magazine')}>
          📖 매거진 댓글
        </button>
      </div>

      {mainTab === 'blog' ? <BlogCommentsTab /> : <MagazineCommentsTab />}
    </div>
  );
}
