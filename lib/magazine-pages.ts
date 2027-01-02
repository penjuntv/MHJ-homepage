import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 추가 페이지(article_pages) 저장 — 지우고 다시 넣지 않는다.
 *
 * 예전에는 전부 delete 한 뒤 insert 해서, 중간에 실패하면 페이지가 통째로 사라졌다(2027-01).
 * (article_id, page_number) 가 UNIQUE 라 upsert 한 번으로 덮어쓰고(전부 되거나 전부 안 됨),
 * 그게 성공한 뒤에만 남는 뒤쪽 페이지를 지운다.
 * @returns 실패 사유, 성공이면 null
 */
export async function replaceArticlePages(
  db: Pick<SupabaseClient, 'from'>,
  articleId: number,
  rows: Record<string, unknown>[],
): Promise<string | null> {
  if (rows.length > 0) {
    const numbered = rows.map((r, i) => ({ ...r, article_id: articleId, page_number: i + 1 }));
    const { data, error } = await db.from('article_pages')
      .upsert(numbered, { onConflict: 'article_id,page_number' }).select('id');
    if (error || (data?.length ?? 0) < rows.length) {
      return `추가 페이지가 저장되지 않았습니다. 전에 저장한 페이지는 그대로 있습니다.${error ? ` (${error.message})` : ' 로그인이 풀렸을 수 있습니다.'}`;
    }
  }
  // 화면에 없는 뒤쪽 페이지를 지운다. 화면이 기억하는 쪽 수는 믿지 않는다 — 저장은 됐는데 응답만 끊긴 뒤에는 DB 가 더 길 수 있다.
  const { error } = await db.from('article_pages')
    .delete().eq('article_id', articleId).gt('page_number', rows.length);
  // RLS 로 거부된 delete 는 에러 없이 0행이라, 정말 지워졌는지 읽어서 확인한다.
  const rest = error ? null : await db.from('article_pages')
    .select('id').eq('article_id', articleId).gt('page_number', rows.length);
  const reason = error ?? rest?.error;
  if (reason || rest?.data?.length) {
    return `뺀 페이지가 지워졌는지 확인되지 않았습니다. 다시 저장해 주세요.${reason ? ` (${reason.message})` : ' 로그인이 풀렸을 수 있습니다.'}`;
  }
  return null;
}
