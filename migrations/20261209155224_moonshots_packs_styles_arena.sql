-- moonshots packs styles arena
-- Slice 2.5: Custom Deck Forge packs, the four Comic Style Cartridges, and the Live AI vs. AI Spectator Arena.
--
-- Access model (same as Slice 2): every write goes through the app's Next.js API routes, which connect
-- server-side through @aws-amplifygen3/db-js. custom_packs is a public read model (anyone may read a pack,
-- nobody but the server writes one). pack_upvotes and the four arena tables are server-only: no grant to the
-- Data API roles, RLS on, and a restrictive policy that refuses both roles even if a grant is ever added.

-- Custom Deck Forge: one playable 16-card expansion pack (4 Black Cards with a _____ blank, 12 White Cards).
create table public.custom_packs (
  id            uuid primary key default gen_random_uuid(),
  slug          text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,62}$'),
  title         text not null check (char_length(title) between 3 and 48),
  theme         text not null check (char_length(theme) between 2 and 80),
  creator_name  text not null default 'Anonymous' check (char_length(creator_name) between 1 and 24),
  black_cards   jsonb not null check (jsonb_typeof(black_cards) = 'array' and jsonb_array_length(black_cards) = 4),
  white_cards   jsonb not null check (jsonb_typeof(white_cards) = 'array' and jsonb_array_length(white_cards) = 12),
  play_count    int not null default 0 check (play_count >= 0),
  upvotes       int not null default 0 check (upvotes >= 0),
  is_featured   boolean not null default false,
  created_at    timestamptz not null default now()
);

create index custom_packs_popular_idx on public.custom_packs (is_featured desc, upvotes desc, play_count desc, created_at desc);
create index custom_packs_created_idx on public.custom_packs (created_at desc);

-- One upvote per voter per pack: the primary key refuses a second one. voter_hash is a SHA-256, never a raw id.
create table public.pack_upvotes (
  pack_id     uuid not null references public.custom_packs(id) on delete cascade,
  voter_hash  text not null check (voter_hash ~ '^[a-f0-9]{64}$'),
  created_at  timestamptz not null default now(),
  primary key (pack_id, voter_hash)
);

-- Live AI vs. AI Spectator Arena: one shared match that every spectator watches at once.
create table public.arena_matches (
  id                uuid primary key default gen_random_uuid(),
  status            text not null check (status in ('r1_render', 'r1_vote', 'r1_reveal', 'r2_render', 'r2_vote', 'done', 'failed')),
  style_id          text not null check (style_id in ('modern', 'manga', 'noir', 'cartoon')),
  pack_slug         text,
  persona_a         text not null check (char_length(persona_a) between 1 and 24),
  persona_b         text not null check (char_length(persona_b) between 1 and 24),
  black_card        text not null check (char_length(black_card) between 1 and 300),
  r1_next_prompt    text,
  r1_panel_a        jsonb,
  r1_panel_b        jsonb,
  r1_winner         text check (r1_winner in ('a', 'b')),
  r1_roast          text,
  r2_panel_a        jsonb,
  r2_panel_b        jsonb,
  r2_winner         text check (r2_winner in ('a', 'b')),
  r2_roast          text,
  comic_id          text,
  phase_ends_at     timestamptz,
  lease_token       text,
  lease_expires_at  timestamptz,
  attempts          int not null default 0,
  viewer_count      int not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (persona_a <> persona_b)
);

create index arena_matches_created_idx on public.arena_matches (created_at desc);
-- At most one live match in the whole app, enforced by the database: a second concurrent start fails to insert.
create unique index arena_matches_one_live_idx on public.arena_matches ((true)) where status not in ('done', 'failed');

-- One crowd vote per spectator per round (the primary key).
create table public.arena_votes (
  match_id    uuid not null references public.arena_matches(id) on delete cascade,
  round       smallint not null check (round in (1, 2)),
  voter_hash  text not null check (voter_hash ~ '^[a-f0-9]{64}$'),
  choice      text not null check (choice in ('a', 'b')),
  created_at  timestamptz not null default now(),
  primary key (match_id, round, voter_hash)
);

