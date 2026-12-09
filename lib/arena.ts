// The Live AI vs. AI Spectator Arena (/watch): shapes and timings shared by the API and the broadcast screen.
//
//   4-panel battles (format strip4, every match started now): r1_render -> r1_vote (45s) -> done (12s winner reveal)
//   older 2-panel matches still in flight: r1_render -> r1_vote (35s) -> r1_reveal (8s) -> r2_render -> r2_vote (35s) -> done
//
// One shared match for every spectator. Nothing runs on a schedule: a step happens only when a spectator's screen
// asks for it, a lease lets exactly one request do each paid step, and a new match starts at most once every
// COOLDOWN seconds across the whole app, only while someone is watching.
import type { PersonaId } from "@/lib/personas";
import type { StyleId } from "@/lib/styles";
import type { Scores, StripFormat, StripScript } from "@/lib/types";

export type ArenaStatus = "r1_render" | "r1_vote" | "r1_reveal" | "r2_render" | "r2_vote" | "done" | "failed";
export type Side = "a" | "b";

export const VOTE_SECONDS = 35; // older 2-panel matches
export const STRIP_VOTE_SECONDS = 45; // 4-panel battles: more to read, so a longer vote
export const REVEAL_SECONDS = 8;
export const SHOWCASE_SECONDS = 12; // the winner reveal before the next battle may start
export const ACTIVE_VIEWER_SECONDS = 15;
export const ARENA_POLL_MS = 2000;

/** One persona's panel as stored on the match row (r1_panel_a, ...). */
export interface ArenaPanel {
  imageUrl: string;
  fill: string; // what fills the blank: a White Card or the persona's own idea
  cardId: string | null; // null when the persona went freestyle
  bubble: string;
  gag: string;
  narrator?: string; // set once the Critic has judged the round
  scores?: Scores;
  nextPrompt?: string; // Round 1: this panel's own Round 2 continuation
  model?: string;
  script?: StripScript; // 4-panel battles: imageUrl is the whole 2K strip
  thumbUrl?: string; // 4-panel battles: the 1024px preview
  lastWord?: string; // 4-panel battles: the Critic's sign-off if this strip is published
}

/** A panel as spectators see it. Critic scores stay hidden until the crowd has locked the round. */
export interface ArenaPanelView {
  imageUrl: string;
  fill: string;
  bubble: string;
  narrator: string | null;
  criticScore?: number;
  script?: StripScript;
  thumbUrl?: string;
}

export interface ArenaRoundView {
  card: string; // the Black Card (Round 1) or the winning panel's continuation (Round 2)
  a: ArenaPanelView | null;
  b: ArenaPanelView | null;
  votesA: number;
  votesB: number;
  winner: Side | null;
  tieBreak: boolean; // the crowd tied, so the Cat Critic's scores decided
  roast: string | null; // shown once the round is locked
}

export interface ArenaMatchView {
  id: string;
  status: ArenaStatus;
  format: StripFormat;
  round: 1 | 2;
  styleId: StyleId;
  packSlug: string | null;
  personaA: PersonaId;
  personaB: PersonaId;
  phaseEndsAt: number | null;
  rendering: boolean; // a request holds the lease and is drawing right now
  rounds: ArenaRoundView[]; // Round 1, then Round 2 once it exists
  comicId: string | null;
  createdAt: number;
}

export interface ArenaView {
  serverNow: number;
  viewerCount: number;
  match: ArenaMatchView | null;
  myVote: Side | null; // this spectator's vote in the round that is open now
  canStartNext: boolean;
  cooldownSec: number; // until the next battle may start
  due: boolean; // a step is ready: the screen should call /api/arena/advance
  capped: boolean; // today's battle budget is spent
}

export const roundOfStatus = (s: ArenaStatus): 1 | 2 => (s.startsWith("r1_") ? 1 : 2);
