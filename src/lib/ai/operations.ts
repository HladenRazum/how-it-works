import type { z } from "zod";
import { estimateCost } from "@/lib/ai/pricing";
import {
  expandSystemPrompt,
  expandUserPrompt,
  type ExplanationStyle,
  explainSystemPrompt,
  type NodeContext,
  PROMPT_VERSION,
  rootSystemPrompt,
  rootUserPrompt,
} from "@/lib/ai/prompts";
import type { ModelProvider, Usage } from "@/lib/ai/types";
import {
  Expansion,
  ExpansionWire,
  Explanation,
  ExplanationWire,
  type GenerationMetadata,
  type LearningLevel,
  type RequestedMode,
  RootGeneration,
  RootGenerationWire,
} from "@/lib/schema/node";

/**
 * The operations the app calls (spec 7.11). Each one takes typed input and
 * returns Zod-validated output plus metadata, usage and cost.
 */

export interface OperationResult<T> {
  data: T;
  metadata: GenerationMetadata;
  usage: Usage;
  latencyMs: number;
  costUsd: number | null;
}

export class ValidationError extends Error {
  constructor(
    message: string,
    readonly issues: z.core.$ZodIssue[],
    readonly raw: unknown,
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

async function run<T>(
  provider: ModelProvider,
  args: {
    name: string;
    system: string;
    prompt: string;
    wire: z.ZodType;
    strict: z.ZodType<T>;
    metadata: Omit<GenerationMetadata, "provider" | "model" | "prompt_version" | "created_at">;
    signal?: AbortSignal;
  },
): Promise<OperationResult<T>> {
  const res = await provider.generateStructured({
    name: args.name,
    system: args.system,
    prompt: args.prompt,
    wireSchema: args.wire,
    signal: args.signal,
  });
  const parsed = args.strict.safeParse(res.json);
  if (!parsed.success) {
    throw new ValidationError(`${args.name} failed validation`, parsed.error.issues, res.json);
  }
  return {
    data: parsed.data,
    usage: res.usage,
    latencyMs: res.latencyMs,
    costUsd: estimateCost(provider.id, provider.model, res.usage),
    metadata: {
      ...args.metadata,
      provider: provider.id,
      model: provider.model,
      prompt_version: PROMPT_VERSION,
      created_at: new Date().toISOString(),
    },
  };
}

export function generateTree(
  provider: ModelProvider,
  input: { topic: string; level: LearningLevel; objective?: string; signal?: AbortSignal },
) {
  return run(provider, {
    name: "root_generation",
    system: rootSystemPrompt(input.level),
    prompt: rootUserPrompt(input.topic, input.objective),
    wire: RootGenerationWire,
    strict: RootGeneration,
    metadata: { operation: "generate_tree", learning_level: input.level },
    signal: input.signal,
  });
}

export function expandNode(
  provider: ModelProvider,
  input: { context: NodeContext; level: LearningLevel; mode: RequestedMode; signal?: AbortSignal },
) {
  return run(provider, {
    name: "expansion",
    system: expandSystemPrompt(input.level, input.mode),
    prompt: expandUserPrompt(input.context),
    wire: ExpansionWire,
    strict: Expansion.refine((e) => input.mode === "auto" || e.mode === input.mode, {
      message: "Returned mode does not match the requested mode",
    }),
    metadata: { operation: "expand_node", learning_level: input.level, requested_mode: input.mode },
    signal: input.signal,
  });
}

export function explainNode(
  provider: ModelProvider,
  input: { context: NodeContext; level: LearningLevel; style: ExplanationStyle; signal?: AbortSignal },
) {
  return run(provider, {
    name: "explanation",
    system: explainSystemPrompt(input.level, input.style),
    prompt: expandUserPrompt(input.context),
    wire: ExplanationWire,
    strict: Explanation,
    metadata: { operation: "explain_node", learning_level: input.level },
    signal: input.signal,
  });
}