-- Spectator heartbeats: a viewer seen in the last 15 seconds counts toward the live WATCHING number.
create table public.arena_viewers (
  match_id      uuid not null references public.arena_matches(id) on delete cascade,
  viewer_hash   text not null check (viewer_hash ~ '^[a-f0-9]{64}$'),
  last_seen_at  timestamptz not null default now(),
  primary key (match_id, viewer_hash)
);

create index arena_viewers_seen_idx on public.arena_viewers (last_seen_at);

-- Style Cartridges and packs on rooms (1V1, Party Mode) and on published strips (the gallery).
alter table public.rooms add column if not exists style_id text not null default 'modern' check (style_id in ('modern', 'manga', 'noir', 'cartoon'));
alter table public.rooms add column if not exists pack_id uuid references public.custom_packs(id) on delete set null;
alter table public.published_comics add column if not exists style_id text not null default 'modern' check (style_id in ('modern', 'manga', 'noir', 'cartoon'));
alter table public.published_comics add column if not exists pack_id uuid references public.custom_packs(id) on delete set null;
create index if not exists rooms_pack_idx on public.rooms (pack_id);
create index if not exists published_comics_pack_idx on public.published_comics (pack_id);

-- The gallery now also holds AI Arena strips.
alter table public.published_comics drop constraint published_comics_mode_check;
alter table public.published_comics add constraint published_comics_mode_check check (mode in ('quick', '1v1', 'party', 'arena'));

-- Row level security on every new table.
alter table public.custom_packs enable row level security;
alter table public.pack_upvotes enable row level security;
alter table public.arena_matches enable row level security;
alter table public.arena_votes enable row level security;
alter table public.arena_viewers enable row level security;

-- Server-only tables.
revoke all on public.pack_upvotes, public.arena_matches, public.arena_votes, public.arena_viewers from anon, authenticated;
create policy "pack_upvotes_server_only" on public.pack_upvotes as restrictive for all
  to anon, authenticated using (false) with check (false);
create policy "arena_matches_server_only" on public.arena_matches as restrictive for all
  to anon, authenticated using (false) with check (false);
create policy "arena_votes_server_only" on public.arena_votes as restrictive for all
  to anon, authenticated using (false) with check (false);
create policy "arena_viewers_server_only" on public.arena_viewers as restrictive for all
  to anon, authenticated using (false) with check (false);

-- Public read model: anyone may read a pack; only the server writes one.
revoke all on public.custom_packs from anon, authenticated;
grant select on public.custom_packs to anon, authenticated;
create policy "custom_packs_public_read" on public.custom_packs for select
  to anon, authenticated using (true);

