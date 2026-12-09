"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { music, sfx, typeOut, type TypeJob } from "@/lib/client/audio";
import type { ComicRecord, PanelResult } from "@/lib/types";
import NarratorBox from "./NarratorBox";
import SoundControls from "./SoundControls";
import { StylePill } from "./StylePicker";
import "./comic.css";

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = src;
  });

/** Draw a caption line as wrapped uppercase lines that fit `maxW`, shrinking the type until it fits `maxLines`. */
function fitCaption(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, maxW: number, maxLines: number, from: number, to: number) {
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  let size = from;
  let lines: string[] = [];
  for (; size >= to; size -= 2) {
    g.font = font(size);
    lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && g.measureText(next).width > maxW) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines) break;
  }
  return { size: Math.max(size, to), lines };
}

/** Shorten one line with an ellipsis until it fits `maxW` at the current font. */
function fitWidth(g: CanvasRenderingContext2D, text: string, maxW: number) {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

type Beat = "narr" | "bubble";

function Panel({ p, n, on, beat, typed, cut }: { p: PanelResult; n: number; on?: boolean; beat?: Beat; typed?: string; cut?: boolean }) {
  return (
    <figure className={`pn${on ? " on" : ""}${on && beat === "bubble" ? " talk" : ""}${cut ? " cut" : ""}`}>
      <NarratorBox text={p.narrator} on={on && beat === "narr"} typed={on && beat === "narr" ? typed : undefined} />
      <div className="pic">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.imageUrl} alt={`Panel ${n} by ${p.who === "YOU" ? "the player" : p.who === "AI RIVAL" ? "the AI Rival" : p.who}${p.bubble ? `: "${p.bubble}"` : ""}`} />
        <b className="n">{n}</b>
        <span className="by">{p.who}</span>
        {cut && <span className="cutstamp">CUT!</span>}
      </div>
    </figure>
  );
}

/**
 * The finished 2-panel comic, every panel topped by its yellow Narrator Caption Box: read-along playback
 * (narrator voice, then the speaker's blips), cut panels, share link, PNG download and rematch.
 */
