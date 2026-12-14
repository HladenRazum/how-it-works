import type { ModelProvider } from "@/lib/ai/types";
import { AnthropicProvider, type AnthropicEffort } from "@/lib/ai/providers/anthropic";
import { MockProvider } from "@/lib/ai/providers/mock";
import { OpenAIProvider, type OpenAIEffort } from "@/lib/ai/providers/openai";

export const PROVIDER_IDS = ["anthropic", "openai", "mock"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/**
 * Builds a provider from a spec such as "anthropic", "anthropic:claude-sonnet-5-5"
 * or "openai:gpt-6.2-sol". Keys come from the environment (ANTHROPIC_API_KEY,
 * OPENAI_API_KEY), never from code.
 */
export function createProvider(spec: string, options: { effort?: string } = {}): ModelProvider {
  const [id, ...rest] = spec.split(":");
  const model = rest.join(":") || undefined;
  switch (id) {
    case "anthropic":
      return new AnthropicProvider({ model, effort: options.effort as AnthropicEffort | undefined });
    case "openai":
      return new OpenAIProvider({ model, effort: options.effort as OpenAIEffort | undefined });
    case "mock":
      return new MockProvider();
    default:
      throw new Error(`Unknown provider "${id}". Use one of: ${PROVIDER_IDS.join(", ")}`);
  }
}
