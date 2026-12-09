import "server-only";
import { ROOM_CODE } from "@/lib/rooms";
import { hasDb } from "@/lib/server/db";
import { RoomError } from "@/lib/server/rooms";

// Shared plumbing for the /api/rooms routes: the token header, the room code check and error answers.

export const tokenOf = (req: Request) => req.headers.get("x-room-token");

export const fail = (message: string, status = 400) => Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });

/** Run a room handler: 503 without the backend, 400 for a malformed code, RoomError as its own status, anything else as 500. */
export async function roomRoute(code: string | null, fn: () => Promise<Response>): Promise<Response> {
  if (!hasDb()) return fail("Multiplayer needs the Amplify backend database, which this server does not have.", 503);
  if (code !== null && !ROOM_CODE.test(code)) return fail("That is not a room code.", 400);
  try {
    return await fn();
  } catch (e) {
    if (e instanceof RoomError) return fail(e.message, e.status);
    console.error("[rooms] failed:", (e as Error).message);
    return fail("The press room tripped over a cable. Try again.", 500);
  }
}

/** Stream spaces every few seconds while `work` runs, so Amplify's ~25s idle gateway cutoff never fires, then the JSON. */
export function keepalive(work: () => Promise<unknown>, onError: (e: unknown) => unknown): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      const write = (s: string) => {
        try {
          c.enqueue(enc.encode(s));
        } catch {} // the client left; the work still finishes and is saved
      };
      write(" ");
      const beat = setInterval(() => write(" "), 4_000);
      try {
        write(JSON.stringify(await work()));
      } catch (e) {
        write(JSON.stringify(onError(e)));
      } finally {
        clearInterval(beat);
        try {
          c.close();
        } catch {}
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
