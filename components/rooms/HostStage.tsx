"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { music, sfx, typeOut } from "@/lib/client/audio";
import { loadToken, roomAction, useCountdown, usePress, useRoom } from "@/lib/client/rooms";
import { BURST } from "@/lib/client/shapes";
import { DRAW_SECONDS, MAX_PLAYERS, VOTE_SECONDS, stageOf, type RoomPanelView, type RoomPlayerView } from "@/lib/rooms";
import BlankText from "../BlankText";
import NarratorBox from "../NarratorBox";
import SoundControls from "../SoundControls";
import { StylePill } from "../StylePicker";
import { StripThumb } from "../StripLightbox";
import QrCode from "./QrCode";
import "./rooms.css";

// The Party Mode TV Host Stage, built for a 16:9 screen: giant room code + scannable QR in the lobby, the Black
// Card and a draining clock while phones draw, the press desk while strips render, anonymous lettered 4-panel strips
// (STRIP A, STRIP B...) while friends vote (click any one to spotlight it full-screen), then names, vote bars, the
// Critic's crowd line and the WINNER! stamp, and finally the Party Champion podium.

const PRESS = ["INKING OUTLINES", "LAYING HALFTONES", "LETTERING SPEECH BUBBLES", "PRINTING EVERY PLATE"];
const PRESS4 = ["WRITING EVERY COMIC", "INKING 2K PAGES", "LETTERING EVERY BUBBLE", "THE CRITIC IS READING"];

function Badge({ p, tag }: { p: RoomPlayerView; tag?: string | null }) {
  return (
    <div className={`tvbadge${tag ? " tagged" : ""}${p.online ? "" : " away"}`} style={{ "--pc": p.color } as React.CSSProperties}>
      <b className="dot">{p.name.slice(0, 1)}</b>
      <span className="nm">{p.name}{p.isBot ? <em> BOT</em> : null}</span>
      {tag && <span className="stampy" key={tag}>{tag}</span>}
    </div>
  );
}

function Pie({ left, total }: { left: number; total: number }) {
  return (
    <div className={`tvclock${left <= 10 ? " panic" : left <= 15 ? " warn" : ""}`} role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
      <i className="pie" style={{ "--p": ((left / total) * 100).toFixed(2) } as React.CSSProperties} />
      <b>{Math.ceil(left)}</b>
    </div>
  );
}

function Panels({ panels, reveal, maxVotes, strip4 }: { panels: RoomPanelView[]; reveal: boolean; maxVotes: number; strip4?: boolean }) {
  const n = panels.length;
  const cols = strip4 ? (n <= 3 ? Math.max(n, 2) : n === 4 ? 4 : 3) : n <= 4 ? Math.max(n, 2) : 3;
  const rows = Math.ceil(n / cols);
  return (
    <div className={`tvpanels${strip4 ? " s4" : ""}`} style={{ "--cols": cols, "--rows": rows, "--cd-burst": BURST } as React.CSSProperties}>
      {panels.map((p) => (
        <figure key={p.id} className={`tvpanel${reveal && p.isWinner ? " win" : ""}${reveal && !p.isWinner ? " lose" : ""}`}>
          {reveal && p.isWinner && <div className="burst" aria-hidden="true"><i className="b0" /><i className="b1" /><i className="b2" /></div>}
          <div className="frame">
            {strip4 && <div className="s4title"><b>COMIC {p.letter}</b> {p.script?.title ?? ""}</div>}
            {!strip4 && <NarratorBox text={p.narrator} />}
            <div className="pic">
              {strip4 ? (
                <StripThumb strip={p} alt={`Comic ${p.letter}${p.script ? `: ${p.script.title}` : ""}`} badge={reveal && p.name ? `COMIC ${p.letter} · ${p.name}` : `COMIC ${p.letter}`}>
                  <b className="letter">{p.letter}</b>
                </StripThumb>
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.imageUrl} alt={`Panel ${p.letter}${p.bubble ? `: "${p.bubble}"` : ""}`} />
                  <b className="letter">{p.letter}</b>
                </>
              )}
            </div>
          </div>
          {reveal && (
            <figcaption>
              <span className="who" style={{ "--pc": p.color } as React.CSSProperties}>{p.name}</span>
              <span className="votebar"><i style={{ "--v": `${maxVotes ? ((p.votes ?? 0) / maxVotes) * 100 : 0}%` } as React.CSSProperties} /></span>
              <b className="votes">{p.votes ?? 0}</b>
            </figcaption>
          )}
          {reveal && p.isWinner && <div className="canonstamp">{strip4 ? "WINNER!" : "CANON LOCKED!"}</div>}
        </figure>
      ))}
    </div>
  );
}

