"use client";

// The Comic Arena sound engine, all in the browser with zero audio files except the two music tracks:
//  - a Web Audio synth for comic SFX (paper snaps, desk-slam stamps, flip whooshes, the knockout fanfare)
//  - speech blips in the style of courtroom-drama games that play while a line types out character by character
//  - the two looping Lyria 3.5 tracks (title + sketch), ducked under reveals and typed lines
// Silent until the first click or key press (browser autoplay rules). Module-level, so it survives
// client-side page changes.

type Ctx = AudioContext;
let ac: Ctx | null = null;
let unlocked = false;
let sfxOn = true;
let musicOn = false;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

const isBrowser = typeof window !== "undefined";
if (isBrowser) {
  try {
    sfxOn = localStorage.getItem("comic-arena-sfx") !== "off";
    musicOn = localStorage.getItem("comic-arena-music") === "on";
  } catch {}
  const unlock = () => {
    unlocked = true;
    syncMusic();
  };
  addEventListener("pointerdown", unlock, { capture: true, once: true });
  addEventListener("keydown", unlock, { capture: true, once: true });
}

const ctx = (): Ctx | null => {
  if (!isBrowser || !unlocked || !sfxOn) return null;
  if (!ac) {
    const A = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!A) return null;
    ac = new A();
  }
  if (ac.state === "suspended") void ac.resume();
  return ac;
};

type ToneOpts = { type?: OscillatorType; f0: number; f1?: number; t?: number; d?: number; g?: number; a?: number };
const tone = (c: Ctx, { type = "square", f0, f1 = f0, t = 0, d = 0.1, g = 0.06, a = 0.008 }: ToneOpts) => {
  const o = c.createOscillator(), v = c.createGain(), s = c.currentTime + t;
  o.type = type;
  o.frequency.setValueAtTime(f0, s);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), s + d);
  v.gain.setValueAtTime(0.0001, s);
  v.gain.exponentialRampToValueAtTime(g, s + a);
  v.gain.exponentialRampToValueAtTime(0.0001, s + d);
  o.connect(v).connect(c.destination);
  o.start(s);
  o.stop(s + d + 0.02);
};

let nbuf: AudioBuffer | null = null;
type NoiseOpts = { t?: number; d?: number; g?: number; f0?: number; f1?: number; q?: number; kind?: BiquadFilterType };
const noise = (c: Ctx, { t = 0, d = 0.2, g = 0.08, f0 = 800, f1 = f0, q = 1, kind = "bandpass" }: NoiseOpts) => {
  if (!nbuf) {
    nbuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const ch = nbuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const n = c.createBufferSource(), fl = c.createBiquadFilter(), v = c.createGain(), s = c.currentTime + t;
  n.buffer = nbuf;
  n.loop = true;
  fl.type = kind;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f0, s);
  fl.frequency.exponentialRampToValueAtTime(f1, s + d);
  v.gain.setValueAtTime(0.0001, s);
  v.gain.exponentialRampToValueAtTime(g, s + Math.min(0.01, d * 0.25));
  v.gain.exponentialRampToValueAtTime(0.0001, s + d);
  n.connect(fl).connect(v).connect(c.destination);
  n.start(s);
  n.stop(s + d + 0.02);
};

