"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { music, sfx } from "@/lib/client/audio";
import { loadToken, roomAction, useCountdown, usePress, useRoom } from "@/lib/client/rooms";
import { BADGE } from "@/lib/client/shapes";
import type { WhiteCard as Card } from "@/lib/deck";
import { DRAW_SECONDS, stageOf, type RoomPanelView, type RoomView } from "@/lib/rooms";
import type { RoundResult } from "@/lib/types";
import NarratorBox from "../NarratorBox";
import SoundControls from "../SoundControls";
import { StylePill } from "../StylePicker";
import Slam from "../play/Slam";
import Stage from "../play/Stage";
import { StripThumb } from "../StripLightbox";
import TurnSteps, { type LockPayload } from "./TurnSteps";
import QrCode from "./QrCode";
import "../play/play.css";
import "./rooms.css";

// One player's screen in a room: the whole 1V1 duel, or the portrait Party Mode phone controller that stays in
// lockstep with the TV by polling every 1.5 seconds.

const ZERO = { concept: 0, comedy: 0, wildcard: 0, bonus: 0, total: 0 };

/** A 1V1 reveal as the Quick Play reveal desk expects it: this player's panel is A, the opponent's is B. */
function duelResult(view: RoomView): RoundResult | null {
  const mine = view.panels.find((p) => p.mine);
  const other = view.panels.find((p) => !p.mine);
  if (!mine || !other || !view.round) return null;
  const side = (p: RoomPanelView, s: "a" | "b") => ({
    side: s,
    who: p.name ?? "",
    imageUrl: p.imageUrl,
    ...(p.script ? { format: "strip4" as const, script: p.script, thumbUrl: p.thumbUrl } : {}),
    bubble: p.bubble,
    whiteCard: p.whiteCard,
    narrator: p.narrator,
    scores: p.scores ?? ZERO,
  });
  return {
    matchId: view.code,
    round: view.round,
    multiplier: view.round === 2 ? 1.5 : 1,
    blackCard: view.blackCard?.text ?? "",
    twistCard: view.twist,
    a: side(mine, "a"),
    b: side(other, "b"),
    winner: mine.isWinner ? "a" : "b",
    roast: view.roast ?? "",
    canonImageUrl: null,
    timings: {},
    degraded: [],
  };
}

