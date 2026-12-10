-- Optional team names, and the winning shot recorded with a point.
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 30),
  created_at timestamptz not null default now()
);
create unique index teams_name_unique on public.teams (lower(name));

alter table public.matches
  add column team_a_id uuid references public.teams (id),
  add column team_b_id uuid references public.teams (id);

create or replace view public.game_points with (security_invoker = true) as
select g.id as game_id,
       e.ord as event_number,
       (e.value ->> 'by')::uuid as player_id,
       e.value ->> 'reason' as reason,
       e.value ->> 'to' as won_by_side,
       (e.value ->> 'at')::timestamptz as played_at,
       (e.value -> 'shot' ->> 'by')::uuid as shot_by,
       e.value -> 'shot' ->> 'kind' as shot_kind
from public.games g
cross join lateral jsonb_array_elements(g.events) with ordinality as e(value, ord)
where e.value ->> 'type' = 'point';

alter table public.teams enable row level security;
create policy "read teams" on public.teams for select to anon using (true);
create policy "add teams" on public.teams for insert to anon with check (true);

revoke all on public.teams from anon, authenticated;
grant select, insert on public.teams to anon;
