-- Aktivasyon çizelgesi: aktivite başına serbest metin not.
-- Not: Tekrar çalıştırmaya karşı güvenli (idempotent) yazılmıştır.
alter table public.activation_entries
  add column if not exists note text not null default '';
