-- Results typed in without a scorecard, and deuce / advantage / win on every recorded point.
alter table public.matches
  add column entry text not null default 'live' check (entry in ('live', 'manual'));

alter table public.games
  alter column first_server drop not null,
  alter column first_receiver drop not null;

create or replace view public.game_points with (security_invoker = true) as
select p.game_id, p.event_number, p.player_id, p.reason, p.won_by_side, p.played_at, p.shot_by, p.shot_kind,
       p.score_a,
       p.score_b,
       case
         when greatest(p.score_a, p.score_b) >= p.target and abs(p.score_a - p.score_b) >= 2 then 'win'
         when least(p.score_a, p.score_b) >= p.target - 1 and p.score_a = p.score_b then 'deuce'
         when least(p.score_a, p.score_b) >= p.target - 1 then 'advantage'
       end as call
from (
  select g.id as game_id,
         e.ord as event_number,
         (e.value ->> 'by')::uuid as player_id,
         e.value ->> 'reason' as reason,
         e.value ->> 'to' as won_by_side,
         (e.value ->> 'at')::timestamptz as played_at,
         (e.value -> 'shot' ->> 'by')::uuid as shot_by,
         e.value -> 'shot' ->> 'kind' as shot_kind,
         count(*) filter (where e.value ->> 'to' = 'A') over w as score_a,
         count(*) filter (where e.value ->> 'to' = 'B') over w as score_b,
         coalesce(m.points_to_win, 11) as target
  from public.games g
  left join public.matches m on m.id = g.match_id
  cross join lateral jsonb_array_elements(g.events) with ordinality as e(value, ord)
  where e.value ->> 'type' = 'point'
  window w as (partition by g.id order by e.ord)
) p;
