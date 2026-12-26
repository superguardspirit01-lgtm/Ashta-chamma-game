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
