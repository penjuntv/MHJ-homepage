#!/usr/bin/env node
// Stop hook: 사용자에게 보이는 마지막 보고가 영어면 막고 한국어로 다시 쓰게 한다(2026-12-20).
//
// 왜: CLAUDE.md 최상단 "⛔ 언어 — 최우선 절대 규칙"을 적어 둔 뒤에도(2026-12-15, PR #248)
//     같은 세션에서 보고가 또 영어로 나갔다. 프롬프트 규칙은 긴 작업 뒤에 잊힌다 → hook 로 강제.
//
// 판정: 이번 턴(마지막 사용자 메시지 이후)의 Claude 글에서 코드·링크 주소·표·인용 줄을 지운 뒤
//       한글 글자 수와 영문 글자 수를 비교한다. 한글 한 글자는 영문 약 3글자 분량이라 3배로 쳐서
//       한글 비중이 KOREAN_MIN 미만이고 영문이 MIN_LATIN 글자 이상이면 막는다.
//       짧은 답·코드만 있는 답은 통과. 기준값은 실제 세션의 영어 보고 5건·한국어 보고 17건으로 맞췄다
//       (scripts/qa/test-korean-report-guard.mjs).
// 실패하면 조용히 통과(exit 0) — 이 hook 때문에 세션이 멈추면 안 된다.
// 무한 반복 방지: 이미 이 hook 으로 한 번 막힌 뒤(stop_hook_active)에는 다시 막지 않는다.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MIN_LATIN = 120;     // 영문이 이보다 적으면 판정하지 않는다(짧은 답)
export const KOREAN_MIN = 0.45;   // 가중 한글 비중이 이 미만이면 영어 보고로 본다
const HANGUL_WEIGHT = 3;

/** 코드·주소·인용처럼 원래 영어일 수 있는 부분을 뺀다. 남는 것 = 설명하는 문장. */
export function stripNonProse(text) {
  return text
    .replace(/```[\s\S]*?```/g, ' ')          // 코드 블록
    .replace(/^\s*\|.*$/gm, ' ')              // 표 줄 — 영어 원문 전후 비교를 표로 인용한다
    .replace(/^\s*>.*$/gm, ' ')               // 인용 줄
    .replace(/`[^`\n]*`/g, ' ')               // 인라인 코드
    .replace(/\]\([^)]*\)/g, ']')             // 마크다운 링크 주소
    .replace(/https?:\/\/\S+/g, ' ')          // 맨 주소
    .replace(/\b[\w.-]+\/[\w./-]+/g, ' ');    // 경로·저장소 이름(owner/repo, a/b.ts)
}

export function koreanScore(text) {
  const prose = stripNonProse(text);
  const hangul = (prose.match(/[\u3131-\u318E\uAC00-\uD7A3]/g) ?? []).length;
  const latin = (prose.match(/[A-Za-z]/g) ?? []).length;
  const weighted = hangul * HANGUL_WEIGHT;
  const ratio = weighted + latin === 0 ? 1 : weighted / (weighted + latin);
  return { hangul, latin, ratio };
}

export function isEnglishReport(text) {
  const { latin, ratio } = koreanScore(text);
  return latin >= MIN_LATIN && ratio < KOREAN_MIN;
}

/** 이번 턴의 Claude 글(마지막 진짜 사용자 메시지 이후의 text 블록). */
export function lastTurnText(transcriptJsonl) {
  const entries = [];
  for (const line of transcriptJsonl.split('\n')) {
    if (!line.trim()) continue;
    try { entries.push(JSON.parse(line)); } catch { /* 깨진 줄은 건너뛴다 */ }
  }
  const isRealUser = (e) => {
    if (e.type !== 'user' || !e.message) return false;
    const c = e.message.content;
    if (typeof c === 'string') return true;
    return Array.isArray(c) && c.some((b) => b.type === 'text');
  };
  let start = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (isRealUser(entries[i])) { start = i + 1; break; }
  }
  const texts = [];
  for (const e of entries.slice(start)) {
    if (e.type !== 'assistant' || !Array.isArray(e.message?.content)) continue;
    for (const b of e.message.content) if (b.type === 'text' && b.text) texts.push(b.text);
  }
  return texts.join('\n');
}

function main() {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return; }
  if (input.stop_hook_active) return;

  let text = typeof input.last_assistant_message === 'string' ? input.last_assistant_message : '';
  if (!text && input.transcript_path) {
    try { text = lastTurnText(readFileSync(input.transcript_path, 'utf8')); } catch { return; }
  }
  if (!text || !isEnglishReport(text)) return;

  const { hangul, latin } = koreanScore(text);
  process.stdout.write(JSON.stringify({
    decision: 'block',
    reason:
      `방금 보고가 영어로 쓰였습니다(한글 ${hangul}자 · 영문 ${latin}자). ` +
      'CLAUDE.md 최상단 규칙: 사용자에게 보이는 모든 글은 한국어. ' +
      '같은 내용을 한국어로 처음부터 다시 써서 보고하세요. 코드·명령·파일명·고유명사·인용 원문만 영어로 둡니다.',
  }));
}

// 직접 실행일 때만 main — 경로에 공백·한글이 있어도 맞도록 URL 로 바꿔 비교한다(문자열 비교는 퍼센트 인코딩 때문에 어긋난다).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch { /* 실패는 통과 */ }
}
