'use client';

import { useState, useEffect } from 'react';
import { getFilterCss } from '@/lib/magazine-themes';
import { nextImageUrl, nextImageSrcSet } from '@/lib/image-url';
import { readableInk } from '@/lib/color-contrast';

interface CoverPreviewProps {
  title: string;
  year: string;
  month_name: string;
  cover_copy?: string;
  cover_subtitle?: string;
  contributors?: string[];
  image_url?: string;
  cover_images?: string[];
  accent_color?: string;
  bg_color?: string;
  sub_color?: string;
  cover_filter?: string;
  issue_number?: string | number;
  /** 첫 화면(LCP) 표지일 때만 — 첫 사진을 바로·우선 받는다. 기본 false(서가·관리·PNG 렌더는 그대로). */
  priority?: boolean;
  /** 사진의 실제 표시 폭(img sizes). 이 표지는 420px 로 그린 뒤 축소해 보이므로, 작게 보이는 자리(서가)는
   *  호출부가 알려 줘야 큰 사진을 받지 않는다. 기본 '420px'(축소 없이 보이는 자리·관리·PNG 렌더 그대로). */
  sizes?: string;
  /** 첫 화면에 보일 수 있지만 숨겨질 수도 있는 자리(반응형으로 한쪽만 보이는 서가 격자) — loading 은 lazy 로 두어
   *  숨겨진 쪽은 받지 않고, 보이는 쪽은 배치 직후 높은 우선순위로 받는다. */
  fetchHigh?: boolean;
}

/** 표지 첫 사진이 받는 폭 후보·기본 src 폭 — 아래 <img> 와 서가의 미리 받기(preload)가 같은 주소를 써야 한 번만 받는다. */
export const COVER_SRCSET_WIDTHS = [256, 384, 640] as const;
export const COVER_SRC_WIDTH = 384;

/** 표지에 실제로 그려지는 첫 사진 원본(cover_images 첫 장, 없으면 image_url). */
export function firstCoverImage(cover_images: (string | null | undefined)[] | null | undefined, image_url: string | null | undefined): string {
  return (cover_images ?? []).filter(Boolean)[0] || image_url || '';
}

/* 표지 작은 글씨 대비 보정 (2026-12-06, PeNnY 결정: "작은 글씨만 자동 진하게") — 관리자가 호마다 고르는
   보조 글씨색(sub_color)이 표지 배경과 너무 비슷해 발행 6개 호 모두 1.6~2.8:1 이었다(AA 작은 글씨 4.5:1).
   큰 글씨(MHJ·제목·연도 = accent)와 배경·사진은 그대로 두고 작은 글씨만 lib/color-contrast 로 보정한다. */

