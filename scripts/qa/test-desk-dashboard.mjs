#!/usr/bin/env node
// 관리자 대시보드 계산 규칙 (2027-01-02) — lib/desk-dashboard.ts
//   node --experimental-strip-types scripts/qa/test-desk-dashboard.mjs
import assert from 'node:assert/strict';
import { groupSources, splitDaily, hasPreviousPeriod, buildTodos, niceMax, nzToday } from '../../lib/desk-dashboard.ts';

const tests = {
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
  },
  '오늘은 오클랜드 기준'() { assert.equal(nzToday(new Date('2027-01-01T12:00:00Z')), '2027-01-02'); },
};
let failed = 0;
for (const [n, f] of Object.entries(tests)) { try { f(); console.log(`✅ ${n}`); } catch (e) { failed++; console.log(`🔴 ${n}\n   ${e.message}`); } }
console.log(failed ? `\n실패 ${failed}` : `\n전부 통과 (${Object.keys(tests).length})`);
process.exit(failed ? 1 : 0);
