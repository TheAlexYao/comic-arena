import "server-only";
import { fillBlank } from "@/lib/deck";
import { cleanStyle, STYLES, type StyleId } from "@/lib/styles";

// Prompts for Nano Banana 3. One art direction per match (the Style Cartridge) keeps every panel in the same comic
// world; the content rules after it are the same for every cartridge.
const artDirection = (styleId: StyleId) => `Art direction: one single comic book panel, 4:3, ${STYLES[styleId].art}.`;
const RULES =
  "PG-13 and absurd. Every character is an original design, never a recognizable copyrighted character (no famous superheroes, mascots or cartoon stars). No real people, no real brands or logos, no panel borders around the image, no captions, no signatures, no extra text anywhere except the one speech bubble.";

const bubbleRule = (bubble: string) =>
  bubble
    ? `Include exactly one speech bubble, spoken by the main character, containing exactly this text with correct spelling and punctuation: "${bubble}". Letter it in clean, legible comic lettering.`
    : "Do not include any speech bubbles or lettering. Tell the joke purely through the drawing: poses, expressions and the visual gag.";

// Round 2 gets a fresh camera so Panel 2 never reads as a copy of Panel 1 (a player's sketch overrides it).
const CAMERAS = [
  "a tight close-up on the main character's reaction, the new arrival or object filling the foreground",
  "a low-angle shot looking up at the action, with the background seen from a new side of the room",
  "a reverse angle from behind the other characters, looking back at the main character",
  "a wide shot from across the room that shows the whole chaotic scene",
  "a dramatic high-angle shot looking down on the scene",
];
const pickCamera = () => CAMERAS[Math.floor(Math.random() * CAMERAS.length)];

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
  card: string; // Round 1 Black Card, or the Round 2 narrator continuation
  panelOne?: string; // Round 2: Canon Panel 1's story in words
  fill: string | null; // the White Card played, or null for freestyle
  bubble: string;
  hasSketch: boolean;
  gag?: string;
  boost?: string; // the Comedy Brain's "Yes, And..." staging for the player's own panel
  styleId?: string; // the match's Style Cartridge; anything outside the four is MODERN COMIC
}): string {
  const { round, card, panelOne, fill, bubble, hasSketch, gag, boost } = opts;
  const style = cleanStyle(opts.styleId);
  const joke = jokeLine(card, fill, hasSketch);
  const lines: string[] = [];
  if (round === 2) {
    // Staging comes first, so the model reads "new moment, new camera" before it ever looks at Panel 1.
    lines.push(
      `STAGING FIRST: this is PANEL 2 of a two-panel comic strip, a brand-new moment a few seconds after Panel 1. Dramatically progress the action: something has clearly happened since Panel 1. Give every character a new pose and a new facial expression, and move the camera${hasSketch ? " to match the player's sketch" : `: ${pickCamera()}`}. Never freeze, trace or copy-paste Panel 1's pose, layout or camera position.`,
      `The first attached image is CANON PANEL 1, which showed: "${panelOne}"`,
      `Panel 2 is the next beat of that same story and must land this, clearly and visibly: "${joke}"`,
      `Continuity: use Canon Panel 1 only as a character and style reference sheet. Keep the same main characters, their outfits, the setting and the ${STYLES[style].label.toLowerCase()} art style so the strip reads as one story. Do not edit or repaint Panel 1: draw a brand-new image.`,
    );
  } else {
    lines.push(`The joke this panel must land, as one clear moment: "${joke}"`);
  }
  if (fill) lines.push(`"${fill}" fills the blank: make it prominent and central to the joke.`);
  else if (hasSketch) lines.push("Freestyle: the player's own drawing fills the blank. Look at their sketch to see what it is and make it the punchline.");
  if (gag) lines.push(`Visual gag to stage: ${gag}`);
  if (boost) {
    lines.push(
      `Cartoonist direction ("yes, and": layer this on top of the player's idea, never replace it): ${boost}`,
      `LOCKED: the player's idea comes first. ${hasSketch ? "Keep the sketch's composition, poses and drawn gag exactly where they are. " : ""}${bubble ? `The speech bubble text stays exactly "${bubble}", word for word; the direction above never changes or adds lettering.` : "Add no lettering at all; the direction above never adds text."}`,
    );
  }
  if (hasSketch) {
    lines.push(
      `The ${round === 2 ? "second" : "attached"} image is the player's rough sketch. Treat its layout, poses and visual gag as the primary staging blueprint for this panel: keep where things are, how characters stand and what the gag is, then redraw everything as finished comic art. Never copy the scribbly line quality or the paper.${round === 2 ? " For staging, the sketch outranks Canon Panel 1; Canon Panel 1 only sets the characters, outfits, setting and style." : ""}`,
    );
  }
  lines.push(bubbleRule(bubble), artDirection(style), RULES);
  return lines.join("\n");
}
