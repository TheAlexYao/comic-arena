"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { music, sfx, typeOut, type TypeJob, type Voice } from "@/lib/client/audio";
import { BURST, reducedMotion } from "@/lib/client/shapes";
import { panelCaption } from "@/lib/narrator";
import type { PanelResult, RoundResult } from "@/lib/types";
import NarratorBox from "../NarratorBox";

const PRESS = ["INKING OUTLINES", "LAYING HALFTONES", "LETTERING SPEECH BUBBLES", "PRINTING BOTH PLATES"];
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Beat = "drying" | "flipA" | "flipB" | "verdict" | "ko";

interface Props {
  round: 1 | 2;
  doodle: string | null;
  bubble: string;
  whiteCard: string | null;
  result: RoundResult | null;
  error: string | null;
  onRetry: () => void;
  onNext: () => void;
  nextLabel: string;
  busyNext?: boolean;
  names?: { a: string; b: string }; // 1V1: the two players' names (defaults to YOU and AI RIVAL)
  waiting?: string; // 1V1: shown instead of the NEXT button once this player is ready ("WAITING FOR ...")
}

function hypeLines(bubble: string, card: string | null, round: 1 | 2): string[] {
  return [
    bubble ? `"${bubble}"? Bold opening. The Rival is already sweating ink.` : "A silent panel. Mysterious. Possibly a cry for help.",
    card ? `${card}? In this economy? I respect it.` : "Freestyle. Your drawing fills the blank. Brave, possibly reckless.",
    round === 2 ? "Five seconds later, same characters. Continuity department, brace yourselves!" : "Inking the outlines. Somebody hold my beret.",
    "Lettering the speech bubbles. Spellcheck is on. Allegedly.",
  ];
}

