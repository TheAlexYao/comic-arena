-- room lease tokens render attempts stat events
-- Review fixes for the paid room steps and card stats.
--
-- lock_token: each render/publish lease gets its own token, so a request whose lease ran out can never release or
--   overwrite the work of the request that took over.
-- press_attempts: how many leases a room has taken for its current paid step. It caps retries (and so spend) and
--   lets a render wait for every player's panel before giving up on a stuck one.
-- stat_events: one row per Quick Play round that counted toward card_stats, so two racing requests for the same
--   round can never count its cards twice. Server-only, like the room tables.

alter table public.rooms add column lock_token uuid;
alter table public.rooms add column press_attempts smallint not null default 0;

create table public.stat_events (
  event_key  text primary key check (char_length(event_key) between 1 and 80),
  created_at timestamptz not null default now()
);

alter table public.stat_events enable row level security;
revoke all on public.stat_events from anon, authenticated;
create policy "stat_events_server_only" on public.stat_events as restrictive for all
  to anon, authenticated using (false) with check (false);
