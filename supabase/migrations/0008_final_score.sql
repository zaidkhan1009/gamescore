-- A final score is recorded as it stands: the app does not offer to edit it.
alter table public.matches add column final_score boolean not null default false;
