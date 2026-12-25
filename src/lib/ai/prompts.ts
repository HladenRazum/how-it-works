import {
  EXPANSION_CHILDREN,
  LEARNING_LEVEL_LABELS,
  type LearningLevel,
  RELATIONSHIP_TYPES,
  type RequestedMode,
  ROOT_CHILDREN,
} from "@/lib/schema/node";

/**
 * Prompts for tree generation. Bump PROMPT_VERSION on every change that could
 * alter output, so stored nodes and benchmark runs can be traced to a version.
 */
export const PROMPT_VERSION = 2;

const LEVEL_GUIDE: Record<LearningLevel, string> = {
  like_im_5: [
    "Audience: complete beginners and curious kids.",
    "Write very short sentences with everyday words. No jargon, no numbers, no formulas.",
    "Use one vivid analogy, clearly framed as an analogy (\"It's a bit like...\").",
    "Prefer fewer, simpler children, but never invent concepts that are not really part of the topic.",
  ].join("\n"),
  grown_up: [
    "Audience: intelligent adults who are new to the topic.",
    "Use plain language. Introduce and define each key term the first time it appears.",
    "Give a practical, real-world example. Keep detail light.",
  ].join("\n"),
  expert: [
    "Audience: people with background in the field who want precision.",
    "Use correct technical terminology without over-defining basics.",
    "Cover mechanisms, trade-offs, typical numbers and edge cases where they matter.",
  ].join("\n"),
};

const SHARED_RULES = `You build knowledge trees that help people understand how things work, one concept at a time.

Principles:
- The goal is the smallest useful explanation that gets to understanding, not the biggest tree.
- Every node must clearly serve the user's original question.
- A simpler explanation may leave detail out, but it must never say something false.
- Do not make unsupported claims. If something is debated or simplified, say so briefly.
- Do not repeat a concept that already exists elsewhere in the tree.

Fields of every node:
- title: a short concept name (2 to 6 words), not a sentence or a question.
- node_type: one of system, component, process, stage, mechanism, concept, cause, effect, actor, prerequisite.
- relationship: how this node relates to its PARENT. type is one of ${RELATIONSHIP_TYPES.join(", ")}. label is a short, specific phrase read as "<child> <label> <parent>" or "<parent> <label> <child>", for example "compresses air for" or "is the first step of". Avoid vague labels such as "related to" unless nothing else is true.
- summary: one or two sentences that a reader understands without seeing any other node.
- explanation: a fuller explanation, one or two short paragraphs.
- analogy: an everyday comparison, or an empty string if no analogy helps.
- examples: one to three concrete examples, or an empty list if none fit.
- diagram: a small picture of boxes and arrows that shows how THIS concept works: a flow, a sequence, a loop, or cause and effect. boxes has 3 to 6 names of 1 to 4 words, in reading order. Each arrow's from and to must repeat a box name exactly, and its label is 1 to 3 words, or an empty string. caption is one short sentence on what to notice. The diagram must add something the text doesn't show at a glance, so do not just list the parts. If a diagram would not help, use an empty caption and empty lists.
- image_search: the title of the English Wikipedia article most likely to have a photo or drawing of this concept, for example "Turbofan". Use an empty string for abstract concepts that have no useful picture.
- inputs / outputs: what the concept receives and produces, only when that is natural (machines, processes). Otherwise empty lists.`;

function levelBlock(level: LearningLevel): string {
  return `Learning level: ${LEARNING_LEVEL_LABELS[level]}\n${LEVEL_GUIDE[level]}\nThe level changes how text is written, never which concepts exist.`;
}

export function rootSystemPrompt(level: LearningLevel): string {
  return `${SHARED_RULES}

Task: create the top of a knowledge tree for the user's topic.
- Pick the decomposition strategy that fits the topic, and state it in "strategy" in one sentence:
  physical machines: components and subsystems;
  processes: stages in order;
  economic or social phenomena: causes, mechanisms and effects, or actors and their roles;
  technologies: architecture, protocols and operations.
  Do not force every topic into components.
- The root node is the topic itself. Its relationship field is ignored; use {"type": "relates_to", "label": "root"}.
- Give the root ${ROOT_CHILDREN.min} to ${ROOT_CHILDREN.max} children: the primary parts, stages or mechanisms. For a simple topic use ${ROOT_CHILDREN.min}. For a very broad topic choose the few ideas that explain most of it.
- Children must not overlap with each other.

${levelBlock(level)}`;
}

