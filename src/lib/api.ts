import { z } from "zod";
import { EXPLANATION_STYLES } from "@/lib/ai/prompts";
import { providerFromEnv } from "@/lib/ai/providers";
import { ndjsonResponse } from "@/lib/ai/streaming";
import type { ModelProvider } from "@/lib/ai/types";
import { withUsage } from "@/lib/ai/usage";
import { LearningLevel, RequestedMode } from "@/lib/schema/node";

/** Request bodies of the streaming API routes, checked on the server. */

const text = (max: number) => z.string().max(max);

export const NodeContextInput = z.object({
  rootTopic: text(300).min(1),
  rootSummary: text(1000),
  ancestors: z.array(z.object({ title: text(120), summary: text(1000) })).max(40),
  node: z.object({ title: text(120).min(1), summary: text(1000), explanation: text(8000) }),
  siblings: z.array(text(120)).max(30),
  existingChildren: z.array(text(120)).max(30),
  objective: text(500).optional(),
});

export const TreeRequest = z.object({
  topic: text(300).trim().min(1),
  level: LearningLevel,
  objective: text(500).optional(),
});

export const ExpandRequest = z.object({
  context: NodeContextInput,
  level: LearningLevel,
  mode: RequestedMode.default("auto"),
});

export const ExplainRequest = z.object({
  context: NodeContextInput,
  level: LearningLevel,
  style: z.enum(EXPLANATION_STYLES).default("default"),
});

/** Parses a JSON body, or returns a 400 response. */
export async function readBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: Response }> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return { ok: false, response: Response.json({ error: "Body must be JSON" }, { status: 400 }) };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      response: Response.json({ error: "Invalid request", issues: parsed.error.issues }, { status: 400 }),
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * Streams events from the app's provider. If the provider cannot be set up
 * (for example, HIW_PROVIDER names one whose key is missing), the stream
 * carries a readable error instead of failing with a bare 500.
 */
export function streamWithProvider(run: (provider: ModelProvider) => AsyncGenerator<unknown>): Response {
  let provider: ModelProvider;
  try {
    provider = providerFromEnv();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api] could not set up the model provider:", message);
    return ndjsonResponse(
      (async function* () {
        yield { type: "error", kind: "config", message: `The server's model provider is not set up: ${message}` };
      })(),
    );
  }
  const showUsage = process.env.NODE_ENV === "development";
  return ndjsonResponse(showUsage ? withUsage(provider, run) : run(provider));
}
