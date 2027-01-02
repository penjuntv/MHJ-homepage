#!/usr/bin/env node
// 글쓰기 화면 판정 규칙 (2027-01-02) — lib/blog-editor.ts
// 실행: node --experimental-strip-types scripts/qa/test-blog-editor.mjs
import assert from 'node:assert/strict';
import { nzLocalToIso, isoToNzLocal, planSave, findDrafts, draftPrefix } from '../../lib/blog-editor.ts';

const now = new Date('2027-01-02T00:00:00Z'); // 오클랜드 13:00
const plan = (intent, o = {}) => planSave(intent, { scheduled: false, scheduleAt: '', currentPublishAt: null, now, ...o });
const entry = (id, name, d) => [`${draftPrefix(id)}${name}`, typeof d === 'string' ? d : JSON.stringify(d)];

const tests = {
  '오클랜드 시각 ↔ ISO: 여름 +13, 겨울 +12'() {
    assert.equal(nzLocalToIso('2027-01-05T09:00'), '2027-01-04T20:00:00.000Z');
    assert.equal(nzLocalToIso('2027-07-05T09:00'), '2027-07-04T21:00:00.000Z');
    for (const v of ['2027-01-05T09:00', '2027-07-05T00:00', '2027-04-04T12:00', '2027-09-26T12:00', '2027-04-04T00:30'])
      assert.equal(isoToNzLocal(nzLocalToIso(v)), v);
  },
  '형식이 틀리면 null'() { assert.equal(nzLocalToIso(''), null); assert.equal(nzLocalToIso('내일'), null); },
  '비공개로 저장은 예약을 골라 뒀어도 비공개'() {
    assert.deepEqual(plan('draft', { scheduled: true, scheduleAt: '2027-02-01T09:00' }), { published: false, publish_at: null, live: false });
  },
  '발행은 바로 공개'() { assert.deepEqual(plan('publish'), { published: true, publish_at: null, live: true }); },
  '예약: 빈 시각과 지난 시각은 멈춘다'() {
    assert.ok('problem' in plan('publish', { scheduled: true }));
    assert.ok('problem' in plan('publish', { scheduled: true, scheduleAt: '2027-01-02T13:00' }));
    assert.deepEqual(plan('publish', { scheduled: true, scheduleAt: '2027-01-02T13:01' }), { published: true, publish_at: '2027-01-02T00:01:00.000Z', live: false });
  },
  '공개된 글 수정은 공개 상태와 예전 예약 시각을 그대로 둔다'() {
    assert.deepEqual(plan('keep', { scheduled: true, scheduleAt: '', currentPublishAt: '2026-12-01T00:00:00Z' }), { published: true, publish_at: '2026-12-01T00:00:00Z', live: true });
  },
  '임시저장: 이 글 것만, 최신순, 다른 탭이 쓰는 칸은 빼고'() {
    const r = findDrafts([
      entry('new', 'a', { savedAt: 1, base: null, state: { t: 'old' } }), entry('new', 'b', { savedAt: 5, base: 'x', state: { t: 'new' } }),
      entry('new', 'c', { savedAt: 9, state: { t: 'other tab' } }), entry(13, 'd', { savedAt: 7, state: { t: '13' } }), ['theme', 'dark'],
    ], 'new', new Set([`${draftPrefix('new')}c`]), '{}');
    assert.deepEqual(r.drafts.map((d) => d.state.t), ['new', 'old']);
    assert.equal(r.drafts[0].base, 'x');
    assert.deepEqual(r.junk, []);
  },
  '임시저장: 글 1 과 글 13 을 섞지 않는다'() {
    assert.equal(findDrafts([entry(13, 'a', { savedAt: 1, state: { t: 1 } })], 1, new Set(), '{}').drafts.length, 0);
  },
  '임시저장: 손상된 것과 연 글과 같은 것은 버린다'() {
    const r = findDrafts([entry(1, 'a', '{깨짐'), entry(1, 'b', { savedAt: 1 }), entry(1, 'c', { savedAt: 1, state: { t: 1 } })], 1, new Set(), '{"t":1}');
    assert.equal(r.drafts.length, 0); assert.equal(r.junk.length, 3);
  },
};
let failed = 0;
for (const [n, f] of Object.entries(tests)) { try { f(); console.log(`✅ ${n}`); } catch (e) { failed++; console.log(`🔴 ${n}\n   ${e.message}`); } }
console.log(failed ? `\n실패 ${failed}` : `\n전부 통과 (${Object.keys(tests).length})`);
process.exit(failed ? 1 : 0);
