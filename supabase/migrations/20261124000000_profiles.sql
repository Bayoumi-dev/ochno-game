-- Player profiles. One row per Supabase auth user (anonymous or Google-linked).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Players can read their own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Players can create their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Players can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Deleting the auth user deletes the profile (on delete cascade), which backs
-- the in-app and web account-deletion flows Google Play requires.
