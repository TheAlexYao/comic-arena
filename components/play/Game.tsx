"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { deckFor, type BlackCard, type WhiteCard as Card } from "@/lib/deck";
import type { Pack } from "@/lib/packs";
import type { StyleId } from "@/lib/styles";
import { music, sfx } from "@/lib/client/audio";
import { NEXT_FALLBACK, panelCaption } from "@/lib/narrator";
import { BADGE } from "@/lib/client/shapes";
import type { RoundResult } from "@/lib/types";
import BlankText from "../BlankText";
import NarratorBox from "../NarratorBox";
import SiteNav from "../SiteNav";
import SoundControls from "../SoundControls";
import StylePicker from "../StylePicker";
import SketchPad, { type SketchPadHandle } from "./SketchPad";
import Slam from "./Slam";
import Stage from "./Stage";
import WhiteCard from "./WhiteCard";
import "./play.css";

// slam -> pick (Step 1, clock paused) -> draw (Step 2, 60-second clock) -> stage; Round 2 opens with the
// "WHAT HAPPENS NEXT?" slam showing the narrator continuation the Critic wrote for Canon Panel 1.
type Phase = "slam" | "pick" | "draw" | "stage" | "twist";
const SPRINT = 60;
const REACT = ["Bold line. Bolder choice.", "That is either a pigeon or a lawsuit.", "Keep going, the clock loves drama.", "I have seen worse. On purpose."];

const newMatchId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/[^a-z0-9-]/gi, "").toLowerCase().slice(0, 36);

interface Payload {
  matchId: string;
  round: 1 | 2;
  blackCardId: string;
  whiteCardId: string | null;
  handIds: string[];
  bubble: string;
  sketch: string | null;
  packSlug: string | null;
  styleId: StyleId;
}

