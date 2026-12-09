"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/client/audio";
import type { WhiteCard as Card } from "@/lib/deck";
import type { RoomPanelView } from "@/lib/rooms";
import BlankText from "../BlankText";
import NarratorBox from "../NarratorBox";
import SketchPad, { type SketchPadHandle } from "../play/SketchPad";
import WhiteCard from "../play/WhiteCard";

// The 1V1 / Party Mode turn: the same zero-scroll two steps as Quick Play (Step 1 pick a card or freestyle,
// Step 2 draw + speech bubble + ✨ IDEA + LOCK IN!), on the room's shared clock. Renders inside a `.play` screen.

const REACT = ["Bold line. Bolder choice.", "That is either a pigeon or a lawsuit.", "Keep going, the clock loves drama.", "I have seen worse. On purpose."];

export interface LockPayload {
  whiteCardId: string | null;
  bubble: string;
  sketch: string | null;
}

interface Props {
  code: string;
  round: 1 | 2;
  cardText: string;
  canon: RoomPanelView | null;
  hand: Card[];
  left: number; // seconds on the shared clock
  rival: { title: string; line: string }; // "OPPONENT IS DRAWING..." and friends
  onLock: (p: LockPayload) => Promise<void>;
  strip4?: boolean; // a Full 4-Panel Comic Showdown: the drawing is the Panel 4 punchline
}

