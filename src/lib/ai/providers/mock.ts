import type { z } from "zod";
import type { ModelProvider, StructuredRequest, StructuredResponse } from "@/lib/ai/types";

/**
 * Offline provider that returns fixed, schema-valid output. It lets the prompt
 * lab, tests and UI run without API keys or cost. It says nothing about quality.
 */
export class MockProvider implements ModelProvider {
  readonly id = "mock";
  readonly model = "mock-1";
  private counter = 0;

  async generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse> {
    const n = ++this.counter;
    const json = this.respond(req.name, n);
    return {
      json,
      latencyMs: 1,
      model: this.model,
      usage: { inputTokens: Math.ceil((req.system.length + req.prompt.length) / 4), outputTokens: 400 },
    };
  }

  private node(title: string) {
    return {
      title,
      node_type: "component",
      relationship: { type: "consists_of", label: "includes" },
      summary: `${title} in one sentence.`,
      explanation: `A longer explanation of ${title}.`,
      analogy: `${title} is like a placeholder.`,
      examples: [`An example of ${title}`],
      inputs: [],
      outputs: [],
    };
  }

  private respond(name: string, n: number): unknown {
    switch (name) {
      case "root_generation":
        return {
          strategy: "Mock strategy.",
          root: this.node(`Mock root ${n}`),
          children: [1, 2, 3, 4].map((i) => this.node(`Mock part ${n}.${i}`)),
        };
      case "expansion":
        return {
          mode: "sub_parts",
          mode_reason: "Mock reason.",
          children: [1, 2, 3].map((i) => this.node(`Mock child ${n}.${i}`)),
        };
      case "explanation":
        return {
          summary: "Mock summary.",
          explanation: "Mock explanation.",
          analogy: "Mock analogy.",
          examples: ["Mock example"],
        };
      case "judge_scores":
        return {
          scores: [
            "accuracy",
            "decomposition_fit",
            "granularity",
            "non_duplication",
            "context_consistency",
            "explanation_clarity",
            "relationship_labels",
            "level_fit",
          ].map((criterion) => ({ criterion, score: 3, reason: "Mock judge." })),
          issues: [],
        };
      default:
        throw new Error(`MockProvider has no response for "${name}"`);
    }
  }
}
