-- Profile pictures: the app ships a set of pictures; a profile stores which one (0-based).
alter table public.profiles
  add column if not exists avatar smallint check (avatar between 0 and 31);
