-- four panel strips
-- Slice 2.6: every mode now plays one round that ends in a full 4-panel comic strip (one 2K 2x2 image per
-- contender) instead of two single panels over two rounds. Purely additive: every new column is nullable or has a
-- default, so the 2-panel strips, rooms and arena matches already stored keep reading exactly as before
-- (format 'strip2'). No table, grant or row level security policy changes: published_comics stays a public
-- read model, and rooms, room_submissions and arena_matches stay server-only.

-- The public gallery: which kind of strip a row is, plus the 4-panel strip's full image, title and panel beats.
alter table public.published_comics add column if not exists format text not null default 'strip2' check (format in ('strip2', 'strip4'));
alter table public.published_comics add column if not exists strip_url text;
alter table public.published_comics add column if not exists strip_title text check (strip_title is null or char_length(strip_title) <= 80);
alter table public.published_comics add column if not exists panels_meta jsonb check (panels_meta is null or jsonb_typeof(panels_meta) = 'array');

-- 1V1 and Party Mode rooms created from now on play one 4-panel round; rooms already in flight keep two rounds.
alter table public.rooms add column if not exists format text not null default 'strip2' check (format in ('strip2', 'strip4'));

-- A room contender's 4-panel script, preview image and the Critic's sign-off, kept with their submission.
alter table public.room_submissions add column if not exists strip_meta jsonb check (strip_meta is null or jsonb_typeof(strip_meta) = 'object');

-- AI Arena matches started from now on play one 4-panel round; a match already in flight keeps two rounds.
alter table public.arena_matches add column if not exists format text not null default 'strip2' check (format in ('strip2', 'strip4'));
