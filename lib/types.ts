// Shapes shared by the match API, the play screen and the shareable comic page.
import type { StyleId } from "@/lib/styles";

export interface Scores {
  concept: number; // Visual gag: the drawn joke, staging and comic timing, out of 40
  comedy: number; // Comedy: the overall laugh (a silent visual gag counts as much as a caption), out of 35
  wildcard: number; // Fit: how well the drawing plus its card or freestyle idea lands the blank, out of 25
  bonus: number; // always 0 now; older stored rounds gave +5 for playing a White Card
  total: number; // concept + comedy + wildcard + bonus, before any round multiplier
}

/** strip2: the original two single panels over two rounds. strip4: one round, one 2K 2x2 4-panel strip per contender. */
export type StripFormat = "strip2" | "strip4";

/** One beat of a 4-panel strip, as the Showrunner wrote it. */
export interface StripBeat {
  shot: string; // the camera: wide establishing, medium, tight close-up, wide payoff
  action: string;
  speaker: string; // who says the line ("" for a silent beat)
  dialogue: string; // at most 7 words; panel 4 of a player's strip is their own bubble, word for word
}

/** A whole 4-panel strip script: title, locked characters and exactly 4 beats. */
export interface StripScript {
  title: string;
  narrator?: string; // only scripts written before 2026-12-09 have one; it is never shown, so it cannot spoil Panel 1
  characters: string[];
  panels: StripBeat[];
  archetype?: string; // the comedy archetype the Showrunner wrote it in (absent on older and canned scripts)
}

export interface PanelResult {
  side: "a" | "b"; // a = player, b = AI Rival
  who: string; // "YOU" or "AI RIVAL"
  imageUrl: string; // strip4: the full 2K 4-panel strip
  thumbUrl?: string; // strip4: a 1024px preview of the same strip (cards, vote grids, the gallery)
  format?: "strip4"; // absent on 2-panel strips
  script?: StripScript; // strip4 only
  bubble: string;
  whiteCard: string | null;
  gag?: string;
  boost?: string; // player panel: the Comedy Brain's "Yes, And..." staging added on top of the player's idea
  narrator: string; // strip2: the yellow Narrator Caption Box line (strips stored before captions get a fallback on read); strip4: empty, never shown
  scores: Scores;
}

export interface RoundResult {
  matchId: string;
  round: 1 | 2;
  format?: StripFormat; // strip4: the whole match is this one round (older rounds: strip2)
  multiplier: number;
  blackCard: string; // the Round 1 prompt
  twistCard: string | null; // Round 2: the narrator continuation it filled (older rounds: a random Plot Twist card)
  nextPrompt?: string; // Round 1 only: the winning Canon Panel 1's tailored Panel 2 continuation, holding one `_____`
  a: PanelResult;
  b: PanelResult;
  winner: "a" | "b";
  roast: string;
  canonImageUrl: string | null; // Round 2 only: the Canon Panel 1 it built on
  timings: Record<string, number>;
  models?: Record<string, string>; // which model wrote or drew each part (playerBoost, rivalMove, critic, playerPanel, rivalPanel)
  degraded: string[]; // services that fell back to a canned line (for example "critic")
  blindOrder?: "ab" | "ba"; // the order the Critic saw the panels in, as anonymous ENTRY 1 and ENTRY 2
  styleId?: StyleId; // the match's Style Cartridge, fixed by Round 1 (older rounds: MODERN COMIC)
  packSlug?: string | null; // the Custom Deck Forge pack the match played, fixed by Round 1
  lastWords?: [string, string]; // strip4: the Critic's sign-off for [a, b], used for whichever strip is published
}

export interface ComicRecord {
  id: string;
  createdAt: string;
  blackCard: string;
  twistCard: string; // the Round 2 prompt: a narrator continuation (older strips: a Plot Twist card)
  format?: StripFormat; // older strips: strip2
  title?: string; // strip4: the winning strip's title
  canon: PanelResult[]; // strip2: panel 1, panel 2. strip4: the one winning 4-panel strip
  cut: PanelResult[]; // the panels (strip2) or whole strips (strip4) that lost
  roasts: string[];
  lastWord?: string; // the Critic's sign-off on the two published canon panels only
  finalScore: { you: number; rival: number };
  champion: "you" | "rival" | "tie";
  mode?: ComicMode; // strips stored before multiplayer are Quick Play
  winnerLabel?: string; // 1V1 and Party Mode: the headline ribbon ("CAPTAIN TOAST WINS!")
  podium?: { name: string; color: string; score: number }[]; // 1V1, Party Mode and AI Arena final standings, best first
  styleId?: StyleId; // older strips: MODERN COMIC
  packSlug?: string | null;
}

export type ComicMode = "quick" | "1v1" | "party" | "arena";

/** One strip in the public gallery (public.published_comics). */
export interface GalleryComic {
  id: string;
  mode: ComicMode;
  blackCard: string;
  panel1Url: string;
  panel2Url: string;
  narrator1: string;
  narrator2: string;
  winnerLabel: string;
  roast: string;
  createdAt: string;
  styleId: StyleId;
  format: StripFormat;
  stripTitle: string | null; // strip4 only
}
