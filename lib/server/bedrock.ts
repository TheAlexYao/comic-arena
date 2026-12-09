import "server-only";
import { BedrockRuntimeClient, ConverseCommand, type ContentBlock, type ImageFormat } from "@aws-sdk/client-bedrock-runtime";
import type { ImageRef } from "@/lib/server/gemini";

// Amazon Bedrock is the Comedy Brain's last resort when both Gemini text models fail (see comedy.ts).
// The Amplify `bedrock` integration pins the model and injects BEDROCK_MODEL_ID / BEDROCK_REGION;
// AI_MODEL_ID is a manual override for unpinned setups.
export const BEDROCK_MODEL = process.env.BEDROCK_MODEL_ID || process.env.AI_MODEL_ID || "us.amazon.nova-2-lite-v1:0";
let client: BedrockRuntimeClient | undefined;
const bedrock = () => (client ??= new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION || process.env.AWS_REGION || "us-east-1" }));

/** One piece of a Comedy Brain request: words, or a picture (a rendered panel or the player's sketch). */
export type BrainPart = { text: string } | { image: ImageRef };

const imageFormat = (type: string): ImageFormat => (type.includes("jpeg") || type.includes("jpg") ? "jpeg" : type.includes("webp") ? "webp" : "png");
const block = (p: BrainPart): ContentBlock =>
  "text" in p ? { text: p.text } : { image: { format: imageFormat(p.image.type), source: { bytes: new Uint8Array(p.image.body) } } };

/** Ask the pinned Bedrock model one question and return its raw text reply. */
export async function bedrockText(system: string, parts: BrainPart[], timeoutMs: number, maxTokens: number): Promise<string> {
  const out = await bedrock().send(
    new ConverseCommand({
      modelId: BEDROCK_MODEL,
      system: [{ text: system }],
      messages: [{ role: "user", content: parts.map(block) }],
      inferenceConfig: { maxTokens, temperature: 0.8 },
    }),
    { abortSignal: AbortSignal.timeout(timeoutMs) },
  );
  return (out.output?.message?.content ?? []).map((b) => b.text ?? "").join("").trim();
}