export default function PlayerRoom({ code }: { code: string }) {
  const router = useRouter();
  const [token] = useState(() => loadToken(code, "player"));
  const { view, error, now, refresh } = useRoom(code, token);
  const [slammed, setSlammed] = useState(0); // the round whose card slam already played
  const [sent, setSent] = useState<{ round: number; doodle: string | null; bubble: string; whiteCard: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const prevPlayers = useRef(0);

  useEffect(() => {
    music.use("sketch");
  }, []);

  // No token for this room on this device: join it first.
  useEffect(() => {
    if (!token || error?.status === 401) router.replace(`/join/${code}`);
  }, [token, error, code, router]);

  const stage = view ? stageOf(view.status) : null;
  const round = view?.round ?? 1;
  const is1v1 = view?.mode === "1v1";
  const strip4 = view?.format === "strip4";
  const opponent = view?.players.find((p) => p.id !== view.me?.playerId) ?? null;
  const left = Math.min(DRAW_SECONDS, useCountdown(stage === "draw" ? (view?.roundDeadline ?? null) : null, now));
  const voteLeft = useCountdown(stage === "vote" ? (view?.voteDeadline ?? null) : null, now);
  const botLeft = useCountdown(view?.status === "lobby" && view.quick ? view.botAt : null, now);

  // Joins pop in with a comic SFX.
  useEffect(() => {
    const n = view?.players.length ?? 0;
    if (n > prevPlayers.current && prevPlayers.current > 0) sfx("pop");
    prevPlayers.current = n;
  }, [view?.players.length]);

  // The paid steps: every screen offers to run them; the server's lease lets exactly one do the work.
  usePress(code, token, "render", stage === "render", refresh);
  usePress(code, token, "publish", stage === "publishing", refresh);

  // A finished 1V1 goes straight to its published strip.
  useEffect(() => {
    if (is1v1 && view?.comicId) router.push(`/comic/${view.comicId}`);
  }, [is1v1, view?.comicId, router]);

  // Stable per round, so a poll re-render never restarts the slam's timers.
  const endSlam = useCallback(() => setSlammed(round), [round]);

  const revealKey = view && stage === "reveal" ? `${view.round}:${view.panels.map((p) => `${p.id}${p.isWinner ? "!" : ""}`).join(",")}:${view.roast ?? ""}` : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const duel = useMemo(() => (view && revealKey ? duelResult(view) : null), [revealKey]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setNote(null);
    try {
      await roomAction(code, token, body);
      refresh();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const lock = async (p: LockPayload) => {
    setSent({ round, doodle: p.sketch, bubble: p.bubble, whiteCard: p.whiteCardId ? (view?.hand.find((c) => c.id === p.whiteCardId)?.text ?? null) : null });
    await roomAction(code, token, { type: "submit", round, ...p });
    refresh();
  };

  if (error && error.status !== 401) {
    return (
      <main className="play roomscreen">
        <div className="phonewait">
          <h1 className="inked">{error.status === 404 ? "NO SUCH ROOM" : "PRESS ROOM CLOSED"}</h1>
          <p>{error.message}</p>
          <div className="row"><Link className="gold" href="/">TITLE SCREEN</Link><Link className="slabbtn dark" href="/gallery">GALLERY</Link></div>
        </div>
      </main>
    );
  }
  if (!view) return <main className="play roomscreen"><div className="phonewait"><h1 className="inked">CONNECTING…</h1></div></main>;

  const hand: Card[] = view.hand ?? [];
  const me = view.players.find((p) => p.id === view.me?.playerId);
  const lockedCount = view.players.filter((p) => p.locked).length;
  const joinUrl = typeof window === "undefined" ? "" : `${location.origin}/join/${code}`;
  const label =
    stage === "lobby" ? "LOBBY" : stage === "draw" ? (view.submitted ? "LOCKED IN!" : "DRAW IT!") : stage === "render" ? "INK DRYING" : stage === "vote" ? "VOTE!" : stage === "reveal" ? "SHOWTIME!" : "PRINTING";
  const clockCls = left <= 10 ? " panic" : left <= 15 ? " warn" : "";
  const showSlam = stage === "draw" && !view.submitted && slammed < round && view.blackCard;
  const card = round === 1 ? (view.blackCard?.text ?? "") : (view.twist ?? "");

  const avatar = (p: { name: string; color: string; isBot?: boolean }, big = false) => (
    <span className={`avatar${big ? " big" : ""}`} style={{ "--pc": p.color } as React.CSSProperties}>
      <b>{p.name.slice(0, 1)}</b>
      <span>{p.name}{p.isBot ? " · BOT" : ""}</span>
    </span>
  );

  let body: React.ReactNode = null;

  if (stage === "lobby") {
    body = is1v1 ? (
      <div className="lobbycard">
        <h1 className="inked">{view.quick ? "FINDING YOUR RIVAL…" : "WAITING FOR PLAYER 2"}</h1>
        {view.quick ? (
          <p className="big">{botLeft > 0 ? <>No human yet. An <b>AI RIVAL</b> drops in in <b>{Math.ceil(botLeft)}</b>…</> : <>Calling in the <b>AI RIVAL</b>…</>}</p>
        ) : (
          <>
            <p>Send this to a friend. The duel starts the moment they join.</p>
            <div className="share">
              <QrCode text={joinUrl} label={`QR code to join room ${code}`} />
              <div>
                <div className="code" aria-label={`Room code ${code}`}>{code.split("").map((l, i) => <b key={i}>{l}</b>)}</div>
                <button
                  type="button"
                  className={`slabbtn dark${copied ? " done" : ""}`}
                  onClick={async () => {
                    sfx("select");
                    try {
                      await navigator.clipboard.writeText(joinUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    } catch {
                      prompt("Copy this invite link:", joinUrl);
                    }
                  }}
                >
                  {copied ? "LINK COPIED!" : "COPY INVITE LINK"}
                </button>
              </div>
            </div>
            {view.isHost && (
              <button type="button" className="slabbtn dark" disabled={busy} onClick={() => void act({ type: "add_bot" })}>
                NO FRIEND HANDY? PLAY THE AI RIVAL
              </button>
            )}
          </>
        )}
        <div className="roster">{view.players.map((p) => <span key={p.id}>{avatar(p)}</span>)}</div>
      </div>
    ) : (
      <div className="phonewait">
        <h1 className="inked">YOU&apos;RE IN! WATCH THE TV</h1>
        {me && avatar(me, true)}
        <p>{view.players.length} of 6 in the room. The host starts the party.</p>
        <div className="roster">{view.players.map((p) => <span key={p.id}>{avatar(p)}</span>)}</div>
      </div>
    );
  } else if (stage === "draw" && !view.submitted && !showSlam) {
    const rival = is1v1
      ? { title: opponent?.name ?? "OPPONENT", line: opponent?.locked ? "LOCKED IN! The clock is all yours." : opponent?.isBot ? "is picking a card and sketching something loud" : "OPPONENT IS DRAWING…" }
      : { title: "THE ROOM", line: `${lockedCount} of ${view.players.length} locked in` };
    body = <TurnSteps key={round} code={code} round={round} cardText={card} canon={view.canon} hand={hand} left={left} rival={rival} onLock={lock} strip4={strip4} />;
  } else if (stage === "draw" && view.submitted) {
    body = is1v1 ? (
      <div className="phonewait">
        <h1 className="inked">LOCKED IN!</h1>
        <p className="big">{opponent?.locked ? `${opponent.name} LOCKED IN! Off to the press…` : `${opponent?.name ?? "OPPONENT"} IS DRAWING…`}</p>
        <p>{Math.ceil(left)}s left on the clock.</p>
      </div>
    ) : (
      <div className="phonewait">
        <h1 className="inked">SENT TO THE PRESS! EYES ON THE TV</h1>
        <p className="big">{lockedCount} of {view.players.length} locked in</p>
      </div>
    );
  } else if (is1v1 && (stage === "render" || stage === "reveal")) {
    const ready = Boolean(me?.ready);
    body = (
      <Stage
        key={round}
        round={round}
        doodle={sent?.round === round ? sent.doodle : null}
        bubble={sent?.round === round ? sent.bubble : ""}
        whiteCard={sent?.round === round ? sent.whiteCard : null}
        result={duel}
        error={null}
        onRetry={() => {}}
        onNext={() => { sfx("select"); void act({ type: "ready" }); }}
        busyNext={busy}
        names={{ a: "YOU", b: opponent?.name ?? "RIVAL" }}
        strip4={strip4}
        nextLabel={round === 1 && !strip4 ? "WHAT HAPPENS NEXT? →" : "SEE YOUR COMIC STRIP →"}
        waiting={ready && !opponent?.isBot ? `WAITING FOR ${opponent?.name ?? "YOUR RIVAL"}…` : undefined}
      />
    );
  } else if (stage === "render") {
    body = (
      <div className="phonewait">
        <h1 className="inked">SENT TO THE PRESS! EYES ON THE TV</h1>
        <p className="big">{strip4 ? "Every 4-panel strip is inking at once." : "Every panel is inking at once."}</p>
      </div>
    );
  } else if (stage === "vote" && strip4) {
    const vote = (p: RoomPanelView) => {
      if (p.mine || busy) return;
      sfx("stamp");
      void act({ type: "vote", submissionId: p.id });
    };
    body = (
      <div className="phonevote s4">
        <h1 className="inked">VOTE FOR THE FUNNIEST STRIP</h1>
        <p>{view.myVote ? "Voted! You can switch until the clock runs out." : "Tap a strip to read all 4 panels. You cannot vote for your own."} <b>{Math.ceil(voteLeft)}s</b></p>
        <div className="votegrid">
          {view.panels.map((p) => (
            <div key={p.id} className={`vote4${p.mine ? " mine" : ""}${view.myVote === p.id ? " picked" : ""}`}>
              <StripThumb
                strip={p}
                alt={`Strip ${p.letter}${p.script ? `: ${p.script.title}` : ""}`}
                badge={p.mine ? `STRIP ${p.letter} · YOURS` : `STRIP ${p.letter}`}
                action={{ label: p.mine ? "YOUR OWN STRIP" : view.myVote === p.id ? `VOTED STRIP ${p.letter}` : `VOTE STRIP ${p.letter}`, onClick: () => vote(p), disabled: p.mine || busy, pressed: view.myVote === p.id }}
              >
                <b className="letter">{p.letter}</b>
                {p.mine && <span className="tag">YOUR STRIP</span>}
                {view.myVote === p.id && <span className="tag yes">YOUR VOTE</span>}
              </StripThumb>
              <button type="button" className="vbtn" disabled={p.mine || busy} aria-pressed={view.myVote === p.id} onClick={() => vote(p)}>
                {p.mine ? "YOURS" : view.myVote === p.id ? "VOTED ✓" : `VOTE ${p.letter}`}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (stage === "vote") {
    body = (
      <div className="phonevote">
        <h1 className="inked">VOTE FOR THE FUNNIEST PANEL</h1>
        <p>{view.myVote ? "Voted! You can switch until the clock runs out." : "Tap one. You cannot vote for your own."} <b>{Math.ceil(voteLeft)}s</b></p>
        <div className="votegrid">
          {view.panels.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`vote${p.mine ? " mine" : ""}${view.myVote === p.id ? " picked" : ""}`}
              disabled={p.mine || busy}
              aria-pressed={view.myVote === p.id}
              onClick={() => { sfx("stamp"); void act({ type: "vote", submissionId: p.id }); }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.imageUrl} alt={`Panel ${p.letter}`} />
              <b className="letter">{p.letter}</b>
              {p.mine && <span className="tag">YOUR PANEL</span>}
              {view.myVote === p.id && <span className="tag yes">YOUR VOTE</span>}
            </button>
          ))}
        </div>
      </div>
    );
  } else if (stage === "reveal") {
    const win = view.panels.find((p) => p.isWinner);
    const mine = view.panels.find((p) => p.mine);
    body = (
      <div className="phonewait">
        <h1 className="inked">{strip4 ? (win?.mine ? "YOUR STRIP WINS!" : `${win?.name ?? "SOMEONE"}'S STRIP WINS!`) : win?.mine ? "YOUR PANEL IS CANON!" : `${win?.name ?? "SOMEONE"} TAKES THE PAGE!`}</h1>
        {mine && <p className="big">Your {strip4 ? "strip" : "panel"} got <b>{mine.votes ?? 0}</b> vote{mine.votes === 1 ? "" : "s"}.</p>}
        {win && strip4 && (
          <figure className="phonepanel s4">
            {win.script && <div className="s4title">{win.script.title}</div>}
            <NarratorBox text={win.narrator} />
            <StripThumb strip={win} alt={`Winning strip by ${win.name}`} badge={`${win.name} WINS`} />
          </figure>
        )}
        {win && !strip4 && (
          <figure className="phonepanel">
            <NarratorBox text={win.narrator} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={win.imageUrl} alt={`Canon panel by ${win.name}`} />
          </figure>
        )}
        <p>Eyes on the TV. {round === 1 && !strip4 ? "Round 2 is next." : "The comic prints next."}</p>
      </div>
    );
  } else if (stage === "publishing" || stage === "done") {
    body = (
      <div className="phonewait">
        <h1 className="inked">{view.comicId ? "THE STRIP IS PRINTED!" : view.status === "done" ? "THE PRESS JAMMED FOR GOOD" : "PRINTING THE COMIC…"}</h1>
        {me && <p className="big">You finished with <b>{me.score}</b> points.</p>}
        {view.status === "done" && !view.comicId && (
          <div className="row">
            <Link className="gold" href={is1v1 ? "/1v1" : "/party"}>PLAY AGAIN</Link>
            <Link className="slabbtn dark" href="/gallery">GALLERY</Link>
          </div>
        )}
        {view.comicId && (
          <div className="row">
            <Link className="gold" href={`/comic/${view.comicId}`}>SEE THE COMIC</Link>
            <Link className="slabbtn dark" href={is1v1 ? "/1v1" : "/party"}>PLAY AGAIN</Link>
          </div>
        )}
      </div>
    );
  }

  return (
    <main className={`play roomscreen on-${stage === "draw" && !view.submitted ? "draw" : (stage ?? "lobby")}${is1v1 ? "" : " phone"}`} style={{ "--cd-badge": BADGE } as React.CSSProperties}>
      <div className="rays" aria-hidden="true" />
      <div className="dots" aria-hidden="true" />
      <header className="bar">
        <Link className="home" href="/" aria-label="Back to title screen" onClick={() => sfx("select")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/brand/logo-comic-arena.png" alt="" />
        </Link>
        <span className="round"><span className="m">{is1v1 ? "1V1" : "PARTY"} · </span>{code}{stage !== "lobby" ? (strip4 ? " · 4-PANEL" : ` · R${round}/2`) : ""}</span>
        <span className="phase inked">{label}</span>
        {stage === "lobby" && <StylePill styleId={view.styleId} />}
        {me && <span className="score"><b>{me.name} {me.score}</b>{is1v1 && opponent && <i>{opponent.name} {opponent.score}</i>}</span>}
        {stage === "draw" && (
          <span className={`clock${clockCls}`} role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
            <span className="t">{Math.floor(Math.ceil(left) / 60)}:{String(Math.ceil(left) % 60).padStart(2, "0")}</span>
            <i className="pie" style={{ "--p": ((left / DRAW_SECONDS) * 100).toFixed(2) } as React.CSSProperties} />
          </span>
        )}
        <Link className="navlink" href="/gallery" onClick={() => sfx("select")}>GALLERY</Link>
        <SoundControls />
        <SoundControls compact />
      </header>
      {note && <p className="roomnote" role="alert">{note}</p>}
      {showSlam && view.blackCard && <Slam kind={round === 1 ? "black" : "twist"} text={round === 1 ? view.blackCard.text : card} onDone={endSlam} />}
      {body}
    </main>
  );
}
