import type { z } from "zod";
import {
  drainStream,
  type ModelProvider,
  type StructuredRequest,
  type StructuredResponse,
} from "@/lib/ai/types";

export interface MockProviderOptions {
  /** Pause between streamed chunks, to make the UI's streaming visible. Default 0. */
  delayMs?: number;
  /** Characters per streamed chunk. Default 24. */
  chunkSize?: number;
}

const MODES = ["sub_parts", "mechanism", "prerequisites"] as const;

const LEVEL_VOICE: Record<string, { tag: string; tone: string }> = {
  "Like I'm 5": { tag: "Like I'm 5", tone: "Think of it like a tiny helper doing one small job." },
  "Grown-up": { tag: "Grown-up", tone: "In plain terms, it is one piece of the bigger picture." },
  Expert: { tag: "Expert", tone: "Precisely, it is a sub-system with its own inputs, outputs and trade-offs." },
};

/**
 * Offline provider that returns fixed, schema-valid output. It lets the prompt
 * lab, tests and UI run without API keys or cost. It says nothing about quality.
 *
 * It reads just enough of the prompt to look plausible in the UI: the topic or
 * selected node, the requested decomposition mode and the learning level.
 */
export class MockProvider implements ModelProvider {
  readonly id = "mock";
  readonly model = "mock-1";
  private counter = 0;
  private readonly delayMs: number;
  private readonly chunkSize: number;

  constructor(options: MockProviderOptions = {}) {
    this.delayMs = options.delayMs ?? 0;
    this.chunkSize = options.chunkSize ?? 24;
  }

  generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse> {
    return drainStream(this.streamStructured(req));
  }

  async *streamStructured<T extends z.ZodType>(
    req: StructuredRequest<T>,
  ): AsyncGenerator<string, StructuredResponse, void> {
    const n = ++this.counter;
    const json = this.respond(req, n);
    const text = JSON.stringify(json);
    for (let i = 0; i < text.length; i += this.chunkSize) {
      if (req.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
      yield text.slice(i, i + this.chunkSize);
    }
    return {
      json,
      latencyMs: 1,
      model: this.model,
      usage: { inputTokens: Math.ceil((req.system.length + req.prompt.length) / 4), outputTokens: 400 },
    };
  }

  private visuals(subject: string) {
    return {
      diagram: {
        caption: `Mock diagram of ${subject}.`,
        boxes: ["Input", subject, "Result", "Feedback"],
        arrows: [
          { from: "Input", to: subject, label: "goes into" },
          { from: subject, to: "Result", label: "produces" },
          { from: "Result", to: "Feedback", label: "" },
          { from: "Feedback", to: subject, label: "adjusts" },
        ],
      },
      image_search: subject,
    };
  }

  private node(title: string, voice: { tag: string; tone: string }, relationship = "includes") {
    return {
      title,
      node_type: "component",
      relationship: { type: "consists_of", label: relationship },
      summary: `${title}, in one sentence (${voice.tag}).`,
      explanation: `This is mock text for ${title}, written for the ${voice.tag} level. ${voice.tone} Add an API key to see real explanations.`,
      analogy: `${title} is a bit like a placeholder in a draft.`,
      examples: [`An example of ${title}`],
      ...this.visuals(title),
      inputs: [],
      outputs: [],
    };
  }

  private respond(req: StructuredRequest<z.ZodType>, n: number): unknown {
    const level = /Learning level: (.+)/.exec(req.system)?.[1]?.trim() ?? "Grown-up";
    const voice = LEVEL_VOICE[level] ?? LEVEL_VOICE["Grown-up"];
    const subject = (
      /Selected node: (.+)/.exec(req.prompt)?.[1] ??
      /Topic: (.+)/.exec(req.prompt)?.[1] ??
      "the topic"
    )
      .trim()
      .replace(/^how (does|do|is|are|can) /i, "")
      .replace(/\?$/, "")
      .replace(/ (work|works)$/i, "");
    const short = subject.length > 40 ? `${subject.slice(0, 37)}...` : subject;

    switch (req.name) {
      case "root_generation":
        return {
          strategy: "Mock strategy: split the topic into its main parts.",
          root: this.node(`How ${short} works`, voice, "root"),
          children: [1, 2, 3, 4].map((i) => this.node(`Part ${i} of ${short}`, voice, `is part ${i} of`)),
        };
      case "expansion": {
        const forced = MODES.find((m) => req.system.includes(`Use the "${m}" mode`));
        const mode = forced ?? "sub_parts";
        const word = mode === "mechanism" ? "Step" : mode === "prerequisites" ? "Before" : "Piece";
        return {
          mode,
          mode_reason: forced ? `Mock: used ${forced} as requested.` : "Mock: picked parts for this node.",
          children: [1, 2, 3].map((i) =>
            this.node(`${word} ${i}: ${short}`.slice(0, 80), voice, mode === "mechanism" ? `step ${i}` : "includes"),
          ),
        };
      }
      case "explanation":
        return {
          summary: `${short}, re-explained (${voice.tag}, take ${n}).`,
          explanation: `Mock explanation of ${short} for the ${voice.tag} level. ${voice.tone}`,
          analogy: "Mock analogy.",
          examples: ["Mock example"],
          ...this.visuals(short),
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
        throw new Error(`MockProvider has no response for "${req.name}"`);
    }
  }
}
