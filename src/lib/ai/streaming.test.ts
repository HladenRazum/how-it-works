import { describe, expect, it } from "vitest";
import type { ExpandEvent, TreeEvent } from "@/lib/ai/events";
import { MockProvider } from "@/lib/ai/providers/mock";
import { streamExpand, streamExplain, streamTree } from "@/lib/ai/streaming";
import type { ModelProvider, StructuredResponse } from "@/lib/ai/types";
import { Tree } from "@/lib/schema/node";
import { addChild, createTreeFromRoot, nodeContext } from "@/lib/tree";

async function collect<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

/** A provider that streams a fixed text in small chunks. */
function scripted(text: string, chunk = 7): ModelProvider {
  return {
    id: "scripted",
    model: "scripted-1",
    generateStructured: () => Promise.reject(new Error("not used")),
    async *streamStructured(): AsyncGenerator<string, StructuredResponse, void> {
      for (let i = 0; i < text.length; i += chunk) yield text.slice(i, i + chunk);
      return { json: JSON.parse(text), usage: { inputTokens: 0, outputTokens: 0 }, latencyMs: 0, model: "scripted-1" };
    },
  };
}

const child = (title: string) => ({
  title,
  node_type: "component",
  relationship: { type: "consists_of", label: "includes" },
  summary: `${title} summary`,
  explanation: "e",
  analogy: "",
  examples: [],
  inputs: [],
  outputs: [],
});

describe("streamTree", () => {
  it("sends the root, previews, then validated children, and builds a valid tree", async () => {
    const events = await collect(streamTree(new MockProvider({ chunkSize: 5 }), { topic: "How does DNS work?", level: "grown_up" }));
    const types = events.map((e) => e.type);
    expect(types).toContain("root_partial");
    expect(types.indexOf("root")).toBeLessThan(types.indexOf("child_preview"));
    expect(types.at(-1)).toBe("done");
    // Each child's preview comes before the child itself.
    for (let i = 0; i < 4; i++) {
      const p = events.findIndex((e) => e.type === "child_preview" && e.index === i);
      const c = events.findIndex((e) => e.type === "child" && e.index === i);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(c);
    }
    const rootEvent = events.find((e) => e.type === "root") as Extract<TreeEvent, { type: "root" }>;
    const tree = createTreeFromRoot("How does DNS work?", "grown_up", rootEvent.root, rootEvent.metadata);
    for (const e of events) if (e.type === "child") addChild(tree, tree.root_id, e.node, rootEvent.metadata);
    expect(Tree.safeParse(tree).success).toBe(true);
    expect(tree.nodes[tree.root_id].children).toHaveLength(4);
  });

  it("drops an invalid child without failing the rest", async () => {
    const bad = { ...child("Bad"), node_type: "spaceship" };
    const text = JSON.stringify({ strategy: "s", root: child("Root"), children: [child("A"), bad, child("C")] });
    const events = await collect(streamTree(scripted(text), { topic: "t", level: "expert" }));
    expect(events.filter((e) => e.type === "child").map((e) => (e as { index: number }).index)).toEqual([0, 2]);
    expect(events.some((e) => e.type === "child_invalid" && e.index === 1)).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: "done", childCount: 2 });
  });

  it("reports a cancelled stream as aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const events = await collect(streamTree(new MockProvider(), { topic: "t", level: "expert", signal: controller.signal }));
    expect(events.at(-1)).toMatchObject({ type: "error", kind: "aborted" });
  });
});

describe("streamExpand and streamExplain", () => {
  it("streams an expansion with the requested mode", async () => {
    const provider = new MockProvider({ chunkSize: 11 });
    const rootEvents = await collect(streamTree(provider, { topic: "t", level: "grown_up" }));
    const r = rootEvents.find((e) => e.type === "root") as Extract<TreeEvent, { type: "root" }>;
    const tree = createTreeFromRoot("t", "grown_up", r.root, r.metadata);
    const ctx = nodeContext(tree, tree.root_id, "grown_up");
    const events: ExpandEvent[] = await collect(streamExpand(provider, { context: ctx, level: "grown_up", mode: "mechanism" }));
    expect(events[0]).toMatchObject({ type: "mode", mode: "mechanism" });
    expect(events.filter((e) => e.type === "child")).toHaveLength(3);
    expect(events.at(-1)).toMatchObject({ type: "done", mode: "mechanism", childCount: 3 });

    const explain = await collect(streamExplain(provider, { context: ctx, level: "like_im_5", style: "default" }));
    expect(explain.some((e) => e.type === "partial")).toBe(true);
    expect(explain.at(-1)).toMatchObject({ type: "done" });
  });
});