export default function Game({ pack, initialStyle }: { pack: Pack | null; initialStyle: StyleId }) {
  const router = useRouter();
  const [matchId] = useState(newMatchId);
  const [deck] = useState(() => deckFor(pack)); // a Custom Deck Forge pack layered over the core deck, or the core deck
  const [styleId, setStyleId] = useState<StyleId>(initialStyle); // the Style Cartridge, fixed once Round 1 locks in
  const [black] = useState<BlackCard>(() => deck.drawBlack());
  const [twist, setTwist] = useState<string | null>(null); // Round 2's prompt: Canon Panel 1's tailored continuation
  const [round, setRound] = useState<1 | 2>(1);
  const [phase, setPhase] = useState<Phase>("slam");
  const [hand, setHand] = useState<Card[]>(() => deck.dealHand());
  const [picked, setPicked] = useState<string | null>(null);
  const [bubble, setBubble] = useState("");
  const [left, setLeft] = useState(SPRINT);
  const [locked, setLocked] = useState(false);
  const [quip, setQuip] = useState({ text: "Fill the blank. Pick a card, or draw your own answer.", n: 0 });
  const [results, setResults] = useState<RoundResult[]>([]);
  const [current, setCurrent] = useState<RoundResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doodle, setDoodle] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [thinking, setThinking] = useState(false);
  const ideaSeq = useRef(0); // bumped whenever the player moves on, so a late IDEA reply never overwrites their own line
  const alive = useRef(true); // false once the player leaves /play, so no idea is fetched for an abandoned game
  const pad = useRef<SketchPadHandle>(null);
  const [sent, setSent] = useState<Payload | null>(null);
  const advanced = useRef(false);
  const usedIds = useRef<string[]>([]);

  useEffect(() => {
    music.use("sketch");
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const pop = (text: string) => setQuip((q) => ({ text, n: q.n + 1 }));

  // The slam ends on Step 1. The clock waits until the player chooses what to draw.
  const toPick = useCallback(() => {
    if (advanced.current) return;
    advanced.current = true;
    window.scrollTo(0, 0); // Showtime can leave the page scrolled down; each turn starts at the top
    setLeft(SPRINT);
    setLocked(false);
    setPhase("pick");
  }, []);

  const dropIdea = () => {
    ideaSeq.current++;
    setThinking(false);
  };

  // ✨ IDEA: one deadpan speech bubble from the Comedy Brain. Optional; the player can keep it, edit it or tap again.
  // The next idea is fetched ahead of time (on entering Step 2 and after each tap), so a tap usually fills at once.
  const fetchIdea = (whiteCardId: string | null): Promise<{ bubble?: string; error?: string }> =>
    fetch("/api/duel/idea", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ round, blackCardId: black.id, whiteCardId, matchId, packSlug: pack?.slug ?? null }) })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        return res.ok && typeof json.bubble === "string" ? { bubble: json.bubble as string } : { error: typeof json.error === "string" ? json.error : undefined };
      })
      .catch(() => ({}));
  const nextIdea = useRef<{ key: string; job: ReturnType<typeof fetchIdea> } | null>(null);
  const ideaKey = (whiteCardId: string | null) => `${round}|${black.id}|${whiteCardId ?? ""}`;
  const prefetchIdea = (whiteCardId: string | null) => {
    if (!alive.current) return;
    const entry = { key: ideaKey(whiteCardId), job: fetchIdea(whiteCardId) };
    // A failed prefetch is dropped, so the next tap asks again instead of replaying the failure.
    void entry.job.then((r) => {
      if (!r.bubble && nextIdea.current === entry) nextIdea.current = null;
    });
    nextIdea.current = entry;
  };

  const getIdea = async () => {
    if (thinking || locked) return;
    const seq = ++ideaSeq.current;
    const key = ideaKey(picked);
    const job = nextIdea.current?.key === key ? nextIdea.current.job : fetchIdea(picked);
    nextIdea.current = null;
    sfx("pick");
    setThinking(true);
    const idea = await job;
    if (seq !== ideaSeq.current) return;
    setThinking(false);
    if (!idea.bubble) return pop(idea.error || "The idea department went quiet. Write your own, or leave it blank.");
    setBubble(idea.bubble.slice(0, 70));
    sfx("pop");
    pop("Yours if you want it. Edit it, keep it, or tap IDEA again.");
    prefetchIdea(picked);
  };

  const startDraw = (freestyle: boolean) => {
    dropIdea();
    sfx(freestyle ? "whoosh" : "select");
    if (freestyle) setPicked(null);
    if (nextIdea.current?.key !== ideaKey(freestyle ? null : picked)) prefetchIdea(freestyle ? null : picked);
    pop(freestyle ? "Freestyle! Your drawing fills the blank. Clock is running." : "Card's in. Now make it funny. Clock is running.");
    setPhase("draw");
  };

  const backToCards = () => {
    dropIdea();
    sfx("flip");
    pop("Second thoughts? The clock waits while you shop.");
    setPhase("pick");
  };

  const send = useCallback(async (body: Payload) => {
    setError(null);
    setCurrent(null);
    try {
      const res = await fetch("/api/duel/round", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      // A round streams back as 200 and reports a late failure as `{ error }`, so check both.
      if (!res.ok || json.error || !json.a) throw new Error(json.error || "The printing press jammed. Hit TRY AGAIN.");
      setCurrent(json as RoundResult);
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Lost the line to the press room. Check your connection and hit TRY AGAIN.");
    }
  }, []);

  const lockIn = useCallback(
    (user: boolean) => {
      if (locked) return;
      setLocked(true);
      ideaSeq.current++;
      setThinking(false);
      sfx(user ? "stamp" : "slam");
      pop(user ? "Locked. Sending both sketches to the press." : "Time! Pens down, ink up.");
      const sketch = pad.current?.exportPng() ?? null;
      setDoodle(sketch);
      const body: Payload = {
        matchId,
        round,
        blackCardId: black.id,
        whiteCardId: picked,
        handIds: hand.map((c) => c.id),
        bubble: bubble.trim(),
        sketch,
        packSlug: pack?.slug ?? null,
        styleId,
      };
      setSent(body);
      usedIds.current.push(...hand.map((c) => c.id));
      setTimeout(() => {
        setPhase("stage");
        void send(body);
      }, 650);
    },
    [locked, matchId, round, black.id, picked, hand, bubble, send, pack, styleId],
  );

  // The 60-second sprint clock runs only on Step 2; at zero it locks in whatever is on the pad.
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
      // The server reads the same continuation from its stored Round 1 record; this copy is only for display.
      setTwist(current.nextPrompt ?? NEXT_FALLBACK);
      setRound(2);
      setHand(deck.dealHand(usedIds.current));
      setPicked(null);
      setBubble("");
      setDoodle(null);
      setCurrent(null);
      advanced.current = false;
      setQuip((q) => ({ text: "Same characters, five seconds later. Fill the blank.", n: q.n + 1 }));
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
  const cardText = round === 1 ? black.text : (twist ?? "");
  const clockCls = left <= 10 ? " panic" : left <= 15 ? " warn" : "";
  const building = phase === "slam" || phase === "twist" || phase === "pick" || phase === "draw";
  const label = phase === "stage" ? (current ? "SHOWTIME!" : "INK DRYING") : phase === "draw" ? "DRAW IT!" : round === 2 ? "WHAT HAPPENS NEXT?" : "PICK YOUR PLAY";
  const critic = (
    <div className="critic">
      <span className="badge"><i /><b>!?</b></span>
      <span className="say" key={quip.n} data-anim={quip.n ? "pop" : undefined}>{quip.text}</span>
    </div>
  );
  const canonImg = (cls: string) =>
    // eslint-disable-next-line @next/next/no-img-element
    canon && <img className={cls} src={canon.imageUrl} alt={`Canon Panel 1${canon.bubble ? `: "${canon.bubble}"` : ""}`} />;

  return (
    <main className={`play on-${phase}`} style={{ "--cd-badge": BADGE } as React.CSSProperties}>
      <div className="rays" aria-hidden="true" />
      <div className="dots" aria-hidden="true" />
      <header className="bar">
        <Link className="home" href="/" aria-label="Back to title screen" onClick={() => sfx("select")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/brand/logo-comic-arena.png" alt="" />
        </Link>
        <span className="round"><span className="rw">ROUND </span><span className="rs">R</span>{round}/2</span>
        <span className="phase inked">{label}</span>
        <span className="score" aria-label={`Score: you ${you}, rival ${rival}`}><b>YOU {you}</b><i>RIVAL {rival}</i></span>
        {phase === "draw" && (
          <span className={`clock${clockCls}`} role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
            <span className="t">{Math.floor(Math.ceil(left) / 60)}:{String(Math.ceil(left) % 60).padStart(2, "0")}</span>
            <i className="pie" style={{ "--p": ((left / SPRINT) * 100).toFixed(2) } as React.CSSProperties} />
          </span>
        )}
        <SiteNav className="barnav" />
        <SoundControls />
        <SoundControls compact />
      </header>

      {phase === "slam" && <Slam kind="black" text={black.text} onDone={toPick} />}
      {phase === "twist" && twist && <Slam kind="twist" text={twist} onDone={toPick} />}

      {building && (
        <section className="step pick" hidden={phase === "draw"} aria-label="Step 1: pick your play">
          <div className={`prompt-area r${round}`}>
            {round === 2 && canon && (
              <figure className="canon-thumb">
                <NarratorBox text={panelCaption(canon, black.text)} />
                <div className="pic">
                  {canonImg("")}
                  <figcaption><b>CANON</b> · PANEL 1</figcaption>
                </div>
              </figure>
            )}
            <div className={round === 1 ? "bcard" : "twistcard"}>
              <span className="k">{round === 1 ? (pack ? `${pack.title.toUpperCase()} · ROUND 1` : "ISSUE #01 · ROUND 1 · BLACK CARD") : <>PANEL 2 · WHAT HAPPENS NEXT?<b className="x"> · 1.5X</b></>}</span>
              <p><BlankText text={cardText} fill={pickedCard ? pickedCard.text : undefined} /></p>
            </div>
          </div>
          {critic}
          <div className="hand" role="group" aria-label="Your White Cards: tap one to slot it into the blank">
            <div className={`hand-label${round === 1 ? " has-style" : ""}`}>
              <b>STEP 1<span className="tail"> · PICK YOUR PLAY</span></b>
              <span className="hint">{pickedCard ? "Slotted in. Tap it again to put it back." : "Tap a card to fill the blank. The clock starts when you draw."}</span>
              {round === 1 && <StylePicker value={styleId} onChange={setStyleId} disabled={phase !== "pick"} />}
            </div>
            <div className="cards">
              {hand.map((c, i) => (
                <WhiteCard key={c.id} card={c} issue={(round - 1) * 3 + i + 1} active={picked === c.id} disabled={phase !== "pick"} onToggle={() => setPicked((p) => (p === c.id ? null : c.id))} />
              ))}
            </div>
          </div>
          <div className="pick-actions">
            <button type="button" className="slabbtn dark freestyle" onClick={() => startDraw(true)} disabled={phase !== "pick"}>FREESTYLE · DRAW ANYTHING</button>
            <button type="button" className={`gold go${pickedCard ? " ready" : ""}`} onClick={() => startDraw(false)} disabled={!pickedCard || phase !== "pick"}>DRAW THIS →</button>
          </div>
        </section>
      )}

      {building && (
        <section className={`step draw${locked ? " is-locked" : ""}`} hidden={phase !== "draw"} aria-label="Step 2: draw and caption">
          <div className="strip">
            {round === 2 && canonImg("mini")}
            <p className="joke">
              <span className="k">{pickedCard ? "DRAW THIS:" : "FILL THE BLANK WITH YOUR DRAWING!"}</span>{" "}
              <BlankText text={cardText} fill={pickedCard ? pickedCard.text : null} />
            </p>
            <button type="button" className="back" onClick={backToCards} disabled={locked}>← CARDS</button>
          </div>
          <div className="draw-grid">
            <aside className="ref">
              {round === 2 && canon ? (
                <>
                  <div className="tab"><b>CANON</b> · PANEL 1</div>
                  <div className="art">{canonImg("")}</div>
                </>
              ) : pickedCard ? (
                <div className="inplay"><WhiteCard card={pickedCard} issue={(round - 1) * 3 + hand.indexOf(pickedCard) + 1} active disabled onToggle={() => {}} /></div>
              ) : (
                <div className="freestyle-badge"><b>FREESTYLE</b><span>Your own drawing fills the blank.</span></div>
              )}
              {critic}
              <div className="rival">
                <i className="dot" />
                <div><b>AI RIVAL</b><span>is picking a card and sketching something loud</span></div>
              </div>
            </aside>
            <div className="padcol">
              <div className="pad">
                <div className="rings" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</div>
                <div className="sheet">
                  <SketchPad ref={pad} locked={locked} onStroke={(n) => n % 3 === 1 && pop(REACT[Math.floor(n / 3) % REACT.length])} />
                  <div className="words">
                    <label className="field bubble">
                      <span>SPEECH BUBBLE</span>
                      <input type="text" maxLength={70} value={bubble} disabled={locked} placeholder="Optional: what do they yell?" onChange={(e) => { dropIdea(); setBubble(e.target.value); }} />
                      <em>{bubble.length}/70</em>
                      <button type="button" className={`idea${thinking ? " busy" : ""}`} onClick={getIdea} disabled={locked || thinking} aria-label="Suggest a speech bubble idea">
                        <span aria-hidden="true">✨</span> {thinking ? "…" : "IDEA"}
                      </button>
                    </label>
                    <button type="button" className="gold lock" onClick={() => lockIn(true)} disabled={locked || phase !== "draw"}>LOCK IN!</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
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
          nextLabel={round === 1 ? "WHAT HAPPENS NEXT? →" : publishing ? "PRINTING YOUR COMIC…" : "SEE YOUR COMIC STRIP →"}
        />
      )}
    </main>
  );
}
