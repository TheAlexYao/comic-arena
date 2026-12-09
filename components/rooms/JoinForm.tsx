"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sfx } from "@/lib/client/audio";
import { loadToken, post, rememberName, savedName, saveToken } from "@/lib/client/rooms";
import { cleanCode, cleanName, NAME_MAX, ROOM_CODE } from "@/lib/rooms";
import "./rooms.css";

// The portrait phone join screen. A QR scan lands on /join/<code> with the code filled in; one tap joins.

export default function JoinForm({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const [code, setCode] = useState(cleanCode(initialCode));
  const [name, setName] = useState(savedName); // client-only screen, so localStorage is readable here
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ code: string; mode: string; joinable: boolean; players: number } | null>(null);
  const room = info?.code === code ? info : null;

  // Already in this room on this device: straight back in. Otherwise show what the room is.
  useEffect(() => {
    if (!ROOM_CODE.test(code)) return;
    if (loadToken(code, "player")) return router.replace(`/room/${code}`);
    let live = true;
    fetch(`/api/rooms/${code}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => live && setInfo(typeof j.mode === "string" ? { code, mode: j.mode, joinable: Boolean(j.joinable), players: Number(j.players) || 0 } : null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [code, router]);

  const join = async () => {
    const nick = cleanName(name);
    if (!ROOM_CODE.test(code)) return setError("Room codes are 4 letters.");
    if (!nick) return setError("Pick a nickname first.");
    setBusy(true);
    setError(null);
    sfx("select");
    try {
      rememberName(nick);
      const out = await post<{ token: string }>(`/api/rooms/${code}/join`, { name: nick });
      saveToken(code, "player", out.token);
      router.push(`/room/${code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="joinscreen">
      <Link className="home" href="/" aria-label="Comic Arena title screen">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" />
      </Link>
      <form className="mlcard" onSubmit={(e) => { e.preventDefault(); void join(); }}>
        <h1 className="inked">JOIN THE ROOM</h1>
        <label className="nick code">
          <span>ROOM CODE</span>
          <input value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="ABCD" maxLength={4} autoCapitalize="characters" autoComplete="off" aria-label="Room code" />
        </label>
        {room && (
          <p className="roominfo">
            {room.mode === "party" ? "PARTY MODE" : "1V1 DUEL"} · {room.players} in the room{room.joinable ? "" : " · ALREADY STARTED"}
          </p>
        )}
        <label className="nick">
          <span>YOUR COMIC NAME</span>
          <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value.toUpperCase())} onFocus={(e) => e.target.select()} aria-label="Nickname" />
        </label>
        <button type="submit" className="gold big" disabled={busy || code.length !== 4 || room?.joinable === false}>{busy ? "JOINING…" : "JOIN!"}</button>
        {error && <p className="err" role="alert">{error}</p>}
      </form>
    </main>
  );
}