-- Three featured starter packs (original content, no brands or famous characters).
insert into public.custom_packs (slug, title, theme, creator_name, black_cards, white_cards, is_featured) values
(
  'cloud-conference-chaos', 'Cloud Conference Chaos', 'Keynotes, serverless bills, lanyard hoarders and booth swag', 'COMIC ARENA',
  '[
    {"id": "pk-b1", "text": "The keynote demo crashes in front of 9,000 people, so the CTO stalls by showing off _____."},
    {"id": "pk-b2", "text": "An engineer opens this month''s serverless bill and finds exactly one line item: _____."},
    {"id": "pk-b3", "text": "The longest line in the expo hall is for a booth giving away _____."},
    {"id": "pk-b4", "text": "The badge scanners break at registration, so security now identifies attendees by _____."}
  ]'::jsonb,
  '[
    {"id": "pk-w01", "text": "A tote bag holding 41 other tote bags", "category": "props"},
    {"id": "pk-w02", "text": "A free hoodie in size XXXS", "category": "props"},
    {"id": "pk-w03", "text": "A keynote clicker that only goes backward", "category": "props"},
    {"id": "pk-w04", "text": "A lanyard hoarder wearing 30 badges", "category": "characters"},
    {"id": "pk-w05", "text": "A solutions architect who answers everything with a diagram", "category": "characters"},
    {"id": "pk-w06", "text": "A booth mascot with its costume head on backward", "category": "characters"},
    {"id": "pk-w07", "text": "A 9 a.m. session called \"Synergy at Scale\"", "category": "corporate_mundane"},
    {"id": "pk-w08", "text": "An auto-scaling group of interns", "category": "corporate_mundane"},
    {"id": "pk-w09", "text": "A $40 conference sandwich", "category": "corporate_mundane"},
    {"id": "pk-w10", "text": "Every laptop in the room updating at once", "category": "escalations"},
    {"id": "pk-w11", "text": "A standing ovation for the guest network password", "category": "escalations"},
    {"id": "pk-w12", "text": "A launch-party fog machine with no off switch", "category": "escalations"}
  ]'::jsonb,
  true
),
(
  'startup-pitch-night', 'Startup Pitch Night', 'Stealth pivots, pitch decks, office cold brew and demo crashes', 'COMIC ARENA',
  '[
    {"id": "pk-b1", "text": "Thirty seconds into the pitch, the founder announces a pivot to _____."},
    {"id": "pk-b2", "text": "After the live demo, the investor has one question: can it also do _____?"},
    {"id": "pk-b3", "text": "The startup spent its entire runway on _____."},
    {"id": "pk-b4", "text": "The live demo crashes, so the CEO finishes the pitch using _____."}
  ]'::jsonb,
  '[
    {"id": "pk-w01", "text": "A 6-foot check made out to \"Future Us\"", "category": "props"},
    {"id": "pk-w02", "text": "A cold brew tap that only pours foam", "category": "props"},
    {"id": "pk-w03", "text": "A pitch deck printed on one long receipt", "category": "props"},
    {"id": "pk-w04", "text": "A stealth founder in a fake mustache", "category": "characters"},
    {"id": "pk-w05", "text": "An angel investor who only answers with a thumbs-up", "category": "characters"},
    {"id": "pk-w06", "text": "A growth hacker on a hoverboard", "category": "characters"},
    {"id": "pk-w07", "text": "A hockey-stick chart drawn by hand", "category": "corporate_mundane"},
    {"id": "pk-w08", "text": "A neon sign that says DISRUPT EVERYTHING", "category": "corporate_mundane"},
    {"id": "pk-w09", "text": "Equity paid out in office snacks", "category": "corporate_mundane"},
    {"id": "pk-w10", "text": "The ping-pong table catching fire", "category": "escalations"},
    {"id": "pk-w11", "text": "The projector switching to the founder''s vacation slideshow", "category": "escalations"},
    {"id": "pk-w12", "text": "A confetti cannon nobody authorized", "category": "escalations"}
  ]'::jsonb,
  true
),
(
  'haunted-office-potluck', 'Haunted Office Potluck', 'Mystery casseroles, breakroom microwaves and fluorescent dread', 'COMIC ARENA',
  '[
    {"id": "pk-b1", "text": "Nobody admits who brought the mystery casserole, and inside it someone finds _____."},
    {"id": "pk-b2", "text": "The breakroom microwave has been possessed since Tuesday, and the only thing that calms it is _____."},
    {"id": "pk-b3", "text": "The office ghost finally files a formal complaint about _____."},
    {"id": "pk-b4", "text": "At 4:59 p.m. every fluorescent light flickers, and the shadows on the wall spell out _____."}
  ]'::jsonb,
  '[
    {"id": "pk-w01", "text": "A slow cooker that whispers", "category": "props"},
    {"id": "pk-w02", "text": "A label maker that only prints DO NOT", "category": "props"},
    {"id": "pk-w03", "text": "A gelatin mold with something looking back", "category": "props"},
    {"id": "pk-w04", "text": "A ghost from accounting who still wants receipts", "category": "characters"},
    {"id": "pk-w05", "text": "A facilities manager armed with a ladder and holy water", "category": "characters"},
    {"id": "pk-w06", "text": "A coworker who swears it is his grandmother''s recipe", "category": "characters"},
    {"id": "pk-w07", "text": "A fridge note signed \"The Management Beyond\"", "category": "corporate_mundane"},
    {"id": "pk-w08", "text": "A mandatory team-building seance", "category": "corporate_mundane"},
    {"id": "pk-w09", "text": "A sign-up sheet with one name written in frost", "category": "corporate_mundane"},
    {"id": "pk-w10", "text": "The microwave beeping forever", "category": "escalations"},
    {"id": "pk-w11", "text": "Every stapler levitating at once", "category": "escalations"},
    {"id": "pk-w12", "text": "One extra chair at the potluck that nobody set out", "category": "escalations"}
  ]'::jsonb,
  true
)
on conflict (slug) do nothing;
