/** 블로그 카테고리 — 어드민 + 라이브 공유 상수 */
export const BLOG_CATEGORIES = [
  'Little 15 Mins',
  'Home Learning',
  'School Log',
  'Settlement',
  'Life in Aotearoa',
  'Travelers',
  'Local Guide',
] as const;

export type BlogCategory = (typeof BLOG_CATEGORIES)[number];

/** 카테고리 → URL slug (정적 라우트 /blog/category/[slug]) */
export const CATEGORY_TO_SLUG: Record<BlogCategory, string> = {
  'Little 15 Mins': 'little-15-mins',
  'Home Learning': 'home-learning',
  // 2026-11-06 'Whānau'(whanau) → 'School Log'. 옛 주소 /blog/category/whanau 는 next.config.mjs 에서 308.
  'School Log': 'school-log',
  'Settlement': 'settlement',
  'Life in Aotearoa': 'life-in-aotearoa',
  'Travelers': 'travelers',
  'Local Guide': 'local-guide',
};

/**
 * 카테고리 → 허브 링크. 매핑에 없는(폐기된) 카테고리는 /blog 로 — `/blog?category=…` 는 목록 라우트가
 * searchParams 를 읽지 않아(P-27 회피) 아무 필터도 안 걸리는 죽은 링크였다 (2026-09-08 W1-B).
 */
export function categoryHref(category: string): string {
  const slug = CATEGORY_TO_SLUG[category as BlogCategory];
  return slug ? `/blog/category/${slug}` : '/blog';
}

/** URL slug → 카테고리 (역방향) */
export const SLUG_TO_CATEGORY: Record<string, BlogCategory> = Object.fromEntries(
  (Object.entries(CATEGORY_TO_SLUG) as Array<[BlogCategory, string]>).map(
    ([cat, slug]) => [slug, cat],
  ),
);

/**
 * 공개 페이지 blogs 쿼리 컬럼 화이트리스트 — select('*') 금지.
 * content_backup·insight_kr 등 비공개 컬럼이 RSC 페이로드로 HTML 에 직렬화되는 것을 막는다
 * (2026-09-04 감사: content_backup 의 아이 실명이 페이지 소스에 노출됐던 P0 사고).
 */
export const BLOG_CARD_COLUMNS =
  'id, category, title, seo_title, author, date, image_url, content, slug, meta_description, og_image_url, published, view_count, tags, is_sponsored, letter_to, updated_at';

/** 상세 페이지 맨 아래 아카이브 이전·다음 글자 줄(2026-09-11 W6-C, 2026-11-09 사진 뺌). 카드 컬럼은 본문(`content`)까지 실어 이웃 두 편에 쓰기엔 무겁다. */
export const BLOG_ADJACENT_COLUMNS = 'id, title, slug';

/**
 * 사이트 검색(2026-09-11 W6-D). 후보는 가벼운 칸만 싣고 본문은 **거르기만** 한다 — 81편 본문을 검색마다 받을 이유가 없다.
 * 스니펫용 본문은 최종 상위 몇 편만 따로(`BLOG_SEARCH_BODY_COLUMNS`).
 */
export const BLOG_SEARCH_COLUMNS = 'id, title, slug, category, tags, meta_description, date, image_url, view_count';
export const BLOG_SEARCH_BODY_COLUMNS = 'id, content';

/**
 * 상세 페이지(/blog/[slug]) 전용 — 카드 컬럼 + 본문 렌더링에 추가로 필요한 컬럼.
 * seo_title·summary_ko·faq_json·related_slugs·og_image_alt 는 W4-A(2026-09-08)에서 컬럼·anon grant 까지
 * 마련한 SEO 운영 컬럼 — 렌더링은 W4-B. seo_title 은 목록 JSON-LD headline 도 써서 카드 컬럼에 있다(2026-10-22). 새 공개 컬럼 추가 절차는 docs/DB_SCHEMA.md §blogs 가 정본
 * (grant 가 코드보다 먼저 — 없으면 anon select 가 42501 로 전면 실패. scripts/audit-anon-column-grant.mjs 가 PR 에서 확인).
 */
export const BLOG_DETAIL_COLUMNS =
  `${BLOG_CARD_COLUMNS}, created_at, sponsor_name, cover_caption, info_block_html, summary_ko, faq_json, related_slugs, og_image_alt`;

/**
 * sitemap 전용 최소 컬럼. 상수로 두는 이유는 `scripts/audit-anon-column-grant.mjs` 가
 * lib/constants.ts 의 BLOG_*_COLUMNS 만 보기 때문 — 라우트에 인라인으로 적은 select 는
 * anon grant 가드의 사각지대다(grant 누락 시 sitemap 이 블로그 0건으로 조용히 비어 나간다).
 */
