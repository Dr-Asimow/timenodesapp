-- Aktivasyon çizelgesi: her gün için kalkış ve yatış saati ("HH:MM" metni).
-- Kullanıcı başına gün başına tek satır. Boş metin = girilmemiş.
-- Not: Tekrar çalıştırmaya karşı güvenli (idempotent) yazılmıştır.

create table if not exists public.activation_sleep (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  wake_time text not null default '',
  sleep_time text not null default '',
  updated_at timestamptz default now(),
  primary key (user_id, day)
);
alter table public.activation_sleep enable row level security;
drop policy if exists "Kendi uyku saatleri" on public.activation_sleep;
create policy "Kendi uyku saatleri" on public.activation_sleep
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
