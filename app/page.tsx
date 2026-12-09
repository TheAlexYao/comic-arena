import TitleScreen from "@/components/TitleScreen";
import { COMIC_ID, showcaseComicId } from "@/lib/server/comics";

// Read the newest finished comic on every visit, so "Read a finished comic" always opens a real one.
export const dynamic = "force-dynamic";

/** The newest finished 4-panel comic's page, or the gallery when there is none or the database is slow or down. */
async function readComicHref(): Promise<string> {
  try {
    const id = await Promise.race([showcaseComicId(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))]);
    return id && COMIC_ID.test(id) ? `/comic/${id}` : "/gallery";
  } catch (e) {
    console.warn("[title] showcase comic read failed:", (e as Error).message);
    return "/gallery";
  }
}

export default async function Home() {
  return <TitleScreen comicHref={await readComicHref()} />;
}