export function rootUserPrompt(topic: string, objective?: string): string {
  return [
    `Topic: ${topic}`,
    objective ? `Learning objective: ${objective}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

const MODE_GUIDE = `Decomposition modes:
- sub_parts: break the concept into its smaller components or constituent concepts. Example: Jet engine -> Compressor -> Compressor blades.
- mechanism: explain how it works as a sequence of steps, operations or cause and effect. Example: DNS lookup -> Query -> Recursive resolver -> Authoritative server.
- prerequisites: the concepts someone must understand first for this one to make sense. Example: Promises -> Functions, Callbacks, Asynchronous programming.`;

export function expandSystemPrompt(level: LearningLevel, mode: RequestedMode): string {
  const modeRule =
    mode === "auto"
      ? `Choose the mode that will help most for this node: "sub_parts" for things that are made of parts, "mechanism" for things best understood as steps or cause and effect. Do not choose "prerequisites" in auto mode. Return the chosen mode and one sentence on why in "mode_reason".`
      : `Use the "${mode}" mode. Return "${mode}" as the mode and one sentence on how you applied it in "mode_reason".`;
  return `${SHARED_RULES}

Task: the user wants to break down one node of an existing tree ("Break it down").
${MODE_GUIDE}
${modeRule}
- Return ${EXPANSION_CHILDREN.min} to ${EXPANSION_CHILDREN.max} children. Use fewer when the concept is simple.
- Each child must be a meaningful but digestible step down from the selected node: not trivial, not a huge jump.
- Children must belong to the selected node specifically. Do not repeat its ancestors, its siblings or its existing children.
- Stay consistent with the original topic: a reader should see why each child matters to the original question.
- For mechanism children, list them in order.

${levelBlock(level)}`;
}

export interface NodeContext {
  rootTopic: string;
  rootSummary: string;
  /** Titles from the root down to (not including) the selected node. */
  ancestors: { title: string; summary: string }[];
  node: { title: string; summary: string; explanation: string };
  siblings: string[];
  existingChildren: string[];
  objective?: string;
}

export function expandUserPrompt(ctx: NodeContext): string {
  const path = [...ctx.ancestors.map((a) => a.title), ctx.node.title].join(" > ");
  return [
    `Original question: ${ctx.rootTopic}`,
    `Root summary: ${ctx.rootSummary}`,
    ctx.objective ? `Learning objective: ${ctx.objective}` : null,
    `Path: ${path}`,
    ctx.ancestors.length > 1
      ? `Ancestors:\n${ctx.ancestors
          .slice(1)
          .map((a) => `- ${a.title}: ${a.summary}`)
          .join("\n")}`
      : null,
    `Selected node: ${ctx.node.title}\nSummary: ${ctx.node.summary}\nExplanation: ${ctx.node.explanation}`,
    `Siblings (do not repeat): ${ctx.siblings.length ? ctx.siblings.join("; ") : "none"}`,
    `Existing children (do not repeat): ${ctx.existingChildren.length ? ctx.existingChildren.join("; ") : "none"}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const EXPLANATION_STYLES = [
  "default",
  "simpler",
  "analogy",
  "example",
  "step_by_step",
  "technical",
  "why_it_matters",
] as const;
export type ExplanationStyle = (typeof EXPLANATION_STYLES)[number];

const STYLE_GUIDE: Record<ExplanationStyle, string> = {
  default: "Write the standard explanation for this level.",
  simpler: "Explain it more simply than before.",
  analogy: "Center the explanation on one everyday analogy.",
  example: "Center the explanation on a practical example.",
  step_by_step: "Explain it step by step.",
  technical: "Give a more technical explanation.",
  why_it_matters: "Focus on why this concept matters for the original question.",
};

export function explainSystemPrompt(level: LearningLevel, style: ExplanationStyle): string {
  return `${SHARED_RULES}

Task: rewrite the explanation of one node without changing the tree. Return only summary, explanation, analogy, examples, diagram and image_search.
Style: ${STYLE_GUIDE[style]}

${levelBlock(level)}`;
}
