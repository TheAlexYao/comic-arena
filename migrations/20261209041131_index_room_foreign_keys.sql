-- index room foreign keys
-- Covering indexes for the two foreign keys `db lint` flagged, so deleting a player (or a room, by cascade) never
-- scans the submissions or votes tables.
create index room_submissions_player_idx on public.room_submissions (player_id);
create index room_votes_voter_idx on public.room_votes (voter_player_id);
