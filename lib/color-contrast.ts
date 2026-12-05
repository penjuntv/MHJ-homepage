/**
 * 글자색 대비 보정 — 관리자가 호마다 고르는 매거진 색(sub_color·accent_color)이 배경과 너무 비슷할 때
 * 작은 글씨만 읽히는 색으로 바꾼다(2026-12-06, PeNnY 결정: "작은 글씨만 자동 진하게").
 * 서버·클라이언트 양쪽에서 쓴다 — 'use client' 파일에 두면 서버 컴포넌트가 부를 수 없다.
 */
function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().replace(/^#/, '');
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 대비(1~21). 둘 중 하나라도 #RGB/#RRGGBB 가 아니면 null. */
export function contrastRatio(a: string, b: string): number | null {
  const ra = hexToRgb(a), rb = hexToRgb(b);
  if (!ra || !rb) return null;
  const la = luminance(ra), lb = luminance(rb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const INK_DARK = '#1A1A1A';
const INK_LIGHT = '#FFFFFF';

/** fg 가 bg 위에서 min 대비(작은 글씨 AA 4.5)를 못 넘으면 검정/흰 중 더 잘 보이는 쪽. 색을 못 읽으면 fg 그대로. */
export function readableInk(fg: string, bg: string, min = 4.5): string {
  const now = contrastRatio(fg, bg);
  if (now === null || now >= min) return fg;
  const dark = contrastRatio(INK_DARK, bg) ?? 0;
  const light = contrastRatio(INK_LIGHT, bg) ?? 0;
  return dark >= light ? INK_DARK : INK_LIGHT;
}
