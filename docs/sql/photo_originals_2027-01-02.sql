-- 사진 촬영 위치 지우기 전 원본을 두는 비공개 보관함. 관리자만 넣고 볼 수 있다.
-- 정리가 끝나고 이상이 없으면 보관함을 비우고 지운다(원본에는 위치가 남아 있다).
INSERT INTO storage.buckets (id, name, public) VALUES ('photo-originals', 'photo-originals', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY photo_originals_admin_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'photo-originals' AND (SELECT public.mhj_is_admin()));
CREATE POLICY photo_originals_admin_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'photo-originals' AND (SELECT public.mhj_is_admin()));
