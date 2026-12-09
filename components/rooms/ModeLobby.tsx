"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { music, sfx } from "@/lib/client/audio";
import { post, rememberName, savedName, saveToken } from "@/lib/client/rooms";
import { PACK_SLUG } from "@/lib/packs";
import { cleanCode, cleanName, NAME_MAX, ROOM_CODE } from "@/lib/rooms";
import { cleanStyle, type StyleId } from "@/lib/styles";
import SiteNav from "../SiteNav";
import SoundControls from "../SoundControls";
import StylePicker from "../StylePicker";
import "./rooms.css";

// The /1v1 and /party entry screens: no login wall, just a pre-filled comic alias and three big buttons.

type Kind = "1v1" | "party";

const COPY: Record<Kind, { title: string; lede: string }> = {
  "1v1": { title: "1V1 DUEL", lede: "Same card, two artists, one blind Critic. One round, one 4-panel comic." },
  party: { title: "PARTY MODE", lede: "The TV is the stage, phones are the controllers. 3 to 6 friends draw, then vote for the funniest 4-panel comic." },
};

export default function ModeLobby({ kind }: { kind: Kind }) {
  const router = useRouter();
  const [name, setName] = useState(savedName); // client-only screen, so localStorage is readable here
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // ?style= and ?pack= (from a pack page's HOST PARTY / 1V1 DUEL) preset the new room's Style Cartridge and deck.
  const [params] = useState(() => new URLSearchParams(window.location.search));
  const [styleId, setStyleId] = useState<StyleId>(() => cleanStyle(params.get("style")));
  const packParam = params.get("pack");
  const [pack, setPack] = useState<{ slug: string; title: string } | null>(null);

  useEffect(() => {
    music.use("sketch");
  }, []);

  useEffect(() => {
    if (!packParam || !PACK_SLUG.test(packParam)) return;
    let stop = false;
    fetch(`/api/packs/${packParam}`)
      .then(async (res) => (res.ok ? ((await res.json()) as { pack: { slug: string; title: string } }).pack : null))
      .catch(() => null)
      .then((p) => !stop && setPack(p ? { slug: p.slug, title: p.title } : null));
    return () => {
      stop = true;
    };
  }, [packParam]);

  const extras = { styleId, ...(pack ? { pack: pack.slug } : {}) };

  const nick = cleanName(name);

  const run = async (what: string, fn: () => Promise<void>) => {
    if (busy) return;
    if (what !== "host" && !nick) return setError("Pick a nickname first.");
    setBusy(what);
    setError(null);
    sfx("select");
    try {
      if (nick) rememberName(nick);
      await fn();
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const open = (kindOf: "1v1" | "quick") =>
    run(kindOf, async () => {
      const out = await post<{ code: string; token: string }>("/api/rooms", { kind: kindOf, name: nick, ...extras });
      saveToken(out.code, "player", out.token);
      router.push(`/room/${out.code}`);
    });

  const host = () =>
    run("host", async () => {
      const out = await post<{ code: string; token: string }>("/api/rooms", { kind: "party", ...extras });
      saveToken(out.code, "host", out.token);
      router.push(`/room/${out.code}/host`);
    });

  const join = () =>
    run("join", async () => {
      if (!ROOM_CODE.test(code)) throw new Error("Room codes are 4 letters.");
      const out = await post<{ token: string }>(`/api/rooms/${code}/join`, { name: nick });
      saveToken(code, "player", out.token);
      router.push(`/room/${code}`);
    });

  const c = COPY[kind];
  return (
    <main className="modelobby">
      <header className="mlbar">
        <Link className="home" href="/" aria-label="Back to title screen" onClick={() => sfx("select")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" />
        </Link>
        <SiteNav className="mlnav" />
      </header>
      <section className="mlcard">
        <h1 className="inked">{c.title}</h1>
        <p className="lede">{c.lede}</p>
        {pack && (
          <p className="packbadge">
            <b>EXPANSION PACK</b> {pack.title}
            <Link href={`/${kind === "1v1" ? "1v1" : "party"}${styleId !== "modern" ? `?style=${styleId}` : ""}`} onClick={() => setPack(null)}>use core deck</Link>
          </p>
        )}
        <StylePicker value={styleId} onChange={setStyleId} className="mlstyle" />
        <label className="nick">
          <span>YOUR COMIC NAME</span>
          <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value.toUpperCase())} onFocus={(e) => e.target.select()} aria-label="Nickname" />
        </label>

        {kind === "1v1" ? (
          <div className="mlactions">
            <button type="button" className="gold big" disabled={Boolean(busy)} onClick={() => void open("quick")}>
              {busy === "quick" ? "FINDING A RIVAL…" : "QUICK MATCH"}
              <small>A human if one is waiting, else an AI Rival in 5s</small>
            </button>
            <button type="button" className="slabbtn dark tall" disabled={Boolean(busy)} onClick={() => void open("1v1")}>
              {busy === "1v1" ? "OPENING…" : "CREATE PRIVATE 1V1"}
              <small>Get a code, a link and a QR for a friend</small>
            </button>
          </div>
        ) : (
          <div className="mlactions">
            <button type="button" className="gold big" disabled={Boolean(busy)} onClick={() => void host()}>
              {busy === "host" ? "SETTING THE STAGE…" : "HOST ON TV / BIG SCREEN"}
              <small>This screen shows the room code, QR and every reveal</small>
            </button>
          </div>
        )}

        <div className="joincode">
          <span className="k">{kind === "1v1" ? "JOIN BY CODE" : "JOIN A PARTY"}</span>
          <div className="row">
            <input value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="ABCD" maxLength={4} aria-label="Room code" autoCapitalize="characters" autoComplete="off" />
            <button type="button" className="slabbtn dark" disabled={Boolean(busy) || code.length !== 4} onClick={() => void join()}>{busy === "join" ? "JOINING…" : "JOIN"}</button>
          </div>
        </div>
        {error && <p className="err" role="alert">{error}</p>}
      </section>
      <SoundControls />
    </main>
  );
}