export default function CoverPreview({
  title,
  year,
  month_name,
  cover_copy = '',
  cover_subtitle = '',
  contributors = [],
  image_url = '',
  cover_images = [],
  accent_color = '#1A1A1A',
  bg_color = '#F5F0EA',
  sub_color = '#8B7D6B',
  cover_filter = 'none',
  issue_number,
  priority = false,
  sizes = '420px',
  fetchHigh = false,
}: CoverPreviewProps) {
  const allImages = cover_images.filter(Boolean).length > 0
    ? cover_images.filter(Boolean)
    : image_url ? [image_url] : [];

  const copyText = cover_copy || cover_subtitle;
  const accentHex = accent_color || '#1A1A1A';
  // 보조 글씨(the·부제·기여자·월·Vol·지역명) 색. 관리자에서 이슈별로 지정 — 배경과 4.5:1 이 안 되면 자동 보정.
  const subHex = readableInk(sub_color || '#8B7D6B', bg_color || '#F5F0EA');
  const filterCss = getFilterCss(cover_filter);
  const isCarousel = allImages.length >= 2;

  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (!isCarousel) { setActiveIdx(0); return; }
    const timer = setInterval(() => {
      setActiveIdx(i => (i + 1) % allImages.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [isCarousel, allImages.length]);

  return (
    <div style={{
      position: 'relative',
      width: '420px',
      height: '550px',
      overflow: 'hidden',
      borderRadius: '8px',
      background: bg_color,
      fontFamily: 'inherit',
      boxShadow: '0 8px 40px rgba(0,0,0,0.12)',
      display: 'flex',
      flexDirection: 'column',
      boxSizing: 'border-box',
      flexShrink: 0,
    }}>

      {/* 상단: 브랜딩 */}
      <div style={{ textAlign: 'center', paddingTop: '28px', paddingBottom: '10px', flexShrink: 0 }}>
        <div style={{
          fontFamily: 'var(--font-display, "Playfair Display", "Noto Sans KR", serif)',
          fontStyle: 'italic',
          fontWeight: 400,
          fontSize: '14px',
          color: subHex,
          letterSpacing: '1px',
          lineHeight: 1,
          marginBottom: '4px',
        }}>
          the
        </div>
        <div style={{
          fontFamily: 'var(--font-display, "Playfair Display", "Noto Sans KR", serif)',
          fontWeight: 900,
          fontSize: '72px',
          color: accentHex,
          letterSpacing: '-2px',
          lineHeight: 0.85,
          marginBottom: '8px',
        }}>
          MHJ
        </div>
        <div style={{
          fontSize: '8px',
          fontWeight: 700,
          letterSpacing: '5px',
          color: subHex,
          textTransform: 'uppercase',
        }}>
          My Mairangi Journal
        </div>
      </div>

      {/* 사진 프레임 */}
      <div style={{
        position: 'relative',
        flex: 1,
        marginLeft: '24px',
        marginRight: '24px',
        borderRadius: '3px',
        overflow: 'hidden',
        border: '1px solid #E8E0D6',
        background: '#E8E0D6',
        minHeight: 0,
      }}>
        {allImages.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={i}
            /* 표지는 objectFit:cover 로 고정 박스를 채우므로 원본 해상도가 레이아웃에
               영향을 주지 않는다. 그런데 서가에서는 63px 로 보이는 자리에 최대 4284px
               원본이 실려 있었다(2026-09 실측: /magazine 이미지 36MB). 표시 폭에 맞춘다. */
            src={nextImageUrl(src, COVER_SRC_WIDTH)}
            srcSet={nextImageSrcSet(src, COVER_SRCSET_WIDTHS) || undefined}
            sizes={sizes}
            alt={i === 0 ? `${title} 표지` : ''}
            loading={priority && i === 0 ? 'eager' : 'lazy'}
            fetchPriority={(priority || fetchHigh) && i === 0 ? 'high' : undefined}
            decoding="async"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.src !== src) { img.srcset = ''; img.src = src; }
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: filterCss,
              opacity: i === activeIdx ? 1 : 0,
              transition: isCarousel ? 'opacity 1.2s ease' : 'none',
            }}
          />
        ))}

        {allImages.length === 0 && (
          <div style={{
            position: 'absolute', inset: 0,
            background: 'linear-gradient(180deg, #E8E0D6 0%, #D4C9BC 100%)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <div style={{
              fontFamily: 'var(--font-display, "Playfair Display", "Noto Sans KR", serif)',
              fontStyle: 'italic',
              fontSize: '13px',
              color: '#BDB0A0',
              letterSpacing: '2px',
            }}>
              Cover Photo
            </div>
          </div>
        )}


        {isCarousel && (
          <div style={{
            position: 'absolute', bottom: '10px', left: '50%', transform: 'translateX(-50%)',
            display: 'flex', gap: '5px', alignItems: 'center',
          }}>
            {allImages.map((_, i) => (
              <button
                key={i}
                onClick={(e) => { e.stopPropagation(); setActiveIdx(i); }}
                style={{
                  border: 'none', cursor: 'pointer', padding: 0, outline: 'none',
                  width: i === activeIdx ? '14px' : '6px',
                  height: '6px',
                  borderRadius: '999px',
                  background: i === activeIdx ? 'white' : 'rgba(255,255,255,0.5)',
                  transition: 'all 0.3s ease',
                  flexShrink: 0,
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* 하단 콘텐츠 */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        padding: '12px 24px 12px',
        flexShrink: 0,
        gap: '16px',
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontFamily: 'var(--font-display, "Playfair Display", "Noto Sans KR", serif)',
            fontWeight: 900,
            fontSize: '28px',
            color: accentHex,
            letterSpacing: '-0.5px',
            lineHeight: 1.05,
            textTransform: 'uppercase',
            overflow: 'hidden',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
          }}>
            {title || 'Issue Title'}
          </div>
          {copyText && (
            <div style={{
              fontSize: '11px',
              color: subHex,
              marginTop: '6px',
              lineHeight: 1.4,
              overflow: 'hidden',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
            }}>
              {copyText}
            </div>
          )}
          {contributors.length > 0 && (
            <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '3px' }}>
              {contributors.map(c => (
                <span key={c} style={{ fontSize: '10px', fontWeight: 700, color: subHex, letterSpacing: '0.5px' }}>
                  {c}
                </span>
              )).reduce((acc: React.ReactNode[], el, i, arr) => {
                acc.push(el);
                if (i < arr.length - 1) acc.push(<span key={`sep-${i}`} style={{ fontSize: '10px', color: subHex }}> · </span>);
                return acc;
              }, [])}
            </div>
          )}
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{
            fontSize: '10px', fontWeight: 900, letterSpacing: '3px',
            color: subHex, textTransform: 'uppercase',
          }}>
            {month_name}
          </div>
          <div style={{
            fontFamily: 'var(--font-display, "Playfair Display", "Noto Sans KR", serif)',
            fontWeight: 900, fontSize: '20px', color: accentHex, lineHeight: 1,
          }}>
            {year}
          </div>
          {issue_number && (
            <div style={{ fontSize: '10px', color: subHex, marginTop: '4px', fontWeight: 700 }}>
              Vol.{issue_number}
            </div>
          )}
        </div>
      </div>

      {/* 푸터 */}
      <div style={{ padding: '0 24px 14px', flexShrink: 0 }}>
        <div style={{
          borderTop: '1px solid #C4B9AC',
          paddingTop: '10px',
          textAlign: 'center',
          fontSize: '8px',
          fontWeight: 700,
          letterSpacing: '3px',
          color: subHex,
          textTransform: 'uppercase',
        }}>
          Mairangi Bay · Auckland · New Zealand
        </div>
      </div>
    </div>
  );
}
