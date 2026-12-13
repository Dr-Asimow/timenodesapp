-- Time coin cüzdanı: her odak (sayaç) dakikası = 1 coin.
-- Kazanılan coin önce "bekleyen" (pending) kısma girer (en fazla 500);
-- kullanıcı HUD'daki "+N" butonuna tıklayınca ana bakiyeye (coins) geçer.
--
-- Güvenlik: tabloya istemciden doğrudan yazılamaz (yalnız SELECT politikası var).
-- Tüm değişiklikler aşağıdaki security definer fonksiyonlardan geçer; 500 sınırı
-- burada, sunucuda uygulanır.
-- Eski sistemde coin saklanmıyordu (haftalık dakikadan hesaplanıyordu), bu yüzden
-- herkes 0'dan başlar. Not: Tekrar çalıştırmaya karşı güvenli (idempotent) yazılmıştır.

create table if not exists public.coin_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  coins integer not null default 0,
  pending integer not null default 0,
  updated_at timestamptz default now()
);
alter table public.coin_wallets enable row level security;
drop policy if exists "Kendi cüzdanını gör" on public.coin_wallets;
create policy "Kendi cüzdanını gör" on public.coin_wallets
  for select using (user_id = auth.uid());

-- Bekleyen coin ekle (sayaç dakikası kaydedilince). Bekleyen en fazla 500.
create or replace function public.add_pending_coins(amount integer)
returns table (coins integer, pending integer)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  a integer := greatest(0, least(coalesce(amount, 0), 600));
begin
  if uid is null then
    raise exception 'Oturum açık değil';
  end if;
  insert into coin_wallets as w (user_id, pending)
    values (uid, least(500, a))
  on conflict (user_id) do update
    set pending = least(500, w.pending + a),
        updated_at = now();
  return query select w.coins, w.pending from coin_wallets w where w.user_id = uid;
end;
$$;

-- Hasat: bekleyen coin'i ana bakiyeye aktar.
create or replace function public.harvest_coins()
returns table (coins integer, pending integer)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Oturum açık değil';
  end if;
  insert into coin_wallets (user_id) values (uid)
  on conflict (user_id) do nothing;
  update coin_wallets w
    set coins = w.coins + w.pending,
        pending = 0,
        updated_at = now()
    where w.user_id = uid;
  return query select w.coins, w.pending from coin_wallets w where w.user_id = uid;
end;
$$;

revoke execute on function public.add_pending_coins(integer) from anon;
revoke execute on function public.harvest_coins() from anon;
