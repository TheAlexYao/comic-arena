// Guided View helpers for 4-panel strips: which quadrant of the 2x2 image each panel is, and which blip voice
// each speaker gets, shared by the comic page's PLAY THE COMIC and the tap-to-zoom lightbox.
import type { Voice } from "@/lib/client/audio";
import type { StripScript } from "@/lib/types";

const ORIGINS = ["0% 0%", "100% 0%", "0% 100%", "100% 100%"];

/** The image transform for one panel of the 2x2 grid (0-3), or the whole strip (-1). */
export function quadrant(panel: number): React.CSSProperties {
  return panel < 0 ? { transform: "scale(1)", transformOrigin: "50% 50%" } : { transform: "scale(2)", transformOrigin: ORIGINS[panel] };
}

/** Which panel a click at (x, y), as fractions of the strip's width and height, lands on. */
export const panelAt = (x: number, y: number) => (y >= 0.5 ? 2 : 0) + (x >= 0.5 ? 1 : 0);

const VOICES: Voice[] = ["player", "rival", "critic"];

/** A distinct speech-blip voice per speaker, in order of first appearance. */
export function voicesFor(script: StripScript): (speaker: string) => Voice {
  const seen: string[] = [];
  for (const p of script.panels) {
    const k = p.speaker.trim().toLowerCase();
    if (p.dialogue && k && !seen.includes(k)) seen.push(k);
  }
  return (speaker) => VOICES[Math.max(0, seen.indexOf(speaker.trim().toLowerCase())) % VOICES.length];
}

/** The short speaker label for a caption bar: "the goblin in a red vest" -> "THE GOBLIN IN A RED VEST", cut at a comma. */
export const speakerLabel = (s: string) => (s.split(",")[0] || "").trim().toUpperCase().slice(0, 40);
