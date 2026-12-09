"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { music, sfx, typeOut, type TypeJob } from "@/lib/client/audio";
import { fitCaption, fitWidth, loadImg, savePng } from "@/lib/client/canvas";
import { quadrant, speakerLabel, voicesFor } from "@/lib/client/strip";
import type { ComicRecord, PanelResult } from "@/lib/types";
import NarratorBox from "./NarratorBox";
import SoundControls from "./SoundControls";
import { StripLightbox, StripThumb } from "./StripLightbox";
import { StylePill } from "./StylePicker";
import "./comic.css";
import "./strip.css";

// The published Full 4-Panel Comic: strip title, yellow narrator bar and the 2K 2x2 strip, plus the Guided View:
// PLAY THE STRIP zooms Panel 1 -> 2 -> 3 -> 4 inside a square window (scale 2 at each corner), typing each panel's
// line in the caption bar with its speaker's Ace Attorney-style blips, starting with the narrator, then zooms back
// out. PEEK CUT STRIP shows the strips that lost; DOWNLOAD PNG exports title, narrator bar, strip and footer.

const MODE = { quick: "QUICK PLAY", "1v1": "1V1", party: "PARTY MODE", arena: "AI ARENA" } as const;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function ComicStrip4({ comic }: { comic: ComicRecord }) {
  const strip = comic.canon[0] as PanelResult;
  const script = strip.script;
  const title = comic.title ?? script?.title ?? "A COMIC ARENA STRIP";
  const [zoom, setZoom] = useState(-1); // -1 = the whole strip, 0-3 = one panel filling the window
  const [beat, setBeat] = useState<"narr" | number | null>(null);
  const [typed, setTyped] = useState("");
  const [peek, setPeek] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const run = useRef(0);
  const job = useRef<TypeJob | null>(null);
  const closeLightbox = useCallback(() => setLightbox(false), []);
  const openLightbox = () => {
    stop();
    sfx("select");
    setLightbox(true);
  };

  useEffect(() => {
    music.use("title");
    const playback = run;
    return () => {
      playback.current++;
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
    setBeat(null);
    setZoom(-1);
  };

  const play = async () => {
    if (beat !== null) return stop();
    const me = ++run.current;
    const live = () => run.current === me;
    const voice = script ? voicesFor(script) : () => "player" as const;
    sfx("select");
    setZoom(-1);
    setBeat("narr");
    setTyped("");
    await pause(350);
    if (!live()) return;
    job.current = typeOut(strip.narrator, setTyped, "narrator", 30);
    await job.current.done;
    await pause(500);
    for (let i = 0; i < 4; i++) {
      if (!live()) return;
      const p = script?.panels[i];
      setZoom(i);
      setBeat(i);
      setTyped("");
      sfx("flip");
      await pause(800);
      if (!live()) return;
      if (p?.dialogue) {
        job.current = typeOut(p.dialogue, setTyped, voice(p.speaker));
        await job.current.done;
        await pause(900);
      } else await pause(1500);
    }
    if (!live()) return;
    setZoom(-1);
    sfx("chime", 2);
    await pause(700);
    if (live()) setBeat(null);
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

  // The PNG: title band, yellow narrator bar, the full 2K strip, then the COMIC ARENA footer with the Critic's last word.
  const download = async () => {
    sfx("select");
    try {
      const css = getComputedStyle(document.documentElement);
      const display = css.getPropertyValue("--font-display").trim() || '"Lilita One"';
      const sans = css.getPropertyValue("--font-sans").trim() || '"Fredoka"';
      const captionFont = (px: number) => `700 ${px}px ${sans}, "Fredoka", system-ui, sans-serif`;
      await Promise.all([document.fonts.load(`48px ${display}`), document.fonts.load(captionFont(40))]).catch(() => {});
      const img = await loadImg(strip.imageUrl);
      const INK = "#1a0e2c", S = 2048, G = 32, HEAD = 150, CAP = 140, FOOT = 120, PAD = 34;
      const c = document.createElement("canvas");
      c.width = S + G * 2;
      c.height = G + HEAD + CAP + S + FOOT;
      const g = c.getContext("2d")!;
      g.fillStyle = INK;
      g.fillRect(0, 0, c.width, c.height);
      // Title band
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.font = `400 84px ${display}, "Lilita One", sans-serif`;
      g.lineWidth = 16;
      g.strokeStyle = INK;
      g.fillStyle = "#ffc62e";
      const t = fitWidth(g, title, S);
      g.strokeText(t, G, G + HEAD / 2 + 4);
      g.fillText(t, G, G + HEAD / 2 + 4);
      // Yellow narrator bar
      const capY = G + HEAD;
      g.fillStyle = "#ffe36a";
      g.fillRect(G, capY, S, CAP);
      const cap = fitCaption(g, strip.narrator, captionFont, S - PAD * 2, 2, 48, 30);
      g.font = captionFont(cap.size);
      g.fillStyle = INK;
      const lh = cap.size * 1.2;
      const shown = (cap.lines.length > 2 ? [cap.lines[0], cap.lines.slice(1).join(" ")] : cap.lines).map((l) => fitWidth(g, l, S - PAD * 2));
      shown.forEach((l, k) => g.fillText(l, G + PAD, capY + CAP / 2 + (k - (shown.length - 1) / 2) * lh + 2));
      g.fillRect(G, capY + CAP - 4, S, 8);
      // The strip
      g.drawImage(img, 0, 0, img.width, img.height, G, capY + CAP, S, S);
      g.lineWidth = 8;
      g.strokeRect(G + 4, capY + 4, S - 8, CAP + S - 8);
      // Footer
      const fy = capY + CAP + S + FOOT / 2 + 4;
      g.font = `400 64px ${display}, "Lilita One", sans-serif`;
      g.lineWidth = 12;
      g.strokeStyle = INK;
      g.fillStyle = "#ffc62e";
      g.strokeText("COMIC ARENA", G, fy);
      g.fillText("COMIC ARENA", G, fy);
      if (comic.lastWord) {
        g.font = `600 30px ${sans}, system-ui, sans-serif`;
        g.fillStyle = "rgba(255,253,245,.78)";
        g.textAlign = "right";
        g.fillText(fitWidth(g, `THE CRITIC: “${comic.lastWord}”`, S - 520), c.width - G, fy);
      }
      savePng(c, `comic-arena-${comic.id.slice(0, 8)}.png`);
      flash("png");
    } catch {
      flash("png-fail");
    }
  };

  const { you, rival } = comic.finalScore;
  const headline = comic.winnerLabel ?? (comic.champion === "you" ? "YOUR STRIP WINS!" : comic.champion === "rival" ? "AI RIVAL WINS!" : "DEAD HEAT!");
  const again = comic.mode === "1v1" ? "/1v1" : comic.mode === "party" ? "/party" : comic.mode === "arena" ? "/watch" : "/play";
  const p = typeof beat === "number" ? script?.panels[beat] : undefined;
  const now =
    beat === "narr"
      ? { who: "NARRATOR", text: typed }
      : typeof beat === "number"
        ? { who: `PANEL ${beat + 1} · ${p?.dialogue ? speakerLabel(p.speaker) || "SPEAKER" : "SILENT BEAT"}`, text: p?.dialogue ? `“${typed}”` : "(no words: the drawing is the joke)" }
        : { who: "THE CRITIC'S LAST WORD", text: comic.lastWord ?? "Four panels, one story, and not a single wasted line of ink." };

  return (
    <main className="comic c4">
      <div className="wrap">
        <header className="top">
          <Link href="/" className="logo" aria-label="Comic Arena title screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" />
          </Link>
          <span className="ribbon">{headline}</span>
          {comic.podium ? (
            <span className="score podium">{comic.podium.slice(0, 3).map((x, i) => (i === 0 ? <b key={i}>{x.name} {x.score}</b> : <i key={i}>{x.name} {x.score}</i>))}</span>
          ) : (
            <span className="score"><b>YOU {you}</b><i>RIVAL {rival}</i></span>
          )}
          <Link href="/gallery" className="slabbtn gallerylink" onClick={() => sfx("select")}>GALLERY</Link>
        </header>

        <div className="s4grid">
          <figure className={`s4frame${beat !== null ? " playing" : ""}`}>
            <div className="s4head">
              <h1 className="s4name">{title}</h1>
              <span className="s4pills">
                <b className="fmtpill">4-PANEL</b>
                {comic.mode && <b className={`fmtpill m-${comic.mode}`}>{MODE[comic.mode]}</b>}
                {comic.styleId && <StylePill styleId={comic.styleId} always />}
              </span>
            </div>
            <NarratorBox text={strip.narrator} on={beat === "narr"} typed={beat === "narr" ? typed : undefined} />
            <div className="s4view" onClick={() => beat === null && openLightbox()} role="button" tabIndex={0} aria-label="Zoom into the strip" onKeyDown={(e) => e.key === "Enter" && openLightbox()}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={strip.imageUrl} alt={`${title}: a 4-panel comic strip by ${strip.who}`} style={quadrant(zoom)} />
              {zoom >= 0 && <b className="s4n">{zoom + 1}</b>}
              <span className="s4win">WINNER · {strip.who}</span>
            </div>
          </figure>

          <aside className="s4side">
            <div className="now" aria-live="polite">
              <span className={`eq${beat !== null ? " on" : ""}`} aria-hidden="true"><i /><i /><i /></span>
              <b className="who">{now.who}</b>
              <span className="txt">{now.text}</span>
            </div>
            <div className="s4dots" aria-hidden="true">
              {["N", "1", "2", "3", "4"].map((d, i) => <i key={d} className={(i === 0 ? beat === "narr" : beat === i - 1) ? "on" : ""}>{d}</i>)}
            </div>
            <button type="button" className="gold go" onClick={play}>{beat !== null ? "STOP THE STRIP" : "PLAY THE STRIP"}</button>
            <div className="row">
              <button type="button" className="slabbtn" onClick={openLightbox}>ZOOM IN</button>
              {comic.cut.length > 0 && (
                <button type="button" className={`slabbtn${peek ? " done" : ""}`} aria-pressed={peek} onClick={() => { sfx("flip"); setPeek(!peek); }}>
                  {peek ? "HIDE CUT STRIP" : comic.cut.length === 1 ? "PEEK CUT STRIP" : `PEEK ${comic.cut.length} CUT STRIPS`}
                </button>
              )}
              <button type="button" className={`slabbtn${done === "copy" ? " done" : ""}`} onClick={copy}>{done === "copy" ? "LINK COPIED!" : "COPY SHARE LINK"}</button>
              <button type="button" className={`slabbtn${done === "png" ? " done" : ""}`} onClick={download}>{done === "png" ? "PNG SAVED!" : done === "png-fail" ? "TRY AGAIN" : "DOWNLOAD PNG"}</button>
              <Link href={again} className="slabbtn rematch" onClick={() => sfx("select")}>{comic.mode === "party" ? "NEW PARTY" : comic.mode === "arena" ? "WATCH LIVE" : "PLAY AGAIN"}</Link>
            </div>
            <p className="s4card"><b>THE CARD:</b> {comic.blackCard.replace(/_{3,}/g, strip.whiteCard ?? "_____")}</p>
          </aside>
        </div>

        {peek && (
          <section className="cuts" aria-label="The strips that were cut">
            <h2>THE CUTTING ROOM FLOOR</h2>
            <div className="cut4">
              {comic.cut.map((c, i) => (
                <figure key={i} className="cutstrip">
                  {c.script && <div className="s4title">{c.script.title}</div>}
                  <StripThumb strip={c} alt={`Cut strip by ${c.who}`} badge={`CUT · ${c.who}`} onOpen={stop}>
                    <span className="cutstamp">CUT!</span>
                  </StripThumb>
                  <figcaption>{c.who} · {c.scores.total} PTS</figcaption>
                </figure>
              ))}
            </div>
            {comic.roasts[0] && <p className="roast">The Critic&apos;s roast: {comic.roasts[0]}</p>}
          </section>
        )}
        <SoundControls />
      </div>
      {lightbox && <StripLightbox strip={strip} alt={`${title}: 4-panel strip`} badge={`WINNER · ${strip.who}`} onClose={closeLightbox} />}
    </main>
  );
}
