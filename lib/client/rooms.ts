"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { randomAlias } from "@/lib/aliases";
import { POLL_MS, type RoomView } from "@/lib/rooms";

// Browser side of 1V1 and Party Mode: the room token kept on this device, the API calls and the 1.5-second poll.
// The token is the only proof of who a player is; the server stores just its SHA-256.

const KEY = (code: string, role: "player" | "host") => `ca:${role}:${code}`;

export function saveToken(code: string, role: "player" | "host", token: string) {
  try {
    localStorage.setItem(KEY(code, role), token);
  } catch {}
}

export function loadToken(code: string, role: "player" | "host"): string | null {
  try {
    return localStorage.getItem(KEY(code, role));
  } catch {
    return null;
  }
}

/** The last nickname used on this device, or a fresh comic alias. */
export function savedName(): string {
  try {
    return localStorage.getItem("ca:name") || randomAlias();
  } catch {
    return randomAlias();
  }
}

export function rememberName(name: string) {
  try {
    localStorage.setItem("ca:name", name);
  } catch {}
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

/** POST JSON and return the body, throwing the server's `error` text when it fails. */
export async function post<T = Record<string, unknown>>(url: string, body: unknown, token?: string | null): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "x-room-token": token } : {}) },
    body: JSON.stringify(body),
  });
  const json = await readJson(res);
  // Render and publish stream back as 200 and report a late failure as `{ error }`, so check both.
  if (!res.ok || typeof json.error === "string") {
    const err = new Error(typeof json.error === "string" ? json.error : "The press room is not answering. Try again.");
    // `capped`: the site's daily comic budget is spent (HTTP 429, or a streamed `{ error, capped }`).
    throw Object.assign(err, { status: res.status, capped: json.capped === true || res.status === 429 });
  }
  return json as T;
}

export const roomAction = (code: string, token: string | null, body: Record<string, unknown>) => post(`/api/rooms/${code}/action`, body, token);

/**
 * Poll the room every 1.5 seconds. `now()` is the server's clock (corrected for this device's drift), so every
 * screen in the room counts down the same deadline.
 */
export function useRoom(code: string, token: string | null) {
  const [view, setView] = useState<RoomView | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const offset = useRef(0);
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    if (!token) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      clearTimeout(timer);
      try {
        const res = await fetch(`/api/rooms/${code}`, { headers: { "x-room-token": token }, cache: "no-store" });
        const json = await readJson(res);
        if (stop) return;
        if (res.ok) {
          const v = json as unknown as RoomView;
          offset.current = v.serverNow - Date.now();
          setView(v);
          setError(null);
        } else if (res.status === 401 || res.status === 404 || res.status === 503) {
          setError({ status: res.status, message: typeof json.error === "string" ? json.error : "You are not in this room." });
        }
      } catch {} // a dropped poll just waits for the next one
      if (!stop) timer = setTimeout(poll, POLL_MS);
    };
    kick.current = () => void poll();
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [code, token]);

  const now = useCallback(() => Date.now() + offset.current, []);
  const refresh = useCallback(() => kick.current(), []);
  return { view, error, now, refresh };
}

/** Seconds left until `deadline` (server time), ticking 10 times a second. */
export function useCountdown(deadline: number | null, now: () => number): number {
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

/**
 * Keep calling a lease-guarded step (render or publish) while the room sits in it. The server lets exactly one
 * call do the work; the rest answer `{ busy }` at once, and a stuck lease is taken over after it runs out.
 */
export function usePress(code: string, token: string | null, kind: "render" | "publish", active: boolean, onDone: () => void): string | null {
  const done = useRef(onDone);
  // The server's message when the site's daily comic budget is spent; the room keeps checking back slowly.
  const [capped, setCapped] = useState<string | null>(null);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  useEffect(() => {
    if (!active || !token) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = async () => {
      let wait = 9_000;
      try {
        const out = await post<{ result?: string; busy?: boolean }>(`/api/rooms/${code}/${kind}`, {}, token);
        if (!stop) setCapped(null);
        if (!stop && out.result) done.current();
      } catch (e) {
        if (!stop && (e as { capped?: boolean }).capped) {
          setCapped((e as Error).message);
          wait = 60_000;
        }
      }
      if (!stop) timer = setTimeout(go, wait);
    };
    void go();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [active, code, token, kind]);
  return active ? capped : null;
}
