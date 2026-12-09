// The yellow Narrator Caption Box on every panel, and the tailored Round 2 continuation line.
// Shared by the server (cleaning what the Critic writes) and the browser (captions for older strips).
import { BLANK, fillBlank } from "@/lib/deck";

export const NARRATOR_MAX = 95;
export const NEXT_MAX = 115;
export const NEXT_FALLBACK = "FIVE SECONDS LATER, everything gets even worse because of _____.";

const tidy = (s: unknown) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return /^["“].*["”]$/.test(t) ? t.slice(1, -1).trim() : t;
};

/** Fit a line to `max` characters, cutting at a word boundary and ending with an ellipsis. */
export function fitLine(s: unknown, max: number): string {
  const t = tidy(s);
  if (t.length <= max) return t;
  return t.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[\s,;:]+$/, "") + "…";
}

/** The caption a panel shows when the Critic wrote none, including strips stored before captions existed. */
export function narratorFallback(card: string | null | undefined, fill: string | null): string {
  const line = card ? fillBlank(card, fill ?? "something nobody saw coming") : "";
  return fitLine(line, NARRATOR_MAX) || "MEANWHILE, things escalate.";
}

/** A Round 2 continuation must hold exactly one `_____` and fit on the card; anything else gets the fallback. */
export function cleanNextPrompt(s: unknown): string {
  const t = tidy(s).replace(/_{3,}/g, BLANK);
  const blanks = t.split(BLANK).length - 1;
  return blanks === 1 && t.length >= 20 && t.length <= NEXT_MAX ? t : NEXT_FALLBACK;
}

/** A panel's caption, falling back for panels stored before captions existed. */
export const panelCaption = (p: { narrator?: string; whiteCard: string | null }, card: string | null | undefined): string => p.narrator || narratorFallback(card, p.whiteCard);
