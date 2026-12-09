import { publishComic, QUICK_MATCH_ID } from "@/lib/server/comics";

// Publish a finished match as a permanent shareable comic (/comic/<id>), built only from the
// round results the server stored, so a client cannot slip other images or scores into a strip.
export const maxDuration = 30;

// Requests for the same match share one publish on this server, so repeated taps do not repeat the Critic call.
const inflight = new Map<string, ReturnType<typeof publishComic>>();
function publishOnce(matchId: string) {
  let job = inflight.get(matchId);
  if (!job) {
    job = publishComic(matchId).finally(() => inflight.delete(matchId));
    inflight.set(matchId, job);
  }
  return job;
}

export async function POST(req: Request) {
  const { matchId } = (await req.json().catch(() => ({}))) as { matchId?: string };
  if (!matchId || !QUICK_MATCH_ID.test(matchId)) return Response.json({ error: "Missing match id." }, { status: 400 });
  const comic = await publishOnce(matchId).catch((e: unknown) => {
    console.error(`[comic] ${matchId} publish failed:`, (e as Error).message);
    return undefined;
  });
  if (comic === undefined) return Response.json({ error: "The comic would not print. Try again." }, { status: 503 });
  if (!comic) return Response.json({ error: "The showdown must finish before the comic can be published." }, { status: 409 });
  return Response.json({ id: comic.id, url: `/comic/${comic.id}` });
}
