-- Profile photos. Players upload a JPEG through the game server (PUT /me/photo), which
-- checks it, stores it in the public `avatars` bucket and keeps its public URL here.
alter table public.profiles
  add column if not exists photo_url text;

-- Only the server sets photo_url, so it always points at a photo the server checked:
-- players may still write their own name and picture, but not the photo column.
revoke insert, update on public.profiles from anon, authenticated;
grant insert (id, display_name, avatar) on public.profiles to authenticated;
grant update (display_name, avatar, updated_at) on public.profiles to authenticated;

-- Public bucket: anyone can read a photo by its URL. There are no write policies for
-- clients, so only the service role (the game server) uploads and deletes.
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
on conflict do nothing;
