// Shapes shared by the match API, the play screen and the shareable comic page.

export interface Scores {
  concept: number; // Concept / Twist, out of 40
  comedy: number; // Comedy, out of 35
  wildcard: number; // Wildcard / Sketch, out of 25
  bonus: number; // +5 when a White Wildcard was played
  total: number; // concept + comedy + wildcard + bonus, before any round multiplier
}

export interface PanelResult {
  side: "a" | "b"; // a = player, b = AI Rival
  who: string; // "YOU" or "AI RIVAL"
  imageUrl: string;
  bubble: string;
  whiteCard: string | null;
  gag?: string;
  scores: Scores;
}

export interface RoundResult {
  matchId: string;
  round: 1 | 2;
  multiplier: number;
  blackCard: string; // the Round 1 prompt
  twistCard: string | null; // the Round 2 twist
  a: PanelResult;
  b: PanelResult;
  winner: "a" | "b";
  roast: string;
  canonImageUrl: string | null; // Round 2 only: the Canon Panel 1 it built on
  timings: Record<string, number>;
  degraded: string[]; // services that fell back (for example "critic")
}

export interface ComicRecord {
  id: string;
  createdAt: string;
  blackCard: string;
  twistCard: string;
  canon: PanelResult[]; // panel 1, panel 2
  cut: PanelResult[]; // the two panels that lost
  roasts: string[];
  finalScore: { you: number; rival: number };
  champion: "you" | "rival" | "tie";
}