const SOUNDS: Record<string, (c: Ctx, arg?: number) => void> = {
  // paper: a quick snap for hovering and picking cards
  hover: (c) => noise(c, { d: 0.035, g: 0.05, f0: 5200, f1: 2600, q: 1.4, kind: "highpass" }),
  pick: (c) => {
    noise(c, { d: 0.05, g: 0.14, f0: 6000, f1: 2200, q: 1.2, kind: "highpass" });
    tone(c, { type: "triangle", f0: 880, f1: 1320, t: 0.02, d: 0.07, g: 0.06 });
  },
  select: (c) => {
    tone(c, { type: "triangle", f0: 523, d: 0.07, g: 0.1 });
    tone(c, { type: "triangle", f0: 784, f1: 1046, t: 0.06, d: 0.12, g: 0.1 });
  },
  tick: (c) => tone(c, { f0: 1560, f1: 1200, d: 0.03, g: 0.03 }),
  // speech bubble pop: a bright upward blip over a tiny snap, for the IDEA chip
  pop: (c) => {
    noise(c, { d: 0.03, g: 0.12, f0: 4200, f1: 2400, q: 1.8 });
    tone(c, { type: "sine", f0: 420, f1: 1250, d: 0.09, g: 0.14, a: 0.004 });
  },
  // heavy desk slam: a low thud under a crisp wooden click
  stamp: (c) => {
    tone(c, { type: "sine", f0: 140, f1: 46, d: 0.22, g: 0.42, a: 0.004 });
    noise(c, { d: 0.09, g: 0.12, f0: 420, f1: 180, q: 0.7, kind: "lowpass" });
    noise(c, { t: 0.004, d: 0.025, g: 0.2, f0: 3600, f1: 2400, q: 2.5 });
  },
  slam: (c) => {
    SOUNDS.stamp(c);
    noise(c, { d: 0.14, g: 0.12, f0: 1800, f1: 300, q: 0.5 });
  },
  // 3D flip: an airy whoosh that lands on a bright reveal sting
  flip: (c) => {
    noise(c, { d: 0.26, g: 0.14, f0: 300, f1: 4200, q: 0.7 });
    [784, 988, 1318].forEach((f, i) => tone(c, { type: "triangle", f0: f, t: 0.2 + i * 0.045, d: 0.22, g: 0.05 }));
  },
  whoosh: (c) => noise(c, { d: 0.34, g: 0.14, f0: 260, f1: 3600, q: 0.7 }),
  chime: (c, i = 0) => tone(c, { type: "sine", f0: [659, 784, 988][i % 3], d: 0.24, g: 0.09 }),
  // KNOCKOUT: slam, then a brassy major fanfare that climbs and holds
  knockout: (c) => {
    SOUNDS.slam(c);
    const chord = (t: number, notes: number[], d: number) =>
      notes.forEach((f) => {
        tone(c, { type: "sawtooth", f0: f, f1: f * 1.004, t, d, g: 0.035, a: 0.02 });
        tone(c, { type: "square", f0: f / 2, t, d, g: 0.02, a: 0.02 });
      });
    chord(0.08, [392, 494, 587], 0.16);
    chord(0.24, [440, 554, 659], 0.16);
    chord(0.42, [523, 659, 784, 1046], 0.9);
  },
  sting: (c) => [196, 247, 294, 392].forEach((f, i) => tone(c, { type: "sawtooth", f0: f, f1: f * 1.01, t: i * 0.05, d: 0.55, g: 0.045 })),
  reel: (c) => {
    for (let i = 0; i < 6; i++) {
      noise(c, { t: i * 0.11, d: 0.07, g: 0.08, f0: 2600 + i * 300, f1: 1200, q: 1.2 });
      tone(c, { f0: 300 + i * 90, f1: 240 + i * 90, t: i * 0.11, d: 0.05, g: 0.04 });
    }
  },
};

export type SfxName = keyof typeof SOUNDS;

export function sfx(name: SfxName, arg?: number) {
  const c = ctx();
  if (!c) return;
  try {
    SOUNDS[name](c, arg);
  } catch {}
}

// ---------- music ----------
type Track = "title" | "sketch";
let track: Track = "title";
const audios: Partial<Record<Track, HTMLAudioElement>> = {};
const SRC: Record<Track, string> = { title: "/assets/audio/theme-title.mp3", sketch: "/assets/audio/theme-sketch.mp3" };
const VOL: Record<Track, number> = { title: 0.38, sketch: 0.3 };
let ducks = 0;

const el = (t: Track) => {
  if (!audios[t]) {
    const a = new Audio(SRC[t]);
    a.loop = true;
    a.volume = VOL[t];
    a.preload = "none";
    audios[t] = a;
  }
  return audios[t]!;
};

const level = () => VOL[track] * (ducks > 0 ? 0.4 : 1);

