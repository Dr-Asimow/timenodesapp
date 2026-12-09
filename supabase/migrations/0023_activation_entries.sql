-- Haftalık Aktivasyon Çizelgesi (deneysel): her satır bir aktivite kaydı.
-- Saat aralığı "HH:MM" metni olarak tutulur. Puanlar 0–10:
-- wanting = isteklilik (önce), enjoyment = hoşlanma, achievement = başarı (sonra).
-- Not: Tekrar çalıştırmaya karşı güvenli (idempotent) yazılmıştır.

create table if not exists public.activation_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  start_time text not null,
  end_time text not null,
  name text not null,
  wanting smallint not null default 0 check (wanting between 0 and 10),
  enjoyment smallint not null default 0 check (enjoyment between 0 and 10),
  achievement smallint not null default 0 check (achievement between 0 and 10),
  created_at timestamptz default now()
);
create index if not exists activation_entries_user_day
  on public.activation_entries (user_id, day);
alter table public.activation_entries enable row level security;
drop policy if exists "Kendi aktivasyon kayıtları" on public.activation_entries;
create policy "Kendi aktivasyon kayıtları" on public.activation_entries
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
