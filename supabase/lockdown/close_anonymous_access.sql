-- Run once, only after at least one account is in `members`. From then on the app asks for sign-in.
do $$
declare
  p record;
begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and roles = '{anon}' loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

revoke all on public.players, public.games, public.matches, public.tournaments, public.teams, public.game_points from anon;
