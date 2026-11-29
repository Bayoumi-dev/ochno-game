-- Stats, match history, blocks and reports.
--
-- Only the game server reads and writes these tables (it connects as the database owner).
-- Row-level security is on with no policies, so the anon and authenticated roles that the
-- app's Supabase key uses can't see or change any of it.

create table public.player_stats (
  player_id uuid primary key references auth.users (id) on delete cascade,
  matches_played integer not null default 0,
  matches_won integer not null default 0,
  rounds_played integer not null default 0,
  rounds_won integer not null default 0,
  points integer not null default 0,
  catches integer not null default 0,
  updated_at timestamptz not null default now()
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  table_code text not null,
  mode text not null check (mode in ('private', 'quick')),
  rounds integer not null check (rounds > 0),
  started_at timestamptz not null,
  ended_at timestamptz not null default now()
);

-- One row per seat. Bots have no player_id. Deleting an account removes that player's
-- rows (and with them their name) from everyone's history.
create table public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  seat smallint not null,
  player_id uuid references auth.users (id) on delete cascade,
  name text not null,
  score integer not null,
  placement smallint not null,
  won boolean not null,
  primary key (match_id, seat)
);

create index match_players_by_player on public.match_players (player_id, match_id);

create table public.blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  blocked_name text not null,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index blocks_by_blocked on public.blocks (blocked_id);

-- Reports wait here for a person to review them. They outlive the accounts involved.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users (id) on delete set null,
  reported_id uuid references auth.users (id) on delete set null,
  reported_name text not null,
  table_code text not null,
  reason text not null check (reason in ('cheating', 'offensiveName', 'abusiveReactions', 'other')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.player_stats enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;

-- Records a finished match and adds it to each player's stats, all in one transaction.
--
-- match = {
--   "tableCode": "ABC123", "mode": "private", "rounds": 3, "startedAt": "<iso time>",
--   "players": [{ "seat": 0, "playerId": "<uuid or null>", "name": "Maya", "score": 512,
--                 "placement": 1, "won": true, "roundsWon": 2, "catches": 1 }, ...]
-- }
create function public.record_match(match jsonb) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_id uuid;
  p jsonb;
  rounds integer := (match ->> 'rounds')::integer;
begin
  insert into public.matches (table_code, mode, rounds, started_at)
  values (match ->> 'tableCode', match ->> 'mode', rounds, (match ->> 'startedAt')::timestamptz)
  returning id into new_id;

  for p in select * from jsonb_array_elements(match -> 'players') loop
    insert into public.match_players (match_id, seat, player_id, name, score, placement, won)
    values (
      new_id,
      (p ->> 'seat')::smallint,
      (p ->> 'playerId')::uuid,
      p ->> 'name',
      (p ->> 'score')::integer,
      (p ->> 'placement')::smallint,
      (p ->> 'won')::boolean
    );

    if p ->> 'playerId' is not null then
      insert into public.player_stats as s
        (player_id, matches_played, matches_won, rounds_played, rounds_won, points, catches)
      values (
        (p ->> 'playerId')::uuid,
        1,
        case when (p ->> 'won')::boolean then 1 else 0 end,
        rounds,
        (p ->> 'roundsWon')::integer,
        (p ->> 'score')::integer,
        (p ->> 'catches')::integer
      )
      on conflict (player_id) do update set
        matches_played = s.matches_played + excluded.matches_played,
        matches_won = s.matches_won + excluded.matches_won,
        rounds_played = s.rounds_played + excluded.rounds_played,
        rounds_won = s.rounds_won + excluded.rounds_won,
        points = s.points + excluded.points,
        catches = s.catches + excluded.catches,
        updated_at = now();
    end if;
  end loop;

  return new_id;
end;
$$;

revoke execute on function public.record_match(jsonb) from public, anon, authenticated;
