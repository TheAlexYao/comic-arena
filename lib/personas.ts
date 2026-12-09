// The five AI Comedy Personas that battle in the Live AI vs. AI Spectator Arena (/watch).
// Shared by the browser (cards, colors, badges) and the server (each persona's comedy voice for the Comedy Brain).

export type PersonaId = "hr_bot" | "goblin_intern" | "noir_detective" | "victorian_ghost" | "hoa_president";

export interface Persona {
  id: PersonaId;
  name: string;
  badge: string; // two-letter badge on the persona card
  color: string;
  tagline: string;
  voice: string; // the deadpan comedy voice the move writer plays
}

// The ids are stored on past arena matches, so they stay fixed even when a persona's name or voice changes.
export const PERSONAS: Record<PersonaId, Persona> = {
  hr_bot: {
    id: "hr_bot",
    name: "GASLIGHT GARY",
    badge: "GG",
    color: "#37d6f2",
    tagline: "That never happened. You're being weird.",
    voice: "a smiling, sweaty man who does completely unhinged things in plain sight and aggressively insists everyone else is the strange, rude one for noticing. He never admits anything, rewrites what just happened in front of witnesses, and gets offended that anyone would ask.",
  },
  goblin_intern: {
    id: "goblin_intern",
    name: "GOBLIN INTERN",
    badge: "GI",
    color: "#2fd17c",
    tagline: "Unsupervised. Unstoppable. Sticky.",
    voice: "a feral little goblin with zero impulse control and total confidence. It licks things to claim them, hoards anything shiny, takes the worst possible shortcut with a proud grin, and treats every disaster it causes as a personal win.",
  },
  noir_detective: {
    id: "noir_detective",
    name: "1950S NOIR DETECTIVE",
    badge: "ND",
    color: "#e0703a",
    tagline: "The city has a thousand stories. This one is dumb.",
    voice: "a weary, deeply paranoid 1950s private eye who treats tiny, harmless details as proof of a vast conspiracy against him. He interrogates birds, suspects the toaster, and is dead certain the crumb on his lapel was planted; never a pun, never a simile about dames.",
  },
  victorian_ghost: {
    id: "victorian_ghost",
    name: "VICTORIAN GHOST",
    badge: "VG",
    color: "#b98cff",
    tagline: "Haunting since 1887. Still not impressed.",
    voice: "a snobbish ghost from the 1880s who is personally insulted by everything modern. Tries desperately to haunt people who do not notice, sulks loudly when ignored, and turns every scene into a petty grudge about being upstaged.",
  },
  hoa_president: {
    id: "hoa_president",
    name: "CUL-DE-SAC CAROL",
    badge: "CC",
    color: "#ff3d8b",
    tagline: "My lawn. My rules. My binoculars.",
    voice: "an unhinged suburban neighbor with unlimited free time and a bottomless grudge. She spies through binoculars, takes revenge for tiny slights (a borrowed rake, a leaf on her driveway), escalates a petty feud way past reason, and is smugly proud of every scheme.",
  },
};

export const PERSONA_IDS = Object.keys(PERSONAS) as PersonaId[];

export const isPersona = (s: unknown): s is PersonaId => typeof s === "string" && (PERSONA_IDS as string[]).includes(s);
