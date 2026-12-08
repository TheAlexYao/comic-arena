import { getObject, MEDIA_KEY } from "@/lib/server/storage";

// Serves rendered comic panels from the private S3 bucket. Only panel keys are
// readable; round records and anything else in the bucket stay private.
export async function GET(_req: Request, ctx: RouteContext<"/api/media/[...key]">) {
  const { key: parts } = await ctx.params;
  const key = parts.join("/");
  if (!MEDIA_KEY.test(key)) return new Response("Not found", { status: 404 });
  const obj = await getObject(key);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(obj.body), {
    headers: {
      "content-type": obj.type,
      "content-length": String(obj.body.length),
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