export default function ComicStrip({ comic }: { comic: ComicRecord }) {
  const [playing, setPlaying] = useState(-1);
  const [beat, setBeat] = useState<Beat>("narr");
  const [peek, setPeek] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const run = useRef(0);
  const job = useRef<TypeJob | null>(null);

  useEffect(() => {
    music.use("title");
    const playback = run;
    return () => {
      playback.current++; // end any running playback before its typing job resolves
      job.current?.cancel();
    };
  }, []);

  const flash = (k: string) => {
    setDone(k);
    setTimeout(() => setDone((d) => (d === k ? null : d)), 1500);
  };

  const stop = () => {
    run.current++;
    job.current?.cancel();
    setPlaying(-1);
  };

  // Light each panel in turn: the narrator reads its caption box in the deep narrator voice, then the
  // speech bubble (when there is one) types out with the speaker's blips.
  const play = async () => {
    if (playing >= 0) return stop();
    const me = ++run.current;
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    sfx("select");
    for (let i = 0; i < comic.canon.length; i++) {
      if (run.current !== me) return;
      const p = comic.canon[i];
      setPlaying(i);
      setBeat("narr");
      setTyped("");
      sfx("flip");
      await pause(450);
      if (run.current !== me) return;
      job.current = typeOut(p.narrator, setTyped, "narrator", 30);
      await job.current.done;
      await pause(500);
      if (run.current !== me) return;
      if (p.bubble) {
        setBeat("bubble");
        setTyped("");
        job.current = typeOut(p.bubble, setTyped, p.side === "a" ? "player" : "rival");
        await job.current.done;
      }
      await pause(900);
    }
    if (run.current === me) setPlaying(-1);
  };

  const copy = async () => {
    sfx("select");
    try {
      await navigator.clipboard.writeText(location.href);
      flash("copy");
    } catch {
      prompt("Copy this link:", location.href);
    }
  };

  const download = async () => {
    sfx("select");
    try {
      const css = getComputedStyle(document.documentElement);
      const display = css.getPropertyValue("--font-display").trim() || '"Lilita One"';
      const sans = css.getPropertyValue("--font-sans").trim() || '"Fredoka"';
      const captionFont = (px: number) => `700 ${px}px ${sans}, "Fredoka", system-ui, sans-serif`;
      await Promise.all([document.fonts.load(`48px ${display}`), document.fonts.load(captionFont(34))]).catch(() => {});
      const imgs = await Promise.all(comic.canon.map((p) => loadImg(p.imageUrl)));
      const INK = "#1a0e2c", W = 1024, H = 768, G = 24, CAP = 124, FOOT = 92, PAD = 26;
      const c = document.createElement("canvas");
      c.width = G * 3 + W * 2;
      c.height = G * 2 + CAP + H + FOOT;
      const g = c.getContext("2d")!;
      g.fillStyle = INK;
      g.fillRect(0, 0, c.width, c.height);
      imgs.forEach((img, i) => {
        const x = G + i * (W + G);
        const p = comic.canon[i];
        // The yellow Narrator Caption Box sits across the top of the panel, above the art.
        g.fillStyle = "#ffe36a";
        g.fillRect(x, G, W, CAP);
        const cap = fitCaption(g, p.narrator, captionFont, W - PAD * 2, 2, 38, 26);
        g.font = captionFont(cap.size);
        g.fillStyle = INK;
        g.textAlign = "left";
        g.textBaseline = "middle";
        const lh = cap.size * 1.2;
        // Every line is width-checked too, so one unbreakable word can never spill out of the box.
        const shown = (cap.lines.length > 2 ? [cap.lines[0], cap.lines.slice(1).join(" ")] : cap.lines).map((l) => fitWidth(g, l, W - PAD * 2));
        shown.forEach((l, k) => g.fillText(l, x + PAD, G + CAP / 2 + (k - (shown.length - 1) / 2) * lh + 2));
        // Trim the thin white margin the image model tends to leave, as the page does on screen.
        const mx = img.width * 0.05, my = img.height * 0.05;
        g.drawImage(img, mx, my, img.width - mx * 2, img.height - my * 2, x, G + CAP, W, H);
        g.fillStyle = INK;
        g.fillRect(x, G + CAP - 3, W, 6);
        g.lineWidth = 6;
        g.strokeStyle = INK;
        g.strokeRect(x + 3, G + 3, W - 6, CAP + H - 6);
        g.beginPath();
        g.arc(x + 40, G + CAP + 40, 22, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#ffc62e";
        g.font = `700 24px ui-monospace, monospace`;
        g.textAlign = "center";
        g.fillText(String(i + 1), x + 40, G + CAP + 41);
      });
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.font = `400 52px ${display}, "Lilita One", sans-serif`;
      g.lineWidth = 10;
      g.strokeStyle = "#1a0e2c";
      g.fillStyle = "#ffc62e";
      const fy = G + CAP + H + FOOT / 2 + 6;
      g.strokeText("COMIC ARENA", G, fy);
      g.fillText("COMIC ARENA", G, fy);
      if (comic.lastWord) {
        g.font = `600 22px ${sans}, system-ui, sans-serif`;
        g.fillStyle = "rgba(255,253,245,.75)";
        g.textAlign = "right";
        g.fillText(fitWidth(g, `THE CRITIC: “${comic.lastWord}”`, c.width - G * 2 - 400), c.width - G, fy);
      }
      const a = document.createElement("a");
      a.download = `comic-arena-${comic.id.slice(0, 8)}.png`;
      a.href = c.toDataURL("image/png");
      a.click();
      flash("png");
    } catch {
      flash("png-fail");
    }
  };

  const { you, rival } = comic.finalScore;
  const headline = comic.winnerLabel ?? (comic.champion === "you" ? "YOU WIN!" : comic.champion === "rival" ? "AI RIVAL WINS!" : "DEAD HEAT!");
  const again = comic.mode === "1v1" ? "/1v1" : comic.mode === "party" ? "/party" : comic.mode === "arena" ? "/watch" : "/play";
  const line = playing >= 0 ? comic.canon[playing] : null;

  return (
    <main className="comic">
      <div className="wrap">
        <header className="top">
          <Link href="/" className="logo" aria-label="Comic Arena title screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" />
          </Link>
          <span className="ribbon">{headline}</span>
          {comic.podium ? (
            <span className="score podium">{comic.podium.slice(0, 3).map((p, i) => (i === 0 ? <b key={i}>{p.name} {p.score}</b> : <i key={i}>{p.name} {p.score}</i>))}</span>
          ) : (
            <span className="score"><b>YOU {you}</b><i>RIVAL {rival}</i></span>
          )}
          {comic.mode === "arena" && <span className="stylepill arenapill">AI ARENA</span>}
          {comic.styleId && <StylePill styleId={comic.styleId} />}
          <Link href="/gallery" className="slabbtn gallerylink" onClick={() => sfx("select")}>GALLERY</Link>
        </header>

        <div className={`page${playing >= 0 ? " playing" : ""}`}>
          {comic.canon.map((p, i) => <Panel key={i} p={p} n={i + 1} on={playing === i} beat={beat} typed={typed} />)}
        </div>

        <div className="now" aria-live="polite">
          <span className={`eq${playing >= 0 ? " on" : ""}`} aria-hidden="true"><i /><i /><i /></span>
          <b className="who">{line ? `PANEL ${playing + 1} · ${beat === "narr" ? "NARRATOR" : line.who}` : "THE CRITIC'S LAST WORD"}</b>
          <span className="txt">{line ? (beat === "narr" ? typed : `“${typed}”`) : (comic.lastWord ?? "Two panels, one story, and not a single wasted line of ink.")}</span>
        </div>

        <div className="row">
          <button type="button" className="gold go" onClick={play}>{playing >= 0 ? "STOP THE STRIP" : "PLAY THE STRIP"}</button>
          <button type="button" className={`slabbtn${peek ? " done" : ""}`} aria-pressed={peek} onClick={() => { sfx("flip"); setPeek(!peek); }}>
            {peek ? "HIDE CUT PANELS" : `PEEK ${comic.cut.length} CUT PANEL${comic.cut.length === 1 ? "" : "S"}`}
          </button>
          <button type="button" className={`slabbtn${done === "copy" ? " done" : ""}`} onClick={copy}>{done === "copy" ? "LINK COPIED!" : "COPY SHARE LINK"}</button>
          <button type="button" className={`slabbtn${done === "png" ? " done" : ""}`} onClick={download}>{done === "png" ? "PNG SAVED!" : done === "png-fail" ? "TRY AGAIN" : "DOWNLOAD PNG"}</button>
          <Link href={again} className="slabbtn rematch" onClick={() => sfx("select")}>{comic.mode === "party" ? "NEW PARTY" : comic.mode === "arena" ? "WATCH LIVE" : "REMATCH"}</Link>
        </div>

        {peek && (
          <section className="cuts" aria-label="The two panels that were cut">
            <h2>THE CUTTING ROOM FLOOR</h2>
            <div className={`page small${comic.cut.length > 2 ? " many" : ""}`}>
              {comic.cut.map((p, i) => <Panel key={i} p={p} n={i + 1} cut />)}
            </div>
            <p className="roast">Round 1 roast: {comic.roasts[0]}</p>
            {comic.roasts[1] && <p className="roast">Round 2 roast: {comic.roasts[1]}</p>}
          </section>
        )}
        <SoundControls />
      </div>
    </main>
  );
}
