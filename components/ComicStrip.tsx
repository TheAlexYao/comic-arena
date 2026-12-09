"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { music, sfx, typeOut, type TypeJob } from "@/lib/client/audio";
import { fillBlank } from "@/lib/deck";
import type { ComicRecord, PanelResult } from "@/lib/types";
import BlankText from "./BlankText";
import SoundControls from "./SoundControls";
import "./comic.css";

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = src;
  });

function Panel({ p, n, on, cut }: { p: PanelResult; n: number; on?: boolean; cut?: boolean }) {
  return (
    <figure className={`pn${on ? " on" : ""}${cut ? " cut" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.imageUrl} alt={`Panel ${n} by ${p.who === "YOU" ? "the player" : "the AI Rival"}${p.bubble ? `: "${p.bubble}"` : ""}`} />
      <b className="n">{n}</b>
      <span className="by">{p.who}</span>
      {cut && <span className="cutstamp">CUT!</span>}
    </figure>
  );
}

/** The finished 2-panel comic: read-along playback with speech blips, cut panels, share link, PNG download and rematch. */
export default function ComicStrip({ comic }: { comic: ComicRecord }) {
  const [playing, setPlaying] = useState(-1);
  const [peek, setPeek] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const run = useRef(0);
  const job = useRef<TypeJob | null>(null);

  useEffect(() => {
    music.use("title");
    return () => job.current?.cancel();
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

  // Light each panel in turn and type its speech bubble out with the speaker's blips.
  const play = async () => {
    if (playing >= 0) return stop();
    const me = ++run.current;
    sfx("select");
    for (let i = 0; i < comic.canon.length; i++) {
      if (run.current !== me) return;
      setPlaying(i);
      setTyped("");
      sfx("flip");
      await new Promise((r) => setTimeout(r, 450));
      const p = comic.canon[i];
      job.current = typeOut(p.bubble || "…", setTyped, p.side === "a" ? "player" : "rival");
      await job.current.done;
      await new Promise((r) => setTimeout(r, 900));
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
      await document.fonts.load('48px "Lilita One"').catch(() => {});
      const display = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || '"Lilita One"';
      const imgs = await Promise.all(comic.canon.map((p) => loadImg(p.imageUrl)));
      const W = 1024, H = 768, G = 24, FOOT = 92;
      const c = document.createElement("canvas");
      c.width = G * 3 + W * 2;
      c.height = G * 2 + H + FOOT;
      const g = c.getContext("2d")!;
      g.fillStyle = "#1a0e2c";
      g.fillRect(0, 0, c.width, c.height);
      imgs.forEach((img, i) => {
        const x = G + i * (W + G);
        // Trim the thin white margin the image model tends to leave, as the page does on screen.
        const mx = img.width * 0.05, my = img.height * 0.05;
        g.drawImage(img, mx, my, img.width - mx * 2, img.height - my * 2, x, G, W, H);
        g.fillStyle = "#1a0e2c";
        g.beginPath();
        g.arc(x + 34, G + 34, 22, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#ffc62e";
        g.font = `700 24px ui-monospace, monospace`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(i + 1), x + 34, G + 35);
      });
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.font = `400 52px ${display}, "Lilita One", sans-serif`;
      g.lineWidth = 10;
      g.strokeStyle = "#1a0e2c";
      g.fillStyle = "#ffc62e";
      const fy = G + H + FOOT / 2 + 6;
      g.strokeText("COMIC ARENA", G, fy);
      g.fillText("COMIC ARENA", G, fy);
      g.font = `600 22px ui-sans-serif, system-ui, sans-serif`;
      g.fillStyle = "rgba(255,253,245,.75)";
      g.textAlign = "right";
      g.fillText(fillBlank(comic.twistCard || comic.blackCard, comic.canon[comic.twistCard ? 1 : 0].whiteCard ?? "their own drawing"), c.width - G, fy);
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
  const headline = comic.champion === "you" ? "YOU WIN!" : comic.champion === "rival" ? "AI RIVAL WINS!" : "DEAD HEAT!";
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
          <span className="score"><b>YOU {you}</b><i>RIVAL {rival}</i></span>
        </header>

        <p className="cards">
          <span className="k">PANEL 1</span> <BlankText text={comic.blackCard} fill={comic.canon[0].whiteCard} drawingLabel="THE DRAWING" />{" "}
          <span className="k pink">PANEL 2</span> <BlankText text={comic.twistCard} fill={comic.canon[1].whiteCard} drawingLabel="THE DRAWING" />
        </p>

        <div className={`page${playing >= 0 ? " playing" : ""}`}>
          {comic.canon.map((p, i) => <Panel key={i} p={p} n={i + 1} on={playing === i} />)}
        </div>

        <div className="now" aria-live="polite">
          <span className={`eq${playing >= 0 ? " on" : ""}`} aria-hidden="true"><i /><i /><i /></span>
          <b className="who">{line ? `PANEL ${playing + 1} · ${line.who}` : "THE CRITIC'S LAST WORD"}</b>
          <span className="txt">{line ? `“${typed}”` : (comic.lastWord ?? "Two panels, one story, and not a single wasted line of ink.")}</span>
        </div>

        <div className="row">
          <button type="button" className="gold go" onClick={play}>{playing >= 0 ? "STOP THE STRIP" : "PLAY THE STRIP"}</button>
          <button type="button" className={`slabbtn${peek ? " done" : ""}`} aria-pressed={peek} onClick={() => { sfx("flip"); setPeek(!peek); }}>
            {peek ? "HIDE CUT PANELS" : "PEEK 2 CUT PANELS"}
          </button>
          <button type="button" className={`slabbtn${done === "copy" ? " done" : ""}`} onClick={copy}>{done === "copy" ? "LINK COPIED!" : "COPY SHARE LINK"}</button>
          <button type="button" className={`slabbtn${done === "png" ? " done" : ""}`} onClick={download}>{done === "png" ? "PNG SAVED!" : done === "png-fail" ? "TRY AGAIN" : "DOWNLOAD PNG"}</button>
          <Link href="/play" className="slabbtn rematch" onClick={() => sfx("select")}>REMATCH</Link>
        </div>

        {peek && (
          <section className="cuts" aria-label="The two panels that were cut">
            <h2>THE CUTTING ROOM FLOOR</h2>
            <div className="page small">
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
