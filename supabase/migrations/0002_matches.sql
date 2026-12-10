-- A match is best of 1, 3, 5 or 7 games.
create table public.matches (
  id uuid primary key,
  format text not null check (format in ('singles', 'doubles')),
  best_of int not null check (best_of in (1, 3, 5, 7)),
  a1 uuid not null references public.players (id),
  a2 uuid references public.players (id),
  b1 uuid not null references public.players (id),
  b2 uuid references public.players (id),
  deciding_switch boolean not null default false,
  games_a int not null default 0 check (games_a >= 0),
  games_b int not null default 0 check (games_b >= 0),
  winner text check (winner in ('A', 'B')),
  status text not null default 'in_progress' check (status in ('in_progress', 'finished', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((format = 'singles' and a2 is null and b2 is null) or (format = 'doubles' and a2 is not null and b2 is not null))
);
create index matches_created_at_idx on public.matches (created_at desc);

alter table public.games
  add column starts_expedite boolean not null default false,
  add constraint games_match_id_fkey foreign key (match_id) references public.matches (id);
create index games_match_id_idx on public.games (match_id);

alter table public.matches enable row level security;
create policy "read matches" on public.matches for select to anon using (true);
create policy "add matches" on public.matches for insert to anon with check (true);
create policy "update matches" on public.matches for update to anon using (true) with check (true);

revoke all on public.matches from anon, authenticated;
grant select, insert, update on public.matches to anon;