function Side({ p, name, caption, cls, plateLabel, back, flipped, line, speaking, scoring, mult, outcome }: {
  p: PanelResult | null;
  name: string;
  caption: string;
  cls: "a" | "b";
  plateLabel: string;
  back: React.ReactNode;
  flipped: boolean;
  line: string | null;
  speaking: boolean;
  scoring: boolean;
  mult: number;
  outcome: "win" | "lose" | null;
}) {
  const [shown, setShown] = useState(0);
  const total = p ? Math.round(p.scores.total * mult) : 0;
  useEffect(() => {
    if (!scoring || !p) return;
    const t0 = performance.now();
    let raf = 0;
    const f = (t: number) => {
      const k = Math.min(1, (t - t0) / 1050);
      setShown(Math.round(total * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [scoring, p, total]);

  const bars: [string, number, number][] = p
    ? [
        ["VISUAL GAG", p.scores.concept, 40],
        ["COMEDY", p.scores.comedy, 35],
        ["FIT", p.scores.wildcard, 25],
      ]
    : [];

  return (
    <div className={`side ${cls}${flipped ? " flipped" : ""}${line !== null ? " said" : ""}${speaking ? " speaking" : ""}${outcome ? ` ${outcome}` : ""}`}>
      <div className="plate">
        <b>{name}</b>
        <span>{plateLabel}</span>
      </div>
      <div className="card">
        <div className="burst" aria-hidden="true"><i className="b0" /><i className="b1" /><i className="b2" /></div>
        <div className="inner">
          <div className="face back">{back}</div>
          <div className="face front">
            <NarratorBox text={caption} />
            <div className="pic">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p && <img src={p.imageUrl} alt={`${cls === "a" ? "Your" : `${name}'s`} panel${p.bubble ? `: "${p.bubble}"` : ""}`} />}
            </div>
          </div>
        </div>
        <div className="total" aria-label={`Total ${total}`}>{scoring ? shown : 0}</div>
        {outcome && <div className={`stamp ${outcome}`}>{outcome === "win" ? "CANON LOCKED!" : "CUT!"}</div>}
      </div>
      <div className="line">
        <span className="eq" aria-hidden="true"><i /><i /><i /></span>
        <span className="lt">{line === null ? "" : p && !p.bubble ? "(no speech bubble)" : `“${line}”`}</span>
      </div>
      <div className="bars">
        {bars.map(([label, v, max], i) => (
          <div className="bar3" key={label}>
            <span>{label}</span>
            <div className="trk"><i className="fill" style={{ "--i": i, "--v": `${(v / max) * 100}%` } as React.CSSProperties} /></div>
            <em>{v}/{max}</em>
          </div>
        ))}
        {p && (
          <div className="extras">
            {p.whiteCard ? <span className="chip-pts">CARD · {p.whiteCard}</span> : <span className="chip-pts">FREESTYLE · OWN DRAWING</span>}
            {mult !== 1 && <span className="chip-x">×{mult} FINALE</span>}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The ink-drying desk: plates drop while panels render, then each flips with a whoosh and its speech
 * bubble types out with blips, the Cat Critic types the roast, and the winner gets the knockout.
 */
export default function Stage({ round, doodle, bubble, whiteCard, result, error, onRetry, onNext, nextLabel, busyNext, names = { a: "YOU", b: "AI RIVAL" }, waiting }: Props) {
  const [beat, setBeat] = useState<Beat>("drying");
  const [press, setPress] = useState(0);
  const [quip, setQuip] = useState("");
  const [lines, setLines] = useState<{ a: string | null; b: string | null }>({ a: null, b: null });
  const [speaking, setSpeaking] = useState<"a" | "b" | "critic" | null>(null);
  const [shake, setShake] = useState(false);
  const [ready, setReady] = useState(false);
  const quipEl = useRef<HTMLSpanElement>(null);
  const started = useRef(0);
  const jobs = useRef(new Set<TypeJob>());

  useEffect(() => {
    started.current = performance.now();
    const live = jobs.current;
    return () => live.forEach((j) => j.cancel());
  }, []);

  const type = (text: string, voice: Voice, onText: (s: string) => void) => {
    const job = typeOut(text, onText, voice);
    jobs.current.add(job);
    void job.done.then(() => jobs.current.delete(job));
    return job.done;
  };
  const critic = (text: string, typed = true) => {
    const el = quipEl.current;
    if (el) { el.removeAttribute("data-anim"); void el.offsetWidth; el.setAttribute("data-anim", "pop"); }
    jobs.current.forEach((j) => j.finish());
    if (!typed) return void setQuip(text);
    return type(text, "critic", setQuip);
  };

  // While rendering: cycle the press ticker; the Critic types hype lines.
  useEffect(() => {
    if (result || error) return;
    const hype = hypeLines(bubble, whiteCard, round);
    const t1 = setTimeout(() => sfx("stamp"), 120);
    const t2 = setTimeout(() => sfx("stamp"), 820);
    const t0 = setTimeout(() => void critic(hype[0]), 60);
    let i = 0;
    const tick = setInterval(() => {
      i++;
      setPress((p) => Math.min(PRESS.length - 1, p + 1));
      void critic(hype[i % hype.length]);
    }, 3200);
    return () => { clearInterval(tick); clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, error, bubble, whiteCard, round]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => void critic(error), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  // The reveal, once the server answers.
  useEffect(() => {
    if (!result) return;
    let alive = true;
    const release = music.duck();
    const run = async () => {
      const minDry = 1400 - (performance.now() - started.current);
      if (minDry > 0) await wait(minDry);
      if (!alive) return;
      jobs.current.forEach((j) => j.finish());
      setPress(PRESS.length - 1);
      const fast = reducedMotion();
      // Beat A
      setBeat("flipA"); sfx("flip");
      critic("Lights up. Your panel first!", false);
      await wait(fast ? 50 : 520);
      setSpeaking("a");
      await type(result.a.bubble, "player", (s) => setLines((l) => ({ ...l, a: s })));
      setSpeaking(null);
      if (!alive) return;
      await wait(fast ? 50 : 650);
      // Beat B
      setBeat("flipB"); sfx("flip");
      critic(`And now... ${names.b === "AI RIVAL" ? "the AI Rival" : names.b}.`, false);
      await wait(fast ? 50 : 520);
      setSpeaking("b");
      await type(result.b.bubble, "rival", (s) => setLines((l) => ({ ...l, b: s })));
      setSpeaking(null);
      if (!alive) return;
      await wait(fast ? 50 : 600);
      // Verdict: bars fill while the Critic types the roast, then the knockout
      setBeat("verdict");
      [0, 1, 2].forEach((i) => setTimeout(() => sfx("chime", i), 500 + i * 150));
      setSpeaking("critic");
      const roast = critic(result.roast) ?? Promise.resolve();
      await wait(fast ? 100 : 1900);
      if (!alive) return;
      setBeat("ko"); setShake(true); sfx("knockout");
      setTimeout(() => sfx("stamp"), 260);
      setTimeout(() => setShake(false), 300);
      await Promise.race([roast, wait(12000)]);
      setSpeaking(null);
      if (alive) setReady(true);
      release();
    };
    void run();
    return () => { alive = false; release(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const flippedA = beat !== "drying";
  const flippedB = beat === "flipB" || beat === "verdict" || beat === "ko";
  const scoring = beat === "verdict" || beat === "ko";
  const ko = beat === "ko";
  const winner = result?.winner;
  const mult = result?.multiplier ?? 1;
  const tie = result ? result.a.scores.total === result.b.scores.total : false;
  const roundCard = result ? (result.round === 1 ? result.blackCard : result.twistCard) : null;
  const caption = (p: PanelResult | undefined) => (p ? panelCaption(p, roundCard) : "");

  const plateBack = (label: string, img: string | null, caption: string) => (
    <>
      <div className="ph"><b>{label}</b> {caption}<i className="reg" /></div>
      <div className="tone">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img && <img src={img} alt="Your sketch" />}
      </div>
      <div className="pf"><i style={{ "--c": "#37d6f2" } as React.CSSProperties} /><i style={{ "--c": "#ff3d8b" } as React.CSSProperties} /><i style={{ "--c": "#ffc62e" } as React.CSSProperties} /><i style={{ "--c": "#1a0e2c" } as React.CSSProperties} /><span>INK DRYING</span></div>
    </>
  );

  return (
    <section className={`desk${scoring ? " scoring" : ""}${ko ? ` ko win-${winner}` : ""}${shake ? " shaking" : ""}`} style={{ "--cd-burst": BURST } as React.CSSProperties}>
      <div className="grain" />
      <div className={`announcer${speaking === "critic" ? " talking" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={`mascot${scoring ? " judging" : ""}`} src="/assets/brand/mascot-critic.png" alt="The Comic Critic, a tuxedo cat editor" />
        <div className="critic">
          <span className="say" ref={quipEl} aria-live="polite">{quip || " "}</span>
        </div>
      </div>
      <div className="duel">
        <Side p={result?.a ?? null} name={names.a} caption={caption(result?.a)} cls="a" plateLabel={`PANEL ${round}A`} back={plateBack("PLATE A", doodle, doodle ? "YOUR SKETCH" : "YOUR GAG")} flipped={flippedA} line={lines.a} speaking={speaking === "a"} scoring={scoring} mult={mult} outcome={ko ? (winner === "a" ? "win" : "lose") : null} />
        <Side p={result?.b ?? null} name={names.b} caption={caption(result?.b)} cls="b" plateLabel={`PANEL ${round}B`} back={plateBack("PLATE B", null, names.b === "AI RIVAL" ? "RIVAL SKETCH" : "THEIR SKETCH")} flipped={flippedB} line={lines.b} speaking={speaking === "b"} scoring={scoring} mult={mult} outcome={ko ? (winner === "b" ? "win" : "lose") : null} />
      </div>
      {!result && !error && (
        <div className="ticker">
          <div className="now"><b>PRESS {press + 1} OF 4</b> · {PRESS[press]}</div>
          <div className="segs">{PRESS.map((p, i) => <i key={p} className={i <= press ? "on" : ""} />)}</div>
        </div>
      )}
      {error && (
        <div className="after">
          <button type="button" className="gold" onClick={onRetry}>TRY AGAIN</button>
          <Link className="slabbtn dark" href="/">TITLE SCREEN</Link>
        </div>
      )}
      {ready && (
        <div className="after">
          <div className="verdict-line">{tie ? (names.b === "AI RIVAL" ? "DEAD HEAT! TIES GO TO THE HUMAN." : "DEAD HEAT!") : winner === "a" ? "YOUR PANEL IS CANON!" : names.b === "AI RIVAL" ? "THE RIVAL TAKES THE PAGE!" : `${names.b} TAKES THE PAGE!`}</div>
          {waiting ? <div className="verdict-line wait">{waiting}</div> : <button type="button" className="gold next" onClick={onNext} disabled={busyNext}>{nextLabel}</button>}
        </div>
      )}
    </section>
  );
}