function syncMusic() {
  if (!isBrowser) return;
  (Object.keys(audios) as Track[]).forEach((t) => t !== track && audios[t]?.pause());
  if (!musicOn || !unlocked) {
    audios[track]?.pause();
    return;
  }
  const a = el(track);
  a.volume = level();
  void a.play().catch(() => {});
}

export const music = {
  get on() {
    return musicOn;
  },
  set(on: boolean) {
    musicOn = on;
    try {
      localStorage.setItem("comic-arena-music", on ? "on" : "off");
    } catch {}
    syncMusic();
    notify();
  },
  use(t: Track) {
    track = t;
    syncMusic();
  },
  /** Lower the music while a reveal or a typed line plays. Returns the release function. */
  duck() {
    ducks++;
    const a = audios[track];
    if (a) a.volume = level();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      ducks = Math.max(0, ducks - 1);
      const b = audios[track];
      if (b) b.volume = level();
    };
  },
};

export const sound = {
  get on() {
    return sfxOn;
  },
  set(on: boolean) {
    sfxOn = on;
    try {
      localStorage.setItem("comic-arena-sfx", on ? "on" : "off");
    } catch {}
    notify();
  },
  subscribe(f: () => void) {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  },
};

// ---------- speech blips in the style of courtroom-drama games ----------
export type Voice = "critic" | "player" | "rival" | "narrator";

// critic: a smug mid-range square with a quick downward flick; player: a warm low triangle; rival: a bright, clipped square;
// narrator: a deep, steady sawtooth with a long tail, the comic caption-box voice
const VOICES: Record<Voice, { base: number; type: OscillatorType; spread: number; d: number; g: number; drop: number }> = {
  narrator: { base: 150, type: "sawtooth", spread: 0.04, d: 0.07, g: 0.045, drop: 0.86 },
  critic: { base: 560, type: "square", spread: 0.12, d: 0.045, g: 0.035, drop: 0.82 },
  player: { base: 330, type: "triangle", spread: 0.1, d: 0.05, g: 0.07, drop: 0.9 },
  rival: { base: 760, type: "square", spread: 0.06, d: 0.035, g: 0.03, drop: 0.95 },
};

function blip(v: Voice, ch: string) {
  const c = ctx();
  if (!c) return;
  const p = VOICES[v];
  const accent = ch === "!" || ch === "?" ? 1.35 : /[A-Z]/.test(ch) ? 1.08 : 1;
  const f = p.base * accent * (1 + (Math.random() * 2 - 1) * p.spread);
  try {
    tone(c, { type: p.type, f0: f, f1: f * p.drop, d: p.d * (accent > 1.2 ? 1.6 : 1), g: p.g, a: 0.003 });
  } catch {}
}

const PAUSE: Record<string, number> = { ",": 110, ";": 140, ":": 140, ".": 240, "!": 260, "?": 260, "…": 320, "—": 160 };

export interface TypeJob {
  done: Promise<void>;
  cancel: () => void;
  finish: () => void;
}

/**
 * Type a line out character by character with a blip on every non-space character, pausing on
 * punctuation. Calls `onText` with the visible part. Music is ducked while it plays. With reduced
 * motion the full line shows at once.
 */
export function typeOut(text: string, onText: (shown: string) => void, voice: Voice = "critic", cps = 34): TypeJob {
  let i = 0;
  let timer = 0;
  let stopped = false;
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const release = music.duck();
  const end = (show: boolean) => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    if (show) onText(text);
    release();
    resolve();
  };
  const instant = isBrowser && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (instant || !text) {
    onText(text);
    end(false);
    return { done, cancel: () => end(false), finish: () => end(true) };
  }
  const step = () => {
    if (stopped) return;
    i++;
    const ch = text[i - 1];
    onText(text.slice(0, i));
    if (ch && ch.trim() && !PAUSE[ch]) blip(voice, ch);
    if (ch === "!" || ch === "?") blip(voice, ch);
    if (i >= text.length) return end(false);
    timer = window.setTimeout(step, 1000 / cps + (PAUSE[ch] ?? 0));
  };
  step();
  return { done, cancel: () => end(false), finish: () => end(true) };
}
