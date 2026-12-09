// Shapes shared by the match API, the play screen and the shareable comic page.
import type { StyleId } from "@/lib/styles";

export interface Scores {
  concept: number; // Visual gag: the drawn joke, staging and comic timing, out of 40
  comedy: number; // Comedy: the overall laugh (a silent visual gag counts as much as a caption), out of 35
  wildcard: number; // Fit: how well the drawing plus its card or freestyle idea lands the blank, out of 25
  bonus: number; // always 0 now; older stored rounds gave +5 for playing a White Card
  total: number; // concept + comedy + wildcard + bonus, before any round multiplier
}

export interface PanelResult {
  side: "a" | "b"; // a = player, b = AI Rival
  who: string; // "YOU" or "AI RIVAL"
  imageUrl: string;
  bubble: string;
  whiteCard: string | null;
  gag?: string;
  boost?: string; // player panel: the Comedy Brain's "Yes, And..." staging added on top of the player's idea
  narrator: string; // the yellow Narrator Caption Box line (strips stored before captions get a fallback on read)
  scores: Scores;
}

export interface RoundResult {
  matchId: string;
  round: 1 | 2;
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
}

export interface ComicRecord {
  id: string;
  createdAt: string;
  blackCard: string;
  twistCard: string; // the Round 2 prompt: a narrator continuation (older strips: a Plot Twist card)
  canon: PanelResult[]; // panel 1, panel 2
  cut: PanelResult[]; // the two panels that lost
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
}
