'use client';

import { useState } from 'react';
import { niceMax, type DayPoint } from '@/lib/desk-dashboard';
import s from '../desk.module.css';

const W = 600;
const H = 200;

export function monthDay(day: string): string {
  const [, m, d] = day.split('-');
  return `${Number(m)}월 ${Number(d)}일`;
}

/** 일별 추이(방문 또는 페이지뷰) — 이번 기간(실선)과 이전 기간(점선). 가리키거나 좌우 화살표로 하루씩 읽는다. */
export default function VisitsChart({ points, unit = '방문' }: { points: DayPoint[]; unit?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const last = points.length - 1;
  const max = niceMax(Math.max(...points.map((p) => Math.max(p.current, p.previous ?? 0))));
  const path = (pick: (p: DayPoint) => number) =>
    'M' + points.map((p, i) => `${((i / last) * W).toFixed(1)},${(H - (pick(p) / max) * H).toFixed(1)}`).join('L');
  const hasBefore = points[0].previous !== null;
  const name = (i: number) => (i === last ? '오늘' : monthDay(points[i].day));
  const read = (i: number) =>
    `${name(i)} ${unit} ${points[i].current}${points[i].previous === null ? '' : `, 이전 ${monthDay(points[i].previousDay)} ${points[i].previous}`}`;

  // 기간을 줄이면 가리키던 날이 범위를 벗어날 수 있다
  const i = at === null ? null : Math.min(at, last);

  return (
    <div className={s.chart}>
      <div
        className={s.plot}
        role="slider"
        tabIndex={0}
        aria-label={`일별 ${unit}`}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={i ?? last}
        aria-valuetext={read(i ?? last)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last))));
        }}
        onPointerLeave={() => setAt(null)}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setAt(last); }}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const now = i ?? last;
          const next = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: last }[e.key];
          if (next === undefined) return;
          e.preventDefault();
          setAt(Math.max(0, Math.min(last, next)));
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {[0, 1, 2, 3].map((n) => <line key={n} x1={0} x2={W} y1={(n / 3) * H} y2={(n / 3) * H} />)}
          {hasBefore && <path className={s.lineBefore} d={path((p) => p.previous ?? 0)} />}
          <path className={s.lineNow} d={path((p) => p.current)} />
        </svg>
        {[0, 1, 2, 3].map((n) => (
          <span key={n} className={s.yTick} style={{ top: `${(n / 3) * 100}%` }} aria-hidden="true">{max - (max / 3) * n}</span>
        ))}
        {i !== null && (
          <>
            <span className={s.cursor} style={{ left: `${(i / last) * 100}%` }} />
            <span
              className={s.tip}
              style={i > last / 2 ? { right: `calc(${100 - (i / last) * 100}% + 8px)` } : { left: `calc(${(i / last) * 100}% + 8px)` }}
            >
              {name(i)}
              <strong>{points[i].current}</strong>
              {points[i].previous !== null && `${monthDay(points[i].previousDay)} ${points[i].previous}`}
            </span>
          </>
        )}
      </div>
      <div className={s.xTicks} aria-hidden="true">
        <span>{monthDay(points[0].day)}</span>
        <span>{monthDay(points[Math.floor(last / 2)].day)}</span>
        <span>오늘</span>
      </div>
    </div>
  );
}
