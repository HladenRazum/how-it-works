import { describe, expect, it } from "vitest";
import { toStrictJsonSchema } from "@/lib/ai/json-schema";
import { MockProvider } from "@/lib/ai/providers/mock";
import type { ModelProvider } from "@/lib/ai/types";
import { expandNode, generateTree, ValidationError } from "@/lib/ai/operations";
import { Expansion, ExpansionWire, RootGeneration, RootGenerationWire, Tree } from "@/lib/schema/node";
import { addChildren, createTree, nodeContext } from "@/lib/tree";

const node = (title: string) => ({
  title,
  node_type: "component",
  relationship: { type: "consists_of", label: "includes" },
  summary: "s",
  explanation: "e",
  analogy: "",
  examples: [],
  inputs: [],
  outputs: [],
});

describe("schemas", () => {
  it("enforces child counts on roots and expansions", () => {
    const root = { strategy: "x", root: node("Root"), children: [node("a"), node("b")] };
    expect(RootGenerationWire.safeParse(root).success).toBe(true);
    expect(RootGeneration.safeParse(root).success).toBe(false);
    const exp = { mode: "mechanism", mode_reason: "x", children: [1, 2, 3, 4, 5].map((i) => node(`c${i}`)) };
    expect(Expansion.safeParse(exp).success).toBe(false);
  });

  it("produces a closed JSON schema with every property required", () => {
    const schema = toStrictJsonSchema(ExpansionWire) as {
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, unknown>;
    };
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required.sort()).toEqual(Object.keys(schema.properties).sort());
    expect(JSON.stringify(schema)).not.toMatch(/minItems|maxLength|format/);
  });
});

describe("tree building", () => {
  it("builds a valid tree from generations and expansions", async () => {
    const provider = new MockProvider();
    const root = await generateTree(provider, { topic: "How does DNS work?", level: "grown_up" });
    const tree = createTree("How does DNS work?", "grown_up", root.data, root.metadata);
    const firstChild = tree.nodes[tree.root_id].children[0];
    const ctx = nodeContext(tree, firstChild, "grown_up");
    expect(ctx.ancestors).toHaveLength(1);
    expect(ctx.siblings).toHaveLength(3);
    const exp = await expandNode(provider, { context: ctx, level: "grown_up", mode: "auto" });
    const ids = addChildren(tree, firstChild, exp.data, exp.metadata);
    expect(ids).toHaveLength(3);
    expect(tree.nodes[ids[0]].depth_level).toBe(2);
    expect(Tree.safeParse(tree).success).toBe(true);
  });

  it("detects broken parent links", async () => {
    const provider = new MockProvider();
    const root = await generateTree(provider, { topic: "t", level: "expert" });
    const tree = createTree("t", "expert", root.data, root.metadata);
    tree.nodes[tree.root_id].children.pop();
    expect(Tree.safeParse(tree).success).toBe(false);
  });

  it("rejects an expansion whose mode differs from the requested one", async () => {
    const mock = new MockProvider();
    const provider: ModelProvider = {
      id: "stub",
      model: "stub",
      generateStructured: async (req) => {
        const res = await mock.generateStructured(req);
        return { ...res, json: { ...(res.json as object), mode: "sub_parts" } };
      },
      streamStructured: (req) => mock.streamStructured(req),
    };
    const root = await generateTree(provider, { topic: "t", level: "grown_up" });
    const tree = createTree("t", "grown_up", root.data, root.metadata);
    const ctx = nodeContext(tree, tree.nodes[tree.root_id].children[0], "grown_up");
    await expect(
      expandNode(provider, { context: ctx, level: "grown_up", mode: "mechanism" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("mock honours a requested mode", async () => {
    const provider = new MockProvider();
    const root = await generateTree(provider, { topic: "t", level: "grown_up" });
    const tree = createTree("t", "grown_up", root.data, root.metadata);
    const ctx = nodeContext(tree, tree.nodes[tree.root_id].children[0], "grown_up");
    const exp = await expandNode(provider, { context: ctx, level: "grown_up", mode: "mechanism" });
    expect(exp.data.mode).toBe("mechanism");
  });
});
