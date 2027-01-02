'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase-browser';
import type { Blog } from '@/lib/types';
import BlogForm from '../../_components/BlogForm';

export default function EditBlogPage() {
  const { id } = useParams<{ id: string }>();
  const [blog, setBlog] = useState<Blog | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    supabase
      .from('blogs')
      .select('*')
      .eq('id', Number(id))
      .maybeSingle()
      .then(({ data, error }) => { setFailed(!!error); setBlog(data ?? null); });
  }, [id]);

  // 불러오지 못한 것과 없는 글은 다르다 — 잠깐의 오류를 "글이 사라졌다" 로 읽지 않게.
  if (!blog) return (
    <p role="status" style={{ padding: 32 }}>
      {blog === undefined ? '글을 불러오는 중…' : failed ? '글을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.' : '이 글을 찾을 수 없습니다.'}
    </p>
  );

  return <BlogForm initial={blog} />;
}
