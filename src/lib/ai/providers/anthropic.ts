import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { toStrictJsonSchema } from "@/lib/ai/json-schema";
import {
  type ModelProvider,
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

  async generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse> {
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
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (cause) {
      throw new ProviderError("Reply was not valid JSON", this.id, "invalid_json", { cause });
    }
    return {
      json,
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
