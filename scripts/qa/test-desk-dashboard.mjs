#!/usr/bin/env node
// 관리자 대시보드 계산 규칙 (2027-01-02) — lib/desk-dashboard.ts
//   node --experimental-strip-types scripts/qa/test-desk-dashboard.mjs
import assert from 'node:assert/strict';
import { groupSources, splitDaily, hasPreviousPeriod, buildTodos, niceMax, nzToday, listSources, totalOf, otherPages, formatDuration, isSitePath, postStatus, filterPosts, deleteFailure } from '../../lib/desk-dashboard.ts';

const tests = {
  '저널 상태: 비공개 · 예약(공개 시각이 아직) · 발행'() {
    const now = new Date('2027-01-02T00:00:00Z');
    const st = (published, publish_at) => postStatus({ published, publish_at }, now);
    assert.deepEqual([st(false, null), st(null, null), st(false, '2027-02-01T00:00:00Z'), st(true, '2027-02-01T00:00:00Z'), st(true, '2026-12-01T00:00:00Z'), st(true, null)],
      ['draft', 'draft', 'draft', 'scheduled', 'published', 'published']);
  },
  '저널 거르기: 제목 일부 · 카테고리 · 상태를 함께 건다'() {
    const now = new Date('2027-01-02T00:00:00Z');
    const posts = [
      { title: "[Y6] Hyun's Graduation ", category: 'School Log', published: true, publish_at: null },
      { title: 'Library 100% Tour', category: 'Local Guide', published: false, publish_at: null },
      { title: '도서관 나들이', category: 'Local Guide', published: true, publish_at: '2027-03-01T00:00:00Z' },
    ];
    const ids = (f) => filterPosts(posts, { search: '', category: '', status: '', ...f }, now).map(p => posts.indexOf(p));
    assert.deepEqual(ids({}), [0, 1, 2]);
    assert.deepEqual(ids({ search: '  GRAD ' }), [0]);
    assert.deepEqual(ids({ search: '%' }), [1]);
    assert.deepEqual(ids({ search: '도서관'.normalize('NFD') }), [2]);
    assert.deepEqual(ids({ category: 'Local Guide', status: 'draft' }), [1]);
    assert.deepEqual(ids({ status: 'scheduled' }), [2]);
  },
  '삭제 실패: 댓글이 물린 글은 이유를 알려 준다'() {
    assert.match(deleteFailure({ code: '23503' }), /비공개/);
    assert.match(deleteFailure(null), /다시 시도/);
  },
  '유입원 목록: 같은 곳은 합치고 내부 이동은 뺀다 · 사라진 곳도 이전 값과 함께 남는다'() {
    const cur = [
      { source: 'google', medium: 'organic', sessions: 47 }, { source: 'newsletter', medium: 'email', sessions: 20 },
      { source: 'newsletter', medium: 'referral', sessions: 1 }, { source: 'internal', medium: 'internal', sessions: 1 },
    ];
    const both = [
      { source: 'google', medium: 'organic', sessions: 84 }, { source: 'newsletter', medium: 'email', sessions: 41 },
      { source: 'instagram', medium: 'social', sessions: 6 },
    ];
    assert.deepEqual(listSources(cur, both).map(x => [x.key, x.label, x.current, x.previous]),
      [['google', 'Google', 47, 37], ['newsletter', '뉴스레터', 21, 20], ['instagram', 'Instagram', 0, 6]]);
    assert.deepEqual(listSources([{ source: 'vercel.com', medium: 'referral', sessions: '2' }], null).map(x => [x.label, x.current, x.previous]), [['vercel.com', 2, null]]);
    assert.equal(listSources([{ source: 'constructor', medium: 'referral', sessions: 1 }], null)[0].label, 'constructor');
  },
  '합계 비교: 이전 = 두 배 기간 − 이번, 기록 없으면 null, 음수 없음'() {
    assert.deepEqual(totalOf([{ n: 3 }, { n: '4' }], [{ n: 10 }], r => r.n), { current: 7, previous: 3 });
    assert.deepEqual(totalOf([{ n: 3 }], null, r => r.n), { current: 3, previous: null });
    assert.deepEqual(totalOf([{ n: 3 }], [{ n: 2 }], r => r.n), { current: 3, previous: 0 });
  },
  '글 말고 다른 페이지: 글 표에 나오는 글만 뺀다 · 카테고리·태그·지워진 글은 남는다'() {
    const rows = ['/', '/blog/a-post', '/blog', '/blog/tag/x', '/blog/category/home-learning', '/blog/deleted', '/about'].map(path => ({ path }));
    assert.deepEqual(otherPages(rows, ['a-post', 'tag']).map(r => r.path), ['/', '/blog', '/blog/tag/x', '/blog/category/home-learning', '/blog/deleted', '/about']);
  },
  '사이트 안 경로만 링크로 만든다 (path 는 공개 API 가 받은 값이다)'() {
    for (const ok of ['/', '/about', '/blog/tag/x?a=1']) assert.ok(isSitePath(ok), ok);
    for (const bad of ['//evil.example', '/\\evil.example', '/\t/evil.example', 'javascript:alert(1)', 'https://evil.example', 'about', '']) assert.ok(!isSitePath(bad), JSON.stringify(bad));
  },
  '체류 시간: 기록이 없으면 대시'() {
    assert.deepEqual([null, 0, 900, 32399, 60000, 80586, 119700].map(formatDuration), ['—', '—', '—', '32초', '1분', '1분 21초', '2분']);
  },
  '이전 기간 = 두 배 기간 − 이번 기간, 같은 묶음끼리 합친다'() {
    const cur = [
      { source: 'direct', medium: 'direct', sessions: 303 }, { source: 'google', medium: 'organic', sessions: 47 },
      { source: 'bing', medium: 'organic', sessions: 30 }, { source: 'internal', medium: 'internal', sessions: 1 },
    ];
    const both = [
      { source: 'direct', medium: 'direct', sessions: 601 }, { source: 'google', medium: 'organic', sessions: 85 },
      { source: 'bing', medium: 'organic', sessions: 60 }, { source: 'facebook', medium: 'social', sessions: 13 },
      { source: 'internal', medium: 'internal', sessions: 3 },
    ];
    const r = groupSources(cur, both);
    assert.deepEqual(r.rows.map(x => [x.key, x.current, x.previous]), [['direct', 303, 298], ['organic', 77, 68], ['social', 0, 13]]);
    assert.equal(r.total.current, 380);
    assert.equal(r.total.previous, 379);
    assert.equal(r.search.current, 77);
  },
  '비교 기록이 없으면 이전 값은 null (가짜 0 금지)'() {
    const r = groupSources([{ source: 'google', medium: 'organic', sessions: 5 }], null);
    assert.equal(r.total.previous, null);
    assert.equal(r.rows[0].previous, null);
  },
  'RPC 가 문자열 숫자를 줘도 더한다 · 모르는 medium 은 기타 링크'() {
    const r = groupSources([{ source: 'a', medium: 'referral', sessions: '2' }, { source: 'b', medium: 'zzz', sessions: '3' }], null);
    assert.deepEqual(r.rows.map(x => [x.key, x.current]), [['referral', 5]]);
  },
  '이전 값은 음수가 되지 않는다'() {
    const r = groupSources([{ source: 'd', medium: 'direct', sessions: 5 }], [{ source: 'd', medium: 'direct', sessions: 4 }]);
    assert.equal(r.total.previous, 0);
  },
  '일별: 빈 날은 0, 달을 넘어도 날짜가 이어진다'() {
    const r = splitDaily([{ day: '2027-01-01', sessions: 14 }, { day: '2026-12-30', sessions: '9' }, { day: '2026-12-29', sessions: 3 }], 3, '2027-01-01', true);
    assert.deepEqual(r.map(x => [x.day, x.current, x.previousDay, x.previous]), [
      ['2026-12-30', 9, '2026-12-27', 0], ['2026-12-31', 0, '2026-12-28', 0], ['2027-01-01', 14, '2026-12-29', 3]]);
  },
  '일별: 비교 기록 없으면 previous null'() {
    assert.equal(splitDaily([], 7, '2027-01-01', false)[0].previous, null);
  },
  '수집 시작(2026-09-02) 전이 섞이는 비교는 하지 않는다'() {
    assert.equal(hasPreviousPeriod(30, '2027-01-02'), true);
    assert.equal(hasPreviousPeriod(90, '2027-01-02'), false);
    assert.equal(hasPreviousPeriod(90, '2027-03-05'), true);
  },
  '확인할 것: 최신 공개호 뒤의 비공개호만 — 일부러 내린 옛 호는 뺀다'() {
    const t = buildTodos({ pendingComments: 0, draftPosts: 0, newsletters: [], magazines: [
      { id: '2026-01', title: 'Old', published: false }, { id: '2026-08', title: 'Stay', published: true },
      { id: '2026-10', title: 'Unknown', published: false }, { id: '2026-09', title: 'New Shoots', published: false }] });
    assert.equal(t.length, 1);
    assert.equal(t[0].text, '비공개 매거진 2026-09, 2026-10');
  },
  '확인할 것: 급한 순서(발송 실패 → 댓글 → 초안 → 매거진), 없으면 빈 목록'() {
    const t = buildTodos({ pendingComments: 2, draftPosts: 1, newsletters: [{ status: 'failed' }, { status: 'draft' }], magazines: [] });
    assert.deepEqual(t.map(x => x.key), ['newsletter-failed', 'comments', 'newsletter-draft', 'posts']);
    assert.deepEqual(buildTodos({ pendingComments: 0, draftPosts: 0, newsletters: [], magazines: [] }), []);
  },
  '축 최댓값은 정수 눈금 3칸으로 나뉜다'() {
    for (const v of [0, 1, 4, 23, 55, 60, 61, 999]) { const m = niceMax(v); assert.ok(m >= v && m > 0 && Number.isInteger(m / 3), `${v}→${m}`); }
    assert.equal(niceMax(55), 60);
    for (const v of [7, 16, 65, 130, 310, 1600]) assert.ok(niceMax(v) <= v * 2, `${v}→${niceMax(v)} 선이 바닥에 깔린다`);
  },
  '오늘은 오클랜드 기준'() { assert.equal(nzToday(new Date('2027-01-01T12:00:00Z')), '2027-01-02'); },
};
let failed = 0;
for (const [n, f] of Object.entries(tests)) { try { f(); console.log(`✅ ${n}`); } catch (e) { failed++; console.log(`🔴 ${n}\n   ${e.message}`); } }
console.log(failed ? `\n실패 ${failed}` : `\n전부 통과 (${Object.keys(tests).length})`);
process.exit(failed ? 1 : 0);
