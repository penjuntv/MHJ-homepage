'use client';

import type { Compared, Period } from '@/lib/desk-dashboard';
import s from '../desk.module.css';

const PERIODS: Period[] = [7, 30, 90];

/** 대시보드와 트래픽이 함께 쓰는 7/30/90일 전환. */
export function PeriodSwitch({ days, onChange }: { days: Period; onChange: (d: Period) => void }) {
  return (
    <div className={s.periods} role="group" aria-label="기간">
      {PERIODS.map((d) => (
        <button key={d} type="button" aria-pressed={days === d} onClick={() => onChange(d)}>{d}일</button>
      ))}
    </div>
  );
}

/** 불러오지 못한 값은 0 과 구별해 '—' 로 보인다. */
export const num = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('ko-KR'));

export function previousText(c: Compared | null | undefined, days: Period): string {
  if (!c) return '—';
  return c.previous === null ? '비교할 이전 기록 없음' : `이전 ${days}일 ${num(c.previous)}`;
}
