import { describe, expect, it } from "vitest";
import { MockProvider } from "@/lib/ai/providers/mock";
import { streamTree } from "@/lib/ai/streaming";
import type { ModelProvider } from "@/lib/ai/types";
import { withUsage } from "@/lib/ai/usage";

async function eventsFrom(provider: ModelProvider) {
  const events = [];
  for await (const e of withUsage(provider, (p) => streamTree(p, { topic: "t", level: "grown_up" }))) events.push(e);
  return events;
}

/** Answers with fixed JSON, as a model with a known price: $4 in and $20 out per million tokens. */
const fixedReply = (json: unknown): ModelProvider => ({
  id: "anthropic",
  model: "claude-opus-5-5",
  generateStructured: () => Promise.reject(new Error("not used")),
  async *streamStructured() {
    yield JSON.stringify(json);
    return { json, usage: { inputTokens: 1000, outputTokens: 2000 }, latencyMs: 0, model: "x" };
  },
});

describe("withUsage", () => {
  it("reports usage once, before the final event", async () => {
    const types = (await eventsFrom(new MockProvider())).map((e) => e.type);
    expect(types.filter((t) => t === "usage")).toHaveLength(1);
    expect(types.indexOf("usage")).toBeLessThan(types.indexOf("done"));
  });

  it("still reports tokens and cost when the reply is invalid, because it was paid for", async () => {
    const events = await eventsFrom(fixedReply({ nonsense: true }));
    expect(events).toEqual([
      { type: "usage", inputTokens: 1000, outputTokens: 2000, costUsd: 0.044 },
      expect.objectContaining({ type: "error" }),
    ]);
  });

  it("reports an unknown cost as null instead of guessing", async () => {
    const events = await eventsFrom({ ...fixedReply({}), model: "brand-new-model" });
    expect(events[0]).toMatchObject({ type: "usage", costUsd: null });
  });
});
