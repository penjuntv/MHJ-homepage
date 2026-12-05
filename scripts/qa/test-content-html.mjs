#!/usr/bin/env node
/**
 * lib/content-html.mjs 회귀 테스트 — 본문 HTML 변환은 84편 전부를 지나가는 코드라
 * "라이브에서 안 깨졌다" 는 증거가 되지 못한다. 순수 함수라 케이스로 못 박는다.
 *
 * Usage: node scripts/qa/test-content-html.mjs   (exit 0 = 전부 통과). source-guard CI 가 매 PR 마다 돌린다.
 */
import assert from 'node:assert/strict';
import {
  stripHtml, readingMinutes, slugifyHeading, addHeadingIds,
  wrapKeyTakeaways, sanitizeFaq, toParagraphs, isTakeawaysHeading,
  absolutizeUrls, imageMimeOf, htmlToMarkdown, stripXmlIllegal, fillImageAlts, stripNearBlackInlineColor,
} from '../../lib/content-html.mjs';

let failed = 0;
const check = (name, got, want) => {
  try { assert.deepEqual(got, want); console.log(`✅ ${name}`); }
  catch { failed++; console.log(`🔴 ${name}\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`); }
};

/* ── stripHtml ── */
check('태그를 공백으로 바꿔 단어가 붙지 않는다', stripHtml('<p>one</p><p>two</p>'), 'one two');
check('엔티티 복원', stripHtml('<p>Tom&nbsp;&amp;&nbsp;Jerry &lt;3</p>'), 'Tom & Jerry <3');
check('script/style 내용 제거', stripHtml('<style>p{color:red}</style><p>hi</p><script>x=1</script>'), 'hi');
check('빈 입력', [stripHtml(''), stripHtml(null), stripHtml(undefined)], ['', '', '']);

/* ── readingMinutes ── */
check('빈 본문도 1분', readingMinutes(''), 1);
check('짧은 글은 1분', readingMinutes('<p>hello world</p>'), 1);
check('200단어 = 1분', readingMinutes(`<p>${'word '.repeat(200)}</p>`), 1);
check('600단어 = 3분', readingMinutes(`<p>${'word '.repeat(600)}</p>`), 3);

/* ── slugifyHeading ── */
check('영문 제목 → kebab', slugifyHeading('What we packed for school'), 'what-we-packed-for-school');
check('기호·연속 공백 정리', slugifyHeading('  Year 7 — what changes?  '), 'year-7-what-changes');
check('한글 유지', slugifyHeading('한국어 요약'), '한국어-요약');
check('빈 제목은 section', slugifyHeading('!!!'), 'section');

/* ── addHeadingIds ── */
{
  const { html, headings } = addHeadingIds('<h2>First</h2><p>x</p><h2>Second</h2>');
  check('h2 에 id 를 붙이고 목록을 돌려준다', headings, [{ id: 'first', text: 'First' }, { id: 'second', text: 'Second' }]);
  check('id 가 실제 HTML 에 들어간다', /<h2 id="first">First<\/h2>/.test(html) && /<h2 id="second">/.test(html), true);
}
{
  const { headings } = addHeadingIds('<h2>Same</h2><h2>Same</h2><h2>Same</h2>');
  check('중복 제목은 접미로 구분', headings.map((h) => h.id), ['same', 'same-2', 'same-3']);
}
{
  const { html, headings } = addHeadingIds('<h2 id="kept" class="x">Title</h2>');
  check('이미 있는 id 는 보존', [headings[0].id, html.includes('id="kept"'), html.includes('id="title"')], ['kept', true, false]);
}
check('h3 는 목차 대상이 아니다', addHeadingIds('<h3>Sub</h3>').headings, []);
check('빈 h2 는 앵커도 목차도 만들지 않는다', addHeadingIds('<h2></h2>').headings, []);
check('h2 없는 본문', addHeadingIds('<p>plain</p>').headings, []);
check('addHeadingIds 는 나머지 마크업을 보존', addHeadingIds('<p>a</p><img src="x" />').html, '<p>a</p><img src="x" />');

// 2026-09-09 코드리뷰에서 실증된 경우들
check('data-id 를 id 로 오인하지 않는다',
  (() => { const r = addHeadingIds('<h2 data-id="node7">Real Title</h2>'); return [r.headings[0].id, r.html.includes('id="real-title"')]; })(),
  ['real-title', true]);
check('작은따옴표 id 도 보존하고 중복 id 를 만들지 않는다',
  (() => { const r = addHeadingIds("<h2 id='kept'>Title</h2>"); return [r.headings[0].id, (r.html.match(/id=/g) || []).length]; })(),
  ['kept', 1]);
