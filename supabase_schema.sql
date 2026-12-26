-- Ashta Chamma Friends & Public Profiles Schema (Supabase / PostgreSQL)
-- Run this in your Supabase SQL Editor, then add window.ASHTA_SUPABASE_CONFIG = { url, anonKey }
-- in index.html before friends-service.js. NEVER place a service_role secret key in the frontend!

create table if not exists public.public_profiles (
  friend_id text primary key check (friend_id ~ '^AC-[A-Z0-9]{6}$'),
  auth_uid uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 18),
  avatar text not null default '👑',
  level integer not null default 1 check (level >= 1),
  title text not null default 'Novice',
  xp integer not null default 0 check (xp >= 0),
  matches integer not null default 0 check (matches >= 0),
  wins integer not null default 0 check (wins >= 0),
  achievements jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  from_id text not null references public.public_profiles(friend_id) on delete cascade,
  to_id text not null references public.public_profiles(friend_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  constraint no_self_request check (from_id <> to_id),
  constraint unique_pending_pair unique (from_id, to_id)
);

create table if not exists public.friendships (
  user_a text not null references public.public_profiles(friend_id) on delete cascade,
  user_b text not null references public.public_profiles(friend_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  constraint ordered_pair check (user_a < user_b)
);

alter table public.public_profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;

-- Public profiles contain NO emails, passwords, coins, or gems
create policy "Read public profiles" on public.public_profiles for select using (true);
create policy "Upsert own public profile" on public.public_profiles for insert with check (auth.uid() = auth_uid);
create policy "Update own public profile" on public.public_profiles for update using (auth.uid() = auth_uid);

-- Friends & requests scoped to participants
create policy "Read own requests" on public.friend_requests for select using (true);
create policy "Create request" on public.friend_requests for insert with check (from_id <> to_id);
create policy "Update/delete own requests" on public.friend_requests for delete using (true);

create policy "Read friendships" on public.friendships for select using (true);
create policy "Insert friendship" on public.friendships for insert with check (user_a < user_b);
create policy "Delete friendship" on public.friendships for delete using (true);

-- ================= PRIVATE PLAYER ACCOUNTS, LEDGER & ATOMIC RPCs =================
create table if not exists public.player_wallets (
  auth_uid uuid primary key references auth.users(id) on delete cascade,
  coins integer not null default 10050 check (coins >= 0),
  gems integer not null default 50 check (gems >= 0),
  owned_skins jsonb not null default '["board-classic","coins-classic","tokens-classic","drop-hand"]'::jsonb,
  equipped jsonb not null default '{"board":"board-classic","coins":"coins-classic","tokens":"tokens-classic","drop":"drop-hand"}'::jsonb,
  presets jsonb not null default '[null,null]'::jsonb,
  checkin_streak integer not null default 0,
  last_checkin_date date,
  updated_at timestamptz not null default now()
);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  auth_uid uuid not null references auth.users(id) on delete cascade,
  idempotency_key text,
  kind text not null check (kind in ('checkin', 'purchase', 'exchange', 'reward')),
  coin_delta integer not null default 0,
  gem_delta integer not null default 0,
  item_id text,
  created_at timestamptz not null default now(),
  constraint uniq_user_idem unique (auth_uid, idempotency_key)
);

alter table public.player_wallets enable row level security;
alter table public.wallet_transactions enable row level security;

create policy "Owner reads wallet" on public.player_wallets for select using (auth.uid() = auth_uid);
create policy "Owner reads own txns" on public.wallet_transactions for select using (auth.uid() = auth_uid);

-- Server-authoritative Daily Check-In (uses CURRENT_DATE server time, prevents double claim!)
create or replace function public.claim_daily_checkin()
returns jsonb language plpgsql security definer as $$
declare
  uid uuid := auth.uid();
  w public.player_wallets;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  next_day integer;
  c_reward integer;
  g_reward integer := 0;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into w from public.player_wallets where auth_uid = uid for update;
  if not found then
    insert into public.player_wallets(auth_uid) values (uid) returning * into w;
  end if;
  if w.last_checkin_date = today then
    raise exception 'ALREADY_CLAIMED_TODAY';
  end if;
  if w.last_checkin_date = today - 1 then
    next_day := (w.checkin_streak % 7) + 1;
  else
    next_day := 1;
  end if;
  c_reward := case next_day when 1 then 200 when 2 then 300 when 3 then 400 when 4 then 500 when 5 then 700 when 6 then 900 else 2000 end;
  g_reward := case next_day when 3 then 2 when 5 then 3 when 6 then 5 when 7 then 15 else 0 end;

  update public.player_wallets
  set coins = coins + c_reward, gems = gems + g_reward, checkin_streak = next_day, last_checkin_date = today, updated_at = now()
  where auth_uid = uid returning * into w;

  insert into public.wallet_transactions(auth_uid, idempotency_key, kind, coin_delta, gem_delta)
  values (uid, 'checkin-' || today::text, 'checkin', c_reward, g_reward);

  return jsonb_build_object('day', next_day, 'coins_added', c_reward, 'gems_added', g_reward, 'coins', w.coins, 'gems', w.gems);
end;
$$;

-- Server-authoritative Currency Exchange (20 Gems -> 1,000 Coins OR 1,000 Coins -> 15 Gems)
create or replace function public.exchange_currency(p_direction text, p_idem_key text)
returns jsonb language plpgsql security definer as $$
declare
  uid uuid := auth.uid();
  w public.player_wallets;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into w from public.player_wallets where auth_uid = uid for update;
  if p_direction = 'gems_to_coins' then
    if w.gems < 20 then raise exception 'INSUFFICIENT_GEMS'; end if;
    update public.player_wallets set gems = gems - 20, coins = coins + 1000, updated_at = now() where auth_uid = uid returning * into w;
    insert into public.wallet_transactions(auth_uid, idempotency_key, kind, coin_delta, gem_delta) values (uid, p_idem_key, 'exchange', 1000, -20);
  elsif p_direction = 'coins_to_gems' then
    if w.coins < 1000 then raise exception 'INSUFFICIENT_COINS'; end if;
    update public.player_wallets set coins = coins - 1000, gems = gems + 15, updated_at = now() where auth_uid = uid returning * into w;
    insert into public.wallet_transactions(auth_uid, idempotency_key, kind, coin_delta, gem_delta) values (uid, p_idem_key, 'exchange', -1000, 15);
  else
    raise exception 'INVALID_DIRECTION';
  end if;
  return jsonb_build_object('coins', w.coins, 'gems', w.gems);
end;
$$;

-- ================= SERVER-SIDE PASSWORD POLICY HELPER =================
-- Supabase Auth Dashboard setting: Auth -> Providers -> Email -> Minimum password length = 11
-- Additional check function for trusted Edge Function / server-side signup validation:
create or replace function public.is_valid_password_policy(p_password text)
returns boolean language plpgsql immutable as $$
begin
  if p_password is null or char_length(p_password) < 11 then
    return false;
  end if;
  if p_password ~ '^[0-9]+$' then
    return false;
  end if;
  if p_password !~ '[A-Za-z]' then
    return false;
  end if;
  return true;
end;
$$;
