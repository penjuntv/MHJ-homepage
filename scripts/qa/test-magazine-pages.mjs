#!/usr/bin/env node
// 매거진 추가 페이지 저장 규칙 (2027-01) — lib/magazine-pages.ts
// 실행: node --experimental-strip-types scripts/qa/test-magazine-pages.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { replaceArticlePages } from '../../lib/magazine-pages.ts';

/** article_pages 흉내. deny = RLS 거부(에러 없이 0행), failUpsert/failDelete = 에러 */
function fake(numbers, { failUpsert, failDelete, deny } = {}) {
  const db = { rows: new Map(numbers.map(n => [n, 'old'])), calls: [] };
  db.from = () => ({
    upsert(rows, opt) {
      db.calls.push('upsert');
      assert.equal(opt.onConflict, 'article_id,page_number');
      return { select: async () => {
        if (failUpsert) return { data: null, error: { message: 'boom' } };
        if (deny) return { data: [], error: null };
        rows.forEach(r => db.rows.set(r.page_number, r.content));
        return { data: rows.map(() => ({ id: 1 })), error: null };
      } };
    },
    select: () => ({ eq: () => ({ gt: async (_c, n) => ({
      data: [...db.rows.keys()].filter(k => k > n).map(() => ({ id: 1 })), error: null,
    }) }) }),
    delete() {
      db.calls.push('delete');
      return { eq: () => ({ gt: async (_c, n) => {
        if (failDelete) return { error: { message: 'boom' } };
        if (!deny) [...db.rows.keys()].filter(k => k > n).forEach(k => db.rows.delete(k));
        return { error: null };
      } }) };
    },
  });
  return db;
}
const p = (...c) => c.map(content => ({ content }));

test('덮어쓴 뒤 화면에 없는 쪽만 지운다', async () => {
  for (const [before, next, after] of [
    [[1], p('a', 'b'), [[1, 'a'], [2, 'b']]],
    [[1, 2, 3], p('a'), [[1, 'a']]],
    [[2, 5], p('a', 'b'), [[2, 'b'], [1, 'a']]], // 번호가 비어 있어도
    [[1, 2], [], []],
    [[], [], []],
  ]) {
    const db = fake(before);
    assert.equal(await replaceArticlePages(db, 9, next), null);
    assert.deepEqual([...db.rows], after);
    assert.deepEqual(db.calls, next.length ? ['upsert', 'delete'] : ['delete']);
  }
});
test('저장이 실패하면 옛 페이지가 그대로 남고 지우지 않는다', async () => {
  for (const o of [{ failUpsert: true }, { deny: true }]) {
    const db = fake([1, 2], o);
    assert.match(await replaceArticlePages(db, 9, p('a')), /저장되지 않았습니다/);
    assert.deepEqual([...db.rows], [[1, 'old'], [2, 'old']]);
    assert.deepEqual(db.calls, ['upsert']);
  }
});
test('지우기가 실패하거나 거부되면 알린다', async () => {
  for (const o of [{ failDelete: true }, { deny: true }]) {
    assert.match(await replaceArticlePages(fake([1, 2], o), 9, []), /확인되지 않았습니다/);
  }
});
