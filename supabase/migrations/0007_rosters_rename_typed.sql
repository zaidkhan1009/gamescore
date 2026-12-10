-- Team rosters of 2 or 4 players, renaming, and games finished by typing the score.
alter table public.teams
  add column p1 uuid references public.players (id),
  add column p2 uuid references public.players (id),
  add column p3 uuid references public.players (id),
  add column p4 uuid references public.players (id),
  -- Empty (teams saved before rosters), two players, or four; nobody twice.
  add constraint teams_roster_check check (
    num_nonnulls(p1, p2, p3, p4) = 0
    or (p1 is not null and p2 is not null and p1 <> p2
        and ((p3 is null and p4 is null)
          or (p3 is not null and p4 is not null and p3 <> p4 and p3 not in (p1, p2) and p4 not in (p1, p2))))
  );

alter table public.games add column final_entry boolean not null default false;

-- Only names and rosters can change; ids never do, so history follows a rename.
grant update (name) on public.players to anon, authenticated;
grant update (name) on public.tournaments to anon, authenticated;
grant update (name, p1, p2, p3, p4) on public.teams to anon, authenticated;

do $$
declare
  t text;
  member constant text := 'exists (select 1 from public.members m where m.user_id = (select auth.uid()))';
begin
  foreach t in array array['players', 'teams', 'tournaments'] loop
    execute format('create policy "rename %s" on public.%I for update to anon using (true) with check (true)', t, t);
    execute format('create policy "members update" on public.%I for update to authenticated using (%s) with check (%s)', t, member, member);
  end loop;
end $$;
