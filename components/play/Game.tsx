"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { dealHand, drawBlack, type BlackCard, type WhiteCard as Card } from "@/lib/deck";
import { music, sfx } from "@/lib/client/audio";
import { BADGE } from "@/lib/client/shapes";
import type { RoundResult } from "@/lib/types";
import SoundControls from "../SoundControls";
import SketchPad, { type SketchPadHandle } from "./SketchPad";
import Slam from "./Slam";
import Stage from "./Stage";
import WhiteCard from "./WhiteCard";
import "./play.css";

type Phase = "slam" | "draw" | "stage" | "twist";
const SPRINT = 45;
const REACT = ["Bold line. Bolder choice.", "That is either a pigeon or a lawsuit.", "Keep going, the clock loves drama.", "I have seen worse. On purpose."];

const newMatchId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/[^a-z0-9-]/gi, "").toLowerCase().slice(0, 36);

interface Payload {
  matchId: string;
  round: 1 | 2;
  blackCardId: string;
  twistCardId: string | null;
  whiteCardId: string | null;
  handIds: string[];
  bubble: string;
  sketch: string | null;
}

export default function Game() {
  const router = useRouter();
  const [matchId] = useState(newMatchId);
  const [black] = useState<BlackCard>(() => drawBlack(1));
  const [twist, setTwist] = useState<BlackCard | null>(null);
  const [round, setRound] = useState<1 | 2>(1);
  const [phase, setPhase] = useState<Phase>("slam");
  const [hand, setHand] = useState<Card[]>(() => dealHand());
  const [picked, setPicked] = useState<string | null>(null);
  const [bubble, setBubble] = useState("");
  const [left, setLeft] = useState(SPRINT);
  const [locked, setLocked] = useState(false);
  const [quip, setQuip] = useState("Ooh, a blank page. My favourite kind of threat.");
  const [results, setResults] = useState<RoundResult[]>([]);
  const [current, setCurrent] = useState<RoundResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doodle, setDoodle] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const pad = useRef<SketchPadHandle>(null);
  const [sent, setSent] = useState<Payload | null>(null);
  const quipEl = useRef<HTMLSpanElement>(null);
  const advanced = useRef(false);
  const usedIds = useRef<string[]>([]);

  useEffect(() => {
    music.use("sketch");
  }, []);

  const pop = (t: string) => {
    setQuip(t);
    const el = quipEl.current;
    if (el) { el.removeAttribute("data-anim"); void el.offsetWidth; el.setAttribute("data-anim", "pop"); }
  };

  const toDraw = useCallback(() => {
    if (advanced.current) return;
    advanced.current = true;
    setLeft(SPRINT);
    setLocked(false);
    setPhase("draw");
  }, []);

  const send = useCallback(async (body: Payload) => {
    setError(null);
    setCurrent(null);
    try {
      const res = await fetch("/api/duel/round", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "The printing press jammed. Hit TRY AGAIN.");
      setCurrent(json as RoundResult);
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Lost the line to the press room. Check your connection and hit TRY AGAIN.");
    }
  }, []);

  const lockIn = useCallback(
    (user: boolean) => {
      if (locked) return;
      setLocked(true);
      sfx(user ? "stamp" : "slam");
      pop(user ? "Locked. Sending both sketches to the press." : "Time! Pens down, ink up.");
      const sketch = pad.current?.exportPng() ?? null;
      setDoodle(sketch);
      const body: Payload = {
        matchId,
        round,
        blackCardId: black.id,
        twistCardId: twist?.id ?? null,
        whiteCardId: picked,
        handIds: hand.map((c) => c.id),
        bubble: bubble.trim(),
        sketch,
      };
      setSent(body);
      usedIds.current.push(...hand.map((c) => c.id));
      setTimeout(() => {
        setPhase("stage");
        void send(body);
      }, 650);
    },
    [locked, matchId, round, black.id, twist, picked, hand, bubble, send],
  );

  // The 45-second sprint clock; at zero it locks in whatever is on the pad.
  const lockRef = useRef(lockIn);
  useEffect(() => {
    lockRef.current = lockIn;
  }, [lockIn]);
  useEffect(() => {
    if (phase !== "draw" || locked) return;
    const end = performance.now() + left * 1000;
    const id = setInterval(() => {
      const l = Math.max(0, (end - performance.now()) / 1000);
      setLeft((prev) => {
        if (Math.ceil(l) !== Math.ceil(prev) && l <= 10 && l > 0) sfx("tick");
        return l;
      });
      if (l === 0) {
        clearInterval(id);
        lockRef.current(false);
      }
    }, 100);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, locked]);

  const next = async () => {
    if (!current) return;
    sfx("select");
    if (round === 1) {
      setResults([current]);
      const t = drawBlack(2);
      setTwist(t);
      setRound(2);
      setHand(dealHand(usedIds.current));
      setPicked(null);
      setBubble("");
      setDoodle(null);
      setCurrent(null);
      advanced.current = false;
      setQuip("Same characters, new chaos. Build on Panel 1.");
      setPhase("twist");
      return;
    }
    setPublishing(true);
    try {
      const res = await fetch("/api/comic", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ matchId }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      router.push(json.url);
    } catch {
      setPublishing(false);
      setError("The comic would not print. Hit TRY AGAIN on the button.");
    }
  };

  const all = current ? [...results, current] : results;
  const you = all.reduce((s, r) => s + Math.round(r.a.scores.total * r.multiplier), 0);
  const rival = all.reduce((s, r) => s + Math.round(r.b.scores.total * r.multiplier), 0);
  const canon = results[0] ? results[0][results[0].winner] : null;
  const pickedCard = hand.find((c) => c.id === picked) ?? null;
  const clockCls = left <= 10 ? " panic" : left <= 15 ? " warn" : "";

  return (
    <main className="play" style={{ "--cd-badge": BADGE } as React.CSSProperties}>
      <div className="rays" aria-hidden="true" />
      <div className="dots" aria-hidden="true" />
      <header className="bar">
        <Link className="home" href="/" aria-label="Back to title screen" onClick={() => sfx("select")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/brand/logo-comic-arena.png" alt="" />
        </Link>
        <span className="round">ROUND {round}/2</span>
        <span className="phase inked">{phase === "stage" ? (current ? "SHOWTIME!" : "INK DRYING") : round === 2 ? "PLOT TWIST" : "DRAW IT!"}</span>
        <span className="score" aria-label={`Score: you ${you}, rival ${rival}`}><b>YOU {you}</b><i>RIVAL {rival}</i></span>
        {phase === "draw" && (
          <span className={`clock${clockCls}`} role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
            <span className="t">0:{String(Math.ceil(left)).padStart(2, "0")}</span>
            <i className="pie" style={{ "--p": ((left / SPRINT) * 100).toFixed(2) } as React.CSSProperties} />
          </span>
        )}
        <SoundControls />
      </header>

      {phase === "slam" && <Slam kind="black" text={black.text} onDone={toDraw} />}
      {phase === "twist" && twist && <Slam kind="twist" text={twist.text} onDone={toDraw} />}

      {(phase === "draw" || phase === "slam" || phase === "twist") && (
        <div className={`workspace${locked ? " is-locked" : ""}`}>
          <section className="ref">
            {round === 1 ? (
              <div className="bcard pinned">
                <span className="k">ISSUE #01 · ROUND 1 · BLACK CARD</span>
                <p>{black.text}</p>
              </div>
            ) : (
              <>
                <div className="tab"><b>CANON</b> · PANEL 1</div>
                <div className="art">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {canon && <img src={canon.imageUrl} alt={`Canon Panel 1${canon.bubble ? `: "${canon.bubble}"` : ""}`} />}
                </div>
                <div className="twistcard">
                  <span className="k">PLOT TWIST · 1.5X</span>
                  <p>{twist?.text}</p>
                </div>
              </>
            )}
            <div className="critic">
              <span className="badge"><i /><b>!?</b></span>
              <span className="say" ref={quipEl}>{quip}</span>
            </div>
            <div className="rival">
              <i className="dot" />
              <div><b>AI RIVAL</b><span>is picking a wildcard and sketching something loud</span></div>
            </div>
          </section>

          <section className="padcol">
            <div className="pad">
              <div className="rings" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</div>
              <div className="sheet">
                <SketchPad ref={pad} locked={locked} onStroke={(n) => n % 3 === 1 && pop(REACT[Math.floor(n / 3) % REACT.length])} />
                <div className="words">
                  <label className="field bubble">
                    <span>SPEECH BUBBLE</span>
                    <input type="text" maxLength={70} value={bubble} disabled={locked} placeholder="What does your hero yell?" onChange={(e) => setBubble(e.target.value)} />
                    <em>{bubble.length}/70</em>
                  </label>
                  <button type="button" className="gold lock" onClick={() => lockIn(true)} disabled={locked || phase !== "draw"}>LOCK IN!</button>
                </div>
              </div>
            </div>
            <div className="hand" role="group" aria-label="Your White Wildcards: pick one, or none to go freestyle">
              <div className="hand-label">
                <b>YOUR WILDCARDS</b>
                <span>{pickedCard ? "Card in play. Tap again to go freestyle." : "Tap one to play it (+5), or go freestyle."}</span>
              </div>
              <div className="cards">
                {hand.map((c, i) => (
                  <WhiteCard key={c.id} card={c} issue={(round - 1) * 3 + i + 1} active={picked === c.id} disabled={locked} onToggle={() => setPicked((p) => (p === c.id ? null : c.id))} />
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {phase === "stage" && (
        <Stage
          key={round}
          round={round}
          doodle={doodle}
          bubble={sent?.bubble ?? ""}
          whiteCard={pickedCard?.text ?? null}
          result={current}
          error={error}
          onRetry={() => { sfx("select"); if (current && round === 2) return void next(); if (sent) void send(sent); }}
          onNext={next}
          busyNext={publishing}
          nextLabel={round === 1 ? "PLOT TWIST! ROUND 2 →" : publishing ? "PRINTING YOUR COMIC…" : "SEE YOUR COMIC STRIP →"}
        />
      )}
    </main>
  );
}
