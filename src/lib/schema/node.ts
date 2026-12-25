import { z } from "zod";

/**
 * Schemas for knowledge trees (spec sections 3.3, 3.7, 5.2, 7.6).
 *
 * Two layers:
 *  - "Generated" schemas describe what the model returns. They have no ids and
 *    no metadata, and every field is required (optional facts are empty arrays
 *    or empty strings), so the same JSON schema works with the structured-output
 *    modes of every provider.
 *  - "Stored" schemas describe nodes and trees as the app keeps them: stable
 *    UUIDs, parent links, depth, per-level text and generation metadata.
 */

export const LEARNING_LEVELS = ["like_im_5", "grown_up", "expert"] as const;
export const LearningLevel = z.enum(LEARNING_LEVELS);
export type LearningLevel = z.infer<typeof LearningLevel>;

export const LEARNING_LEVEL_LABELS: Record<LearningLevel, string> = {
  like_im_5: "Like I'm 5",
  grown_up: "Grown-up",
  expert: "Expert",
};

export const DECOMPOSITION_MODES = ["sub_parts", "mechanism", "prerequisites"] as const;
export const DecompositionMode = z.enum(DECOMPOSITION_MODES);
export type DecompositionMode = z.infer<typeof DecompositionMode>;

/** What the caller asks for: a specific mode, or "auto" to let the model pick. */
export const RequestedMode = z.enum(["auto", ...DECOMPOSITION_MODES]);
export type RequestedMode = z.infer<typeof RequestedMode>;

export const NODE_TYPES = [
  "system",
  "component",
  "process",
  "stage",
  "mechanism",
  "concept",
  "cause",
  "effect",
  "actor",
  "prerequisite",
] as const;
export const NodeType = z.enum(NODE_TYPES);
export type NodeType = z.infer<typeof NodeType>;

export const RELATIONSHIP_TYPES = [
  "consists_of",
  "contains",
  "produces",
  "converts_into",
  "depends_on",
  "controls",
  "causes",
  "triggers",
  "is_responsible_for",
  "is_step_of",
  "is_prerequisite_for",
  "is_example_of",
  "relates_to",
] as const;
export const RelationshipType = z.enum(RELATIONSHIP_TYPES);
export type RelationshipType = z.infer<typeof RelationshipType>;

export const Relationship = z.object({
  type: RelationshipType,
  /** Short human label shown on the edge, e.g. "compresses air for". */
  label: z.string().min(1).max(60),
});
export type Relationship = z.infer<typeof Relationship>;

/** A small picture made of boxes and arrows. No boxes means no diagram. */
export const Diagram = z.object({
  caption: z.string(),
  boxes: z.array(z.string()),
  /** "from" and "to" are the names of boxes. */
  arrows: z.array(z.object({ from: z.string(), to: z.string(), label: z.string() })),
});
export type Diagram = z.infer<typeof Diagram>;

/**
 * Text and visuals that change with the learning level (spec 3.7). The visuals are optional because
 * trees saved before they existed don't have them; the model is still always asked for them.
 */
export const LevelContent = z.object({
  summary: z.string().min(1).max(400),
  explanation: z.string().min(1),
  analogy: z.string(),
  examples: z.array(z.string()),
  diagram: Diagram.optional(),
  /** What to look up on Wikipedia for a picture. Empty when no picture would help. */
  image_search: z.string().optional(),
});
export type LevelContent = z.infer<typeof LevelContent>;

// ---------------------------------------------------------------------------
// Generated (model output)
// ---------------------------------------------------------------------------

export const GeneratedNode = z.object({
  title: z.string().min(1).max(80),
  node_type: NodeType,
  /** How this node relates to its parent. Ignored on the root. */
  relationship: Relationship,
  summary: LevelContent.shape.summary,
  explanation: LevelContent.shape.explanation,
  analogy: LevelContent.shape.analogy,
  examples: LevelContent.shape.examples,
  diagram: LevelContent.shape.diagram,
  image_search: LevelContent.shape.image_search,
  /** What the concept receives. Empty when it does not apply. */
  inputs: z.array(z.string()),
  /** What the concept produces. Empty when it does not apply. */
  outputs: z.array(z.string()),
});
export type GeneratedNode = z.infer<typeof GeneratedNode>;

export const ROOT_CHILDREN = { min: 3, max: 5 } as const;
export const EXPANSION_CHILDREN = { min: 2, max: 4 } as const;

