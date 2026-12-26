-- Konu "kaldırma": konu silinmez, yalnızca gizlenir. Böylece topic_minutes'teki
-- geçmiş süreler (on delete cascade ile) kaybolmaz, istatistiklerde adıyla kalır.
alter table public.topics add column if not exists archived boolean not null default false;
