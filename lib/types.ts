export interface Magazine {
  id: string;            // '2026-03'
  year: string;
  month_name: string;    // 'Mar'
  title: string;
  editor: string;
  image_url: string;
  pdf_url?: string | null;          // 통합 PDF (매거진 전체)
  article_count?: number;           // 개별 기사 수 (서가 UI 뱃지용)
  color_theme?: string | null;      // 레거시 컬러 테마 키 (ocean, forest, ...)
  cover_subtitle?: string | null;   // 표지 부제목
  contributors?: string[] | null;   // 기여자 목록
  // Phase 2 new fields
  accent_color?: string | null;     // 커스텀 액센트 색상 (hex)
  cover_filter?: string | null;     // 사진 필터 (none/warm/cool/bw/vivid/muted)
  cover_copy?: string | null;       // 표지 카피 문구
  cover_images?: string[] | null;   // 추가 표지 이미지 배열
  issue_number?: string | null;     // 이슈 번호 ('01', '02', ...)
  bg_color?: string | null;         // 배경색 (hex)
  sub_color?: string | null;        // 표지 보조 글씨색 (부제·지역명·월 등, hex)
  published?: boolean;              // 서가 노출 여부 (false면 숨김)
  cover_png_url?: string | null;
  cover_png_generated_at?: string | null;
  created_at?: string;
}

export interface Article {
  id: number;
  magazine_id: string;   // FK → magazines.id
  title: string;
  author: string;
  date: string;          // '2026.03.02'
  image_url: string;
  content: string;
  pdf_url?: string | null;          // 이미지/PDF 콘텐츠 URL
  article_type?: 'cover' | 'contents' | 'article' | null;
  sort_order?: number | null;
  page_start?: number | null;       // 통합 PDF 내 시작 페이지
  page_end?: number | null;         // 통합 PDF 내 끝 페이지
  // Phase 2 new fields
  template?: string | null;         // 기사 템플릿 키 (classic/split/photo-hero/...)
  article_images?: string[] | null; // 추가 기사 이미지 배열
  image_positions?: string[] | null; // 각 이미지의 object-position
  image_captions?: string[] | null;  // 각 이미지의 캡션
  article_status?: 'draft' | 'complete' | 'published' | null;
  style_overrides?: Record<string, unknown> | null; // 3A: 기사별 스타일 오버라이드 (StyleOverrides JSON)
  // 2D new fields — 템플릿 전용 입력 필드
  kicker?: string | null;              // TitleCard/PhotoHero 카테고리 라벨
  subtitle?: string | null;            // TitleCard/PhotoHero standfirst
  sidebar_title?: string | null;       // Sidebar 박스 제목
  sidebar_body?: string | null;        // Sidebar 박스 본문 (HTML 가능)
  directory_items?: DirectoryItem[] | null; // Directory 항목 배열
  quote_text?: string | null;          // PullQuote 인용 본문
  quote_attribution?: string | null;   // PullQuote 인용 출처
  png_url?: string | null;
  png_generated_at?: string | null;
  slug?: string | null;             // 정적 라우트 /magazine/[id]/[slug] 용 (published만 채워짐)
  created_at?: string;
}

export interface DirectoryItem {
  number?: string;        // '01' 자동 padded (수동 편집 가능)
  title: string;
  page?: number;
  description?: string;
}

export interface ArticleReaction {
  id: number;
  article_id: number;
  type: 'like' | 'comment';
  content?: string | null;
  author_name: string;
  created_at: string;
}

