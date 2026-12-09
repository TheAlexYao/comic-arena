"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { music, sfx, typeOut, type TypeJob } from "@/lib/client/audio";
import { fitWidth, loadImg, savePng } from "@/lib/client/canvas";
import { quadrant, speakerLabel, voicesFor } from "@/lib/client/strip";
import type { ComicRecord, PanelResult } from "@/lib/types";
import SoundControls from "./SoundControls";
import { StripLightbox, StripThumb } from "./StripLightbox";
import { StylePill } from "./StylePicker";
import "./comic.css";
import "./strip.css";

// The published Full 4-Panel Comic: strip title, badges and the 2K 2x2 strip (no narrator bar, so nothing spoils
// the joke before Panel 1), plus the Guided View: PLAY THE COMIC zooms Panel 1 -> 2 -> 3 -> 4 inside a square window
// (scale 2 at each corner), typing each panel's line in the caption bar with its speaker's blips in the style of courtroom-drama games;
// a silent panel holds for a beat with no blips. Then it zooms back out. PEEK CUT COMIC shows the comics that lost;
// DOWNLOAD PNG exports title, strip and footer.

const MODE = { quick: "QUICK PLAY", "1v1": "1V1", party: "PARTY MODE", arena: "AI ARENA" } as const;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SILENT_BEAT_MS = 1500; // a silent panel holds this long with no blips, so the reaction beat lands

