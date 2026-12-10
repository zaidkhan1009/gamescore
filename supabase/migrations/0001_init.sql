-- Players picked from a list when setting up a game.
create table public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 30),
  created_at timestamptz not null default now()
);
create unique index players_name_unique on public.players (lower(name));

-- One row per game. `events` is the source of truth; score and winner are copies for querying.
create table public.games (
  id uuid primary key,
  match_id uuid,
  game_number int not null default 1,
  format text not null check (format in ('singles', 'doubles')),
  a1 uuid not null references public.players (id),
  a2 uuid references public.players (id),
  b1 uuid not null references public.players (id),
  b2 uuid references public.players (id),
  first_server uuid not null references public.players (id),
  first_receiver uuid not null references public.players (id),
  deciding_switch boolean not null default false,
  events jsonb not null default '[]'::jsonb check (jsonb_typeof(events) = 'array'),
  score_a int not null default 0 check (score_a >= 0),
  score_b int not null default 0 check (score_b >= 0),
  winner text check (winner in ('A', 'B')),
  status text not null default 'in_progress' check (status in ('in_progress', 'finished', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((format = 'singles' and a2 is null and b2 is null) or (format = 'doubles' and a2 is not null and b2 is not null))
);
create index games_created_at_idx on public.games (created_at desc);

-- One row per point, for later history and cross-game stats.
create view public.game_points with (security_invoker = true) as
select g.id as game_id,
       e.ord as event_number,
       (e.value ->> 'by')::uuid as player_id,
       e.value ->> 'reason' as reason,
       e.value ->> 'to' as won_by_side,
       (e.value ->> 'at')::timestamptz as played_at
from public.games g
cross join lateral jsonb_array_elements(g.events) with ordinality as e(value, ord)
where e.value ->> 'type' = 'point';

-- No sign-in yet: anyone holding the publishable key can read, add and update. Nothing can be deleted.
alter table public.players enable row level security;
alter table public.games enable row level security;

create policy "read players" on public.players for select to anon using (true);
create policy "add players" on public.players for insert to anon with check (true);
create policy "read games" on public.games for select to anon using (true);
create policy "add games" on public.games for insert to anon with check (true);
create policy "update games" on public.games for update to anon using (true) with check (true);

revoke all on public.players, public.games, public.game_points from anon, authenticated;
grant select, insert on public.players to anon;
grant select, insert, update on public.games to anon;
grant select on public.game_points to anon;