export interface Blog {
  id: number;
  category: 'Little 15 Mins' | 'Home Learning' | 'School Log' | 'Settlement' | 'Life in Aotearoa' | 'Travelers' | 'Local Guide';
  title: string;
  author: string;        // default 'Yussi'
  date: string;
  image_url: string;
  content: string;
  slug: string;
  /** 선택 텍스트 컬럼은 '' 를 쓰지 않는다 — DB 트리거가 NULL 로 정규화 (2026-09-08) */
  meta_description?: string | null;
  og_image_url?: string | null;
  published: boolean;
  view_count?: number;
  tags?: string[];
  publish_at?: string | null;
  is_sponsored?: boolean;
  sponsor_name?: string | null;
  featured?: boolean;
  is_hero?: boolean;
  hero_order?: number;
  created_at?: string;
  info_block_html?: string | null;
  cover_caption?: string | null;
  letter_to?: 'M' | 'H' | 'J' | null;
  /** 편집 컬럼이 실제로 바뀔 때만 DB 트리거가 갱신 — dateModified/lastmod 원천 (W4-A) */
  updated_at?: string;
  /** <title>/og:title 전용 제목. 없으면 title (D2, W4-B 렌더링) */
  seo_title?: string | null;
  /** 한국어 요약 블록 — <section lang="ko"> (D1, W4-B 렌더링) */
  summary_ko?: string | null;
  /** FAQPage JSON-LD + 본문 FAQ. DB CHECK 로 배열만 허용 */
  faq_json?: BlogFaqItem[] | null;
  /** 편집자가 고른 관련 글 slug. 관리자 폼이 후보 목록에 없는 항목을 붉게 표시한다(RelatedSuggestions);
   *  그래도 남아 있으면 상세 페이지가 조용히 건너뛴다 */
  related_slugs?: string[] | null;
  og_image_alt?: string | null;
  /** 캐러셀 시리즈명 — 관련 글 추천의 시리즈 신호(lib/link-suggest.mjs)에 쓰인다 */
  carousel_series_name?: string | null;
}

export interface BlogFaqItem {
  q: string;
  a: string;
}

export interface Comment {
  id: number;
  blog_id: number;
  name: string;
  email: string;
  content: string;
  approved: boolean;
  created_at: string;
  parent_id?: number | null;
  is_admin?: boolean;
  blog?: { title: string; slug: string };
}

/** 공개 화면에 나가는 댓글 — email·approved 가 없다(`COMMENT_PUBLIC_COLUMNS` 와 1:1). */
export type PublicComment = Pick<Comment, 'id' | 'blog_id' | 'name' | 'content' | 'created_at' | 'parent_id' | 'is_admin'>;

export interface FamilyMember {
  id: number;
  name: string;
  role: string;
  bio: string;
  image_url: string;
  sort_order: number;
}

// 모달용 통합 타입
export type DetailItem = (Article | Blog) & {
  category?: string;
};

export interface HeroSlide {
  id: number;
  title: string;
  subtitle?: string | null;
  image_url: string;
  link_url?: string | null;
  sort_order: number;
  is_visible: boolean;
  created_at?: string;
}

// HeroCarousel에서 사용하는 통합 타입
export interface HeroCarouselItem {
  id: string;           // blog:{id} or slide:{id}
  title: string;
  subtitle?: string;
  image_url: string;
  category?: string;
  author?: string;
  date?: string;
  content?: string;
  slug?: string;        // 블로그: /blog/{slug}
  link_url?: string;    // 커스텀 슬라이드: 임의 링크
  is_custom?: boolean;
}

// 새 HeroCarousel 슬라이드 타입 (5-slide showcase)
export interface CarouselSlide {
  key: string;
  type: 'blog' | 'magazine' | 'storypress';
  label: string;
  title: string;
  subtitle?: string;
  image_url?: string;
  cta_text: string;
  blog?: Blog;
  link_url?: string;
}

export interface ArticlePage {
  id?: number;
  article_id: number;
  page_number: number;
  template: string;      // classic/photo-hero/photo-essay/gallery/text-only/split
  content: string;
  images: string[];
  image_positions?: string[] | null;
  caption?: string | null;
  captions?: string[] | null;   // 사진별 캡션 (images[i] ↔ captions[i])
  png_url?: string | null;
  png_generated_at?: string | null;
}

export interface GalleryItem {
  id: number;
  image_url: string;
  // 신규 필드 (photographer exhibition)
  title?: string | null;
  comment?: string | null;
  photographer?: string | null;   // 'Min' | 'Hyun' | 'Jin' | 'PeNnY' | 'Yussi'
  taken_date?: string | null;
  location?: string | null;
  published?: boolean;
  // 레거시 필드
  caption?: string | null;
  category?: string | null;
  date?: string | null;
  sort_order: number;
  created_at?: string;
}

export interface LandingPhoto {
  id: number;
  image_url: string;
  caption?: string | null;
  photographer?: string | null;
  published: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}
