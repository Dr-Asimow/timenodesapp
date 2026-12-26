-- Haftalık program blokları.
-- day dolu  = takvime yerleşmiş blok (tekrarlıysa serinin ilk günü)
-- day boş   = kaydedilmiş blok (sağ paneldeki şablon)
-- until_day = tekrarın son geçerli günü (dahil); boş = süresiz.
-- skip_days = tekrarlı bloğun tek tek kaldırıldığı günler.
-- Saatler "HH:MM" metni; boş metin = girilmemiş.
-- Not: Tekrar çalıştırmaya karşı güvenli (idempotent) yazılmıştır.

create table if not exists public.program_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day date,
  until_day date,
  name text not null,
  goal text not null default '',
  category text not null default '',
  duration_min integer check (duration_min between 1 and 1440),
  start_time text not null default '',
  end_time text not null default '',
  repeat_kind text not null default 'none'
    check (repeat_kind in ('none', 'weekly', 'biweekly', 'monthly')),
  color text,
  position integer not null default 0,
  created_at timestamptz default now()
);
alter table public.program_blocks
  add column if not exists skip_days date[] not null default '{}';
create index if not exists program_blocks_user_day
  on public.program_blocks (user_id, day);
alter table public.program_blocks enable row level security;
drop policy if exists "Kendi program blokları" on public.program_blocks;
create policy "Kendi program blokları" on public.program_blocks
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
