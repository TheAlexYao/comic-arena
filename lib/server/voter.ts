import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { clientIp } from "@/lib/server/rate-limit";

// One anonymous id per browser, for pack upvotes, AI Arena votes and the live WATCHING count. It lives in an
// httpOnly cookie (scripts on the page cannot read it) and is signed with VOTER_SECRET, so a client cannot invent
// ids of its own; the database only ever sees a SHA-256 of the id. A request with no valid cookie gets a fresh
// one, and `fromCookie` tells the caller whether it already had one (heartbeats and votes require that).

const COOKIE = "ca_voter";
const SHAPE = /^([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{22})$/;

let warned = false;
function secret(): string {
  const s = process.env.VOTER_SECRET;
  if (s && s.length >= 32) return s;
  if (!warned) {
    warned = true;
    console.warn("[voter] VOTER_SECRET is not set; deriving the cookie key from the server's Gemini key");
  }
  return createHash("sha256").update(`comic-arena-voter:${process.env.GEMINI_API_KEY ?? "local-dev"}`).digest("hex");
}

const sign = (id: string) => createHmac("sha256", secret()).update(id).digest("base64url").slice(0, 22);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export interface Voter {
  hash: string; // what the database stores
  fromCookie: boolean; // false: the caller had no valid cookie, so this id is brand new
  setCookie: string | null; // the Set-Cookie header to send when the id is new
}

function readCookie(req: Request): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0 || part.slice(0, i).trim() !== COOKIE) continue;
    const m = SHAPE.exec(part.slice(i + 1).trim());
    if (!m) return null;
    const want = Buffer.from(sign(m[1]));
    const got = Buffer.from(m[2]);
    return want.length === got.length && timingSafeEqual(want, got) ? m[1] : null;
  }
  return null;
}

export function voterOf(req: Request): Voter {
  const existing = readCookie(req);
  if (existing) return { hash: sha(`voter:${existing}`), fromCookie: true, setCookie: null };
  const id = randomBytes(32).toString("base64url");
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  return {
    hash: sha(`voter:${id}`),
    fromCookie: false,
    setCookie: `${COOKIE}=${id}.${sign(id)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
  };
}

/** The IP fallback for a caller with no cookie, as a hash in the same 64-hex shape. */
export const ipHash = (req: Request) => sha(`ip:${clientIp(req)}`);

/** A JSON answer that also hands out the voter cookie when the id is new. */
export function withVoter(voter: Voter, body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("cache-control", "no-store");
  if (voter.setCookie) headers.append("set-cookie", voter.setCookie);
  return Response.json(body, { ...init, headers });
}
