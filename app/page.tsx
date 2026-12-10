import TitleScreen from "@/components/TitleScreen";
import { COMIC_ID, showcaseComicId } from "@/lib/server/comics";

// Read the newest finished comic on every visit, so "Read a finished comic" always opens a real one.
export const dynamic = "force-dynamic";

/** How long the featured-comic query may run; Postgres cancels it after this (SET LOCAL statement_timeout). */
const QUERY_MS = 1500;
/**
 * Outer guard for the part Postgres cannot time out: waiting for a pool connection or the relay sign-in. The query
 * itself is already bounded by QUERY_MS on the server, so when this fires the connection still comes back to the pool.
 */
const PAGE_MS = 2000;

/** The newest finished 4-panel comic's page, or the gallery when there is none or the database is slow or down. */
async function readComicHref(): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const read = showcaseComicId(QUERY_MS);
    read.catch(() => {}); // a late failure after the guard fired is already handled below
    const id = await Promise.race([read, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), PAGE_MS)))]);
    return id && COMIC_ID.test(id) ? `/comic/${id}` : "/gallery";
  } catch (e) {
    console.warn("[title] showcase comic read failed:", (e as Error).message);
    return "/gallery";
  } finally {
    clearTimeout(timer);
  }
}

export default async function Home() {
  return <TitleScreen comicHref={await readComicHref()} />;
}