check('뒤에 나올 저자 id 를 자동 id 가 선점하지 않는다',
  addHeadingIds('<h2>Guide</h2><p>x</p><h2 id="guide">Guide</h2>').headings.map((h) => h.id),
  ['guide-2', 'guide']);
check('저자 id 선점 방지 후에도 HTML 에 같은 id 가 두 번 나오지 않는다',
  (() => { const h = addHeadingIds('<h2>Guide</h2><h2 id="guide">Guide</h2>').html; return (h.match(/id="guide"/g) || []).length; })(), 1);
check('takeaways 제목은 목차에 넣지 않는다',
  addHeadingIds('<h2>Key takeaways</h2><h2>Real section</h2>').headings.map((h) => h.text),
  ['Real section']);
check('isTakeawaysHeading — 마침표·콜론·한국어',
  ['Key takeaways', 'Key Takeaways:', 'Takeaways.', '핵심 요약', 'Shopping list'].map(isTakeawaysHeading),
  [true, true, true, true, false]);

/* ── wrapKeyTakeaways ── */
{
  const out = wrapKeyTakeaways('<h2>Key takeaways</h2><ul><li>a</li><li>b</li></ul><p>body</p>');
  check('영문 제목 + ul 을 aside 로 감싼다',
    out, '<aside class="blog-takeaways"><h2>Key takeaways</h2><ul><li>a</li><li>b</li></ul></aside><p>body</p>');
}
check('id 가 붙은 h2 도 감싼다',
  wrapKeyTakeaways('<h2 id="key-takeaways">Key Takeaways:</h2>\n<ul><li>a</li></ul>').startsWith('<aside class="blog-takeaways">'), true);
check('한국어 제목도 인정', wrapKeyTakeaways('<h3>핵심 요약</h3><ul><li>a</li></ul>').includes('blog-takeaways'), true);
check('다른 제목은 건드리지 않는다',
  wrapKeyTakeaways('<h2>Shopping list</h2><ul><li>a</li></ul>'), '<h2>Shopping list</h2><ul><li>a</li></ul>');
check('제목 뒤 ul 이 없으면 그대로',
  wrapKeyTakeaways('<h2>Key takeaways</h2><p>a</p>'), '<h2>Key takeaways</h2><p>a</p>');
