#!/usr/bin/env node
/**
 * korean-report-guard(Stop hook) 회귀 테스트.
 *   node scripts/qa/test-korean-report-guard.mjs
 * 2026-12-20: CLAUDE.md 에 "모든 보고는 한국어"를 적은 뒤에도 보고가 영어로 나가서 hook 로 강제했다.
 * 아래 문장들은 그 세션의 실제 보고에서 가져왔다(영어 보고 = 막아야 함, 한국어 보고 = 통과해야 함).
 * 한국어 보고는 영어 인용·코드·주소가 많이 섞여도 통과해야 한다.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isEnglishReport, lastTurnText } from '../../.claude/hooks/korean-report-guard.mjs';

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `\n   got:  ${JSON.stringify(got)}\n   want: ${JSON.stringify(want)}`}`);
};

// ① 판정 — 실제 영어 보고는 막는다
const EN_REPORTS = {
  '잠금 파일 보고': 'I fixed the lockfile problem that made `npm ci` fail. The commit (42da26a) is pushed to the `claude/stoic-hypatia-ipt5q3` branch; I haven\'t opened a PR yet. **Cause:** the image-editor toolbar package needs `@floating-ui/dom`, but that package was missing from the lockfile. npm 10 and npm 11 both refused to install.',
  '설명문 교체 보고': 'I replaced the search description (meta description) of the school-report post as you chose, and it\'s already in the DB. I didn\'t touch the title. Since the post page refreshes every 10 minutes, it\'ll show on the live site within 10 minutes. Google typically picks it up when it next crawls the page.',
  '정책 문장 보고': 'Fixed the policy sentence in the school-report post. While I was at it, I found the same phrasing in the FAQ that goes out to Google, and fixed that too. The page rebuilds every 10 minutes, so the live site will show the change within 10 minutes.',
};
for (const [name, text] of Object.entries(EN_REPORTS)) eq(`영어 보고는 막는다 — ${name}`, isEnglishReport(text), true);

// ② 판정 — 영어 인용·코드·주소가 섞인 한국어 보고는 통과
const KO_REPORTS = {
  '표에 영어 원문 인용': '성적표 글의 정책 문장을 교육부 기준에 맞게 고쳤습니다.\n\n| 위치 | 이전 | 이후 |\n|---|---|---|\n| 본문 §5 | From 2027 every school will have to use them for reading, writing and maths in Years 0–10, and some schools already do. | Schools have been expected to use them for reading, writing and maths since 2026, and from 1 January 2027 every school must. |\n\n늦어도 10분 안에 실제 사이트에 반영됩니다.',
  '코드·주소·PR 링크': '[penjuntv/MHJ-homepage#246](https://github.com/penjuntv/MHJ-homepage/pull/246)을 머지했고(e03c5aa), 운영 배포도 끝났습니다. 이제 main 브랜치에서 `npm ci`가 npm 10과 npm 11 모두에서 됩니다. `npx -y npm@11 install --package-lock-only` 로 다시 맞췄습니다.',
  '짧은 답': '확인했습니다. 이제 GitHub 저장소에 남은 브랜치는 `main` 하나뿐입니다.',
};
for (const [name, text] of Object.entries(KO_REPORTS)) eq(`한국어 보고는 통과 — ${name}`, isEnglishReport(text), false);
eq('짧은 영어 한 줄은 판정하지 않는다(통과)', isEnglishReport('Merged. Deploy is READY.'), false);
eq('코드 블록만 있는 답은 통과', isEnglishReport('```bash\nnpm ci && npm run build && npx tsc --noEmit --pretty | head -20\ngit push -u origin claude/some-branch-name-that-is-long\n```'), false);

// ③ 이번 턴만 본다 — 이전 턴의 영어는 따지지 않는다
const u = (t) => JSON.stringify({ type: 'user', message: { role: 'user', content: t } });
const toolResult = JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } });
const a = (t) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: t }] } });
const en = EN_REPORTS['잠금 파일 보고'], ko = KO_REPORTS['코드·주소·PR 링크'];
eq('이번 턴 = 마지막 사용자 메시지 이후', lastTurnText([u('첫 요청'), a(en), u('다시'), a(ko)].join('\n')), ko);
eq('도구 결과는 사용자 메시지로 치지 않는다', lastTurnText([u('고쳐'), a('중간 보고'), toolResult, a(ko)].join('\n')), `중간 보고\n${ko}`);

// ④ hook 실행 — 실제로 Claude Code 가 부르는 방식(stdin JSON)
const dir = mkdtempSync(join(tmpdir(), 'krg-'));
const run = (payload) => {
  const r = spawnSync('node', [new URL('../../.claude/hooks/korean-report-guard.mjs', import.meta.url).pathname], { input: payload, encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim() };
};
const enPath = join(dir, 'en.jsonl'), koPath = join(dir, 'ko.jsonl');
writeFileSync(enPath, [u('고쳐'), toolResult, a(en)].join('\n'));
writeFileSync(koPath, [u('고쳐'), toolResult, a(ko)].join('\n'));
const blocked = run(JSON.stringify({ transcript_path: enPath }));
eq('영어 턴 → decision:block', blocked.out ? JSON.parse(blocked.out).decision : null, 'block');
eq('영어 턴 → exit 0', blocked.code, 0);
eq('한국어 턴 → 아무것도 내지 않음', run(JSON.stringify({ transcript_path: koPath })).out, '');
eq('이미 한 번 막힌 뒤(stop_hook_active)는 다시 막지 않음', run(JSON.stringify({ transcript_path: enPath, stop_hook_active: true })).out, '');
eq('last_assistant_message 로 와도 판정', JSON.parse(run(JSON.stringify({ last_assistant_message: en })).out || '{}').decision, 'block');
eq('깨진 입력은 조용히 통과', run('not json'), { code: 0, out: '' });
eq('없는 transcript 는 조용히 통과', run(JSON.stringify({ transcript_path: join(dir, 'nope.jsonl') })), { code: 0, out: '' });

console.log(`\n${fail ? '❌' : '✅'} ${pass} 통과 · ${fail} 실패`);
process.exit(fail ? 1 : 0);
