import OpenAI from "openai";
import type { z } from "zod";
import { toStrictJsonSchema } from "@/lib/ai/json-schema";
import {
  drainStream,
  type ModelProvider,
  parseReplyJson,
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

  generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse> {
    return drainStream(this.streamStructured(req));
  }

  async *streamStructured<T extends z.ZodType>(
    req: StructuredRequest<T>,
  ): AsyncGenerator<string, StructuredResponse, void> {
    const started = performance.now();
    const stream = this.client.responses.stream(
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
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") yield event.delta;
    }
    const response = await stream.finalResponse();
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
    return {
      json: parseReplyJson(response.output_text, this.id),
      latencyMs,
      model: response.model,
      usage: {
        inputTokens: response.usage?.input_tokens ?? 0,
        outputTokens: response.usage?.output_tokens ?? 0,
      },
    };
  }
}
