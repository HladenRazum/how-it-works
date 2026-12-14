import OpenAI from "openai";
import type { z } from "zod";
import { toStrictJsonSchema } from "@/lib/ai/json-schema";
import {
  type ModelProvider,
  ProviderError,
  type StructuredRequest,
  type StructuredResponse,
} from "@/lib/ai/types";

export type OpenAIEffort = "minimal" | "low" | "medium" | "high";

export interface OpenAIProviderOptions {
  model?: string;
  effort?: OpenAIEffort;
  apiKey?: string;
}

/** OpenAI adapter, using the Responses API with a strict JSON schema. */
export class OpenAIProvider implements ModelProvider {
  readonly id = "openai";
  readonly model: string;
  private readonly effort: OpenAIEffort;
  private readonly client: OpenAI;

  constructor(options: OpenAIProviderOptions = {}) {
    this.model = options.model ?? "gpt-6.2-sol";
    this.effort = options.effort ?? "medium";
    // With no apiKey the SDK reads OPENAI_API_KEY.
    this.client = new OpenAI(options.apiKey ? { apiKey: options.apiKey } : {});
  }

  async generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse> {
    const started = performance.now();
    const response = await this.client.responses.create(
      {
        model: this.model,
        instructions: req.system,
        input: req.prompt,
        max_output_tokens: req.maxTokens ?? 32000,
        reasoning: { effort: this.effort },
        text: {
          format: {
            type: "json_schema",
            name: req.name,
            strict: true,
            schema: toStrictJsonSchema(req.wireSchema),
          },
        },
      },
      { signal: req.signal },
    );
    const latencyMs = performance.now() - started;

    if (response.incomplete_details) {
      throw new ProviderError(
        `Response incomplete: ${JSON.stringify(response.incomplete_details)}`,
        this.id,
        "truncated",
      );
    }
    const refusal = response.output
      .flatMap((item) => (item.type === "message" ? item.content : []))
      .find((part) => part.type === "refusal");
    if (refusal) {
      throw new ProviderError("The model declined the request", this.id, "refusal");
    }
    let json: unknown;
    try {
      json = JSON.parse(response.output_text);
    } catch (cause) {
      throw new ProviderError("Reply was not valid JSON", this.id, "invalid_json", { cause });
    }
    return {
      json,
      latencyMs,
      model: response.model,
      usage: {
        inputTokens: response.usage?.input_tokens ?? 0,
        outputTokens: response.usage?.output_tokens ?? 0,
      },
    };
  }
}
