-- Not klasörleri + not kartlarının sabit sırası.
-- position: ana sayfada notlar ve klasörler aynı sırayı paylaşır; klasör içinde ayrı sıra.
-- folder_id boş = not ana sayfada. Klasör silinirse notlar silinmez, ana sayfaya döner.
-- Not: Tekrar çalıştırmaya karşı güvenli (idempotent) yazılmıştır.

create table if not exists public.note_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default '',
  color text,
  position integer not null default 0,
  created_at timestamptz default now()
);
create index if not exists note_folders_user on public.note_folders (user_id);
alter table public.note_folders enable row level security;
drop policy if exists "Kendi not klasörleri" on public.note_folders;
create policy "Kendi not klasörleri" on public.note_folders
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

alter table public.note_cards
  add column if not exists folder_id uuid references public.note_folders(id) on delete set null,
  add column if not exists position integer;

-- Mevcut notlar bugünkü görünen sırayla (son düzenlenen önce) sabitlenir
update public.note_cards n
set position = s.rn
from (
  select id, row_number() over (partition by user_id order by updated_at desc) as rn
  from public.note_cards
) s
where s.id = n.id and n.position is null;
