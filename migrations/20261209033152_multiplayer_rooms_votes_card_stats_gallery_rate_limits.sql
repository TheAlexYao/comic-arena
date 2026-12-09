-- multiplayer rooms votes card stats gallery rate limits
-- 1V1 duels, Party Mode rooms, friend votes, live card win-rates, the public comic gallery and shared rate limits.
--
-- Access model: every room, player, submission, vote and rate-limit row is read and written only by the app's
-- Next.js API routes, which connect server-side through @aws-amplifygen3/db-js and check a hashed per-player
-- session token on every request. The browser never talks to these tables through the Data API, so `anon` and
-- `authenticated` get no grant on them, RLS is on, and a restrictive policy refuses both roles even if a grant is
-- ever added by mistake. The two public read models (card win-rates and published comics) are readable by `anon`
-- and `authenticated` through one SELECT policy each and are never writable by them.

-- Rooms: one 1V1 duel or Party Mode game, addressed by a 4-letter code with no confusable letters.
create table public.rooms (
  code                    text primary key check (code ~ '^[BCDFGHJKMNPQRSTVWXZ]{4}$'),
  match_id                text not null unique check (match_id ~ '^room-[a-z]{4}-[a-z0-9]{8}$'),
  mode                    text not null check (mode in ('1v1', 'party')),
  status                  text not null default 'lobby' check (status in ('lobby', 'r1_draw', 'r1_render', 'r1_vote', 'r1_reveal', 'r2_draw', 'r2_render', 'r2_vote', 'r2_reveal', 'publishing', 'done')),
  quick                   boolean not null default false,
  host_token_hash         text not null check (host_token_hash ~ '^[a-f0-9]{64}$'),
  host_plays              boolean not null default false,
  black_card_id           text,
  r1_next_prompt          text,
  r1_winner_submission_id uuid,
  r2_winner_submission_id uuid,
  r1_roast                text,
  r2_roast                text,
  comic_id                text,
  round_deadline_at       timestamptz,
  vote_deadline_at        timestamptz,
  bot_at                  timestamptz,
  lock_until              timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index rooms_quick_lobby_idx on public.rooms (created_at) where quick and status = 'lobby';
create index rooms_updated_idx on public.rooms (updated_at);

-- Players in a room: humans join with a nickname and get a token (stored here only as its SHA-256); bots have none.
create table public.room_players (
  id            uuid primary key default gen_random_uuid(),
  room_code     text not null references public.rooms(code) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 18),
  color         text not null check (color ~ '^#[0-9a-f]{6}$'),
  token_hash    text unique check (token_hash ~ '^[a-f0-9]{64}$'),
  is_host       boolean not null default false,
  is_bot        boolean not null default false,
  score         int not null default 0,
  hand_ids      jsonb not null default '[]'::jsonb,
  ready_for     text,
  joined_at     timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  check (is_bot = (token_hash is null))
);

create index room_players_room_idx on public.room_players (room_code, joined_at);

-- One panel per player per round. The server fills panel_url, narrator and the Critic's scores after rendering.
create table public.room_submissions (
  id               uuid primary key default gen_random_uuid(),
  room_code        text not null references public.rooms(code) on delete cascade,
  round            smallint not null check (round in (1, 2)),
  player_id        uuid not null references public.room_players(id) on delete cascade,
  white_card_id    text,
  bubble           text not null default '' check (char_length(bubble) <= 70),
  sketch_url       text,
  gag              text,
  freestyle_idea   text,
  panel_url        text,
  narrator         text,
  next_prompt      text,
  crowd_line       text,
  critic_score     int,
  critic_breakdown jsonb,
  votes            int not null default 0,
  is_winner        boolean not null default false,
  auto             boolean not null default false,
  submitted_at     timestamptz not null default now(),
  unique (room_code, round, player_id)
);

create index room_submissions_room_round_idx on public.room_submissions (room_code, round);

-- Party Mode friend votes: one per voter per round (the primary key), never for the voter's own panel (checked server-side).
create table public.room_votes (
  room_code        text not null references public.rooms(code) on delete cascade,
  round            smallint not null check (round in (1, 2)),
  voter_player_id  uuid not null references public.room_players(id) on delete cascade,
  submission_id    uuid not null references public.room_submissions(id) on delete cascade,
  created_at       timestamptz not null default now(),
  primary key (room_code, round, voter_player_id)
);

create index room_votes_submission_idx on public.room_votes (submission_id);

-- Live White Card win-rates across Quick Play, 1V1 and Party Mode.
create table public.card_stats (
  card_id  text primary key check (char_length(card_id) between 1 and 40),
  plays    int not null default 0 check (plays >= 0),
  wins     int not null default 0 check (wins >= 0)
);

-- The public comic gallery: one row per published 2-panel strip.
create table public.published_comics (
  id           text primary key check (id ~ '^[a-z0-9-]{8,40}$'),
  mode         text not null check (mode in ('quick', '1v1', 'party')),
  black_card   text not null,
  panel1_url   text not null,
  panel2_url   text not null,
  narrator1    text not null,
  narrator2    text not null,
  winner_label text not null,
  roast        text not null,
  created_at   timestamptz not null default now()
);

create index published_comics_created_idx on public.published_comics (created_at desc);

-- Shared fixed-window rate limits for paid AI calls and room creation; bucket keys hold a hash of the caller's IP.
create table public.rate_limits (
  bucket_key    text primary key check (char_length(bucket_key) between 1 and 120),
  window_start  timestamptz not null,
  hits          int not null default 0
);

-- Row level security on every table (new tables get it by default; stated so this file does not depend on that).
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.room_submissions enable row level security;
alter table public.room_votes enable row level security;
alter table public.card_stats enable row level security;
alter table public.published_comics enable row level security;
alter table public.rate_limits enable row level security;

-- Server-only tables: no grants to the Data API roles, and a restrictive policy that refuses them outright.
revoke all on public.rooms, public.room_players, public.room_submissions, public.room_votes, public.rate_limits from anon, authenticated;

create policy "rooms_server_only" on public.rooms as restrictive for all
  to anon, authenticated using (false) with check (false);
create policy "room_players_server_only" on public.room_players as restrictive for all
  to anon, authenticated using (false) with check (false);
create policy "room_submissions_server_only" on public.room_submissions as restrictive for all
  to anon, authenticated using (false) with check (false);
create policy "room_votes_server_only" on public.room_votes as restrictive for all
  to anon, authenticated using (false) with check (false);
create policy "rate_limits_server_only" on public.rate_limits as restrictive for all
  to anon, authenticated using (false) with check (false);

-- Public read models: anyone may read card win-rates and published strips; only the server writes them.
revoke all on public.card_stats, public.published_comics from anon, authenticated;
grant select on public.card_stats, public.published_comics to anon, authenticated;

create policy "card_stats_public_read" on public.card_stats for select
  to anon, authenticated using (true);
create policy "published_comics_public_read" on public.published_comics for select
  to anon, authenticated using (true);