export default function TurnSteps({ code, round, cardText, canon, hand, left, rival, onLock, strip4 }: Props) {
  const [step, setStep] = useState<"pick" | "draw">("pick");
  const [picked, setPicked] = useState<string | null>(null);
  const [bubble, setBubble] = useState("");
  const [locked, setLocked] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [quip, setQuip] = useState({ text: "Fill the blank. Pick a card, or draw your own answer.", n: 0 });
  const pad = useRef<SketchPadHandle>(null);
  const ideaSeq = useRef(0);
  const pickedCard = hand.find((c) => c.id === picked) ?? null;
  const pop = (text: string) => setQuip((q) => ({ text, n: q.n + 1 }));

  const fetchIdea = (whiteCardId: string | null): Promise<{ bubble?: string; error?: string }> =>
    fetch("/api/duel/idea", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ round, roomCode: code, whiteCardId }) })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        return res.ok && typeof json.bubble === "string" ? { bubble: json.bubble as string } : { error: typeof json.error === "string" ? json.error : undefined };
      })
      .catch(() => ({}));
  const nextIdea = useRef<{ key: string | null; job: ReturnType<typeof fetchIdea> } | null>(null);
  const prefetch = (whiteCardId: string | null) => {
    const entry = { key: whiteCardId, job: fetchIdea(whiteCardId) };
    void entry.job.then((r) => {
      if (!r.bubble && nextIdea.current === entry) nextIdea.current = null;
    });
    nextIdea.current = entry;
  };

  const getIdea = async () => {
    if (thinking || locked) return;
    const seq = ++ideaSeq.current;
    const job = nextIdea.current?.key === picked ? nextIdea.current.job : fetchIdea(picked);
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
    prefetch(picked);
  };

  const startDraw = (freestyle: boolean) => {
    ideaSeq.current++;
    setThinking(false);
    sfx(freestyle ? "whoosh" : "select");
    const id = freestyle ? null : picked;
    if (freestyle) setPicked(null);
    if (nextIdea.current?.key !== id) prefetch(id);
    pop(freestyle ? "Freestyle! Your drawing fills the blank. Clock is running." : "Card's in. Now make it funny. Clock is running.");
    setStep("draw");
  };

  const lock = async (user: boolean) => {
    if (locked) return;
    setLocked(true);
    ideaSeq.current++;
    setThinking(false);
    sfx(user ? "stamp" : "slam");
    pop(user ? "Locked. Off to the press." : "Time! Pens down, ink up.");
    try {
      await onLock({ whiteCardId: picked, bubble: bubble.trim(), sketch: pad.current?.exportPng() ?? null });
    } catch (e) {
      setLocked(false);
      pop(e instanceof Error ? e.message : "That did not send. Tap LOCK IN! again.");
    }
  };

  // When the shared clock runs out, whatever is on the pad locks in by itself.
  const lockRef = useRef(lock);
  useEffect(() => {
    lockRef.current = lock;
  });
  useEffect(() => {
    if (left > 0 && left <= 1 && !locked) void lockRef.current(false);
  }, [left, locked]);

  const critic = (
    <div className="critic">
      <span className="badge"><i /><b>!?</b></span>
      <span className="say" key={quip.n} data-anim={quip.n ? "pop" : undefined}>{quip.text}</span>
    </div>
  );
  // eslint-disable-next-line @next/next/no-img-element
  const canonImg = (cls: string) => canon && <img className={cls} src={canon.imageUrl} alt={`Canon Panel 1${canon.bubble ? `: "${canon.bubble}"` : ""}`} />;

  return (
    <>
      <section className="step pick" hidden={step === "draw"} aria-label="Step 1: pick your play">
        <div className={`prompt-area r${round}`}>
          {round === 2 && canon && (
            <figure className="canon-thumb">
              <NarratorBox text={canon.narrator} />
              <div className="pic">
                {canonImg("")}
                <figcaption><b>CANON</b> · PANEL 1</figcaption>
              </div>
            </figure>
          )}
          <div className={round === 1 ? "bcard" : "twistcard"}>
            <span className="k">{strip4 ? "ISSUE #01 · MAKE A 4-PANEL COMIC!" : round === 1 ? "ISSUE #01 · ROUND 1 · BLACK CARD" : <>PANEL 2 · WHAT HAPPENS NEXT?<b className="x"> · 1.5X</b></>}</span>
            <p><BlankText text={cardText} fill={pickedCard ? pickedCard.text : undefined} /></p>
          </div>
        </div>
        {critic}
        <div className="hand" role="group" aria-label="Your White Cards: tap one to slot it into the blank">
          <div className="hand-label">
            <b>STEP 1 · PICK YOUR PLAY</b>
            <span>{pickedCard ? "Slotted in. Tap it again to put it back." : "Tap a card to fill the blank. Everyone shares one clock."}</span>
          </div>
          <div className="cards">
            {hand.map((c, i) => (
              <WhiteCard key={c.id} card={c} issue={(round - 1) * 3 + i + 1} active={picked === c.id} disabled={locked} onToggle={() => setPicked((p) => (p === c.id ? null : c.id))} />
            ))}
          </div>
        </div>
        <div className="pick-actions">
          <button type="button" className="slabbtn dark freestyle" onClick={() => startDraw(true)} disabled={locked}>FREESTYLE · DRAW ANYTHING</button>
          <button type="button" className={`gold go${pickedCard ? " ready" : ""}`} onClick={() => startDraw(false)} disabled={!pickedCard || locked}>DRAW THIS →</button>
        </div>
      </section>

      <section className={`step draw${locked ? " is-locked" : ""}`} hidden={step !== "draw"} aria-label="Step 2: draw and caption">
        <div className="strip">
          {round === 2 && canonImg("mini")}
          <p className="joke">
            <span className="k">{strip4 ? (pickedCard ? "DRAW THE PANEL 4 PUNCHLINE!" : "FREESTYLE PANEL 4 PUNCHLINE!") : pickedCard ? "DRAW THIS:" : "FILL THE BLANK WITH YOUR DRAWING!"}</span> <BlankText text={cardText} fill={pickedCard ? pickedCard.text : null} />
          </p>
          <button type="button" className="back" onClick={() => { sfx("flip"); setStep("pick"); }} disabled={locked}>← CARDS</button>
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
              <div><b>{rival.title}</b><span>{rival.line}</span></div>
            </div>
          </aside>
          <div className="padcol">
            <div className="pad">
              <div className="rings" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</div>
              <div className="sheet">
                <SketchPad ref={pad} locked={locked} onStroke={(n) => n % 3 === 1 && pop(REACT[Math.floor(n / 3) % REACT.length])} hint={strip4 ? "Draw the Panel 4 punchline! Rough stick figures work great." : undefined} />
                <div className="words">
                  <label className="field bubble">
                    <span>SPEECH BUBBLE</span>
                    <input type="text" maxLength={70} value={bubble} disabled={locked} placeholder={strip4 ? "Optional: the Panel 4 line" : "Optional: what do they yell?"} onChange={(e) => { ideaSeq.current++; setThinking(false); setBubble(e.target.value); }} />
                    <em>{bubble.length}/70</em>
                    <button type="button" className={`idea${thinking ? " busy" : ""}`} onClick={getIdea} disabled={locked || thinking} aria-label="Suggest a speech bubble idea">
                      <span aria-hidden="true">✨</span> {thinking ? "…" : "IDEA"}
                    </button>
                  </label>
                  <button type="button" className="gold lock" onClick={() => void lock(true)} disabled={locked}>LOCK IN!</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