export const BLOG_SITEMAP_COLUMNS = 'slug, category, created_at, updated_at';

/**
 * RSS 피드 전용(app/feed.xml) — 전문(content)까지 싣는다.
 * seo_title: 피드의 <title> 은 searchTitle() — 지면 제목의 [Edu]·[Y7] 표기가 구독자에게 새지 않게(2026-10-23).
 */
export const BLOG_FEED_COLUMNS =
  'id, title, seo_title, author, date, image_url, category, slug, meta_description, content, created_at, publish_at, updated_at';

/** AI 인덱스 전용(app/llms-full.txt) — 상위 글의 전문 + 목록용 메타. 제목은 searchTitle()(seo_title) */
export const BLOG_LLMS_COLUMNS =
  'slug, title, seo_title, meta_description, category, date, created_at, updated_at, content, view_count, summary_ko';

/** AI 인덱스 요약판(app/llms.txt) 의 대표 글 목록 — 인라인 select 였던 것을 anon grant 감사 대상으로 옮겼다 */
export const BLOG_LLMS_INDEX_COLUMNS =
  'slug, title, seo_title, meta_description, category, view_count';

/** 관련 글 카드(getRelatedBlogs) 전용 — 카드 컬럼보다 가벼운 최소 컬럼 */
export const BLOG_RELATED_COLUMNS =
  'id, title, author, date, image_url, category, slug, view_count';

/**
 * 공개 댓글 목록 컬럼 — 글 상세 서버 렌더(page.tsx)와 GET /api/comments 가 함께 쓴다.
 * ⚠ email·approved 는 절대 넣지 말 것: 이 행들은 그대로 클라이언트 컴포넌트 props(=HTML 안 RSC 데이터)로 나간다.
 * `lib/types.ts` 의 PublicComment 와 1:1.
 */
export const COMMENT_PUBLIC_COLUMNS = 'id, blog_id, name, content, created_at, parent_id, is_admin';

/**
 * 캐러셀 API(app/api/carousel/*) 전용 — `components/carousel/types.ts` 의
 * CarouselBlogRow 와 1:1. 라우트가 `data as CarouselBlogRow` 로 캐스팅하므로
 * 여기서 컬럼이 빠져도 tsc 는 침묵한다 — 인터페이스에 필드를 추가하면
 * 이 목록에도 반드시 같이 추가할 것.
 */
export const CAROUSEL_BLOG_COLUMNS =
  'id, title, category, slug, meta_description, image_url, carousel_enabled, carousel_title, carousel_subtitle, carousel_points, carousel_summary, carousel_summary_kr, carousel_yussi_take, carousel_yussi_take_kr, carousel_cta, carousel_style';

/**
 * 글 끝에 StoryPress 카드를 붙이는 카테고리 — 아이 영어·학습 글(2026-09-11 W6-C).
 * `BlogCategory` 로 타입을 묶어 두어 카테고리 이름이 바뀌면 tsc 가 잡는다.
 * (홈 "Four Pillars" 와 `lib/pillars.ts` 는 2026-11 개혁에서 없어졌다. 카드는 학습 글 전반에 붙인다.)
 */
const STORYPRESS_CARD_CATEGORIES: readonly BlogCategory[] = ['Little 15 Mins', 'Home Learning'];
export const isStoryPressCardCategory = (category: string): boolean =>
  (STORYPRESS_CARD_CATEGORIES as readonly string[]).includes(category);

/**
 * 구독 폼의 위치 라벨 = `subscribers.source` 값. 서버(`/api/subscribe`)는 이 목록 밖의 값을 'other' 로 저장한다 —
 * 가입 출처는 이 컬럼 하나뿐이라 아무 문자열이나 쌓이면 못 쓴다(2026-09-11 W6-C).
 */
export const SUBSCRIBE_SOURCES = [
  'homepage_bottom',
  'blog_mid',     // 2026-10-13 본문 중간 CTA 폐기 — 새로 쓰이지 않지만 기존 구독자 행이 이 값을 가진다
  'blog_detail',  // 블로그 상세의 유일한 CTA. 2026-10-13 전엔 '댓글 아래', 이후엔 '본문 바로 뒤'
  'mairangi_notes_index',
  'mairangi_notes_issue',
  'magazine_coming_soon',
  'unknown',
] as const;
export type SubscribeSource = (typeof SUBSCRIBE_SOURCES)[number];
