-- Sign-in: only accounts listed in `members` may use the data. Adding this changes nothing for anon yet.
create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.members enable row level security;
-- Each person can see only their own entry. Nobody can add themselves: entries are made in the dashboard.
create policy "read own membership" on public.members for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.members from anon, authenticated;
grant select on public.members to authenticated;

do $$
declare
  t text;
  member constant text := 'exists (select 1 from public.members m where m.user_id = (select auth.uid()))';
begin
  foreach t in array array['players', 'games', 'matches', 'tournaments', 'teams'] loop
    execute format('create policy "members read" on public.%I for select to authenticated using (%s)', t, member);
    execute format('create policy "members add" on public.%I for insert to authenticated with check (%s)', t, member);
    execute format('grant select, insert on public.%I to authenticated', t);
  end loop;
  foreach t in array array['games', 'matches'] loop
    execute format('create policy "members update" on public.%I for update to authenticated using (%s) with check (%s)', t, member, member);
    execute format('grant update on public.%I to authenticated', t);
  end loop;
end $$;

grant select on public.game_points to authenticated;