/**
 * Wire schemas: the shape sent to providers as a JSON schema. Count limits are
 * not part of it (not every provider supports minItems/maxItems), so they are
 * checked afterwards by the strict schemas below.
 */
export const RootGenerationWire = z.object({
  strategy: z.string(),
  root: GeneratedNode,
  children: z.array(GeneratedNode),
});

export const ExpansionWire = z.object({
  mode: DecompositionMode,
  mode_reason: z.string(),
  children: z.array(GeneratedNode),
});

export const ExplanationWire = LevelContent;

export const RootGeneration = RootGenerationWire.extend({
  /** One sentence on why this decomposition strategy fits the topic. */
  strategy: z.string().min(1),
  children: z.array(GeneratedNode).min(ROOT_CHILDREN.min).max(ROOT_CHILDREN.max),
});
export type RootGeneration = z.infer<typeof RootGeneration>;

export const Expansion = ExpansionWire.extend({
  children: z
    .array(GeneratedNode)
    .min(EXPANSION_CHILDREN.min)
    .max(EXPANSION_CHILDREN.max),
});
export type Expansion = z.infer<typeof Expansion>;

export const Explanation = LevelContent;
export type Explanation = z.infer<typeof Explanation>;

// ---------------------------------------------------------------------------
// Stored (app state)
// ---------------------------------------------------------------------------

export const GenerationMetadata = z.object({
  provider: z.string(),
  model: z.string(),
  prompt_version: z.number().int().positive(),
  operation: z.enum(["generate_tree", "expand_node", "explain_node"]),
  requested_mode: RequestedMode.optional(),
  learning_level: LearningLevel,
  created_at: z.string(),
});
export type GenerationMetadata = z.infer<typeof GenerationMetadata>;

export const StoredNode = z.object({
  node_id: z.uuid(),
  parent_id: z.uuid().nullable(),
  depth_level: z.number().int().min(0),
  title: z.string().min(1),
  node_type: NodeType,
  /** Null on the root. */
  relationship: Relationship.nullable(),
  /** Text per learning level; filled lazily as levels are requested. */
  content: z.partialRecord(LearningLevel, LevelContent),
  inputs: z.array(z.string()),
  outputs: z.array(z.string()),
  children: z.array(z.uuid()),
  /** Mode used to create this node's children, once expanded. */
  decomposition_mode: DecompositionMode.nullable(),
  /** The model's one-sentence reason for that mode, shown in the side panel. */
  decomposition_reason: z.string().optional(),
  generation_metadata: GenerationMetadata,
});
export type StoredNode = z.infer<typeof StoredNode>;

export const TREE_SCHEMA_VERSION = 1;

export const Tree = z
  .object({
    schema_version: z.literal(TREE_SCHEMA_VERSION),
    tree_id: z.uuid(),
    topic: z.string().min(1),
    learning_level: LearningLevel,
    root_id: z.uuid(),
    nodes: z.record(z.uuid(), StoredNode),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .superRefine((tree, ctx) => {
    const root = tree.nodes[tree.root_id];
    if (!root) {
      ctx.addIssue({ code: "custom", message: "root_id does not point to a node" });
      return;
    }
    if (root.parent_id !== null) {
      ctx.addIssue({ code: "custom", message: "root node must have no parent" });
    }
    for (const [id, node] of Object.entries(tree.nodes)) {
      if (id !== node.node_id) {
        ctx.addIssue({ code: "custom", message: `node key ${id} does not match node_id` });
      }
      if (node.parent_id !== null) {
        const parent = tree.nodes[node.parent_id];
        if (!parent) {
          ctx.addIssue({ code: "custom", message: `node ${id} has a missing parent` });
        } else {
          if (!parent.children.includes(id)) {
            ctx.addIssue({ code: "custom", message: `parent of ${id} does not list it as a child` });
          }
          if (node.depth_level !== parent.depth_level + 1) {
            ctx.addIssue({ code: "custom", message: `node ${id} has the wrong depth` });
          }
        }
      }
      for (const childId of node.children) {
        if (tree.nodes[childId]?.parent_id !== id) {
          ctx.addIssue({ code: "custom", message: `child ${childId} of ${id} does not point back` });
        }
      }
    }
  });
export type Tree = z.infer<typeof Tree>;
