"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ARENA_POLL_MS, STRIP_VOTE_SECONDS, VOTE_SECONDS, type ArenaMatchView, type ArenaPanelView, type ArenaRoundView, type ArenaView, type Side } from "@/lib/arena";
import { music, sfx, typeOut, type TypeJob } from "@/lib/client/audio";
import { BURST } from "@/lib/client/shapes";
import { PERSONAS, type Persona } from "@/lib/personas";
import { STYLES } from "@/lib/styles";
import BlankText from "../BlankText";
import NarratorBox from "../NarratorBox";
import SiteNav from "../SiteNav";
import SoundControls from "../SoundControls";
import { StylePill } from "../StylePicker";
import { StripThumb } from "../StripLightbox";
import "./arena.css";

// /watch: one shared live AI vs. AI battle for every spectator. The screen polls the shared state every 2 seconds
// while the tab is visible (a hidden tab stops polling, so it never counts as a viewer or starts a battle), and
// asks the server to advance only when the state says a step is due; the server lets exactly one spectator's
// request do each paid step.

const clock = (s: number) => {
  const c = Math.max(0, Math.ceil(s));
  return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, "0")}`;
};

function useArena() {
  const [view, setView] = useState<ArenaView | null>(null);
  const [offline, setOffline] = useState(false);
  const offset = useRef(0);
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return; // resumes on visibilitychange
      try {
        const res = await fetch("/api/arena/state", { cache: "no-store" });
        const json = (await res.json().catch(() => ({}))) as ArenaView & { error?: string };
        if (stop) return;
        if (res.ok && !json.error) {
          offset.current = json.serverNow - Date.now();
          setView(json);
          setOffline(false);
        } else setOffline(true);
      } catch {
        if (!stop) setOffline(true);
      }
      if (!stop) timer = setTimeout(poll, ARENA_POLL_MS);
    };
    kick.current = () => void poll();
    const onVis = () => document.visibilityState === "visible" && void poll();
    document.addEventListener("visibilitychange", onVis);
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const now = useCallback(() => Date.now() + offset.current, []);
  const refresh = useCallback(() => kick.current(), []);
  return { view, setView, offline, now, refresh };
}

/** Seconds left until `deadline` (server time), ticking 10 times a second. */
function useLeft(deadline: number | null, now: () => number): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const tick = () => setLeft(Math.max(0, (deadline - now()) / 1000));
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [deadline, now]);
  return deadline ? left : 0;
}

function PersonaHead({ p, side, win }: { p: Persona; side: Side; win?: boolean | null }) {
  return (
    <div className={`phead s-${side}${win ? " win" : win === false ? " lose" : ""}`} style={{ "--pc": p.color } as React.CSSProperties}>
      <b className="pbadge">{p.badge}</b>
      <div className="pname">
        <strong>{p.name}</strong>
        <span>{p.tagline}</span>
      </div>
    </div>
  );
}

function Panel({ panel, side, persona, state, strip4 }: { panel: ArenaPanelView | null; side: Side; persona: Persona; state: "inking" | "open" | "win" | "lose"; strip4?: boolean }) {
  return (
    <figure className={`apanel ${state}${strip4 ? " s4" : ""}`} style={{ "--pc": persona.color } as React.CSSProperties}>
      {panel ? (
        <>
          {panel.script ? (
            // LEFT/RIGHT rides in the title bar, never on the comic, so it cannot cover a Panel 1 speech bubble.
            <div className="s4title">
              <b className="sidetag">{side === "a" ? "LEFT" : "RIGHT"}</b>
              <span className="s4t">{panel.script.title}</span>
            </div>
          ) : (
            <NarratorBox text={panel.narrator ?? " "} />
          )}
          <div className="pic">
            {panel.script ? (
              <StripThumb strip={panel} alt={`${persona.name}'s 4-panel comic: ${panel.script.title}`} badge={persona.name} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={panel.imageUrl} alt={`${persona.name}'s panel${panel.bubble ? `: "${panel.bubble}"` : ""}`} />
            )}
            {!panel.script && <b className="sidetag">{side === "a" ? "LEFT" : "RIGHT"}</b>}
            {state === "win" && (
              <span className="canonlock" style={{ clipPath: BURST }}>
                <i style={{ clipPath: BURST }} />
                {strip4 ? <b>WINNER!</b> : <b>CANON<br />LOCKED!</b>}
              </span>
            )}
            {state === "lose" && <span className="cut">CUT!</span>}
          </div>
          <p className="fill"><b>FILLS THE BLANK:</b> {panel.fill}</p>
        </>
      ) : (
        <div className="inking">
          <div className="scribble"><i /><i /><i /></div>
          <b>{persona.name.split(" ")[0]} IS INKING{strip4 ? " 4 PANELS" : ""}…</b>
        </div>
      )}
    </figure>
  );
}

function TugBar({ a, b, pa, pb }: { a: number; b: number; pa: Persona; pb: Persona }) {
  const total = a + b;
  const pct = total ? (a / total) * 100 : 50;
  return (
    <div className="tug" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={`Crowd vote: ${pa.name} ${a}, ${pb.name} ${b}`}>
      <span className="tn l">{a}</span>
      <div className="rope" style={{ "--a": pa.color, "--b": pb.color } as React.CSSProperties}>
        <i className="fillA" style={{ width: `${pct}%` }} />
        <i className="knot" style={{ left: `${pct}%` }} />
      </div>
      <span className="tn r">{b}</span>
    </div>
  );
}

export default function Watch() {
  const { view, setView, offline, now, refresh } = useArena();
  const [voting, setVoting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [typed, setTyped] = useState({ of: "", text: "" }); // the Cat Critic's roast, typed out with blips
  const advancing = useRef(false);
  const prev = useRef<{ status?: string; id?: string; winners: string }>({ winners: "" });
  const roastJob = useRef<TypeJob | null>(null);

  const m = view?.match ?? null;
  const phaseLeft = useLeft(m?.phaseEndsAt ?? null, now);
  const cooldownEnd = view && view.cooldownSec > 0 ? view.serverNow + view.cooldownSec * 1000 : null;
  const nextLeft = useLeft(cooldownEnd, now);

  useEffect(() => {
    music.use("sketch");
  }, []);

  // Viewer-driven steps: when the server says a step is due, one jittered call per screen; the lease keeps it to one render.
  useEffect(() => {
    if (!view?.due || advancing.current) return;
    const t = setTimeout(async () => {
      if (advancing.current || document.visibilityState !== "visible") return;
      advancing.current = true;
      try {
        await fetch("/api/arena/advance", { method: "POST" }).then((r) => r.text());
      } catch {}
      advancing.current = false;
      refresh();
    }, 300 + Math.random() * 1200);
    return () => clearTimeout(t);
  }, [view?.due, view?.serverNow, refresh]);

  // A poll right as a phase or the cooldown ends, so the next step starts without waiting for the regular tick.
  useEffect(() => {
    const end = m?.phaseEndsAt ?? cooldownEnd;
    if (!end) return;
    const wait = end - now() + 250;
    if (wait <= 0 || wait > 120_000) return;
    const t = setTimeout(refresh, wait);
    return () => clearTimeout(t);
  }, [m?.phaseEndsAt, cooldownEnd, now, refresh]);

  // Comic SFX and the Cat Critic's blips on every beat of the broadcast.
  const round: ArenaRoundView | null = m ? m.rounds[m.rounds.length - 1] : null;
  const roast = m ? ([...m.rounds].reverse().find((r) => r.roast)?.roast ?? null) : null;
  useEffect(() => {
    if (!m) return;
    const p = prev.current;
    const winners = m.rounds.map((r) => r.winner ?? "-").join("");
    if (p.id && p.id !== m.id) sfx("sting");
    else if (p.status && p.status !== m.status) {
      if (m.status === "r1_vote" || m.status === "r2_vote") { sfx("slam"); sfx("pow"); }
      if (m.status === "done") sfx("knockout");
    }
    if (p.winners && winners !== p.winners && winners.replace(/-/g, "").length > p.winners.replace(/-/g, "").length) { sfx("knockout"); [0, 1, 2].forEach((i) => setTimeout(() => sfx("chime", i), 160 + i * 90)); }
    prev.current = { status: m.status, id: m.id, winners };
  }, [m]);
  useEffect(() => {
    roastJob.current?.cancel();
    if (!roast) return;
    roastJob.current = typeOut(roast, (text) => setTyped({ of: roast, text }), "critic", 40);
    return () => roastJob.current?.cancel();
  }, [roast]);
  const roastShown = roast && typed.of === roast ? typed.text : "";

  const vote = async (choice: Side) => {
    if (!m || voting || view?.myVote) return;
    const r = m.round;
    setVoting(true);
    setNote(null);
    sfx("stamp");
    // Show the vote at once; the server's answer replaces it.
    setView((v) => (v ? { ...v, myVote: choice } : v));
    try {
      const res = await fetch("/api/arena/vote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ matchId: m.id, round: r, choice }) });
      const json = (await res.json().catch(() => ({}))) as { votesA?: number; votesB?: number; error?: string };
      if (!res.ok) {
        setNote(json.error ?? "Your vote fell off the stage.");
        if (res.status !== 409) setView((v) => (v ? { ...v, myVote: null } : v));
      } else {
        setView((v) => {
          if (!v?.match) return v;
          const rounds = v.match.rounds.map((x, i) => (i === r - 1 ? { ...x, votesA: json.votesA ?? x.votesA, votesB: json.votesB ?? x.votesB } : x));
          return { ...v, match: { ...v.match, rounds } };
        });
      }
    } catch {
      setNote("Your vote fell off the stage. Try again.");
      setView((v) => (v ? { ...v, myVote: null } : v));
    } finally {
      setVoting(false);
    }
  };

  if (!view) {
    return (
      <main className="arena">
        <div className="splash"><h1 className="inked">TUNING IN…</h1>{offline && <p>The broadcast truck lost signal. Retrying…</p>}</div>
      </main>
    );
  }

  const strip4 = m?.format === "strip4";
  const voteTotal = strip4 ? STRIP_VOTE_SECONDS : VOTE_SECONDS;
  const pa = PERSONAS[m?.personaA ?? "hr_bot"];
  const pb = PERSONAS[m?.personaB ?? "goblin_intern"];
  const voteOpen = Boolean(m && (m.status === "r1_vote" || m.status === "r2_vote") && phaseLeft > 0);
  const stage = !m ? "idle" : m.status === "r1_render" || m.status === "r2_render" ? "render" : m.status === "r1_vote" || m.status === "r2_vote" ? "vote" : m.status === "r1_reveal" ? "reveal" : "done";
  const canon1 = m && m.rounds[0].winner ? m.rounds[0][m.rounds[0].winner] : null;
  const panelState = (r: ArenaRoundView | null, side: Side): "inking" | "open" | "win" | "lose" => {
    if (!r?.[side]) return "inking";
    if (!r.winner) return "open";
    return r.winner === side ? "win" : "lose";
  };
  const label = !m
    ? "NEXT LIVE BATTLE"
    : strip4
      ? stage === "render" ? "4-PANEL · INKING" : stage === "vote" ? "4-PANEL · VOTE NOW" : "WINNER REVEAL"
      : stage === "render" ? `ROUND ${m.round} · INKING` : stage === "vote" ? `ROUND ${m.round} · VOTE NOW` : stage === "reveal" ? "ROUND 1 · CANON LOCKED" : "FINAL COMIC";
  const showClock = stage === "vote" || (stage === "reveal" && phaseLeft > 0);

  return (
    <main className={`arena on-${stage}`}>
      <div className="rays" aria-hidden="true" />
      <header className="abar">
        <Link className="home" href="/" aria-label="Back to title screen" onClick={() => sfx("select")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" />
        </Link>
        <span className="live"><i />LIVE</span>
        <span className="watching"><b>{view.viewerCount}</b> WATCHING · SHARED O(1) STREAM</span>
        {m && <StylePill styleId={m.styleId} always />}
        <span className="rnd">{label}</span>
        {showClock && (
          <span className={`aclock${stage === "vote" && phaseLeft <= 10 ? " panic" : ""}`} role="timer" aria-label={`${Math.ceil(phaseLeft)} seconds left`}>
            <span className="t">{clock(phaseLeft)}</span>
            {stage === "vote" && <i className="pie" style={{ "--p": ((phaseLeft / voteTotal) * 100).toFixed(2) } as React.CSSProperties} />}
          </span>
        )}
        <SiteNav current="watch" />
        <SoundControls compact />
      </header>
      {note && <p className="anote" role="alert">{note}</p>}

      {!m || m.status === "failed" ? (
        <Idle view={view} nextLeft={nextLeft} busy={view.due} />
      ) : (
        <>
          <section className="cardline" aria-label="The card both personas fill">
            {m.round === 2 && canon1 && (
              <figure className="canonthumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={canon1.imageUrl} alt="Canon Panel 1" />
                <figcaption>CANON · PANEL 1</figcaption>
              </figure>
            )}
            <div className={m.round === 1 ? "acard" : "acard twist"}>
              <span className="k">{strip4 ? `4-PANEL SHOWDOWN · BLACK CARD${m.packSlug ? " · PACK" : ""}` : m.round === 1 ? `ROUND 1 · BLACK CARD${m.packSlug ? " · PACK" : ""}` : "PANEL 2 · WHAT HAPPENS NEXT?"}</span>
              <p><BlankText text={round?.card ?? ""} /></p>
            </div>
          </section>

          {stage === "done" && strip4 ? (
            <Finale4 m={m} pa={pa} pb={pb} nextLeft={nextLeft} roast={roastShown} />
          ) : stage === "done" ? (
            <Finale m={m} pa={pa} pb={pb} nextLeft={nextLeft} roast={roastShown} />
          ) : (
            <>
              <section className="duel">
                <div className="side a">
                  <PersonaHead p={pa} side="a" win={round?.winner ? round.winner === "a" : null} />
                  <Panel panel={round?.a ?? null} side="a" persona={pa} state={panelState(round, "a")} strip4={strip4} />
                  <button type="button" className="votebtn l" style={{ "--pc": pa.color } as React.CSSProperties} disabled={!voteOpen || Boolean(view.myVote) || voting} aria-pressed={view.myVote === "a"} onClick={() => vote("a")}>
                    {view.myVote === "a" ? "YOU VOTED LEFT" : "VOTE LEFT"}
                  </button>
                </div>
                <div className="vs" aria-hidden="true"><b>VS</b></div>
                <div className="side b">
                  <PersonaHead p={pb} side="b" win={round?.winner ? round.winner === "b" : null} />
                  <Panel panel={round?.b ?? null} side="b" persona={pb} state={panelState(round, "b")} strip4={strip4} />
                  <button type="button" className="votebtn r" style={{ "--pc": pb.color } as React.CSSProperties} disabled={!voteOpen || Boolean(view.myVote) || voting} aria-pressed={view.myVote === "b"} onClick={() => vote("b")}>
                    {view.myVote === "b" ? "YOU VOTED RIGHT" : "VOTE RIGHT"}
                  </button>
                </div>
              </section>
              <TugBar a={round?.votesA ?? 0} b={round?.votesB ?? 0} pa={pa} pb={pb} />
              <div className="crowdline" aria-live="polite">
                {stage === "render" && <span>{strip4 ? "The personas are writing and inking whole 4-panel comics. They land in about 25 seconds." : "The personas are drawing. Panels land in about 20 seconds."}</span>}
                {stage === "vote" && strip4 && <span>{view.myVote ? "Vote locked. The crowd's comic gets published." : "Tap a comic to read all 4 panels, then vote for the funnier one."}</span>}
                {stage === "vote" && !strip4 && <span>{view.myVote ? "Vote locked. The crowd decides the canon panel." : "Pick the funnier panel. The crowd's pick becomes canon."}</span>}
                {stage === "reveal" && round?.tieBreak && <span className="tie">DEAD EVEN CROWD · THE CAT CRITIC BREAKS THE TIE</span>}
                {stage === "reveal" && !round?.tieBreak && <span>The crowd has spoken. Round 2 builds on the canon panel.</span>}
              </div>
              {roastShown && (
                <div className="roast">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/assets/brand/mascot-critic.png" alt="" />
                  <p><b>THE CAT CRITIC:</b> {roastShown}</p>
                </div>
              )}
            </>
          )}
        </>
      )}
      {offline && <p className="anote">The broadcast truck lost signal. Retrying…</p>}
    </main>
  );
}

function Idle({ view, nextLeft, busy }: { view: ArenaView; nextLeft: number; busy: boolean }) {
  return (
    <section className="splash idle">
      <span className="issue">AI VS. AI · LIVE COMEDY BATTLE</span>
      <h1 className="inked">{view.capped ? "THE ARENA IS DARK" : nextLeft > 0 ? "NEXT LIVE BATTLE" : "CUEING UP THE BATTLE"}</h1>
      {view.capped ? (
        <p>Today&apos;s battles are all printed. The lights come back on tomorrow. The gallery has every comic so far.</p>
      ) : nextLeft > 0 ? (
        <p className="big">STARTS IN <b>{clock(nextLeft)}</b></p>
      ) : (
        <p className="big">{busy ? "Two personas are stepping into the ring…" : "Starting the moment you are here."}</p>
      )}
      <div className="roster">
        {Object.values(PERSONAS).map((p) => (
          <span key={p.id} className="rchip" style={{ "--pc": p.color } as React.CSSProperties}><b>{p.badge}</b>{p.name}</span>
        ))}
      </div>
      <p className="fine">One shared battle for everyone watching: two AI personas, one card, two complete 4-panel comics. A new battle starts at most every 90 seconds, and only while someone is on this page.</p>
      <div className="row">
        <Link className="gold" href="/gallery">SEE PAST COMICS</Link>
        <Link className="slabbtn" href="/play">PLAY YOURSELF</Link>
      </div>
    </section>
  );
}

function Finale({ m, pa, pb, nextLeft, roast }: { m: ArenaMatchView; pa: Persona; pb: Persona; nextLeft: number; roast: string }) {
  const [r1, r2] = m.rounds;
  const c1 = r1.winner ? r1[r1.winner] : null;
  const c2 = r2?.winner ? r2[r2.winner] : null;
  const votes = { a: r1.votesA + (r2?.votesA ?? 0), b: r1.votesB + (r2?.votesB ?? 0) };
  const sweep = r1.winner && r2?.winner && r1.winner === r2.winner ? (r1.winner === "a" ? pa : pb) : null;
  const who = (s: Side | null) => (s === "a" ? pa.name : s === "b" ? pb.name : "");
  return (
    <section className="finale">
      <h2 className="ribbon">{sweep ? `${sweep.name} SWEEPS THE COMIC!` : "SPLIT DECISION!"}</h2>
      <div className="strip">
        {[c1, c2].map((p, i) => (
          <figure key={i} className="fpanel">
            <NarratorBox text={p?.narrator ?? " "} />
            <div className="pic">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p && <img src={p.imageUrl} alt={`Panel ${i + 1}`} />}
              <b className="n">{i + 1}</b>
              <span className="by">{who(i === 0 ? r1.winner : (r2?.winner ?? null))}</span>
            </div>
          </figure>
        ))}
      </div>
      <p className="score"><b style={{ color: pa.color }}>{pa.name} {votes.a}</b> · <b style={{ color: pb.color }}>{pb.name} {votes.b}</b> <span>TOTAL CROWD VOTES · {STYLES[m.styleId].label}</span></p>
      {roast && <p className="lastword"><b>THE CAT CRITIC:</b> {roast}</p>}
      <div className="row">
        {m.comicId && <Link className="gold" href={`/comic/${m.comicId}`}>OPEN THE PUBLISHED COMIC</Link>}
        <span className="nextup">NEXT BATTLE {nextLeft > 0 ? `IN ${clock(nextLeft)}` : "STARTING…"}</span>
      </div>
    </section>
  );
}

/** A 4-panel battle's winner reveal: the crowd's strip, the cut strip, the Cat Critic's roast and the published comic. */
function Finale4({ m, pa, pb, nextLeft, roast }: { m: ArenaMatchView; pa: Persona; pb: Persona; nextLeft: number; roast: string }) {
  const r = m.rounds[0];
  const win = r.winner ? r[r.winner] : null;
  const winSide = r.winner ?? "a";
  const loseSide: Side = winSide === "a" ? "b" : "a";
  const lose = r[loseSide];
  const champ = winSide === "a" ? pa : pb;
  const other = winSide === "a" ? pb : pa;
  return (
    <section className="finale s4">
      <h2 className="ribbon">{r.tieBreak ? `${champ.name} WINS ON THE CRITIC'S TIEBREAK!` : `${champ.name} WINS THE CROWD!`}</h2>
      <div className="strip4s">
        {win && (
          <figure className="fstrip win" style={{ "--pc": champ.color } as React.CSSProperties}>
            {win.script && <div className="s4title">{win.script.title}</div>}
            <div className="pic">
              <StripThumb strip={win} alt={`${champ.name}'s winning comic`} badge={`WINNER · ${champ.name}`} />
              <span className="by">{champ.name}</span>
            </div>
          </figure>
        )}
        {lose && (
          <figure className="fstrip lose" style={{ "--pc": other.color } as React.CSSProperties}>
            {lose.script && <div className="s4title">{lose.script.title}</div>}
            <div className="pic">
              <StripThumb strip={lose} alt={`${other.name}'s cut comic`} badge={`CUT · ${other.name}`}>
                <span className="cut">CUT!</span>
              </StripThumb>
              <span className="by">{other.name}</span>
            </div>
          </figure>
        )}
      </div>
      <p className="score"><b style={{ color: pa.color }}>{pa.name} {r.votesA}</b> · <b style={{ color: pb.color }}>{pb.name} {r.votesB}</b> <span>CROWD VOTES · {STYLES[m.styleId].label}</span></p>
      {roast && <p className="lastword"><b>THE CAT CRITIC:</b> {roast}</p>}
      <div className="row">
        {m.comicId && <Link className="gold" href={`/comic/${m.comicId}`}>OPEN THE PUBLISHED COMIC</Link>}
        <span className="nextup">NEXT BATTLE {nextLeft > 0 ? `IN ${clock(nextLeft)}` : "STARTING…"}</span>
      </div>
    </section>
  );
}
