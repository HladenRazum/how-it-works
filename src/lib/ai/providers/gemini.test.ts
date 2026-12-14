import type { GenerateContentResponse, GoogleGenAI } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import { providerFromEnv } from "@/lib/ai/providers";
import { GeminiProvider } from "@/lib/ai/providers/gemini";
import { MockProvider } from "@/lib/ai/providers/mock";
import { streamTree } from "@/lib/ai/streaming";
import { ProviderError } from "@/lib/ai/types";
import { RootGenerationWire } from "@/lib/schema/node";

type Chunk = Partial<GenerateContentResponse>;

/** A fake Gemini client that streams the given chunks. */
function fakeClient(chunks: Chunk[]) {
  const generateContentStream = vi.fn(async () =>
    (async function* () {
      for (const c of chunks) yield { ...c, text: (c as { text?: string }).text } as GenerateContentResponse;
    })(),
  );
  return { client: { models: { generateContentStream } } as unknown as Pick<GoogleGenAI, "models">, generateContentStream };
}

/** Splits a JSON reply into Gemini-like chunks with a final usage chunk. */
function chunksFor(json: unknown, finishReason = "STOP"): Chunk[] {
  const text = JSON.stringify(json);
  const parts: Chunk[] = [];
  for (let i = 0; i < text.length; i += 40) parts.push({ text: text.slice(i, i + 40) } as Chunk);
  parts.push({
    candidates: [{ finishReason }],
    modelVersion: "gemini-3.8-flash-001",
    usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 300, thoughtsTokenCount: 50 },
  } as Chunk);
  return parts;
}

const req = { name: "root_generation", system: "sys", prompt: "Topic: DNS", wireSchema: RootGenerationWire };

describe("GeminiProvider", () => {
  it("sends a JSON schema and streams the reply through the tree pipeline", async () => {
    const mock = await new MockProvider().generateStructured(req);
    const { client, generateContentStream } = fakeClient(chunksFor(mock.json));
    const provider = new GeminiProvider({ client, effort: "low" });
    const events = [];
    for await (const e of streamTree(provider, { topic: "How does DNS work?", level: "grown_up" })) events.push(e);
    expect(events.at(-1)).toMatchObject({ type: "done", childCount: 4 });

    const call = (generateContentStream.mock.calls[0] as unknown as [{ model: string; config: Record<string, unknown> }])[0];
    expect(call.model).toBe("gemini-3.8-flash");
    expect(call.config.responseMimeType).toBe("application/json");
    expect(call.config.responseJsonSchema).toMatchObject({ type: "object", additionalProperties: false });
    expect(call.config.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
  });

  it("reports usage with thinking tokens counted as output", async () => {
    const mock = await new MockProvider().generateStructured(req);
    const { client } = fakeClient(chunksFor(mock.json));
    const res = await new GeminiProvider({ client }).generateStructured(req);
    expect(res.usage).toEqual({ inputTokens: 120, outputTokens: 350 });
    expect(res.model).toBe("gemini-3.8-flash-001");
  });

  it("turns safety stops into refusals and MAX_TOKENS into truncation", async () => {
    const safety = new GeminiProvider({ client: fakeClient(chunksFor({}, "SAFETY")).client });
    await expect(safety.generateStructured(req)).rejects.toMatchObject({ kind: "refusal" });
    const long = new GeminiProvider({ client: fakeClient(chunksFor({}, "MAX_TOKENS")).client });
    await expect(long.generateStructured(req)).rejects.toBeInstanceOf(ProviderError);
    await expect(long.generateStructured(req)).rejects.toMatchObject({ kind: "truncated" });
  });

  it("needs a key, and the app picks it when it is the only key", () => {
    const saved = process.env.GEMINI_API_KEY;
    const savedGoogle = process.env.GOOGLE_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    try {
      expect(() => new GeminiProvider()).toThrow(/GEMINI_API_KEY/);
      process.env.GEMINI_API_KEY = "test-key";
      expect(providerFromEnv({ GEMINI_API_KEY: "test-key" }).id).toBe("gemini");
      expect(providerFromEnv({ HIW_PROVIDER: "gemini:gemini-3.5-flash-lite" }).model).toBe("gemini-3.5-flash-lite");
      expect(providerFromEnv({}).id).toBe("mock");
    } finally {
      if (saved === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = saved;
      if (savedGoogle !== undefined) process.env.GOOGLE_API_KEY = savedGoogle;
    }
  });
});
