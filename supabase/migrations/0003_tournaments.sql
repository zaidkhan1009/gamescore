create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index tournaments_name_unique on public.tournaments (lower(name));

-- best_of 0 means unlimited. An ended unlimited match that is level has status 'finished' and no winner.
alter table public.matches
  drop constraint matches_best_of_check,
  add constraint matches_best_of_check check (best_of in (0, 1, 3, 5, 7)),
  add column points_to_win int not null default 11 check (points_to_win between 3 and 99),
  add column serve_every int not null default 2 check (serve_every between 1 and 10),
  add column tournament_id uuid references public.tournaments (id);
create index matches_tournament_id_idx on public.matches (tournament_id);

alter table public.tournaments enable row level security;
create policy "read tournaments" on public.tournaments for select to anon using (true);
create policy "add tournaments" on public.tournaments for insert to anon with check (true);

revoke all on public.tournaments from anon, authenticated;
grant select, insert on public.tournaments to anon;
