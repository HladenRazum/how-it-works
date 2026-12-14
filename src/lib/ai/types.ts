import type { z } from "zod";

/**
 * The provider-independent model layer (spec 7.11).
 *
 * A provider knows how to send one structured request to one vendor's API and
 * return JSON. Everything above it (prompts, validation, metadata) is shared.
 */

export interface StructuredRequest<T extends z.ZodType> {
  /** Name of the output, used by providers that want one, e.g. "root_generation". */
  name: string;
  system: string;
  prompt: string;
  /** Schema sent to the provider as a JSON schema. */
  wireSchema: T;
  /** Upper bound on output tokens. */
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface StructuredResponse {
  /** Raw parsed JSON, not yet validated against the strict schema. */
  json: unknown;
  usage: Usage;
  latencyMs: number;
  model: string;
}

export interface ModelProvider {
  /** e.g. "anthropic", "openai", "mock" */
  readonly id: string;
  readonly model: string;
  generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly kind: "refusal" | "truncated" | "invalid_json" | "api",
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "ProviderError";
  }
}
