import "server-only";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Rendered panels, round records and published comics live in the Amplify-connected S3 bucket
// (BUCKET_NAME / BUCKET_REGION come from the `s3` integration). With no bucket (a fresh local clone),
// everything falls back to memory and data URLs so the game still plays end to end.

const Bucket = process.env.BUCKET_NAME;
let client: S3Client | undefined;
const s3 = () => (client ??= new S3Client({ region: process.env.BUCKET_REGION || process.env.AWS_REGION || "us-east-1" }));

// One store per server process, kept on globalThis: in `next dev` route handlers and Server Components can load
// separate copies of this module, and a per-module Map made /comic/<id> 404 right after a local publish.
const memory = ((globalThis as { __comicArenaMem?: Map<string, { body: Buffer; type: string }> }).__comicArenaMem ??= new Map());

export const hasBucket = () => Boolean(Bucket);

/**
 * Keys the media route is allowed to serve: Quick Play, AI Arena and room panels and 4-panel strips, plus each
 * strip's `-t` preview. Sketches and records stay private.
 */
export const MEDIA_KEY = /^panels\/(?:[a-z0-9-]{8,40}\/r[12]-(a|b)(-[a-f0-9]{8})?|room-[a-z]{4}-[a-z0-9]{8}\/r[12]-[a-f0-9]{8}-[a-f0-9]{8})(-t)?\.(png|jpg|webp)$/;
/** Where a room player's raw sketch is kept until its panel renders (never served to browsers). */
export const SKETCH_KEY = /^sketches\/room-[a-z]{4}-[a-z0-9]{8}\/r[12]-[a-f0-9]{8}-[a-f0-9]{8}\.(png|jpg|webp)$/;

export async function putObject(key: string, body: Buffer, type: string): Promise<void> {
  if (!Bucket) {
    memory.set(key, { body, type });
    return;
  }
  await s3().send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: type, CacheControl: "public, max-age=31536000, immutable" }));
}

export async function getObject(key: string): Promise<{ body: Buffer; type: string } | null> {
  if (!Bucket) return memory.get(key) ?? null;
  try {
    const out = await s3().send(new GetObjectCommand({ Bucket, Key: key }));
    const bytes = await out.Body?.transformToByteArray();
    if (!bytes) return null;
    return { body: Buffer.from(bytes), type: out.ContentType || "application/octet-stream" };
  } catch (e) {
    const name = (e as { name?: string }).name;
    if (name === "NoSuchKey" || name === "NotFound") return null;
    throw e;
  }
}

/** Store a media file and return the URL the browser uses for it. */
export async function putMedia(key: string, body: Buffer, type: string): Promise<string> {
  await putObject(key, body, type);
  return Bucket ? `/api/media/${key}` : `data:${type};base64,${body.toString("base64")}`;
}

export async function putJson(key: string, value: unknown): Promise<void> {
  await putObject(key, Buffer.from(JSON.stringify(value)), "application/json");
}

/** Write a JSON record only if nothing is stored under `key` yet (S3 conditional write). False when one already was. */
export async function putJsonOnce(key: string, value: unknown): Promise<boolean> {
  const body = Buffer.from(JSON.stringify(value));
  if (!Bucket) {
    if (memory.has(key)) return false;
    memory.set(key, { body, type: "application/json" });
    return true;
  }
  try {
    await s3().send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: "application/json", IfNoneMatch: "*" }));
    return true;
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    // Only 412 proves an object is already there; a 409 (a racing write or delete) is thrown so the caller retries.
    if (status === 412 || (e as { name?: string }).name === "PreconditionFailed") return false;
    throw e;
  }
}

export async function getJson<T>(key: string): Promise<T | null> {
  const obj = await getObject(key);
  return obj ? (JSON.parse(obj.body.toString("utf8")) as T) : null;
}

/** Read a media file back from the URL putMedia returned (used to feed Canon Panel 1 into Round 2). */
export async function readMediaUrl(url: string): Promise<{ body: Buffer; type: string } | null> {
  if (url.startsWith("data:")) {
    const m = /^data:([^;]+);base64,(.*)$/.exec(url);
    return m ? { type: m[1], body: Buffer.from(m[2], "base64") } : null;
  }
  const key = url.replace(/^\/api\/media\//, "");
  return MEDIA_KEY.test(key) ? getObject(key) : null;
}
