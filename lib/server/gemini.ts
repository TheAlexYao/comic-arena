import "server-only";

// Gemini Nano Banana 3 renders each comic panel. The key stays server-side (Amplify secret GEMINI_API_KEY).
// GEMINI_IMAGE_MODEL overrides the model; GEMINI_IMAGE_FALLBACK_MODEL is tried once if the main model fails.

const MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3";
const FALLBACK = process.env.GEMINI_IMAGE_FALLBACK_MODEL || "gemini-3.1-flash-image";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export interface ImageRef {
  type: string; // mime type
  body: Buffer;
}

export interface RenderedPanel {
  type: string;
  body: Buffer;
  model: string;
  ms: number;
}

async function call(model: string, prompt: string, refs: ImageRef[], timeoutMs: number): Promise<RenderedPanel> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const started = Date.now();
  const res = await fetch(`${ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            ...refs.map((r) => ({ inline_data: { mime_type: r.type, data: r.body.toString("base64") } })),
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ["IMAGE", "TEXT"],
        imageConfig: { aspectRatio: "4:3", imageSize: "1K" },
        thinkingConfig: { thinkingBudget: 256 },
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${model} HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] }; finishReason?: string }[];
  };
  const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part?.inlineData) throw new Error(`Gemini ${model} returned no image (${json.candidates?.[0]?.finishReason ?? "no candidate"})`);
  return { type: part.inlineData.mimeType, body: Buffer.from(part.inlineData.data, "base64"), model, ms: Date.now() - started };
}

export async function renderPanel(prompt: string, refs: ImageRef[] = []): Promise<RenderedPanel> {
  try {
    return await call(MODEL, prompt, refs, 30_000);
  } catch (first) {
    console.warn("[gemini] primary model failed, trying fallback:", (first as Error).message);
    return call(FALLBACK, prompt, refs, 12_000);
  }
}
