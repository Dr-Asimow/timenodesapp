-- Notlar sayfası: serbest not kartları (başlık + metin).
-- reminder_at: bu not için kurulan son hatırlatıcının zamanı (kartta rozet için)
-- calendar_day: notun takvime eklendiği gün (kartta rozet için)
-- Not: Tekrar çalıştırmaya karşı güvenli (idempotent) yazılmıştır.

create table if not exists public.note_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '',
  body text not null default '',
  reminder_at timestamptz,
  calendar_day date,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists note_cards_user_updated
  on public.note_cards (user_id, updated_at desc);
alter table public.note_cards enable row level security;
drop policy if exists "Kendi not kartları" on public.note_cards;
create policy "Kendi not kartları" on public.note_cards
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
