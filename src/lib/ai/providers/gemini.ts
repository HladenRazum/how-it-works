import { FinishReason, type GenerateContentResponse, GoogleGenAI, ThinkingLevel } from "@google/genai";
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

export type GeminiEffort = "minimal" | "low" | "medium" | "high";

const THINKING: Record<GeminiEffort, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

export interface GeminiProviderOptions {
  model?: string;
  /** Thinking level. Left unset, the model's own default applies. */
  effort?: GeminiEffort;
  apiKey?: string;
  /** For tests: a client to use instead of one built from the key. */
  client?: Pick<GoogleGenAI, "models">;
}

/** Finish reasons that mean the model would not answer, rather than ran out of room. */
const BLOCKED = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

/**
 * Google Gemini adapter (Gemini Developer API, keys from Google AI Studio),
 * using the official @google/genai SDK. Structured output goes through
 * responseMimeType "application/json" with responseJsonSchema; strict Zod
 * checks run afterwards, as with the other providers.
 *
 * The default model, gemini-3.8-flash, has a free tier in AI Studio. Free-tier
 * requests have low daily limits and may be used by Google to improve its
 * products, so don't send anything private through it.
 */
export class GeminiProvider implements ModelProvider {
  readonly id = "gemini";
  readonly model: string;
  private readonly effort?: GeminiEffort;
  private readonly client: Pick<GoogleGenAI, "models">;

  constructor(options: GeminiProviderOptions = {}) {
    this.model = options.model ?? "gemini-3.8-flash";
    this.effort = options.effort;
    if (options.client) {
      this.client = options.client;
      return;
    }
    const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      throw new Error("Missing GEMINI_API_KEY. Create a key in Google AI Studio and add it to .env.local.");
    }
    this.client = new GoogleGenAI({ apiKey });
  }

  generateStructured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse> {
    return drainStream(this.streamStructured(req));
  }

  async *streamStructured<T extends z.ZodType>(
    req: StructuredRequest<T>,
  ): AsyncGenerator<string, StructuredResponse, void> {
    const started = performance.now();
    let stream: AsyncGenerator<GenerateContentResponse>;
    try {
      stream = await this.client.models.generateContentStream({
        model: this.model,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          maxOutputTokens: req.maxTokens ?? 32000,
          responseMimeType: "application/json",
          responseJsonSchema: toStrictJsonSchema(req.wireSchema),
          abortSignal: req.signal,
          ...(this.effort ? { thinkingConfig: { thinkingLevel: THINKING[this.effort] } } : {}),
        },
      });
    } catch (cause) {
      throw this.apiError(cause);
    }

    let text = "";
    let finish: string | undefined;
    let blocked: string | undefined;
    let model = this.model;
    let usage = { inputTokens: 0, outputTokens: 0 };
    try {
      for await (const chunk of stream) {
        if (chunk.promptFeedback?.blockReason) blocked = chunk.promptFeedback.blockReason;
        const candidate = chunk.candidates?.[0];
        if (candidate?.finishReason) finish = candidate.finishReason;
        if (chunk.modelVersion) model = chunk.modelVersion;
        if (chunk.usageMetadata) {
          usage = {
            inputTokens: chunk.usageMetadata.promptTokenCount ?? 0,
            // Thinking tokens are billed as output.
            outputTokens:
              (chunk.usageMetadata.candidatesTokenCount ?? 0) + (chunk.usageMetadata.thoughtsTokenCount ?? 0),
          };
        }
        const delta = chunk.text;
        if (delta) {
          text += delta;
          yield delta;
        }
      }
    } catch (cause) {
      throw this.apiError(cause);
    }
    const latencyMs = performance.now() - started;

    if (blocked || (finish && BLOCKED.has(finish))) {
      throw new ProviderError(`The model declined the request (${blocked ?? finish})`, this.id, "refusal");
    }
    if (finish === FinishReason.MAX_TOKENS) {
      throw new ProviderError("Output hit maxOutputTokens", this.id, "truncated");
    }
    return { json: parseReplyJson(text, this.id), latencyMs, model, usage };
  }

  private apiError(cause: unknown): Error {
    if (cause instanceof Error && cause.name === "AbortError") return cause;
    const message = cause instanceof Error ? cause.message : String(cause);
    return new ProviderError(`Gemini API error: ${message}`, this.id, "api", { cause });
  }
}