check('중첩 목록이면 감싸지 않는다 — 태그가 어긋나느니 박스를 포기한다',
  wrapKeyTakeaways('<h2>Key takeaways</h2><ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>'),
  '<h2>Key takeaways</h2><ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
check('중첩이 없으면 그대로 감싼다(위 케이스의 대조군)',
  wrapKeyTakeaways('<h2>Key takeaways</h2><ul><li>a</li><li>c</li></ul>').startsWith('<aside'), true);
check('ul 이 없는 기존 84편 패턴은 무변화',
  wrapKeyTakeaways('<p>hello</p><h2>Section</h2><p>text</p>'), '<p>hello</p><h2>Section</h2><p>text</p>');

/* ── sanitizeFaq ── */
check('정상 항목 통과', sanitizeFaq([{ q: 'Q?', a: 'A.' }]), [{ q: 'Q?', a: 'A.' }]);
check('공백 제거', sanitizeFaq([{ q: '  Q?  ', a: ' A. ' }]), [{ q: 'Q?', a: 'A.' }]);
check('문자열 원소 제거', sanitizeFaq(['x']), []);
check('null 원소 제거', sanitizeFaq([null]), []);
check('q 가 문자열이 아니면 제거', sanitizeFaq([{ q: 1, a: 'A' }]), []);
check('빈 문자열 제거', sanitizeFaq([{ q: '', a: 'A' }, { q: 'Q', a: '   ' }]), []);
check('배열이 아니면 빈 배열', [sanitizeFaq(null), sanitizeFaq({ q: 'a', a: 'b' }), sanitizeFaq(undefined)], [[], [], []]);
check('섞인 배열에서 정상 항목만', sanitizeFaq([{ q: 'Q', a: 'A' }, 'x', { q: 'Q2' }]), [{ q: 'Q', a: 'A' }]);

/* ── toParagraphs ── */
check('빈 줄로 문단 분리', toParagraphs('첫 문단.\n\n둘째 문단.'), ['첫 문단.', '둘째 문단.']);
check('단일 개행은 한 문단', toParagraphs('한 줄\n이어짐'), ['한 줄 이어짐']);
check('빈 값', [toParagraphs(''), toParagraphs(null)], [[], []]);
check('공백만 있는 문단 제거', toParagraphs('a\n\n   \n\nb'), ['a', 'b']);

/* ── 피드·LLM 인덱스용 변환 (W4-E) ──
   사이트 밖에서 읽히는 사본이라 상대경로는 리더 도메인으로 풀려 깨진다. */
check('상대 href/src 를 절대 URL 로',
  absolutizeUrls('<a href="/blog/x">x</a><img src="/a.png">', 'https://www.mhj.nz'),
  '<a href="https://www.mhj.nz/blog/x">x</a><img src="https://www.mhj.nz/a.png">');
check('프로토콜 상대·절대 URL 은 그대로',
  absolutizeUrls('<img src="//cdn/a.png"><a href="https://e.com">e</a>', 'https://www.mhj.nz'),
  '<img src="//cdn/a.png"><a href="https://e.com">e</a>');
check('base 끝 슬래시를 중복시키지 않는다',
  absolutizeUrls('<a href="/x">x</a>', 'https://www.mhj.nz/'), '<a href="https://www.mhj.nz/x">x</a>');
check('작은따옴표 속성도', absolutizeUrls("<a href='/x'>x</a>", 'https://e.nz'), "<a href='https://e.nz/x'>x</a>");

check('MIME 은 확장자에서 — RSS enclosure 의 type 이 실제와 맞아야 한다',
  ['a.PNG', 'b.jpeg?v=1', 'c.webp', 'd.gif', 'e', null].map(imageMimeOf),
  ['image/png', 'image/jpeg', 'image/webp', 'image/gif', null, null]);

check('마크다운 — 제목·목록·링크·강조를 보존',
  htmlToMarkdown('<p>Intro <strong>b</strong>.</p><h2>Sec</h2><ul><li>one</li><li>two</li></ul><p>See <a href="/blog/x">this</a>.</p>', 'https://www.mhj.nz'),
  'Intro **b**.\n\n## Sec\n\n- one\n- two\n\nSee [this](https://www.mhj.nz/blog/x).');
// 2026-09-10 리뷰에서 실증된 경우들
check('제목·목록·인용 안의 링크가 URL 을 잃지 않는다 (라이브 1건이 잃고 있었다)',
  htmlToMarkdown('<ul><li>See <a href="/blog/x">this guide</a></li></ul><p>after</p>', 'https://m.nz'),
  '- See [this guide](https://m.nz/blog/x)\n\nafter');
check('인용 안의 링크도',
  htmlToMarkdown('<blockquote>From <a href="https://e.govt.nz">the curriculum</a></blockquote>').includes('](https://e.govt.nz)'), true);
check('번호 목록은 번호로 — 순서가 뜻인 목록이다',
  htmlToMarkdown('<ol><li>one</li><li>two</li><li>three</li></ol>'), '1. one\n2. two\n3. three');
check('목록 뒤 문단이 마지막 항목에 붙지 않는다',
  htmlToMarkdown('<ul><li>a</li></ul><p>next</p>'), '- a\n\nnext');
check('headingOffset — 바깥 문서 구조를 밀어내지 않게 낮춘다',
  htmlToMarkdown('<h2>Sec</h2><h3>Sub</h3>', '', { headingOffset: 2 }), '#### Sec\n\n##### Sub');
check('headingOffset 은 h6 을 넘지 않는다',
  htmlToMarkdown('<h6>Deep</h6>', '', { headingOffset: 3 }), '###### Deep');
check('XML 금지 제어문자 제거 — 하나만 있어도 피드 전체가 파싱 실패한다',
  stripXmlIllegal('a\u000Bb\u000Cc\u0000d\u001Fe'), 'abcde');
check('허용된 공백은 남긴다', stripXmlIllegal('a\tb\nc\rd'), 'a\tb\nc\rd');

check('마크다운 — 이미지 alt 는 남기고 src 는 버린다(본문 밖 사본이라 무거워진다)',
  htmlToMarkdown('<p>a</p><img src="x.png" alt="A school bag"><p>b</p>'),
  'a\n\n![A school bag]()\n\nb');
check('마크다운 — script/style 은 통째로 제거',
  htmlToMarkdown('<style>p{color:red}</style><p>hi</p>'), 'hi');
check('마크다운 — 빈 입력', [htmlToMarkdown(''), htmlToMarkdown(null)], ['', '']);
check('마크다운 — 문단 사이 빈 줄이 3줄 이상 되지 않는다',
  /\n{3,}/.test(htmlToMarkdown('<p>a</p><p></p><p></p><p>b</p>')), false);

// fillImageAlts
check('alt="" → 제목 기반', fillImageAlts('<p><img src="a.jpg" alt=""></p>', 'My Post'), '<p><img alt="My Post — photo 1" src="a.jpg"></p>');
check('alt 없음 → 제목 기반, 순번', fillImageAlts('<img src="a"><img src="b">', 'T'), '<img alt="T — photo 1" src="a"><img alt="T — photo 2" src="b">');
check('기존 alt 유지', fillImageAlts('<img alt="Kids at the beach" src="a">', 'T'), '<img alt="Kids at the beach" src="a">');
check('공백뿐인 alt 는 채운다', fillImageAlts('<img alt="  " src="a">', 'T'), '<img alt="T — photo 1" src="a">');
check('figcaption 우선', fillImageAlts('<figure><img src="a" alt=""><figcaption>Albany <b>library</b> entrance</figcaption></figure>', 'T'), '<figure><img alt="Albany library entrance" src="a"><figcaption>Albany <b>library</b> entrance</figcaption></figure>');
check('따옴표 이스케이프', fillImageAlts('<img src="a">', 'Mum "says" hi'), '<img alt="Mum &quot;says&quot; hi — photo 1" src="a">');
check('빈 입력', fillImageAlts('', 'T'), '');

// stripNearBlackInlineColor — 붙여 넣은 글의 거의-검정 글씨색(다크 모드에서 사라지던 글)
check('거의 검정 rgb → style 속성째 제거',
  stripNearBlackInlineColor('<p><span style="color: rgb(23, 22, 22);">hi</span></p>'), '<p><span>hi</span></p>');
check('실제 DB 값 4종 모두',
  ['rgb(23, 22, 22)', 'rgb(20, 20, 19)', 'rgb(28, 28, 28)', 'rgb(18, 18, 18)'].map((c) => stripNearBlackInlineColor(`<em style="color: ${c}">x</em>`)),
  ['<em>x</em>', '<em>x</em>', '<em>x</em>', '<em>x</em>']);
check('다른 선언은 남긴다',
  stripNearBlackInlineColor('<span style="font-size: 20px; color: rgb(28, 28, 28);">x</span>'), '<span style="font-size: 20px;">x</span>');
check('hex·rgba·공백 구분 표기도',
  [stripNearBlackInlineColor('<b style="color:#111">x</b>'), stripNearBlackInlineColor('<b style="color: #1a1a1a;">x</b>'),
    stripNearBlackInlineColor('<b style="color: rgba(0, 0, 0, 0.87)">x</b>'), stripNearBlackInlineColor('<b style="color: rgb(20 20 19)">x</b>')],
  ['<b>x</b>', '<b>x</b>', '<b>x</b>', '<b>x</b>']);
check('의도한 색(브랜드 갈색)은 그대로',
  stripNearBlackInlineColor('<em style="color: rgb(138, 107, 79);">Whānau</em>'), '<em style="color: rgb(138, 107, 79);">Whānau</em>');
check('경계: 60 은 제거, 61 은 유지',
  [stripNearBlackInlineColor('<i style="color: rgb(60, 60, 60)">x</i>'), stripNearBlackInlineColor('<i style="color: rgb(61, 60, 60)">x</i>')],
  ['<i>x</i>', '<i style="color: rgb(61, 60, 60)">x</i>']);
check('background-color 는 color 가 아니다',
  stripNearBlackInlineColor('<td style="background-color: rgb(10, 10, 10);">x</td>'), '<td style="background-color: rgb(10, 10, 10);">x</td>');
check('바탕색이 함께 있으면 글씨색을 남긴다(형광펜 위 검정 글씨)',
  stripNearBlackInlineColor('<mark style="background-color: rgb(249, 236, 139); color: rgb(20, 20, 19);">x</mark>'),
  '<mark style="background-color: rgb(249, 236, 139); color: rgb(20, 20, 19);">x</mark>');
check('color: inherit·투명·밝은 색은 그대로',
  [stripNearBlackInlineColor('<mark style="color: inherit;">x</mark>'), stripNearBlackInlineColor('<b style="color: rgba(0, 0, 0, 0)">x</b>'),
    stripNearBlackInlineColor('<b style="color: rgb(226, 232, 240);">x</b>')],
  ['<mark style="color: inherit;">x</mark>', '<b style="color: rgba(0, 0, 0, 0)">x</b>', '<b style="color: rgb(226, 232, 240);">x</b>']);
check('다른 속성은 건드리지 않는다',
  stripNearBlackInlineColor('<a href="/x" style="color: rgb(18, 18, 18);" class="k" data-style="color: #000">x</a>'),
  '<a href="/x" class="k" data-style="color: #000">x</a>');
check('style 없는 HTML·빈 입력은 그대로',
  [stripNearBlackInlineColor('<p>plain</p>'), stripNearBlackInlineColor(''), stripNearBlackInlineColor(null)], ['<p>plain</p>', '', null]);

console.log(failed ? `\n🔴 ${failed} 실패` : '\n✅ 전부 통과');
process.exit(failed ? 1 : 0);