export default function HostStage({ code }: { code: string }) {
  const [token] = useState(() => loadToken(code, "host"));
  const { view, error, now, refresh } = useRoom(code, token);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [critic, setCritic] = useState("");
  const [pressAt, setPress] = useState(0);
  const counts = useRef({ players: 0, locked: 0, voted: 0 });
  const said = useRef("");

  const stage = view ? stageOf(view.status) : null;
  const round = view?.round ?? 1;
  const strip4 = view?.format === "strip4";
  const press = strip4 ? PRESS4 : PRESS;
  const drawLeft = Math.min(DRAW_SECONDS, useCountdown(stage === "draw" ? (view?.roundDeadline ?? null) : null, now));
  const voteLeft = useCountdown(stage === "vote" || stage === "reveal" ? (view?.voteDeadline ?? null) : null, now);

  useEffect(() => {
    music.use("sketch");
  }, []);

  const pressCapped = usePress(code, token, "render", stage === "render", refresh);
  usePress(code, token, "publish", stage === "publishing", refresh);

  // Comic SFX as the room fills, as phones lock in and as votes land.
  useEffect(() => {
    if (!view) return;
    const players = view.players.length;
    const locked = view.players.filter((p) => p.locked).length;
    const voted = view.players.filter((p) => p.voted).length;
    const c = counts.current;
    if (players > c.players && c.players > 0) sfx("pop");
    if (locked > c.locked && stage === "draw") sfx("stamp");
    if (voted > c.voted && stage === "vote") sfx("tick");
    counts.current = { players, locked, voted };
  }, [view, stage]);

  // The press desk ticker while panels render.
  useEffect(() => {
    if (stage !== "render") return;
    const id = setInterval(() => setPress((p) => Math.min(PRESS4.length - 1, p + 1)), 4_000);
    return () => {
      clearInterval(id);
      setPress(0);
    };
  }, [stage]);

  // At the reveal, the Critic types the crowd line for the winning panel with its blip voice.
  const win = stage === "reveal" ? view?.panels.find((p) => p.isWinner) : undefined;
  const line = win ? (win.crowdLine || view?.roast || "") : "";
  useEffect(() => {
    if (!line || said.current === line) return;
    said.current = line;
    sfx("knockout");
    const release = music.duck();
    const job = typeOut(line, setCritic, "critic");
    void job.done.then(release);
    return () => {
      job.cancel();
      release();
    };
  }, [line]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setNote(null);
    try {
      await roomAction(code, token, body);
      sfx("select");
      refresh();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!token || error) {
    return (
      <main className="tv">
        <div className="tvcenter">
          <h1 className="inked">{!token || error?.status === 401 ? "THIS SCREEN IS NOT THE HOST" : "PRESS ROOM CLOSED"}</h1>
          <p>{error?.message ?? "Open Party Mode on this screen to host a new room."}</p>
          <div className="row"><Link className="gold" href="/party">PARTY MODE</Link><Link className="slabbtn" href={`/join/${code}`}>JOIN AS A PLAYER</Link></div>
        </div>
      </main>
    );
  }
  if (!view) return <main className="tv"><div className="tvcenter"><h1 className="inked">CONNECTING…</h1></div></main>;

  const origin = typeof window === "undefined" ? "" : location.origin;
  const joinUrl = `${origin}/join/${code}`;
  const humans = view.players.filter((p) => !p.isBot).length;
  const canStart = view.players.length >= 2 && humans >= 1;
  const maxVotes = Math.max(1, ...view.panels.map((p) => p.votes ?? 0));
  const card = round === 1 ? (view.blackCard?.text ?? "") : (view.twist ?? "");
  // Ties break on the Critic's total, as the published comic's podium does (room-press.ts), never on join order.
  const criticTotal = new Map<string, number>();
  const seenPanels = new Set<string>();
  for (const p of [...view.history.flatMap((r) => r.panels), ...view.panels]) {
    if (!p.playerId || seenPanels.has(p.id)) continue;
    seenPanels.add(p.id);
    criticTotal.set(p.playerId, (criticTotal.get(p.playerId) ?? 0) + (p.scores?.total ?? 0));
  }
  const podium = [...view.players].sort((a, b) => b.score - a.score || (criticTotal.get(b.id) ?? 0) - (criticTotal.get(a.id) ?? 0));

  let body: React.ReactNode;
  if (stage === "lobby") {
    body = (
      <div className="tvlobby">
        <section className="joinbox">
          <span className="k">GRAB YOUR PHONE · SCAN TO JOIN</span>
          <QrCode text={joinUrl} label={`QR code: join room ${code}`} className="tvqr" />
          <span className="url">or go to <b>{origin.replace(/^https?:\/\//, "")}/join</b></span>
          <div className="tvcode" aria-label={`Room code ${code}`}>{code.split("").map((l, i) => <b key={i}>{l}</b>)}</div>
        </section>
        <section className="crowd">
          <h1 className="inked">PARTY MODE</h1>
          <p className="sub">{view.players.length}/{MAX_PLAYERS.party} PLAYERS · 3 to 6 is the sweet spot</p>
          <div className="tvroster">
            {view.players.map((p) => <Badge key={p.id} p={p} />)}
            {view.players.length === 0 && <p className="empty">Waiting for the first phone…</p>}
          </div>
          <div className="row">
            <button type="button" className="slabbtn" disabled={busy || view.players.length >= MAX_PLAYERS.party} onClick={() => void act({ type: "add_bot" })}>+ ADD AI BOT</button>
            <button type="button" className={`gold start${canStart ? " ready" : ""}`} disabled={busy || !canStart} onClick={() => void act({ type: "start" })}>START PARTY!</button>
          </div>
          <a className="selfjoin" href={`/join/${code}`} target="_blank" rel="noopener">JOIN THIS ROOM AS PLAYER ↗</a>
        </section>
      </div>
    );
  } else if (stage === "draw") {
    body = (
      <div className="tvdraw">
        <div className={`tvprompt r${round}`}>
          {round === 2 && view.canon && (
            <figure className="tvcanon">
              <NarratorBox text={view.canon.narrator} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={view.canon.imageUrl} alt="Canon Panel 1" />
              <figcaption><b>CANON</b> · PANEL 1 · {view.canon.name}</figcaption>
            </figure>
          )}
          <div className={round === 1 ? "tvblack" : "tvtwist"}>
            <span className="k">{strip4 ? "ISSUE #01 · MAKE A 4-PANEL COMIC! · DRAW THE PANEL 4 PUNCHLINE" : round === 1 ? "ROUND 1 · BLACK CARD" : "PANEL 2 · WHAT HAPPENS NEXT? · 1.5X FINALE"}</span>
            <p><BlankText text={card} /></p>
          </div>
          <Pie left={drawLeft} total={DRAW_SECONDS} />
        </div>
        <div className="tvroster wide">{view.players.map((p) => <Badge key={p.id} p={p} tag={p.locked ? "LOCKED IN!" : null} />)}</div>
      </div>
    );
  } else if (stage === "render") {
    body = (
      <div className="tvpress">
        <h1 className="inked">STOP THE PRESSES!</h1>
        <p className="sub">{pressCapped ?? (strip4 ? "Every 4-panel comic is inking on Nano Banana 3 at once, in 2K." : "Every panel is inking on Nano Banana 3 at once.")}</p>
        <div className="plates">
          {view.players.map((p, i) => (
            <div key={p.id} className="plate" style={{ "--pc": p.color, "--i": i } as React.CSSProperties}>
              <span className="tone" />
              <b>{strip4 ? "COMIC" : "PLATE"} {String.fromCharCode(65 + i)}</b>
            </div>
          ))}
        </div>
        {!pressCapped && <div className="ticker"><b>PRESS {pressAt + 1} OF 4</b> · {press[pressAt]}<div className="segs">{press.map((s, i) => <i key={s} className={i <= pressAt ? "on" : ""} />)}</div></div>}
      </div>
    );
  } else if (stage === "vote" || stage === "reveal") {
    const reveal = stage === "reveal";
    body = (
      <div className={`tvvote${reveal ? " reveal" : ""}`}>
        <div className="tvhead">
          <h1 className="inked">{reveal ? (win ? (strip4 ? `${win.name}'S COMIC WINS!` : `${win.name} TAKES THE PAGE!`) : "THE VOTES ARE IN!") : strip4 ? "VOTE ON YOUR PHONE: FUNNIEST COMIC?" : "VOTE ON YOUR PHONE: FUNNIEST PANEL?"}</h1>
          {!reveal && <Pie left={voteLeft} total={VOTE_SECONDS} />}
          {reveal && (
            <button type="button" className="gold next" disabled={busy} onClick={() => void act({ type: "next" })}>
              {round === 1 && !strip4 ? "ROUND 2 →" : "PRINT THE COMIC →"} <small>{Math.ceil(voteLeft)}</small>
            </button>
          )}
        </div>
        <Panels panels={view.panels} reveal={reveal} maxVotes={maxVotes} strip4={strip4} />
        <div className="tvfoot">
          {reveal ? (
            <div className="tvcritic">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/brand/mascot-critic.png" alt="The Comic Critic" />
              <span className="say" aria-live="polite">{critic || " "}</span>
            </div>
          ) : (
            <div className="tvroster wide">{view.players.filter((p) => !p.isBot).map((p) => <Badge key={p.id} p={p} tag={p.voted ? "VOTED" : null} />)}</div>
          )}
        </div>
      </div>
    );
  } else {
    body = (
      <div className="tvdone">
        <h1 className="inked">{view.comicId ? "PARTY CHAMPION!" : view.status === "done" ? "THE PRESS JAMMED. FINAL SCORES:" : "PRINTING THE COMIC…"}</h1>
        <div className="podium">
          {podium.slice(0, 3).map((p, i) => (
            <div key={p.id} className={`step s${i + 1}`} style={{ "--pc": p.color } as React.CSSProperties}>
              <b className="dot">{p.name.slice(0, 1)}</b>
              <span className="nm">{p.name}</span>
              <span className="pts">{p.score}</span>
              <span className="place">{i + 1}</span>
            </div>
          ))}
        </div>
        {view.status === "done" && !view.comicId && (
          <div className="row">
            <Link className="gold" href="/party">NEW PARTY</Link>
          </div>
        )}
        {view.comicId && (
          <div className="row">
            <QrCode text={`${origin}/comic/${view.comicId}`} label="QR code: open the finished comic" className="tvqr small" />
            <Link className="gold" href={`/comic/${view.comicId}`}>OPEN THE COMIC</Link>
            <Link className="slabbtn" href="/party">NEW PARTY</Link>
            <Link className="slabbtn" href="/gallery">GALLERY</Link>
          </div>
        )}
      </div>
    );
  }

  return (
    <main className={`tv on-${stage}`}>
      <header className="tvbar">
        <Link className="home" href="/" aria-label="Comic Arena title screen">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/brand/logo-comic-arena.png" alt="" />
        </Link>
        <span className="pill">ROOM <b>{code}</b></span>
        {stage !== "lobby" && <span className="pill">{strip4 ? "4-PANEL SHOWDOWN" : `ROUND ${round}/2`}</span>}
        {view?.styleId && <StylePill styleId={view.styleId} />}
        {view?.pack && <span className="pill dim">PACK: {view.pack.title.toUpperCase()}</span>}
        {stage !== "lobby" && <span className="pill dim">JOIN: {origin.replace(/^https?:\/\//, "")}/join</span>}
        <SoundControls />
      </header>
      {note && <p className="roomnote" role="alert">{note}</p>}
      {body}
    </main>
  );
}