export default function ComicStrip4({ comic }: { comic: ComicRecord }) {
  const strip = comic.canon[0] as PanelResult;
  const script = strip.script;
  const title = comic.title ?? script?.title ?? "COMIC ARENA";
  const [zoom, setZoom] = useState(-1); // -1 = the whole strip, 0-3 = one panel filling the window
  const [beat, setBeat] = useState<number | null>(null); // the panel in the caption bar, null = the whole strip
  const [playing, setPlaying] = useState(false);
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
    setPlaying(false);
    setBeat(null);
    setZoom(-1);
  };

  /** Buttons 1-4: zoom straight to one panel and show its whole line at once. */
  const jump = (i: number) => {
    stop();
    sfx("flip");
    setZoom(i);
    setBeat(i);
    setTyped(script?.panels[i]?.dialogue ?? "");
  };

  const play = async () => {
    if (playing) return stop();
    const me = ++run.current;
    const live = () => run.current === me;
    const voice = script ? voicesFor(script) : () => "player" as const;
    sfx("select");
    setPlaying(true);
    for (let i = 0; i < 4; i++) {
      if (!live()) return;
      const p = script?.panels[i];
      setZoom(i);
      setBeat(i);
      setTyped("");
      sfx("flip");
      if (p?.dialogue) {
        await pause(800);
        if (!live()) return;
        job.current = typeOut(p.dialogue, setTyped, voice(p.speaker));
        await job.current.done;
        await pause(900);
      } else await pause(SILENT_BEAT_MS);
    }
    if (!live()) return;
    setZoom(-1);
    sfx("chime", 2);
    await pause(700);
    if (!live()) return;
    setBeat(null);
    setPlaying(false);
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

  // The PNG: title band, the full 2K strip, then the COMIC ARENA footer with the Critic's last word.
  const download = async () => {
    sfx("select");
    try {
      const css = getComputedStyle(document.documentElement);
      const display = css.getPropertyValue("--font-display").trim() || '"Lilita One"';
      const sans = css.getPropertyValue("--font-sans").trim() || '"Fredoka"';
      await Promise.all([document.fonts.load(`48px ${display}`), document.fonts.load(`600 30px ${sans}`)]).catch(() => {});
      const img = await loadImg(strip.imageUrl);
      const INK = "#1a0e2c", S = 2048, G = 32, HEAD = 150, FOOT = 120;
      const c = document.createElement("canvas");
      c.width = S + G * 2;
      c.height = G + HEAD + S + FOOT;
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
      // The strip
      const top = G + HEAD;
      g.drawImage(img, 0, 0, img.width, img.height, G, top, S, S);
      g.lineWidth = 8;
      g.strokeRect(G + 4, top + 4, S - 8, S - 8);
      // Footer
      const fy = top + S + FOOT / 2 + 4;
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
  const headline = comic.winnerLabel ?? (comic.champion === "you" ? "YOUR COMIC WINS!" : comic.champion === "rival" ? "AI RIVAL WINS!" : "DEAD HEAT!");
  const again = comic.mode === "1v1" ? "/1v1" : comic.mode === "party" ? "/party" : comic.mode === "arena" ? "/watch" : "/play";
  const p = typeof beat === "number" ? script?.panels[beat] : undefined;
  const silent = typeof beat === "number" && !p?.dialogue;
  const now =
    typeof beat === "number"
      ? { who: `PANEL ${beat + 1} · ${p?.dialogue ? speakerLabel(p.speaker) || "SPEAKER" : "SILENT BEAT"}`, text: p?.dialogue ? `“${typed}”` : "(silent beat)" }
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
          <figure className={`s4frame${playing ? " playing" : ""}`}>
            <div className="s4head">
              <h1 className="s4name">{title}</h1>
              <span className="s4pills">
                <b className="fmtpill">4-PANEL</b>
                {comic.mode && <b className={`fmtpill m-${comic.mode}`}>{MODE[comic.mode]}</b>}
                {comic.styleId && <StylePill styleId={comic.styleId} always />}
              </span>
            </div>
            <div className="s4view" onClick={() => !playing && openLightbox()} role="button" tabIndex={0} aria-label="Zoom into the comic" onKeyDown={(e) => e.key === "Enter" && openLightbox()}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={strip.imageUrl} alt={`${title}: a 4-panel comic by ${strip.who}`} style={quadrant(zoom)} />
              {zoom >= 0 && <b className="s4n">{zoom + 1}</b>}
              <span className="s4win">WINNER · {strip.who}</span>
            </div>
          </figure>

          <aside className="s4side">
            <div className="now" aria-live="polite">
              <span className={`eq${playing ? " on" : ""}`} aria-hidden="true"><i /><i /><i /></span>
              <b className="who">{now.who}</b>
              <span className={`txt${silent ? " silent" : ""}`}>{now.text}</span>
            </div>
            <div className="s4dots" role="group" aria-label="Jump to a panel">
              {[0, 1, 2, 3].map((i) => (
                <button key={i} type="button" className={beat === i ? "on" : ""} aria-pressed={beat === i} aria-label={`Panel ${i + 1}`} onClick={() => jump(i)}>{i + 1}</button>
              ))}
            </div>
            <button type="button" className="gold go" onClick={play}>{playing ? "STOP THE COMIC" : "PLAY THE COMIC"}</button>
            <div className="row">
              <button type="button" className="slabbtn" onClick={openLightbox}>ZOOM IN</button>
              {comic.cut.length > 0 && (
                <button type="button" className={`slabbtn${peek ? " done" : ""}`} aria-pressed={peek} onClick={() => { sfx("flip"); setPeek(!peek); }}>
                  {peek ? "HIDE CUT COMIC" : comic.cut.length === 1 ? "PEEK CUT COMIC" : `PEEK ${comic.cut.length} CUT COMICS`}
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
          <section className="cuts" aria-label="The comics that were cut">
            <h2>THE CUTTING ROOM FLOOR</h2>
            <div className="cut4">
              {comic.cut.map((c, i) => (
                <figure key={i} className="cutstrip">
                  {c.script && <div className="s4title">{c.script.title}</div>}
                  <StripThumb strip={c} alt={`Cut comic by ${c.who}`} badge={`CUT · ${c.who}`} onOpen={stop}>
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
      {lightbox && <StripLightbox strip={strip} alt={`${title}: 4-panel comic`} badge={`WINNER · ${strip.who}`} onClose={closeLightbox} />}
    </main>
  );
}
