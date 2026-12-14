import Anthropic from "@anthropic-ai/sdk";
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

export type AnthropicEffort = "low" | "medium" | "high" | "xhigh" | "max";

export interface AnthropicProviderOptions {
  model?: string;
  /** Thinking depth and token spend. Claude Opus 5.5 defaults to "medium". */
  effort?: AnthropicEffort;
  apiKey?: string;
}

/**
 * Claude adapter. Uses structured outputs (output_config.format) so the reply
 * is guaranteed to match the JSON schema; strict Zod checks run afterwards.
 *
 * No server-side refusal fallback is configured on purpose: the benchmark must
 * measure the model it names, not a fallback. A refusal is reported as an error.
 */
export class AnthropicProvider implements ModelProvider {
  readonly id = "anthropic";
  readonly model: string;
  private readonly effort: AnthropicEffort;
  private readonly client: Anthropic;

  constructor(options: AnthropicProviderOptions = {}) {
    this.model = options.model ?? "claude-opus-5-5";
    this.effort = options.effort ?? "medium";
    // With no apiKey the SDK reads ANTHROPIC_API_KEY or an `ant auth login` profile.
    this.client = new Anthropic(options.apiKey ? { apiKey: options.apiKey } : {});
  }

  generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse> {
    return drainStream(this.streamStructured(req));
  }

  async *streamStructured<T extends z.ZodType>(
    req: StructuredRequest<T>,
  ): AsyncGenerator<string, StructuredResponse, void> {
    const started = performance.now();
    const stream = this.client.messages.stream(
      {
        model: this.model,
        max_tokens: req.maxTokens ?? 32000,
        system: req.system,
        messages: [{ role: "user", content: req.prompt }],
        output_config: {
          effort: this.effort,
          format: { type: "json_schema", schema: toStrictJsonSchema(req.wireSchema) },
        },
      },
      { signal: req.signal },
    );
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        yield event.delta.text;
      }
    }
    const message = await stream.finalMessage();
    const latencyMs = performance.now() - started;

    if (message.stop_reason === "refusal") {
      throw new ProviderError("The model declined the request", this.id, "refusal");
    }
    if (message.stop_reason === "max_tokens") {
      throw new ProviderError("Output hit max_tokens", this.id, "truncated");
    }
    const text = message.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("");
    return {
      json: parseReplyJson(text, this.id),
      latencyMs,
      model: message.model,
      usage: {
        inputTokens:
          message.usage.input_tokens +
          (message.usage.cache_creation_input_tokens ?? 0) +
          (message.usage.cache_read_input_tokens ?? 0),
        outputTokens: message.usage.output_tokens,
      },
    };
  }
}
