import "server-only";
import { fillBlank } from "@/lib/deck";

// Prompts for Nano Banana 3. One shared art direction keeps every panel in the same comic world.
const STYLE =
  "Art direction: one single comic book panel, 4:3, bold modern American comic style, thick confident ink outlines, flat saturated colors with halftone shading, expressive cartoon characters, clear staging that reads at a glance. PG-13 and absurd. No real people, no real brands or logos, no panel borders around the image, no captions, no signatures, no extra text anywhere except the one speech bubble.";

const bubbleRule = (bubble: string) =>
  bubble
    ? `Include exactly one speech bubble, spoken by the main character, containing exactly this text with correct spelling and punctuation: "${bubble}". Letter it in clean, legible comic lettering.`
    : "Do not include any speech bubbles or lettering. Tell the joke purely through the drawing: poses, expressions and the visual gag.";

/** What fills the card's blank, as words for the image model. */
const filler = (fill: string | null, hasSketch: boolean) =>
  fill ?? (hasSketch ? "[WHATEVER THE PLAYER DREW IN THEIR SKETCH]" : "[an absurd surprise of your choosing that reads instantly in a drawing]");

/** The card sentence with its blank filled, for the image model. */
function jokeLine(card: string, fill: string | null, hasSketch: boolean): string {
  return fillBlank(card, filler(fill, hasSketch));
}

/** The card sentence as the blind Critic reads it: a freestyle fill never says who drew it. */
export function judgeLine(card: string, fill: string | null): string {
  return fillBlank(card, fill ?? "the idea drawn in this entry");
}

/** How a canon panel's story reads in words, from its card and the winning fill. */
export function panelStory(card: string, canonFill: string | null, drawnIn = "Canon Panel 1"): string {
  return fillBlank(card, canonFill ?? `the thing drawn in ${drawnIn}`);
}

export function panelPrompt(opts: {
  round: 1 | 2;
  card: string; // Round 1 Black Card, or the Round 2 Twist Card
  panelOne?: string; // Round 2: Canon Panel 1's story in words
  fill: string | null; // the White Card played, or null for freestyle
  bubble: string;
  hasSketch: boolean;
  gag?: string;
}): string {
  const { round, card, panelOne, fill, bubble, hasSketch, gag } = opts;
  const joke = jokeLine(card, fill, hasSketch);
  const lines: string[] = [];
  if (round === 2) {
    lines.push(
      `This is PANEL 2 of a two-panel comic strip. The first attached image is CANON PANEL 1, which showed: "${panelOne}"`,
      `Panel 2 is the next beat of that same story and must land this, clearly and visibly: "${joke}"`,
      "Continuity: keep the same main characters, their outfits, the setting and the art style from Canon Panel 1 so the strip reads as one story.",
      "Staging: dramatically advance the action. Change the characters' poses and facial expressions, and use a different camera angle and framing (for example a close-up, a low angle, a wide shot or a reverse angle). Never freeze, trace or copy-paste Panel 1's pose or layout; this is a new moment a few seconds later, and something has clearly happened.",
    );
  } else {
    lines.push(`The joke this panel must land, as one clear moment: "${joke}"`);
  }
  if (fill) lines.push(`"${fill}" fills the blank: make it prominent and central to the joke.`);
  else if (hasSketch) lines.push("Freestyle: the player's own drawing fills the blank. Look at their sketch to see what it is and make it the punchline.");
  if (gag) lines.push(`Visual gag to stage: ${gag}`);
  if (hasSketch) {
    lines.push(
      `The ${round === 2 ? "second" : "attached"} image is the player's rough sketch. Treat its layout, poses and visual gag as the primary staging blueprint for this panel: keep where things are, how characters stand and what the gag is, then redraw everything as finished comic art. Never copy the scribbly line quality or the paper.${round === 2 ? " For staging, the sketch outranks Canon Panel 1; Canon Panel 1 only sets the characters, outfits, setting and style." : ""}`,
    );
  }
  lines.push(bubbleRule(bubble), STYLE);
  return lines.join("\n");
}
