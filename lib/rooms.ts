// Shapes and rules shared by the multiplayer API (1V1 and Party Mode) and the room screens.
import type { WhiteCard } from "@/lib/deck";
import type { StyleId } from "@/lib/styles";
import type { Scores, StripFormat, StripScript } from "@/lib/types";

export type RoomMode = "1v1" | "party";
export type RoomStatus =
  | "lobby"
  | "r1_draw"
  | "r1_render"
  | "r1_vote"
  | "r1_reveal"
  | "r2_draw"
  | "r2_render"
  | "r2_vote"
  | "r2_reveal"
  | "publishing"
  | "done";

/** Room codes use 19 consonants: no vowels (no accidental words) and no I, L or O to mix up with 1 and 0. */
export const CODE_LETTERS = "BCDFGHJKMNPQRSTVWXZ";
export const ROOM_CODE = /^[BCDFGHJKMNPQRSTVWXZ]{4}$/;
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);

export const MAX_PLAYERS: Record<RoomMode, number> = { "1v1": 2, party: 6 };
export const DRAW_SECONDS = 60; // the visible sprint clock, shared by every player in the room
export const SLAM_SECONDS = 4; // the Black Card slam before the clock starts
export const VOTE_SECONDS = 25;
export const QUICK_BOT_SECONDS = 5; // Quick Match drops in an AI Rival if no human joins in time
export const POLL_MS = 1500;
export const NAME_MAX = 16;

export const roundOf = (s: RoomStatus): 1 | 2 | null => (s.startsWith("r1_") ? 1 : s.startsWith("r2_") ? 2 : s === "publishing" || s === "done" ? 2 : null);
export const stageOf = (s: RoomStatus) => (s.startsWith("r") && s[2] === "_" ? s.slice(3) : s) as "lobby" | "draw" | "render" | "vote" | "reveal" | "publishing" | "done";

/** A guest nickname: capitals, digits and a little punctuation, at most NAME_MAX characters. */
export function cleanName(s: unknown): string {
  return String(s ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9 '!.\-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX)
    .trim();
}

export interface RoomPlayerView {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  isHost: boolean;
  score: number;
  locked: boolean; // submitted this round's panel
  voted: boolean; // voted this round (Party Mode)
  ready: boolean; // tapped NEXT on the reveal
  online: boolean;
}

export interface RoomPanelView {
  id: string;
  letter: string; // A, B, C... in a fixed shuffled order, so a panel's position never gives away who drew it
  imageUrl: string;
  narrator: string;
  bubble: string;
  whiteCard: string | null;
  mine: boolean;
  format?: "strip4"; // a whole 4-panel strip (imageUrl is the 2K strip)
  thumbUrl?: string; // strip4: the 1024px preview
  script?: StripScript; // strip4: title, narrator bar and the four beats
  // Revealed only once voting (Party Mode) or judging (1V1) is over:
  playerId?: string;
  name?: string;
  color?: string;
  isBot?: boolean;
  votes?: number;
  scores?: Scores;
  isWinner?: boolean;
  crowdLine?: string;
}

export interface RoomRoundView {
  round: 1 | 2;
  card: string; // the Black Card (Round 1) or the narrator continuation (Round 2)
  roast: string | null;
  panels: RoomPanelView[];
}

export interface RoomView {
  code: string;
  mode: RoomMode;
  format: StripFormat; // strip4: one round that ends in a full 4-panel strip per player
  status: RoomStatus;
  round: 1 | 2 | null;
  serverNow: number;
  me: { playerId: string; name: string; color: string } | null;
  isHost: boolean;
  quick: boolean;
  players: RoomPlayerView[];
  blackCard: { id: string; text: string } | null;
  twist: string | null; // Round 2's narrator continuation, written for the winning Canon Panel 1
  canon: RoomPanelView | null; // Round 2: Canon Panel 1
  handIds: string[];
  hand: WhiteCard[]; // the same hand with its card text (pack cards included), so the phone never looks cards up itself
  styleId: StyleId; // the room's Style Cartridge
  pack: { slug: string; title: string } | null; // the room's Custom Deck Forge pack
  submitted: boolean;
  roundDeadline: number | null;
  voteDeadline: number | null; // voting ends (vote) or the reveal moves on by itself (reveal)
  botAt: number | null;
  rendering: boolean;
  panels: RoomPanelView[]; // this round's finished panels (vote, reveal)
  myVote: string | null;
  roast: string | null; // the Critic's roast of this round, shown at the reveal
  history: RoomRoundView[]; // finished rounds, fully revealed
  comicId: string | null;
}
